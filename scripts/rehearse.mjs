// Run with a disposable local MongoDB database and a separate Redis process.
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer} from 'node:net';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../server/package.json',import.meta.url));
const {MongoClient}=require('mongoose').mongo;
const freePort=async()=>{
  const listener=createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port=listener.address().port;
  listener.close();
  await once(listener,'close');
  return port;
};
const name='tally_test_'+randomUUID();
const mongoUrl='mongodb://127.0.0.1:27017/'+name+'?replicaSet=rs0';
const mongo=new MongoClient(mongoUrl,{serverSelectionTimeoutMS:5000});
const port=await freePort(), cache=await freePort();
const url='http://127.0.0.1:'+port;
const redis=spawn('redis-server',['--bind','127.0.0.1','--port',String(cache),'--save','','--appendonly','no'],{stdio:'ignore'});
let app;
try {
  await mongo.connect();
  await wait(500);
  assert.equal(redis.exitCode,null);
  app=spawn(process.execPath,['server/server.js'],{stdio:'inherit',env:{
    NODE_ENV:'production',RENDER:'true',RENDER_EXTERNAL_URL:'https://example.invalid',PORT:String(port),
    MONGODB_URL:mongoUrl,REDIS_URL:'redis://127.0.0.1:'+cache,JWT_ACCESS_SECRET:randomUUID(),
    JWT_REFRESH_SECRET:randomUUID(),BREVO_API_KEY:'test',BREVO_SENDER_EMAIL:'test@example.invalid',GEMINI_API_KEY:'test'
  }});
  for(let i=0;i<60;i++){
    assert.equal(app.exitCode,null,'Production startup failed');
    if(await fetch(url+'/health').then(r=>r.ok,()=>false)) break;
    await wait(250);
  }
  const smoke=spawn(process.execPath,['scripts/smoke.mjs',url],{stdio:'inherit'});
  assert.equal((await once(smoke,'close'))[0],0);
  for(const [origin,status] of [['https://example.invalid',200],['http://localhost:5173',403]]){
    const res=await fetch(url+'/health',{headers:{origin}});
    assert.equal(res.status,status);
  }
  console.log('Production origin checks passed');
}finally{
  for(const child of [app,redis])if(child && child.exitCode===null && !child.signalCode){
    const stopped=once(child,'close');
    child.kill();
    await stopped;
  }
  if(mongo.db().databaseName===name) await mongo.db().dropDatabase();
  await mongo.close();
}
