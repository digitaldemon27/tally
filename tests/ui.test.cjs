const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM,VirtualConsole} = require('jsdom');
const source = file => readFileSync(join(__dirname, '../client', file), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const id = '1'.repeat(24), habitId = '2'.repeat(24);
const identity = {_id:id, name:'Reader', stats:{votes:0,habits:1,consistency:0}};
const habit = {_id:habitId, name:'Read daily',identityId:id};
const summary = {totalVotes:0,votedToday:false,rollingConsistency:0,weeklyConsistency:0};

async function open(t, page, route = () => undefined, query = '') {
  const errors = [], calls = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if(!e.message.includes('navigation')) errors.push(String(e)); });
  const dom = new JSDOM(source(page+'.html'), {
    url:'http://localhost:5173/'+page+'.html?'+query,runScripts:'outside-only',virtualConsole:vc
  });
  const w=dom.window;
  const run=code=>new (require('node:vm').Script)(code).runInContext(dom.getInternalVMContext());
  const d = w.document;
  Object.assign(w, {CSS:{supports:()=>true,escape:s=>s},AbortSignal,matchMedia:()=>({matches:false}),
    alert:msg=>errors.push(msg),scrollTo(){}, requestAnimationFrame:fn=>w.setTimeout(fn,0),
    fetch:async (url, opts) => {
      const path = new URL(url).pathname.slice(4);
      calls.push(path);
      let data = await route(path,opts,url);
      if(data instanceof Response) return data;
      data ??= ({
        '/auth/refresh':{accessToken:'session'},'/identity':{data:[identity]},
        ['/identity/'+id]:{data:identity},['/identity/'+id+'/habits']:{data:[habit],stats:{[habitId]:summary}},
        '/buddy':{pairings:[]}, ['/buddy/'+id]:{habits:[]},
        ['/buddy/history/'+id]:{history:[]},['/buddy/messages/'+id]:{messages:[]},
        ['/ai-suggestions/'+id]:{suggestions:[]},'/scorecard/today':{entries:[]},
        '/auth/verify-token':{success:true}
      })[path] || {success:true};
      return Response.json(data);
    }});
  w.HTMLElement.prototype.scrollIntoView = () => {};
  t.after(()=>{w.close();assert.deepEqual(errors,[]);});
  for (const script of d.scripts) {
    if (script.getAttribute('src')?.startsWith('js/')) run(source(script.getAttribute('src')));
    else if (!script.src && !script.type) run(script.textContent);
  }
  await settle();
  const get = sel => {const el = d.querySelector(sel);assert.ok(el, page+' missing '+sel);return el};
  return {w,d,get,calls,async click(sel){get(sel).click();await settle();},type(sel,value){
    const el=get(sel);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));
  },async submit(sel){get(sel).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle();}};
}

for(const name of ['index','login','forgot-password','verify-email','set-password','dashboard','identity','scorecard','buddy-claim','buddy-view']) {
  test(name+' initializes without duplicate requests', async t=>{
    const p=await open(t,name,undefined,'id='+id+'&identityId='+id+'&token='+'a'.repeat(64));
    assert.equal(new Set(p.calls).size,p.calls.length,p.calls.join(','));
    if(name==='identity') assert.equal(p.get('.habit-row__name').textContent,habit.name);
    if(name==='dashboard') assert.match(p.get('.identity-card__name').textContent,/Reader/);
    if(p.d.querySelector('#nav-logout-btn')){
      await p.click('#nav-logout-btn');
      assert.equal(p.calls.filter(s=>s==='/auth/logout').length,1);
    }
  });
}

test('renaming a habit keeps its ID and the new name across reload', async t=>{
  let saved={...habit};
  const handler=(path,opts)=>{
    if(path==='/habits/'+habitId && opts.method==='PATCH') {
      saved.name=JSON.parse(opts.body).name;return {habit:saved};
    }
    if(path==='/identity/'+id+'/habits') return {data:[saved],stats:{[habitId]:summary}};
  };
  const p=await open(t,'identity',handler,'id='+id);
  await p.click('.habit-row [data-action="edit"]');
  p.type('#input-habit-name','Read chapter');
  await p.submit('#habit-form');
  assert.equal(p.get('.habit-row__name').textContent,'Read chapter');
  assert.equal(p.get('.habit-row').dataset.habitId,habitId);
  const next=await open(t,'identity',handler,'id='+id);
  assert.equal(next.get('.habit-row__name').textContent,saved.name);
});

test('cast, reload, undo and reload match the saved vote', async t=>{
  let vote=false;
  const handler=(path,opts)=>{
    if(path==='/votes' && opts.method==='POST') vote=true;
    if(path==='/votes/today' && opts.method==='DELETE') vote=false;
    const state={...summary,totalVotes:Number(vote),votedToday:vote};
    if(path==='/votes/summary') return state;
    if(path==='/identity/'+id+'/habits') return {data:[habit],stats:{[habitId]:state}};
  };
  const load=()=>open(t,'identity',handler,'id='+id);
  const p=await load();
  await p.click('.vote-btn');
  assert.equal(p.get('.habit-stat__value').textContent,'1');
  const restored=await load();
  assert.equal(restored.get('.vote-btn__label').textContent,'Voted');
  await restored.click('.vote-btn');
  assert.equal(restored.get('.habit-stat__value').textContent,'0');
  assert.equal((await load()).get('.vote-btn__label').textContent,'Cast vote');
});

test('saved AI insight shows structured advice as text',async t=>{
  const p=await open(t,'identity',path=>path.startsWith('/ai-suggestions/')?{suggestions:[{
    identityDeepening:{title:'Read',message:'Take a break',suggestedHabit:{name:'Read 2 pages',rationale:'Start small'}},
    habitSuggestions:[{habitName:habit.name,title:'Plan',message:'Read <after> lunch'}]
  }]}:undefined,'id='+id);
  const content=p.get('#ai-insights-content').textContent;
  assert.match(content,/Start small/);
  assert.match(content,/Read <after> lunch/);
  assert.doesNotMatch(content,/object Object/);
});

test('a slow calendar response cannot replace a more recent selection', async t=>{
  let release;
  const p=await open(t,'scorecard',path=>path==='/scorecard/2024-01-01'
    ? new Promise(resolve=>{release=resolve;}) : undefined);
  const pending=p.w.fetchEntriesForDate('2024-01-01');
  await p.w.fetchTodayEntries();
  release({entries:[]});
  await pending;
  assert.match(p.get('#main-heading').textContent,/Today/);
  assert.equal(p.get('#open-entry-modal-btn').disabled,false);
});

test('scorecard create, edit, delete and reload',async t=>{
  let entries=[];
  const handler=(path,opts)=>{
    if(!path.startsWith('/scorecard')) return;
    if(!opts.body) return {entries};
    const data=JSON.parse(opts.body);
    if(opts.method==='DELETE'){
      entries=entries.filter(e=>!data.entryIds.includes(e._id));
      return {success:true};
    }
    entries=[{_id:id,...data}];
    return {entry:entries[0]};
  };
  const p=await open(t,'scorecard',handler);
  await p.click('#open-entry-modal-btn');
  p.type('#input-entry-note','One page');
  await p.submit('#entry-form');
  assert.equal(p.get('.entry-note').textContent,'One page');
  await p.click('.entry-row [data-action=edit]');
  p.type('#input-entry-note','Two pages');
  await p.submit('#entry-form');
  const q=await open(t,'scorecard',handler);
  assert.equal(q.get('.entry-note').textContent,'Two pages');
  await q.click('.entry-row [data-action=delete]');
  await q.click('#scorecard-delete-selected-btn');
  await q.click('#confirm-delete-confirm-btn');
  assert.equal((await open(t,'scorecard',handler)).d.querySelector('.entry-row'),null);
});

test('dashboard creation and editing retain saved identity after reload',async t=>{
  let data=[];
  const handler=(path,opts)=>{
    if(path==='/identity' && !opts.body)return {data};
    if(path.startsWith('/identity') && opts.body) {
      data=[{_id:id,...JSON.parse(opts.body)}];
      return opts.method==='POST'?{data:data[0]}:{identity:data[0]};
    }
  };
  const p=await open(t,'dashboard',handler);
  await p.click('#open-identity-modal-btn');
  p.type('#input-identity-name','Runner');
  await p.submit('#identity-form');
  assert.match(p.get('.identity-card__name').textContent,/Runner/);
  await p.click('.identity-card [data-action=edit]');
  p.type('#input-identity-name','Marathon runner');
  await p.submit('#identity-form');
  const q=await open(t,'dashboard',handler);
  assert.match(q.get('.identity-card__name').textContent,/Marathon runner/);
  await q.click('.nav-toggle');
  assert.equal(q.get('.nav-toggle').getAttribute('aria-expanded'),'true');
  q.d.dispatchEvent(new q.w.KeyboardEvent('keydown',{key:'Escape'}));
  assert.equal(q.get('.nav-toggle').getAttribute('aria-expanded'),'false');
});

test('signup and password setup submit once per action',async t=>{
  const p=await open(t,'index');
  p.type('#input-username','reader1');
  p.type('#input-email','reader@example.org');
  await p.submit('#signup-form');
  assert.equal(p.calls.filter(x=>x==='/auth/register').length,1);
  const s=await open(t,'set-password',undefined,'token='+'a'.repeat(64));
  s.type('#input-password','testPassword1');
  s.type('#input-password-confirm','testPassword1');
  await s.submit('#set-password-form');
  assert.equal(s.calls.filter(x=>x==='/auth/set-password').length,1);
});

test('archiving hides a habit on reload and archived habits cannot be voted on',async t=>{
  let archived=false;
  const handler=(path,opts)=>{
    if(path==='/habits/archive') {
      const update=JSON.parse(opts.body);
      assert.deepEqual(update.habitIds,[habitId]);
      archived=update.isArchived;
    }
    if(path==='/identity/'+id+'/habits') return {data:archived?[]:[habit],stats:{}};
  };
  const p=await open(t,'identity',handler,'id='+id);
  await p.click('.habit-row [data-action=select]');
  await p.click('#habit-archive-selected-btn');
  assert.equal(archived,true);
  const q=await open(t,'identity',(path,opts,url)=>{
    if(path==='/identity/'+id+'/habits' && new URL(url).searchParams.has('archived'))
      return {data:[{...habit,isArchived:true}],stats:{}};
    return handler(path,opts);
  },'id='+id);
  assert.equal(q.d.querySelector('.habit-row'),null);
  await q.click('#toggle-show-archived');
  assert.equal(q.get('.vote-btn').disabled,true);
  await q.click('[data-action=archive]');
  assert.equal(archived,false);
});

test('a temporary refresh outage offers a retry without pretending the session expired',async t=>{
  const p=await open(t,'dashboard',path=>path==='/auth/refresh' ? Response.json({}, {status:503}) : undefined);
  assert.match(p.get('main').textContent,/Retry/);
  assert.equal(p.calls.length,1);
});

test('development monitor reports aggregate measurements only',async t=>{
  const {createMonitor}=await import('../scripts/monitor.mjs');
  const {middleware}=createMonitor();
  const res={setHeader(){},writeHead(status){this.status=status;},end(data){this.body=data;}};
  const headers={'x-tally-monitor':'1'};
  const sample=url=>middleware({url,method:'POST',headers},res);
  sample('/__tally/sample/identity.html/api/10');
  sample('/__tally/sample/identity.html/api/5');
  sample('/__tally/sample/identity.html/api/10?token=redacted');
  assert.equal(res.status,404);
  middleware({url:'/__tally/status',method:'GET',headers},res);
  const api=JSON.parse(res.body).pages['identity.html'].api;
  assert.equal(api.count,2);
  assert.equal(api.max,10);
  assert.equal(api.last,5);
});

test('buddy name, habits and a single nudge use the active pairing',async t=>{
  let sent=[];
  const p=await open(t,'buddy-view',(path,opts)=>{
    if(path==='/buddy/'+id) return {identityName:'Reader',habits:[{habitName:'Read daily',totalVotes:3}]};
    if(path==='/buddy/message/'+id) sent.push(JSON.parse(opts.body).message);
  },'identityId='+id);
  assert.equal(p.get('#partner-identity-heading').textContent,'Reader');
  assert.equal(p.get('.habit-row__name').textContent,'Read daily');
  p.type('#input-nudge-text','Nice work');
  await p.submit('#nudge-form');
  assert.deepEqual(sent,['Nice work']);
});

test('buddy invitations remain accessible with a populated dashboard',async t=>{
  const p=await open(t,'dashboard');
  const form=p.get('#buddy-claim-form');
  assert.equal(form.closest('#identity-empty-state'),null);
  p.type('#input-buddy-token','https://example.org/buddy-claim.html?token='+'a'.repeat(64));
  await p.submit('#buddy-claim-form');
  assert.ok(p.calls.includes('/buddy/claim/'+'a'.repeat(64)));
});

test('identity edit dialog closes and clearing a description sends a string',async t=>{
  let change;
  const p=await open(t,'identity',(path,opts)=>{
    if(path==='/identity/'+id && opts.method==='PATCH'){
      change=JSON.parse(opts.body);
      return {identity:{...identity,...change}};
    }
  },'id='+id);
  await p.click('#edit-identity-btn');
  await p.click('#iei-close');
  assert.equal(p.get('#identity-edit-inline-overlay').getAttribute('aria-hidden'),'true');
  await p.click('#edit-identity-btn');
  p.type('#iei-name','Weekend reader');
  p.type('#iei-desc','');
  await p.submit('#iei-form');
  assert.equal(change.description,'');
  assert.equal(p.get('#identity-detail-heading').textContent,change.name);
});

test('forgotten password validates the address before requesting mail',async t=>{
  const p=await open(t,'forgot-password');
  p.type('#input-forgot-email','not an address');
  await p.submit('#forgot-password-form');
  assert.equal(p.calls.length,0);
  p.type('#input-forgot-email','reader@example.org');
  await p.submit('#forgot-password-form');
  assert.deepEqual(p.calls,['/auth/forgot-password']);
});
