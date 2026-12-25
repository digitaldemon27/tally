import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createClient } from 'redis';

test(process.env.TALLY_LOAD === '1' ? 'Tally load and integrity' : 'Tally HTTP lifecycle with MongoDB transactions and private Redis', async t => {
  const dir = await mkdtemp('/tmp/tally-test-');
  const socket = dir + '/cache.sock';
  const child = spawn('redis-server', ['--port', '0', '--unixsocket', socket,
    '--dir', dir, '--save', '', '--appendonly', 'no']);
  const closed = once(child, 'close');
  const redis = createClient({socket: {path: socket, reconnectStrategy: n => n < 50 ? 50 : false}});
  redis.on('error', () => {});
  let db, server;
  const name = 'tally_test_' + randomUUID();
  t.after(async () => {
    server?.close();
    if (redis.isOpen) redis.destroy();
    child.kill();
    await closed;
    await rm(dir, {recursive:true});
    if (db?.name === name && db.readyState === 1) await db.dropDatabase();
    await db?.close();
  });
  await redis.connect();
  Object.assign(process.env, {
    MONGODB_URL: 'mongodb://127.0.0.1:27017/' + name + '?replicaSet=rs0',
    NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:5173',
    JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID(),
    BREVO_API_KEY: 'test', BREVO_SENDER_EMAIL: 'test@example.com', GEMINI_API_KEY: 'test'
  });
  mock.module('../config/redisConfig.js', {exports: {default: redis}});
  const mail = [];
  mock.module('../config/brevo.js', {exports: {default: {
    transactionalEmails: {sendTransacEmail: async msg => mail.push(msg.textContent)}
  }}});
  let offline = true;
  let submittedHabits;
  let pendingAI;
  mock.module('../utils/aiClient.js', {exports: {callAI: async ({habits}) => {
    submittedHabits = habits;
    if (pendingAI) {
      pendingAI.started.resolve();
      await pendingAI.resume.promise;
    }
    return offline ? Promise.reject(new Error("offline")) : JSON.stringify({
    identityDeepening: {title:'Progress', message:'Keep going', suggestedHabit:null},
    habitSuggestions: habits.map(({habitId}) => ({habitId,category:'consistency',cue:'my morning coffee',title:'Read',message:'Try one page'}))
  });
  }}});
  const {clusterConnection} = await import('../config/dbConfig.js');
  db = clusterConnection;
  await db.asPromise();
  assert.equal(db.name, name);
  server = createServer().listen(0, '127.0.0.1');
  await once(server,'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const origin = 'http://tally.localhost:' + server.address().port;
  if (process.env.TALLY_BROWSER_TEST === '1') process.env.FRONTEND_URL = origin;
  const {app} = await import('../app.js');
  if (process.env.TALLY_BROWSER_TEST === '1') {
    app.use(express.static(fileURLToPath(new URL('../../client/',import.meta.url))));
  }
  server.on('request',app);
  const {deliverNext} = await import('../services/mailQueue.js');
  await Promise.all(Object.values(db.models).map(model => model.init()));
  if (process.env.TALLY_LOAD === '1') {
    const {runLoad} = await import('./load.js');
    return runLoad(db,base);
  }
  async function request(user, method, path, body, expected = 200, extra = {}) {
    const res = await fetch(base + '/api' + path, {method, headers: {
      'Content-Type':'application/json', 'X-Timezone':'Asia/Kolkata',
      ...(user && {Authorization:'Bearer ' + user.accessToken}), ...extra
    }, body: JSON.stringify(body)});
    const data = await res.json();
    assert.ok([expected].flat().includes(res.status), res.status + " " + method + ' ' + path.split('?')[0] + ' ' + data.message);
    return {...data, statusCode:res.status, cursor:res.headers.get('x-next-cursor'), cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  async function nextToken() {
    assert.equal(await deliverNext(), true);
    return mail.pop().match(/token=([a-f0-9]{64})/)[1];
  }
  const password = 'TallyTest123';
  async function signup(username) {
    await request(null,'POST','/auth/register',{username,email:username+'@example.com'});
    const token = await nextToken();
    await request(null,'POST','/auth/verify-token',{token});
    const user = await request(null,'POST','/auth/set-password',{signupToken:token,password,timezone:'Asia/Kolkata'},201);
    assert.ok(user.cookie && user.accessToken);
    await deliverNext();
    return user;
  }
  process.env.BREVO_API_KEY = '';
  await request(null,'POST','/auth/register',{username:'reader',email:'reader@example.com'},503);
  assert.deepEqual(await redis.keys('auth:*'), []);
  process.env.BREVO_API_KEY = 'test';
  const owner = await signup('reader');
  const buddy = await signup('partner');
  const identityId = (await request(owner,'POST','/identity',{name:'Reader'},201)).data._id;
  const habitId = (await request(owner,'POST','/identity/'+identityId+'/habits',{name:'Read'},201)).data._id;
  await request(buddy,'GET','/identity/'+identityId,undefined,404);
  await request(owner,'PATCH','/habits/'+habitId,{name:'  '},400);
  await request(owner,'POST','/votes',{habitId:'bad',identityId},400);
  await request(owner,'DELETE','/votes/today?habitId=bad',undefined,400);
  await request(owner,'GET','/identity?after=bad',undefined,400);
  await request(owner,'PATCH','/habits/archive',{habitIds:[habitId],isArchived:'false'},400);
  await request(owner,'GET','/identity?stats=true',undefined,400,{'X-Timezone':'Invalid/Zone'});
  await request(owner,'GET','/habits/'+habitId+'/history',undefined,400,{'X-Timezone':'Invalid/Zone'});
  const vote = {habitId,identityId};
  await request(buddy,'POST','/votes',vote,404);
  const attempts = await Promise.all(Array.from({length:48}, () =>
    request(owner,'POST','/votes',vote,[201,409])));
  assert.deepEqual(attempts.map(r=>r.statusCode).sort(),[201,...Array(47).fill(409)]);
  const dashboard = await request(owner,'GET','/identity?stats=true');
  assert.equal(dashboard.data[0].stats.votes,1);
  assert.equal((await request(owner,'GET','/votes/summary?habitId='+habitId)).votedToday,true);
  await request(owner,'POST','/votes',vote,409);
  assert.equal((await db.models.Habit.findById(habitId)).totalVotes,1);
  await request(owner,'DELETE','/votes/today?habitId='+habitId);
  assert.equal((await db.models.Habit.findById(habitId)).totalVotes,0);
  await request(owner,'PATCH','/habits/'+habitId+'/archive',{isArchived:true});
  await request(owner,'POST','/votes',vote,404);
  await request(owner,'PATCH','/habits/'+habitId+'/archive',{isArchived:false});
  await request(owner,'PATCH','/identity/'+identityId,{name:'Book lover'});
  await request(buddy,'PATCH','/identity/'+identityId,{name:'Other'},404);
  await request(owner,'GET','/identity',undefined,403,{Origin:'https://unlisted.example'});
  assert.equal((await fetch(base+'/health')).status,200);
  const starter={name:'Writer',habit:{name:'Write',cue:'tea'}};
  const created=await request(owner,'POST','/identity/start',starter,201);
  await request(owner,'POST','/identity/start',starter,409);
  await request(owner,'POST','/identity/start',{name:'Invalid',habit:{name:''}},400);
  const sid=created.identity._id,hid=created.habit._id;
  const {dates}=await request(owner,'GET','/votes/days');
  const past={identityId:sid,habitId:hid,date:dates[7]};
  await request(owner,'POST','/votes',past,404);
  await db.models.Habit.updateOne({_id:hid},{createdAt:new Date(Date.now()-10*86400000)});
  for(const date of [dates[8],'2099-01-01','2025-02-30',42]) await request(owner,'POST','/votes',{...past,date},400);
  await request(owner,'POST','/votes',past,201);
  await request(owner,'POST','/votes',past,409);
  await request(buddy,'GET','/identity/'+sid+'/journey',undefined,404);
  assert.deepEqual((await request(owner,'GET','/votes/days')).data.find(h=>h._id===hid).votes,[dates[7]]);
  await request(owner,'PATCH','/habits/'+hid+'/archive',{isArchived:true});
  const archived=(await request(owner,'GET','/identity?stats=true')).data.find(i=>i._id===sid);
  assert.equal(archived.stats.votes,1);
  assert.equal(archived.stats.habits,0);
  assert.equal((await request(owner,'GET','/identity/'+sid+'/journey')).milestones[0].votes,1);
  const undo='/votes/day?habitId='+hid+'&date=';
  await request(buddy,'DELETE',undo+dates[7],undefined,404);
  await request(owner,'DELETE',undo+dates[8],undefined,400);
  await request(owner,'DELETE',undo+dates[7]);
  assert.equal((await request(owner,'GET','/identity/'+sid+'/journey')).total,0);
  await request(owner,'DELETE','/identity',{identityIds:[sid]});
  const score = {note:'Read a book',label:'positive'};
  const {entry} = await request(owner,'POST','/scorecard',score,201);
  await request(owner,'PATCH','/scorecard/bad',score,400);
  await request(owner,'PATCH','/scorecard/'+entry._id,{...score,label:'neutral'});
  await request(owner,'DELETE','/scorecard/'+entry._id);
  const ai = '/ai-suggestions/'+identityId;
  await request(owner,'POST',ai+'/generate',{},503);
  offline = false;
  await request(owner,'POST',ai+'/generate',{},201);
  assert.equal('rollingConsistencyPercent' in submittedHabits[0],false);
  await request(owner,'POST',ai+'/generate',{},429);
  await request(owner,'GET',ai);
  const link = await request(owner,'POST','/buddy/'+identityId+'/generate-link');
  await request(buddy,'POST','/buddy/claim/'+link.token);
  const plan={commitment:'Read together',checkDay:'Sat'};
  const shared='/buddy/'+identityId;
  await request(buddy,'PUT',shared+'/plan',plan,404);
  await request(owner,'PUT',shared+'/plan',plan);
  await request(buddy,'POST',shared+'/accept',{...plan,checkDay:'Tue'},409);
  await request(buddy,'POST',shared+'/accept',plan);
  await request(owner,'PUT',shared+'/request');
  assert.ok((await request(buddy,'GET',shared)).accepted);
  assert.ok((await request(buddy,'GET','/buddy')).pairings[0].requestedAt);
  await request(buddy,'DELETE',shared+'/plan');
  await request(owner,'PATCH','/habits/'+habitId,{name:'Read',privateHabit:true,cue:'lunch'});
  assert.deepEqual((await request(buddy,'GET',shared)).habits,[]);
  await request(owner,'PATCH','/habits/'+habitId,{name:'Read',privateHabit:false});
  const view=(await request(buddy,'GET',shared)).habits;
  assert.equal(view.length,1);
  assert.ok(!('cue' in view[0]));
  await request(owner,'POST','/scorecard',{label:'neutral'},400);
  const reflection={mood:'Good',helped:'After tea',blocked:'Meeting',label:'neutral'};
  const saved=(await request(owner,'POST','/scorecard',reflection,201)).entry;
  assert.equal(saved.helped,reflection.helped);
  await request(buddy,'PATCH','/scorecard/'+saved._id,reflection,404);
  await request(owner,'DELETE','/scorecard/'+saved._id);
  await request(buddy,'POST','/buddy/message/'+identityId,{message:'Great work'},201);
  assert.ok(!(await request(buddy,'GET',shared)).requestedAt);
  const revocations = await Promise.all([owner,buddy].map(who =>
    request(who,'DELETE','/buddy/'+identityId,undefined,[200,404,409])));
  assert.equal(revocations.filter(r=>r.statusCode===200).length,1);
  assert.equal(await db.models.Notification.countDocuments(),1);
  await request(buddy,'POST','/buddy/message/'+identityId,{message:'After revoke'},404);
  await request(buddy,'GET','/buddy/'+identityId,undefined,404);
  const {userId} = await db.models.Habit.findById(habitId);
  await db.models.Habit.insertMany(Array.from({length:102},(_,i)=>({
    userId,identityId,name:'Practice '+i,totalVotes:0
  })));
  const list = '/identity/'+identityId+'/habits?stats=true';
  const first = await request(owner,'GET',list);
  assert.equal(first.data.length,100);
  const last = await request(owner,'GET',list+'&after='+first.cursor);
  assert.equal(last.cursor,null);
  assert.equal(new Set([...first.data,...last.data].map(h=>h._id)).size,103);
  await request(owner,'POST','/votes',vote,201);
  await request(owner,'DELETE','/identity',{identityIds:[identityId]});
  assert.equal(await db.models.HabitLog.countDocuments(),0);
  assert.equal(await db.models.BuddyPairing.countDocuments(),0);
  assert.equal(await db.models.Habit.countDocuments(),0);
  // Hold the provider response until the entire parent has been deleted.
  const lateId = (await request(owner,'POST','/identity',{name:'Pending insights'},201)).data._id;
  await request(owner,'POST','/identity/'+lateId+'/habits',{name:'Study'},201);
  pendingAI = {started:Promise.withResolvers(), resume:Promise.withResolvers()};
  const generating = request(owner,'POST','/ai-suggestions/'+lateId+'/generate',{},[201,404]);
  await Promise.race([pendingAI.started.promise, generating.then(()=>assert.fail('Provider never reached'))]);
  await request(owner,'DELETE','/identity',{identityIds:[lateId]});
  pendingAI.resume.resolve();
  const lateResult = await generating;
  assert.equal(await db.models.AISuggestion.countDocuments({identityId:lateId}),0, 'Deleted identity retained late advice');
  assert.equal(lateResult.statusCode,404);
  pendingAI = null;

  for (let i=0; i<6; i++) {
    const parent = (await request(owner,'POST','/identity',{name:'Race '+i},201)).data._id;
    await Promise.all([
      request(owner,'POST','/identity/'+parent+'/habits',{name:'Read'},[201,404]),
      request(owner,'POST','/buddy/'+parent+'/generate-link',{},[200,404]),
      request(owner,'DELETE','/identity',{identityIds:[parent]})
    ]);
    assert.equal(await db.models.Habit.countDocuments({identityId:parent}),0);
    assert.equal(await db.models.BuddyPairing.countDocuments({identityId:parent}),0);
  }
  const renameId = (await request(owner,'POST','/identity',{name:'Rename test'},201)).data._id;
  await request(owner,'PATCH','/identity/'+renameId,{color:'unknown'},400);
  const siblings = await Promise.all(['Walk','Jog'].map(name =>
    request(owner,'POST','/identity/'+renameId+'/habits',{name},201)));
  const renamed = await Promise.all(siblings.map(({data}) =>
    request(owner,'PATCH','/habits/'+data._id,{name:'Run'},[200,409])));
  assert.deepEqual(renamed.map(r=>r.statusCode).sort(),[200,409]);
  await request(owner,'DELETE','/identity',{identityIds:[renameId]});
  const rotations = await Promise.all(Array.from({length:4}, () =>
    request(null,'POST','/auth/refresh',{},[200,401],{cookie:owner.cookie})));
  assert.equal(rotations.filter(r=>r.statusCode===200).length,1);
  const refreshed = rotations.find(r=>r.statusCode===200);
  await request(null,'POST','/auth/refresh',{},401,{cookie:owner.cookie});
  const email = 'reader@example.com';
  await request(null,'POST','/auth/forgot-password',{email});
  const reset = {token:await nextToken(),password:'Different123'};
  // A queue failure must roll back the new reset digest.
  process.env.BREVO_API_KEY = '';
  await request(null,'POST','/auth/forgot-password',{email},503);
  process.env.BREVO_API_KEY = 'test';
  assert.equal(await db.models.MailJob.countDocuments(),0);
  const resets = await Promise.all([1,2].map(()=>
    request(null,'POST','/auth/reset-password',reset,[200,400])));
  assert.deepEqual(resets.map(r=>r.statusCode).sort(),[200,400]);
  await request(null,'POST','/auth/reset-password',reset,400);
  await request(refreshed,'GET','/identity',undefined,401);
  const signedIn = await request(null,'POST','/auth/login',{email,password:reset.password});
  await request(signedIn,'POST','/auth/logout',{},200,{cookie:signedIn.cookie});
  await request(signedIn,'GET','/identity',undefined,401);
  if (process.env.TALLY_BROWSER_TEST === '1') {
    const {default: testSessions} = await import('../../tests/session.cjs');
    await t.test('Chrome password reset, concurrent tabs and logout everywhere', () =>
      testSessions(origin, nextToken));
  }
});
