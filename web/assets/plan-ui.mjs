import {PLAN_START,PLAN_STEPS,PLAN_TOPICS,PLAN_WEEKS} from './plan-data.mjs';
import {SHOTS,sceneSvg} from './plan-scenes.mjs';
// The semester-break board. Everything the learner changes is a workbench record, so it is saved, synced, backed up
// and restored together with the rest of the academy.
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
export const PLAN_DAYS=33;
export const SETTINGS_KEY='plan-settings';
export const taskKey=id=>'plan-task-'+id;
export const shiftKey=date=>'plan-shift-'+date;
const DAY=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳'],DAY_NAME=['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const MONTH=['בינואר','בפברואר','במרץ','באפריל','במאי','ביוני','ביולי','באוגוסט','בספטמבר','באוקטובר','בנובמבר','בדצמבר'];
export const isoDate=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
export function parseDate(text) {
  const parts=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text||''));if(!parts)return null;
  const date=new Date(+parts[1],parts[2]-1,+parts[3]);
  return isoDate(date)===text?date:null;
}
const addDays=(text,count)=>{const date=parseDate(text);date.setDate(date.getDate()+count);return isoDate(date);};
export const planStart=state=>{const saved=state.workbench?.[SETTINGS_KEY]?.start;return parseDate(saved)?saved:PLAN_START;};
export function weekDates(start,index) {
  return Array.from({length:Math.min(7,PLAN_DAYS-index*7)},(_,i)=>addDays(start,index*7+i));
}
// Days are counted in calendar days, so a clock change cannot move a week.
export function planPosition(start,today) {
  const a=parseDate(start),b=parseDate(today),day=Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
  return {day,week:Math.max(0,Math.min(PLAN_WEEKS.length-1,Math.floor(day/7))),phase:day<0?'before':day>=PLAN_DAYS?'after':'during'};
}
const BASE=PLAN_WEEKS.flatMap((week,index)=>[
  ...week.tasks.map((task,order)=>({...task,home:index,order,core:true})),
  ...Object.entries(week.bank).flatMap(([topic,items],group)=>items.map((item,order)=>typeof item==='number'?{id:week.id+'-l'+item,lesson:item,at:'work',topic,home:index,order:100+group*20+order,core:false}:{...item,topic,home:index,order:100+group*20+order,core:false}))
]);
export function planTasks(state,lessonOf,lessonDone) {
  const work=state.workbench||{};
  const own=Object.values(work).filter(row=>row?.type==='plan-task'&&row.custom).map(row=>({id:row.id,title:String(row.custom.title||''),text:String(row.custom.text||''),minutes:Number(row.custom.minutes)||0,at:row.custom.at==='free'?'free':'work',lesson:null,home:0,order:50,core:true,own:true}));
  return [...BASE,...own].map(task=>{
    const saved=work[taskKey(task.id)]||{},lesson=task.lesson?lessonOf(task.lesson):null;
    const week=Number.isInteger(saved.week)&&PLAN_WEEKS[saved.week]?saved.week:task.home;
    const finished=lesson?lessonDone(task.lesson):false;
    return {...task,title:task.title||lesson?.title||'',minutes:task.minutes||(lesson?Math.max(1,Math.round((lesson.durationSeconds||0)/60)):0),week,moved:week!==task.home&&!task.own,done:typeof saved.done==='boolean'?saved.done:finished,note:String(saved.note||''),removed:Boolean(saved.removed)};
  }).sort((a,b)=>a.week-b.week||a.order-b.order);
}
export function weekProgress(tasks,week) {
  const core=tasks.filter(task=>task.week===week&&task.core&&!task.removed),done=core.filter(task=>task.done).length;
  return {done,total:core.length,left:core.filter(task=>!task.done).reduce((sum,task)=>sum+task.minutes,0),layers:core.length?Math.floor(done/core.length*5):0};
}
// What fits right now. A shift leaves out whatever needs a camera; free time starts with it.
export function nextTasks(tasks,week,mode) {
  const open=tasks.filter(task=>!task.done&&!task.removed&&(mode==='free'||task.at==='work'));
  const camera=list=>mode==='free'?[...list.filter(task=>task.at==='free'),...list.filter(task=>task.at!=='free')]:list;
  return [...camera(open.filter(task=>task.core&&task.week===week)),...camera(open.filter(task=>task.core&&task.week<week)),...camera(open.filter(task=>!task.core&&task.week===week)),...camera(open.filter(task=>!task.core&&task.week<week))];
}
export const planLabel=key=>key===SETTINGS_KEY?'תוכנית חופשה: הגדרות':key.startsWith('plan-shift-')?'תוכנית חופשה: יום עבודה':'תוכנית חופשה: '+(BASE.find(task=>taskKey(task.id)===key)?.title||'משימה');
const length=minutes=>!minutes?'':minutes<60?minutes+' דק׳':minutes%60?Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0')+' שע׳':minutes===60?'שעה':minutes===120?'שעתיים':minutes/60+' שעות';

export function createPlanUI(ctx) {
  const state=()=>ctx.getState(),icon=ctx.icon;
  const view={week:null,mode:null,skip:0,open:null,bank:{},fresh:null};
  let film=null;
  // Only the latest message stays, so a run of finished tasks does not cover the page.
  const say=(...message)=>{document.getElementById('toast-region')?.replaceChildren();ctx.toast(...message);};
  const today=()=>isoDate(ctx.now?ctx.now():new Date());
  const lessonOf=number=>ctx.lesson(number);
  const all=()=>planTasks(state(),lessonOf,number=>ctx.lessonStatus(number)==='completed');
  const position=()=>planPosition(planStart(state()),today());
  const shownWeek=()=>view.week??position().week;
  const working=date=>Boolean(state().workbench?.[shiftKey(date)]);
  const mode=()=>view.mode??(working(today())?'work':'free');
  const find=id=>all().find(task=>task.id===id);
  const button=(action,label,attrs='',kind='')=>`<button type="button" class="button ${kind}" data-action="plan-${action}" ${attrs}>${label}</button>`;
  const href=task=>'#/lesson/'+task.lesson;
  function change(id,values) {
    const work=state().workbench,key=taskKey(id);
    work[key]={...(work[key]||{}),id,type:'plan-task',...values,updatedAt:new Date().toISOString()};
    return ctx.persist();
  }
  const kind=task=>task.own?'משימה שלי':task.step?PLAN_STEPS[task.step]:PLAN_TOPICS[task.topic];
  const range=index=>{const days=weekDates(planStart(state()),index),a=parseDate(days[0]),b=parseDate(days.at(-1));return a.getMonth()===b.getMonth()?`${a.getDate()}–${b.getDate()} ${MONTH[b.getMonth()]}`:`${a.getDate()} ${MONTH[a.getMonth()]} – ${b.getDate()} ${MONTH[b.getMonth()]}`;};

  function details(task) {
    const list=(title,items,tag='ul')=>items?.length?`<h4>${title}</h4><${tag}>${items.map(item=>`<li>${esc(item)}</li>`).join('')}</${tag}>`:'';
    return `<div class="plan-details" id="plan-panel-${esc(task.id)}">
      ${task.text?`<p>${esc(task.text)}</p>`:''}${list('מה עושים',task.steps,'ol')}${list('בדיקה עצמית',task.check)}
      ${task.send?`<p><strong>למשוב מ־Claude:</strong> ${esc(task.send)}</p>`:''}
      ${task.prompt?`<details class="plan-prompt"><summary>ההנחיה לשיחה</summary><pre dir="ltr" lang="en">${esc(task.prompt)}</pre></details>`:''}
      <div class="plan-actions">${task.lesson?`<a class="button" href="${href(task)}">${icon('play')} לשיעור</a>`:''}${task.url?`<a class="button" href="${esc(task.url)}" target="_blank" rel="noopener noreferrer">${icon('external')} לאתר British Council</a>`:''}${task.prompt?button('copy','העתקת ההנחיה',`data-id="${esc(task.id)}"`):''}</div>
      <label class="plan-field" for="plan-note-${esc(task.id)}">הערה<textarea id="plan-note-${esc(task.id)}" data-plan-note="${esc(task.id)}" rows="2" maxlength="20000">${esc(task.note)}</textarea></label>
      <div class="plan-actions quiet"><label for="plan-move-${esc(task.id)}">שבוע <select id="plan-move-${esc(task.id)}" class="select" data-plan-move="${esc(task.id)}">${PLAN_WEEKS.map((week,i)=>`<option value="${i}"${i===task.week?' selected':''}>${i+1}. ${esc(week.title)}</option>`).join('')}</select></label>${button('remove','הסרה',`data-id="${esc(task.id)}"`,'ghost')}</div>
    </div>`;
  }
  function row(task) {
    const open=view.open===task.id;
    return `<li class="plan-row${task.done?' is-done':''}${open?' is-open':''}" id="plan-row-${esc(task.id)}"><div class="plan-line">
      <button type="button" class="plan-check" id="plan-check-${esc(task.id)}" data-action="plan-done" data-id="${esc(task.id)}" role="checkbox" aria-checked="${task.done}" aria-label="בוצע: ${esc(task.title)}">${icon('check')}</button>
      <button type="button" class="plan-open" id="plan-open-${esc(task.id)}" data-action="plan-toggle" data-id="${esc(task.id)}" aria-expanded="${open}"${open?` aria-controls="plan-panel-${esc(task.id)}"`:''}><span class="plan-kind">${esc(kind(task))}</span><span class="plan-name">${esc(task.title)}${task.note?' <small>יש הערה</small>':''}</span><span class="plan-meta">${length(task.minutes)}${task.at==='free'?'<small>עם מצלמה</small>':''}</span>${icon('chevronLeft')}</button></div>${open?details(task):''}</li>`;
  }
  function nowCard(tasks,week,progress) {
    const choices=nextTasks(tasks,week,mode()),task=choices[choices.length?view.skip%choices.length:0];
    const dates=weekDates(planStart(state()),week),onlyWork=week<PLAN_WEEKS.length-1&&dates.filter(working).length>=5&&tasks.find(item=>item.week===week&&item.step==='shoot'&&!item.done&&!item.removed);
    const place=!task?'':!task.core?'בונוס':task.week!==week?'משבוע '+(task.week+1):'';
    return `<section class="plan-now" aria-label="מה עושים עכשיו">
      <div class="segmented plan-mode" role="group" aria-label="איפה אני עכשיו">${[['work','אני בעבודה'],['free','אני פנוי']].map(([key,label])=>`<button type="button" id="plan-mode-${key}" class="segmented-button${mode()===key?' is-active':''}" aria-pressed="${mode()===key}" data-action="plan-mode" data-mode="${key}">${label}</button>`).join('')}</div>
      ${task?`<div class="plan-task"><p class="plan-kind">${esc(kind(task))}${task.minutes?' · '+length(task.minutes):''}${place?' · '+place:''}</p><h2>${esc(task.title)}</h2>${task.text?`<p class="muted">${esc(task.text)}</p>`:''}</div>
      <div class="plan-actions">${task.lesson?`<a class="button primary" href="${href(task)}">${icon('play')} לשיעור</a>`:button('show','להתחיל',`data-id="${esc(task.id)}"`,'primary')}${button('done','בוצע',`data-id="${esc(task.id)}" id="plan-now-done"`)}${choices.length>1?button('skip','משימה אחרת','id="plan-skip"','ghost'):''}</div>`
      :`<div class="plan-task"><h2>${progress.done===progress.total?'הכול הושלם':'נשאר רק הצילום'}</h2><p class="muted">${progress.done===progress.total?'אין עוד משימות פתוחות לשבוע הזה.':'כשיהיה זמן פנוי, המשימה תחכה כאן.'}</p></div>`}
      <div class="plan-days" role="group" aria-label="ימי עבודה השבוע"><span>ימי עבודה</span>${dates.map(date=>{const d=parseDate(date),on=working(date);return `<button type="button" id="plan-day-${date}" data-action="plan-shift" data-date="${date}" aria-pressed="${on}" class="${date===today()?'is-today':''}" aria-label="יום ${DAY_NAME[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]}">${DAY[d.getDay()]}</button>`;}).join('')}</div>
      ${onlyWork?`<p class="plan-tip">שבוע עמוס בעבודה. ${button('later','להעביר את הצילום לשבוע הבא',`data-id="${esc(onlyWork.id)}"`,'ghost')}</p>`:''}
    </section>`;
  }
  function page() {
    const tasks=all(),place=position(),week=shownWeek(),info=PLAN_WEEKS[week],progress=weekProgress(tasks,week),here=tasks.filter(task=>task.week===week&&!task.removed);
    const core=here.filter(task=>task.core),extra=here.filter(task=>!task.core),extraMinutes=extra.reduce((sum,task)=>sum+task.minutes,0);
    const start=parseDate(planStart(state())),fresh=view.fresh===week;view.fresh=null;
    const when=place.phase==='before'?`מתחילים ב־${start.getDate()} ${MONTH[start.getMonth()]}`:place.phase==='after'?'החופשה הסתיימה':week===place.week?'השבוע':'';
    return `<main id="main-content" class="main-panel"><div class="page plan-page">
      <header class="plan-head"><div><p class="muted">שבוע ${week+1} מתוך ${PLAN_WEEKS.length} · ${range(week)}${when?' · '+when:''}</p><h1>${esc(info.title)}</h1><p class="lead">${esc(info.idea)}</p></div><button type="button" class="icon-button" data-action="plan-settings" aria-label="הגדרות התוכנית" title="הגדרות התוכנית">${icon('settings')}</button></header>
      <div class="plan-stage"><figure class="plan-frame">${sceneSvg(week,progress.layers,fresh)}<figcaption>${progress.total&&progress.done===progress.total?esc(SHOTS[week]):`${progress.done} מתוך ${progress.total} הושלמו`}</figcaption></figure>${nowCard(tasks,week,progress)}</div>
      <nav class="plan-strip" aria-label="שבועות התוכנית">${PLAN_WEEKS.map((item,i)=>{const p=weekProgress(tasks,i);return `<button type="button" id="plan-week-${i}" data-action="plan-week" data-week="${i}" ${i===week?'aria-current="true"':''} aria-label="שבוע ${i+1}: ${esc(item.title)}, ${p.done} מתוך ${p.total}">${sceneSvg(i,p.layers)}<span class="plan-ticks">${Array.from({length:p.total},(_,n)=>`<i${n<p.done?' class="on"':''}></i>`).join('')}</span><span class="plan-strip-name"><b>${i+1}</b> <span>${esc(item.title)}</span></span></button>`;}).join('')}</nav>
      <p class="plan-film">${button('film',`${icon('play')} להקרין את הסרט`,'','ghost')}</p>
      <section class="plan-list" aria-labelledby="plan-core-title"><div class="plan-list-head"><h2 id="plan-core-title">מבנה השבוע</h2><span class="muted">${progress.left?'נשארו '+length(progress.left):progress.total?'המינימום הושלם':''}</span></div>
        <ul>${core.map(row).join('')}</ul>${button('add',`הוספת משימה`,'','ghost')}</section>
      <section class="plan-list" aria-labelledby="plan-extra-title"><div class="plan-list-head"><h2 id="plan-extra-title">ללמוד יותר</h2><span class="muted">${extra.length} פריטים · ${length(Math.round(extraMinutes/60)*60)||length(extraMinutes)}</span></div>
        <p class="muted">רשות בלבד. לא נספר במינימום השבועי.</p>
        ${Object.entries(PLAN_TOPICS).map(([topic,label])=>{const list=extra.filter(task=>task.topic===topic);if(!list.length)return '';const open=Boolean(view.bank[week+topic])||list.some(task=>task.id===view.open);return `<div class="plan-topic"><button type="button" id="plan-topic-${topic}" data-action="plan-topic" data-topic="${topic}" aria-expanded="${open}"><span>${label}</span><small>${list.filter(task=>task.done).length}/${list.length} · ${length(list.reduce((sum,task)=>sum+task.minutes,0))}</small>${icon('chevronLeft')}</button>${open?`<ul>${list.map(row).join('')}</ul>`:''}</div>`;}).join('')}</section>
    </div></main>`;
  }
  // One line for the home page.
  function homeCard() {
    const place=position(),tasks=all(),progress=weekProgress(tasks,place.week);
    if(place.phase==='after')return '';
    const start=parseDate(planStart(state()));
    return `<div class="home-resume plan-home"><div><span class="small muted">תוכנית חופשה · ${place.phase==='before'?`מתחילים ב־${start.getDate()} ${MONTH[start.getMonth()]}`:`שבוע ${place.week+1} · ${progress.done} מתוך ${progress.total}`}</span><h2>${esc(PLAN_WEEKS[place.week].title)}</h2></div><a class="button" href="#/plan">לתוכנית</a></div>`;
  }
  function modal(title,body,footer='') {
    ctx.modalRoot.innerHTML=`<div class="modal-backdrop" data-action="close-modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="plan-modal-title"><header class="modal-header"><h2 id="plan-modal-title">${title}</h2><button class="icon-button" type="button" data-action="close-modal" aria-label="סגירה">${icon('close')}</button></header><div class="modal-body">${body}</div>${footer?`<footer class="modal-footer">${footer}</footer>`:''}</section></div>`;
  }
  function settingsModal() {
    const removed=all().filter(task=>task.removed);
    modal('הגדרות התוכנית',`<label class="plan-field" for="plan-start">תאריך התחלה<input class="plan-input" type="date" id="plan-start" data-plan-start value="${planStart(state())}"></label><p class="small muted">חמשת השבועות זזים יחד איתו. הסימונים וההערות נשארים.</p>
      ${removed.length?`<h3>משימות שהוסרו</h3><ul class="plan-removed">${removed.map(task=>`<li><span>${esc(task.title)}</span>${button('restore','החזרה',`data-id="${esc(task.id)}"`,'small-button')}</li>`).join('')}</ul>`:''}`);
  }
  function addModal() {
    modal('משימה חדשה',`<label class="plan-field" for="plan-new-title">מה עושים<input class="plan-input" id="plan-new-title" maxlength="200" autocomplete="off"></label><label class="plan-field" for="plan-new-text">פרטים<textarea id="plan-new-text" rows="3" maxlength="5000"></textarea></label>
      <div class="plan-pair"><label class="plan-field" for="plan-new-minutes">דקות<input class="plan-input" id="plan-new-minutes" type="number" inputmode="numeric" min="0" max="600"></label><label class="plan-field" for="plan-new-at">מתי אפשר<select class="select" id="plan-new-at"><option value="work">גם בעבודה</option><option value="free">רק בזמן פנוי</option></select></label></div>`,
      button('save-new','הוספה','','primary')+'<button type="button" class="button" data-action="close-modal">ביטול</button>');
  }
  function playFilm() {
    clearInterval(film);
    const tasks=all(),layers=PLAN_WEEKS.map((_,i)=>weekProgress(tasks,i).layers);let shot=0;
    ctx.modalRoot.innerHTML=`<div class="modal-backdrop plan-cinema" data-action="close-modal-backdrop"><section role="dialog" aria-modal="true" aria-label="הסרט של החופשה"><div class="plan-screen"></div><p role="status"></p><button type="button" class="button" data-action="close-modal">סגירה</button></section></div>`;
    const draw=()=>{const screen=ctx.modalRoot.querySelector('.plan-screen');if(!screen)return clearInterval(film);if(shot>=PLAN_WEEKS.length){clearInterval(film);return;}screen.innerHTML=sceneSvg(shot,layers[shot]);screen.nextElementSibling.textContent=SHOTS[shot];shot++;};
    draw();film=setInterval(draw,2600);
  }
  async function handle(action,node) {
    const name=action.slice(5),id=node.dataset.id,task=id?find(id):null;
    if(name==='mode'){view.mode=node.dataset.mode;view.skip=0;return ctx.render();}
    if(name==='week'){view.week=Number(node.dataset.week);view.skip=0;view.open=null;return ctx.render();}
    if(name==='skip'){view.skip++;return ctx.render();}
    if(name==='topic'){const key=shownWeek()+node.dataset.topic,open=node.getAttribute('aria-expanded')==='true';view.bank[key]=!open;if(open&&find(view.open)?.topic===node.dataset.topic)view.open=null;return ctx.render();}
    if(name==='toggle'){view.open=view.open===id?null:id;return ctx.render();}
    if(name==='show'){
      view.week??=shownWeek();if(task.week!==shownWeek())view.week=task.week;
      view.open=id;ctx.render();const target=document.getElementById('plan-row-'+id);target?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});document.getElementById('plan-open-'+id)?.focus({preventScroll:true});return;
    }
    if(name==='done'){
      const before=weekProgress(all(),task.week),ok=change(id,{done:!task.done}),after=weekProgress(all(),task.week);
      if(after.layers>before.layers)view.fresh=task.week;
      if(node.id==='plan-now-done')view.skip=0;
      ctx.render();
      if(!task.done)say(task.core&&after.done===after.total&&task.week===shownWeek()?'המינימום השבועי הושלם.':'סומן כבוצע.','success',{label:'ביטול',run:()=>{change(id,{done:false});ctx.render();}});
      if(!await ok)say('השינוי לא נשמר במכשיר.','warning');return;
    }
    if(name==='shift'){
      const key=shiftKey(node.dataset.date),work=state().workbench;
      if(work[key])delete work[key];else work[key]={id:key,type:'plan-shift',date:node.dataset.date,updatedAt:new Date().toISOString()};
      if(node.dataset.date===today())view.mode=null;
      await ctx.persist();return ctx.render();
    }
    if(name==='later'){await change(id,{week:Math.min(PLAN_WEEKS.length-1,task.week+1)});ctx.render();say('הצילום עבר לשבוע הבא.','success',{label:'ביטול',run:()=>{change(id,{week:task.week});ctx.render();}});return;}
    if(name==='remove'){await change(id,{removed:true});view.open=null;view.skip=0;ctx.render();say('המשימה הוסרה.','',{label:'ביטול',run:()=>{change(id,{removed:false});ctx.render();}});return;}
    if(name==='restore'){await change(id,{removed:false});ctx.render();settingsModal();return;}
    if(name==='copy'){try{await navigator.clipboard.writeText(task.prompt);say('ההנחיה הועתקה.','success');}catch{const box=document.querySelector('#plan-panel-'+id+' .plan-prompt');if(box){box.open=true;getSelection().selectAllChildren(box.querySelector('pre'));}say('הטקסט מסומן. אפשר להעתיק אותו.','warning');}return;}
    if(name==='settings')return settingsModal();
    if(name==='add')return addModal();
    if(name==='film')return playFilm();
    if(name==='save-new'){
      const value=field=>document.getElementById('plan-new-'+field).value.trim(),title=value('title');
      if(!title){document.getElementById('plan-new-title').focus();say('יש לכתוב מה עושים.','warning');return;}
      const key='own-'+crypto.randomUUID();
      await change(key,{week:shownWeek(),custom:{title,text:value('text'),minutes:Math.max(0,Math.min(600,Math.round(Number(value('minutes'))||0))),at:value('at')==='free'?'free':'work'}});
      ctx.closeModal();ctx.render();
    }
  }
  function input(target) {
    if(!target.dataset.planNote)return false;
    change(target.dataset.planNote,{note:target.value});return true;
  }
  function onChange(target) {
    if(target.dataset.planNote)return true;
    if(target.dataset.planMove){const id=target.dataset.planMove,week=Number(target.value),before=find(id).week;change(id,{week});view.open=null;ctx.render();say('המשימה עברה לשבוע '+(week+1)+'.','success',{label:'ביטול',run:()=>{change(id,{week:before});ctx.render();}});return true;}
    if('planStart' in target.dataset){if(!parseDate(target.value))return true;state().workbench[SETTINGS_KEY]={id:SETTINGS_KEY,type:'plan-settings',start:target.value,updatedAt:new Date().toISOString()};view.week=null;ctx.persist();ctx.render();return true;}
    return false;
  }
  return {page,homeCard,handle,input,change:onChange};
}
