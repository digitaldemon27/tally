import assert from 'node:assert/strict';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {issueSession} from '../services/authSession.js';

const percentile = (values, p) => {
  const sorted = [...values].sort((a,b)=>a-b);
  return Math.round(sorted[Math.ceil(sorted.length*p)-1]);
};

export async function runLoad(db,base) {
  assert.match(db.name,/^tally_test_/);
  const {User,Identity,Habit,HabitLog} = db.models;
  const users = [], days = 90;
  const midnight = new Date();
  midnight.setUTCHours(0,0,0,0);
  const past = n => new Date(midnight.getTime()-86400000*n);
  for (let i=0;i<48;i++) {
    const user = await User.create({username:'reader'+i,email:'reader'+i+'@example.com',
      hashed_password:'fixture',is_email_verified:true,createdAt:past(days)});
    const userId = user._id;
    const identity = await Identity.create({name:'Reader',userId});
    const identityId = identity._id;
    const habits = await Habit.insertMany(Array.from({length:20},(_,j)=>({
      identityId,userId,name:'Activity '+j,createdAt:past(days),totalVotes:days
    })));
    await HabitLog.collection.insertMany(habits.flatMap(h=>Array.from({length:days},(_,day)=>({
      identityId,userId,habitId:h._id,date:past(day+1)
    }))));
    const access = await issueSession({cookie(){}},user);
    users.push({identityId,habitId:habits[0]._id,access});
  }
  console.log('Seeded',users.length,'users,',await Habit.countDocuments(),'habits,',await HabitLog.countDocuments(),'votes');
  const errors = [];
  async function perform(user, action) {
    const {identityId,habitId,access} = user;
    const [path,method='GET',body] = {
      today:['votes/days'],journey:['identity/'+identityId+'/journey'],
      dashboard:['identity?stats=true'],list:['identity/'+identityId+'/habits?stats=true'],
      history:['habits/'+habitId+'/history'],scorecard:['scorecard/today'],
      vote:['votes','POST',{identityId,habitId}],undo:['votes/today?habitId='+habitId,'DELETE'],
      summary:['votes/summary?habitId='+habitId]
    }[action];
    const res = await fetch(base+'/api/'+path,{method,headers:{
      'Content-Type':'application/json',Authorization:'Bearer '+access,'X-Timezone':'UTC'
    },body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    const data = await res.json();
    assert.equal(res.status,method==='POST'?201:200);
    if(action==='today') {
      assert.equal(data.data.length,20);
      assert.equal(data.dates.length,14);
      assert.ok(data.data.find(h=>h._id===String(habitId)).votes.includes(data.dates[0]));
    }
    if(action==='journey') assert.equal(data.total,days*20+1);
    if(action==='dashboard') assert.equal(data.data[0].stats.votes,days*20+1);
    if(action==='list') assert.equal(data.data.length,20);
    if(action==='summary') assert.equal(data.totalVotes,days+1);
    if(action==='history') assert.equal(data.data.totalVotes,days+1);
    if(action==='scorecard') assert.equal(data.entries.length,0);
  }
  // Each worker owns a different account. Every cycle restores starting state.
  const sequence = ['vote','dashboard','summary','list','history','scorecard','today','journey','undo','scorecard'];
  const lag = monitorEventLoopDelay({resolution:10});
  for (const [workers,cycles] of [[2,2],[1,10],[8,6],[24,5],[48,process.env.TALLY_SOAK === '1' ? 50 : 5],[8,6]]) {
    const timings=[], grouped={};
    const start=performance.now();
    lag.reset();lag.enable();
    await Promise.all(users.slice(0,workers).map(async(user,i)=>{
      for(let n=0;n<cycles;n++){
        for(const action of sequence){
          const then=performance.now();
          try { await perform(user,action); }
          catch(err){ errors.push([i,action,err.name,err.message.slice(0,110)]); return; }
          const ms=performance.now()-then;
          timings.push(ms);
          (grouped[action]??=[]).push(ms);
        }
      }
    }));
    lag.disable();
    const elapsed=performance.now()-start;
    console.log(JSON.stringify({workers,requests:timings.length,rps:Math.round(1000*timings.length/elapsed),
      p50:percentile(timings,.5),p95:percentile(timings,.95),p99:percentile(timings,.99),
      max:Math.round(Math.max(...timings)),loopP99:Math.round(lag.percentile(99)/1e6),
      routeP95:Object.fromEntries(Object.entries(grouped).map(([key,t])=>[key,percentile(t,.95)])),errors:errors.length}));
    assert.deepEqual(errors.slice(0,3),[]);
    assert.equal(timings.length,workers*cycles*sequence.length);
    assert.equal(await Habit.countDocuments({totalVotes:{$ne:days}}),0);
    assert.equal(await HabitLog.countDocuments(),users.length*days*20);
    assert.equal(await HabitLog.countDocuments({date:midnight}),0);
  }
}
