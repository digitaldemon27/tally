import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { DateTime, Settings } from 'luxon';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const db = mongoose.createConnection();
const keys = new Map();
const redis = {
  get: async key => keys.get(key),
  set: async (key, data) => keys.set(key, data),
  del: async key => keys.delete(key),
  eval: async (_, {keys: [key], arguments: [prev, value]}) => {
    if (keys.get(key) !== prev) return 0;
    keys.set(key, value);
    return 1;
  }
};
mock.module('../config/dbConfig.js', {exports: {clusterConnection: db}});
mock.module('../config/redisConfig.js', {exports: {default: redis}});
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.BREVO_SENDER_EMAIL = 'tests@example.com';
await import('../routes/masterRoutes.js');
const {issueSession, currentSession} = await import('../services/authSession.js');
const {verifyRefreshToken} = await import('../services/tokenService.js');
const {refreshToken} = await import('../controller/AuthControllers/refreshController.js');
const {getAllIdentities} = await import('../controller/IdentityControllers/getAllIdentityController.js');
const {buildHabitHistory} = await import('../services/habitHistoryService.js');
const {setPasswordSchema} = await import('../validators/setPasswordValidator.js');
const id = () => new mongoose.Types.ObjectId();
const response = () => ({
  status(code) { this.code = code; return this; },
  json(data) { this.body = data; },
  cookie(name, token) { this.token = token; }
});

test('account changes invalidate old sessions and simultaneous refresh has one winner', async t => {
  const user = {_id: id(), authVersion: 0, is_active: true};
  t.mock.method(db.models.User, 'findById', () => ({select: () => ({lean: async () => user})}));
  const original = response();
  await issueSession(original, user);
  const decoded = verifyRefreshToken(original.token);
  const results = [response(), response()];
  await Promise.all(results.map(res => refreshToken({cookies: {refreshToken: original.token}}, res)));
  assert.equal(results.filter(r => r.body.success).length, 1);
  assert.notEqual(results.find(r => r.body.success).token, original.token);
  user.authVersion++;
  assert.equal(await currentSession(decoded), null);
});

test('100 habits load with one grouped vote read and include empty habits', async t => {
  const userId = String(id());
  const identities = Array.from({length: 10}, () => ({_id: id()}));
  const habits = Array.from({length: 100}, (_, i) => ({
    _id: id(), identityId: identities[i % 10]._id, createdAt: new Date()
  }));
  t.mock.method(db.models.Identity, 'find', () => ({where() {return this;}, sort() {return this;}, limit() {return this;}, lean: async () => identities}));
  t.mock.method(db.models.Habit, 'find', () => ({select: () => ({lean: async () => habits})}));
  const read = t.mock.method(db.models.HabitLog, 'aggregate', async pipeline => {
    assert.equal(String(pipeline[0].$match.userId), userId);
    assert.equal(pipeline[0].$match.habitId.$in.length, 100);
    return [{_id: habits[0]._id, totalVotes: 1, monthlyCount: 1}];
  });
  const res = response();
  await getAllIdentities({user: {userId}, query: {stats: 'true'}, get: () => 'Asia/Kolkata'}, res);
  assert.equal(read.mock.callCount(), 1);
  assert.deepEqual(res.body.data[0].stats, {votes: 1, habits: 10, consistency: 10});
  assert.equal(res.body.data[1].stats.votes, 0);
});

for (const zone of ['Asia/Kolkata', 'America/New_York']) {
  test('local calendar and previous month in ' + zone, async t => {
    const now = DateTime.fromISO('2026-03-10T12:00', {zone});
    Settings.now = () => now.toMillis();
    t.after(() => { Settings.now = Date.now; });
    const day = n => now.minus({days: n}).startOf('day').toJSDate();
    const habit = {_id: id(), createdAt: day(100)};
    t.mock.method(db.models.Habit, 'findOne', async () => habit);
    t.mock.method(db.models.HabitLog, 'aggregate', async pipeline => {
      assert.deepEqual(pipeline[1].$facet.recentLogs[0].$match.date.$gte, day(59));
      return [{totalCount: [{n: 3}], recentLogs: [0, 29, 40].map(n => ({date: day(n)}))}];
    });
    const dto = await buildHabitHistory(String(habit._id), String(id()), zone);
    assert.equal(dto.calendar.at(-1).date, '2026-03-10');
    assert.equal(dto.completedToday, true);
    assert.equal(dto.monthlyVotes, 2);
    assert.equal(dto.previousConsistency, 3);
  });
}

test('password rules cover byte length and complexity', () => {
  const schema = setPasswordSchema.shape.password;
  assert.equal(schema.safeParse('abcdefghi').success, false);
  assert.equal(schema.safeParse('a1' + 'é'.repeat(36)).success, false);
  assert.equal(schema.safeParse('testPassword1').success, true);
});

test('client stops after one retry and uses same-origin production requests', async () => {
  const urls = [];
  const ctx = vm.createContext({location: {hostname: 'example.org'}, localStorage: {removeItem() {}},
    navigator: {}, AbortSignal, console, fetch: async url => {
      urls.push(url);
      assert.ok(urls.length < 5);
      return url.endsWith('/refresh') ? {ok: true, json: async () => ({accessToken: 'new'})} : {status: 401};
    }});
  vm.runInContext(readFileSync(new URL('../../client/js/api-client.js', import.meta.url), 'utf8'), ctx);
  await assert.rejects(ctx.apiRequest('/identity'), {status: 401});
  assert.deepEqual(urls, ['/api/identity', '/api/auth/refresh', '/api/identity']);
});

test('cast and undo initialize legacy totals and update them in a transaction', async t => {
  const {recordVote, removeVote} = await import('../services/voteWrites.js');
  const habit = {_id: id(), userId: id()};
  const data = {habitId: habit._id, userId: habit.userId, identityId: id(), date: new Date()};
  const session = {};
  t.mock.method(db, 'transaction', fn => fn(session));
  t.mock.method(db.models.Habit, 'findOne', () => ({session: async () => habit}));
  t.mock.method(db.models.HabitLog, 'create', async ([vote]) => [vote]);
  t.mock.method(db.models.HabitLog, 'countDocuments', () => ({session: async () => 12}));
  t.mock.method(db.models.HabitLog, 'findOneAndDelete', async () => data);
  t.mock.method(db.models.Habit, 'updateOne', async (_, update, opts) => {
    assert.equal(opts.session, session);
    habit.totalVotes = update.$set.totalVotes;
  });
  await recordVote(data);
  assert.equal(habit.totalVotes, 12);
  await removeVote(data);
  assert.equal(habit.totalVotes, 11);
});

test('client combines pages and preserves per-habit stats', async () => {
  const urls = [];
  const ctx = vm.createContext({location: {hostname: 'example.org'}, localStorage: {removeItem() {}},
    navigator: {}, AbortSignal, console, fetch: async url => {
      urls.push(url);
      const n = urls.length;
      return {ok: true, headers: {get: () => n === 1 ? 'abc' : null},
        json: async () => ({data: [n], stats: {[n]: n}})};
    }});
  vm.runInContext(readFileSync(new URL('../../client/js/api-client.js', import.meta.url), 'utf8'), ctx);
  const result = await ctx.apiRequest('/habits?stats=true');
  assert.deepEqual(result.data, [1, 2]);
  assert.equal(result.stats[2], 2);
  assert.equal(urls[1], '/api/habits?stats=true&after=abc');
});

test('mail queue stores ciphertext, delivers and acknowledges the leased job', async t => {
  const {queueEmail, deliverNext} = await import('../services/mailQueue.js');
  const {default: client} = await import('../config/brevo.js');
  const original = process.env.BREVO_API_KEY;
  process.env.BREVO_API_KEY = 'test';
  t.after(() => { if (original) process.env.BREVO_API_KEY = original; else delete process.env.BREVO_API_KEY; });
  let job;
  t.mock.method(db.models.MailJob, 'create', async value => { job = value; });
  t.mock.method(db.models.MailJob, 'findOneAndUpdate', async () => job);
  const ack = t.mock.method(db.models.MailJob, 'deleteOne', async () => {});
  const send = t.mock.method(client.transactionalEmails, 'sendTransacEmail', async () => ({}));
  await queueEmail({to: 'demo@example.org', subject: 'Hello', html: 'secret-link'});
  assert.equal(job.payload.includes('secret-link'), false);
  await deliverNext();
  assert.equal(send.mock.calls[0].arguments[0].htmlContent, 'secret-link');
  assert.equal(ack.mock.callCount(), 1);
});

test('expired invitations cannot be claimed', async t => {
  const {claimLinkController} = await import('../controller/buddyControllers/claimLinkController.js');
  const token = 'a'.repeat(64);
  const read = t.mock.method(db.models.BuddyPairing, 'findOne', async () => null);
  const res = response();
  await claimLinkController({params: {token}, user: {userId: id()}}, res);
  assert.equal(res.code, 404);
  const filter = read.mock.calls[0].arguments[0];
  assert.notEqual(filter.token, token);
  assert.ok(filter.expiresAt.$gt instanceof Date);
});

test('calendar input accepts real local dates only, including leap years and DST boundaries', async () => {
  const {getDateInUserTimezoneUTC: parse} = await import('../utils/getUserMidnightUTC.js');
  assert.equal(parse('2024-02-29','Asia/Kathmandu').toISOString(),'2024-02-28T18:15:00.000Z');
  for (const date of ['2023-02-29','2024-04-31','2024-01','20240229','2024-02-29T23:59:59Z','2024-W01-1']) {
    assert.equal(parse(date,'UTC'),null,date);
  }
  assert.equal(parse('2011-12-30','Pacific/Apia'),null);
  const ny = date => parse(date,'America/New_York').getTime();
  assert.equal(ny('2026-03-09')-ny('2026-03-08'),23*3600000);
  assert.equal(ny('2026-11-02')-ny('2026-11-01'),25*3600000);
});

test('summary windows respect local days across DST and the 30-day cutoff', async () => {
  const {summarize} = await import('../utils/voteSummaryUtil.js');
  for (const date of ['2026-03-10','2026-11-03']) {
    const today = DateTime.fromISO(date,{zone:'America/New_York'});
    for(const age of [0,1,5,6,7,28,29,30,90]){
      const createdAt = today.minus({days:age}).plus({hours:12}).toJSDate();
      const result = summarize({createdAt},{weeklyCount:1,monthlyCount:1},today);
      assert.equal(result.weeklyConsistency,Math.round(100/Math.min(age+1,7)));
      assert.equal(result.rollingConsistency,Math.round(100/Math.min(age+1,30)));
      assert.equal(result.missedYesterday,age>0);
    }
  }
});
