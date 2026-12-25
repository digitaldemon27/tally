// Open the printed address in Safari. Serve only local client files and synthetic responses.
const express = require('../server/node_modules/express');
const {join} = require('node:path');
const {readFileSync,readdirSync} = require('node:fs');
const {fixtures,id} = require('./fixtures.cjs');
const root = join(__dirname,'../client');
const files = readdirSync(root).filter(f=>f.endsWith('.html'));
const app = express();
async function check(files,id) {
  const out = document.querySelector('pre');
  const frame = document.querySelector('iframe');
  const failures = [];
  let count=0,menus=0,dialogs=0;
  for(const width of [390,1440,320,768]) for(const file of files) {
    frame.width=width;
    const label=width+' '+file;
    out.textContent='Testing '+label+' ('+count+' done)';
    const loaded=new Promise(resolve=>frame.onload=resolve);
    frame.src='/'+file+'?identityId='+id+'&id='+id+'&width='+width+
      (file==='set-password.html'?'&token='+'a'.repeat(64):'');
    await loaded;
    await new Promise(resolve=>setTimeout(resolve,200));
    const w=frame.contentWindow,d=w.document;
    function expect(ok,msg){if(!ok) failures.push(label+' '+msg)}
    try {
      expect(w.innerWidth===width && d.documentElement.scrollWidth<=width,'overflow or wrong width');
      expect(w.location.pathname==='/'+file,'redirect');
      const ready={'today.html':'.day-row','dashboard.html':'.identity-card','identity.html':'.habit-row',
        'scorecard.html':'.entry-row','buddy-view.html':'.habit-row'}[file];
      if(ready) expect(d.querySelector(ready),'missing '+ready);
      for(const el of d.querySelectorAll('h1,h2,a,p,button,input,li,form')){
        const r=el.getBoundingClientRect();
        if(r.width && w.getComputedStyle(el).visibility==='visible' && !el.matches('.skip-link'))
          expect(r.left>=-2 && r.right<=width+2,'clipped '+(el.id||el.className||el.tagName));
      }
      if(file==='today.html'){
        const date=d.querySelector('#vote-date');
        date.selectedIndex=1;
        date.dispatchEvent(new w.Event('change'));
        const vote=()=>d.querySelector('.day-row button');
        expect(vote().textContent.includes('Undo'),'missing past vote');
        vote().click();
        await new Promise(resolve=>setTimeout(resolve,30));
        expect(vote().textContent.includes('Vote'),'undo failed');
        vote().click();
        await new Promise(resolve=>setTimeout(resolve,30));
        expect(vote().textContent.includes('Undo'),'vote failed');
        d.querySelector('#starter summary').click();
        d.querySelector('[data-role=Reader]').click();
        expect(d.querySelector('#first-cue').value==='breakfast','template cue');
        expect(d.documentElement.scrollWidth<=width,'starter overflow');
      }
      const escape=()=>d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      const menu=d.querySelector('.nav-toggle');
      if(width<600 && menu?.offsetWidth){
        menu.click();
        expect(menu.getAttribute('aria-expanded')==='true','menu open');
        escape();
        expect(menu.getAttribute('aria-expanded')==='false','menu close');
        menus++;
      }
      const name={'dashboard.html':'identity','identity.html':'habit','scorecard.html':'entry'}[file];
      if(name){
        const trigger=d.querySelector('#open-'+name+'-modal-btn');
        trigger.click();
        const modal=d.querySelector('#'+name+'-modal-overlay');
        expect(modal.getAttribute('aria-hidden')==='false','dialog open');
        escape();
        expect(modal.getAttribute('aria-hidden')==='true' && d.activeElement===trigger,'dialog close/focus');
        dialogs++;
      }
      expect(w.errors.length===0,w.errors.join(','));
    }catch(e){failures.push(label+' '+e.message)}
    count++;
  }
  out.textContent=[navigator.userAgent,count+' pages, '+menus+' menus, '+dialogs+' dialogs, '+failures.length+' failures',...failures].join('\n');
}
app.get('/checks',(_,res)=>res.send(`<!doctype html><title>Tally Safari checks</title>
<pre style="white-space:pre-wrap"></pre><iframe height="844"></iframe>
<script>(${check})(${JSON.stringify(files)},'${id}')</script>`));
for(const file of files) app.get('/'+file,(req,res)=>{
  const data=fixtures(['320','768'].includes(req.query.width));
  res.set('Content-Security-Policy',"connect-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'");
  res.send(readFileSync(join(root,file),'utf8').replace(/<head>/i,`<head><script>
    window.errors=[];
    onerror=m=>errors.push(m);
    onunhandledrejection=e=>errors.push(String(e.reason));
    window.fetch=async url=>Response.json((${JSON.stringify(data)})[new URL(url,location.href).pathname.slice(4)]??{success:true});
  </script>`));
});
app.use(express.static(root,{index:false}));
app.listen(56814,'127.0.0.1',()=>console.log('http://127.0.0.1:56814/checks'));
