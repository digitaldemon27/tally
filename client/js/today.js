'use strict';

document.addEventListener('DOMContentLoaded',async () => {
  if (!await requireAuth()) return;
  const el = id => document.getElementById(id);
  const select = el('vote-date'), parent = el('parent'), form = el('start-form');
  const pretty = date => new Date(date+'T12:00:00').toLocaleDateString(undefined,
    {weekday:'short',month:'short',day:'numeric'});
  const node = (tag,text,cls) => {
    const item = document.createElement(tag);
    item.textContent = text;
    if(cls) item.className=cls;
    return item;
  };
  let dates, habits, identities;
  const pending = new Set();
  const localDate = () => {
    const now=new Date();
    return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  };
  const openedOn=localDate();
  function checkDay(){
    if(dates && openedOn!==localDate() && !pending.size && !el('starter').open) location.reload();
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) checkDay();});
  setInterval(checkDay,60000);
  async function load(){
    const [result,days] = await Promise.all([apiRequest('/identity'),apiRequest('/votes/days')]);
    identities = result.data;
    ({dates,data:habits}=days);
    select.replaceChildren(...dates.slice(0,8).map((d,i)=>new Option(i?pretty(d):'Today',d)));
    parent.replaceChildren(new Option('New identity',''),...identities.map(i=>new Option(i.name,i._id)));
    el('choose-parent').hidden=!identities.length;
    el('starter').hidden=false;
    el('starter').open=!habits.some(h=>!h.isArchived);
    el('date-picker').hidden=!habits.length;
    render();
  }
  function review(){
    const week = el('week'), recent = dates.slice(0,7);
    const counts = dates.map(date=>habits.filter(h=>h.votes.includes(date)).length);
    const sum = values=>values.reduce((s,n)=>s+n,0);
    const total = sum(counts.slice(0,7)), previous = sum(counts.slice(7));
    el('review').hidden=!habits.length;
    week.replaceChildren(node('p',pretty(recent[6])+' – '+pretty(recent[0])),
      node('strong',total+(total===1?' vote':' votes')+' across '+counts.slice(0,7).filter(Boolean).length+(counts.slice(0,7).filter(Boolean).length===1?' day':' days')),
      node('p','Previous seven days · '+previous+' votes'));
    const bars = node('div','','week-bars');
    const high = Math.max(1,...counts.slice(0,7));
    for(let i=6;i>=0;i--){
      const cell=node('div','');
      const bar=node('div','','day-bar');
      bar.style.height=3+counts[i]*55/high+'px';
      cell.append(node('span',counts[i]),bar,node('span',pretty(dates[i]).split(',')[0].slice(0,3)));
      bars.append(cell);
    }
    week.append(bars);
    for(const identity of identities){
      const votes = sum(habits.filter(h=>h.identityId===identity._id).map(h=>h.votes.filter(d=>recent.includes(d)).length));
      if(votes) week.append(node('p',identity.name+' · '+votes+(votes===1?' vote':' votes')));
    }
    for(const habit of habits){
      if(habit.isArchived || !habit.cue || !habit.cueDate || habit.cueDate>dates[6] || habit.cueDate<=dates[13] || habit.started>dates[13])continue;
      const count=days=>habit.votes.filter(d=>days.includes(d)).length;
      const before=dates.filter(d=>d<habit.cueDate);
      const after=dates.filter(d=>d>=habit.cueDate).slice(-before.length);
      week.append(node('p',habit.name+' · You logged '+count(after)+' votes in the first '+after.length+' days of the new cue, compared with '+count(before)+' in the same number of days before. Did “After '+habit.cue+'” help?','t-note'));
    }
    week.append(node('p',total?'What made it easier to show up this week?':'What could you pair with an existing routine?','week-question'));
  }
  function render(){
    const date = select.value;
    const visible=habits.filter(h=>!h.isArchived && h.started<=date);
    const done=visible.filter(h=>h.votes.includes(date)).length;
    const list=el('day-list');
    list.replaceChildren();
    el('day-label').textContent=pretty(date);
    el('day-title').textContent=date===dates[0]?'Today':'Edit past votes';
    el('day-state').textContent=visible.length ? done+' of '+visible.length+' habits recorded' :
      date===dates[0]?'Choose a starting point or write your own habit.':'No current habits started by this date.';
    if(visible.length){
      const progress=node('progress','');
      progress.max=visible.length;
      progress.value=done;
      progress.setAttribute('aria-label','Habits recorded');
      list.append(progress);
    }
    for(const identity of identities){
      const rows=visible.filter(h=>h.identityId===identity._id);
      if(!rows.length) continue;
      const section=node('section','','t-panel');
      const link=node('a',identity.name+' ↗');
      link.href='identity.html?id='+identity._id;
      const title=node('h2','');
      title.append(link);
      section.append(title);
      for(const habit of rows){
        const row=node('div','','day-row');
        const copy=node('div','');
        if(habit.cue) copy.append(node('small','After '+habit.cue));
        copy.append(node('p',habit.name));
        const voted=habit.votes.includes(date);
        const button=node('button',voted?'✓ Undo':'+ Vote','btn '+(voted?'btn-secondary':'btn-primary'));
        button.dataset.habit=habit._id;
        button.disabled=pending.has(habit._id);
        button.setAttribute('aria-label',(voted?'Undo vote for ':'Vote for ')+habit.name+' on '+pretty(date));
        button.onclick=async()=>{
          if(button.disabled) return;
          if(date===dates[0] && localDate()!==openedOn){location.reload();return;}
          pending.add(habit._id);
          button.disabled=true;
          select.disabled=true;
          el('day-error').textContent='';
          try{
            const habitId=habit._id;
            await (voted ? apiRequest('/votes/day?habitId='+habitId+'&date='+date,{method:'DELETE'}) :
              apiRequest('/votes',{method:'POST',body:JSON.stringify({identityId:identity._id,habitId,date})}));
            if(voted) habit.votes=habit.votes.filter(d=>d!==date);
            else habit.votes.push(date);
            pending.delete(habitId);
            render();
            list.querySelector('[data-habit="'+habitId+'"]')?.focus({preventScroll:true});
          }catch(err){
            el('day-error').textContent=err.message+' Refresh to check the latest votes.';
          }finally{
            pending.delete(habit._id);
            const current=list.querySelector('[data-habit="'+habit._id+'"]');
            if(current)current.disabled=false;
            select.disabled=pending.size>0;
          }
        };
        row.append(copy,button);
        section.append(row);
      }
      list.append(section);
    }
    review();
  }
  select.onchange=render;
  parent.onchange=()=>{el('new-parent').hidden=!!parent.value;};
  el('templates').onclick=e=>{
    const preset=e.target.closest('[data-role]');
    if(!preset) return;
    const {role,habit,cue}=preset.dataset;
    el('first-habit').value=habit;
    el('first-cue').value=cue;
    el('first-role').value=role;
    parent.value=identities.find(i=>i.name===role)?._id||'';
    parent.onchange();
    el('first-habit').focus();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('[type=submit]');
    if(submit.disabled)return;
    if(pending.size){el('start-error').textContent='Finish saving votes first.';return;}
    submit.disabled=true;
    el('start-error').textContent='';
    el('day-list').inert=true;
    const habit={name:el('first-habit').value.trim(),cue:el('first-cue').value.trim(),privateHabit:el('first-private').checked};
    const name=el('first-role').value.trim()||'My routines';
    const id=parent.value||identities.find(i=>i.name===name)?._id;
    try{
      await apiRequest(id?'/identity/'+id+'/habits':'/identity/start',{method:'POST',body:JSON.stringify(id?habit:{name,habit})});
      form.reset();
      parent.onchange();
      el('starter').open=false;
      await load().catch(()=>{el('day-error').textContent='Habit saved. Refresh to see your updates.';});
    }catch(err){el('start-error').textContent=err.message;}
    finally{submit.disabled=false;el("day-list").inert=false;}
  };
  try{await load();}catch(err){el('day-state').textContent='';el('day-error').textContent=err.message+' Refresh to try again.';}
});
