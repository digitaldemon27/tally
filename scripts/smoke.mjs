import assert from 'node:assert/strict';
const url = new URL(process.argv[2]);
if (!['localhost','127.0.0.1'].includes(url.hostname) && url.protocol!=='https:') throw Error('Use the HTTPS staging URL');
async function check(path,status){
  const res=await fetch(new URL(path,url.origin),{redirect:'manual',signal:AbortSignal.timeout(90000)});
  assert.equal(res.status,status,path+' returned '+res.status);
  return res;
}
assert.equal((await (await check('/health',200)).json()).status,'UP');
for(const name of ['','today','identity','scorecard','dashboard','login','set-password','verify-email','forgot-password','buddy-claim','buddy-view']){
  const response=await check(name?'/'+name+'.html':'/',200);
  assert.match(response.headers.get('content-type'),/text\/html/);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
  assert.match(await response.text(),/Tally/);
}
for (const path of ['/js/api-client.js','/js/today.js','/css/components.css']) await check(path,200);
for (const path of ['/api/votes/days','/api/identity','/api/scorecard/today']) {
  const res=await check(path,401);
  assert.match(res.headers.get('cache-control'),/no-store/);
}
for (const path of ['/.env','/server/.env','/package.json','/server/server.js','/api/unknown']) await check(path,404);
console.log('23 deployment checks passed for '+url.origin);
