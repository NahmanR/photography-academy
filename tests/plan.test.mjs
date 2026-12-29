import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {courses,build} from '../tools/build.mjs';
import {PLAN_WEEKS,PLAN_STEPS,PLAN_TOPICS,PLAN_START} from '../web/assets/plan-data.mjs';
import {SHOTS,sceneSvg} from '../web/assets/plan-scenes.mjs';
import {planTasks,planPosition,planStart,weekDates,weekProgress,nextTasks,parseDate,taskKey,shiftKey,planLabel,createPlanUI,SETTINGS_KEY} from '../web/assets/plan-ui.mjs';
import {flatten,inflate,mergeBackup} from '../web/assets/state-core.mjs';
const lessons=new Map(courses().flatMap(c=>c.lessons.map(l=>[l.number,l])));
const seed=()=>({schemaVersion:3,progress:{lessons:{},videos:{},lastVisitedByCourse:{},lastWatchedByCourse:{}},notes:{},exercises:{},reviews:{},bookmarks:[],settings:{},workbench:{},conflicts:{}});
const tasksOf=(state,done=()=>false)=>planTasks(state,n=>lessons.get(n),done);
test('every week has the same five steps, a real minimum and plenty of optional material',()=>{
  assert.equal(PLAN_WEEKS.length,5);assert.equal(SHOTS.length,5);
  const tasks=tasksOf(seed()),ids=tasks.map(t=>t.id);assert.equal(new Set(ids).size,ids.length);
  const linked=tasks.filter(t=>t.lesson).map(t=>t.lesson);assert.equal(new Set(linked).size,linked.length,'a lesson appears once');
  for(const n of linked)assert(lessons.has(n),'lesson '+n);
  PLAN_WEEKS.forEach((week,i)=>{
    assert.deepEqual(week.tasks.map(t=>t.step).sort(),Object.keys(PLAN_STEPS).sort());
    assert.equal(week.tasks.filter(t=>t.at==='free').length,1);
    for(const topic of Object.keys(week.bank))assert(PLAN_TOPICS[topic]);
    const extra=tasks.filter(t=>t.week===i&&!t.core);assert(extra.length>=15,'extra '+extra.length);
    assert(extra.reduce((s,t)=>s+t.minutes,0)>=300);
    for(const t of tasks.filter(t=>t.week===i))assert(t.title&&t.minutes>0,t.id);
    assert(weekProgress(tasks,i).left<=300,'the minimum stays light: '+weekProgress(tasks,i).left);
  });
  for(const t of tasks)if(t.url)assert.match(t.url,/^https:\/\/learnenglish\.britishcouncil\.org\//);
});
test('dates follow the start date across months and stop at the end of the break',()=>{
  assert.equal(parseDate('2027-02-30'),null);
  assert.deepEqual(weekDates(PLAN_START,1),['2027-01-31','2027-02-01','2027-02-02','2027-02-03','2027-02-04','2027-02-05','2027-02-06']);
  assert.equal(weekDates(PLAN_START,4).at(-1),'2027-02-25');assert.equal(parseDate(PLAN_START).getDay(),0);
  assert.deepEqual(planPosition(PLAN_START,'2026-12-29'),{day:-26,week:0,phase:'before'});
  assert.deepEqual(planPosition(PLAN_START,'2027-02-07'),{day:14,week:2,phase:'during'});
  assert.equal(planPosition(PLAN_START,'2027-02-26').phase,'after');
  const s=seed();s.workbench[SETTINGS_KEY]={start:'not a date'};assert.equal(planStart(s),PLAN_START);
});
test('a shift hides the camera task; free time starts with it; bonus never counts',()=>{
  const s=seed();let tasks=tasksOf(s);
  assert(nextTasks(tasks,0,'work').every(t=>t.at==='work'));assert.equal(nextTasks(tasks,0,'free')[0].id,'w1-shoot');assert.equal(nextTasks(tasks,0,'work')[0].id,'w1-learn');
  for(const t of PLAN_WEEKS[0].tasks)if(t.at==='work')s.workbench[taskKey(t.id)]={id:t.id,type:'plan-task',done:true};
  s.workbench[taskKey('w1-x1')]={id:'w1-x1',type:'plan-task',done:true};
  tasks=tasksOf(s);assert.deepEqual([weekProgress(tasks,0).done,weekProgress(tasks,0).total,weekProgress(tasks,0).layers],[4,5,4]);
  assert.equal(nextTasks(tasks,0,'work')[0].core,false);
  // unfinished work of an earlier week is offered before bonus material
  assert.equal(nextTasks(tasks,1,'work').findIndex(t=>!t.core),4);
});
test('academy progress counts, an explicit mark wins, and changes survive sync and backup',()=>{
  const s=seed();assert(tasksOf(s,n=>n===30).find(t=>t.id==='w1-learn').done);
  s.workbench[taskKey('w1-learn')]={id:'w1-learn',type:'plan-task',done:false,note:'הערה <b>'};
  s.workbench[taskKey('w1-shoot')]={id:'w1-shoot',type:'plan-task',week:2};
  s.workbench[taskKey('own-1')]={id:'own-1',type:'plan-task',week:3,custom:{title:'<img src=x>',minutes:20,at:'free'}};
  s.workbench[taskKey('w2-edit')]={id:'w2-edit',type:'plan-task',removed:true};
  s.workbench[shiftKey('2027-01-25')]={id:shiftKey('2027-01-25'),type:'plan-shift',date:'2027-01-25'};
  const rows=Object.fromEntries(Object.entries(flatten(s,'a')).map(([key,value])=>[key,{key,value}])),back=inflate(rows,seed(),'b');
  assert.deepEqual(back.workbench,s.workbench);assert.deepEqual(mergeBackup(seed(),s).state.workbench,s.workbench);
  const tasks=tasksOf(back,n=>n===30);
  assert.equal(tasks.find(t=>t.id==='w1-learn').done,false);assert.equal(tasks.find(t=>t.id==='w1-shoot').week,2);
  assert.equal(weekProgress(tasks,0).total,4);assert.equal(weekProgress(tasks,1).total,4);assert.equal(weekProgress(tasks,2).total,6);assert.equal(weekProgress(tasks,3).total,6);
  assert.equal(planLabel('plan-task-w1-learn').includes('מבנה סיפור'),true);
});
test('the page renders for every state and escapes what the learner wrote',()=>{
  globalThis.document={getElementById:()=>null,querySelector:()=>null};
  const s=seed();s.workbench[taskKey('own-1')]={id:'own-1',type:'plan-task',week:0,note:'"><script>',custom:{title:'<img src=x onerror=1>',minutes:20}};
  for(const day of ['2026-12-29','2027-01-24','2027-02-25','2027-03-10']){
    const ui=createPlanUI({getState:()=>s,lesson:n=>lessons.get(n),lessonStatus:()=>'not_started',persist:async()=>true,icon:()=>'',render(){},toast(){},now:()=>parseDate(day)});
    const html=ui.page();assert(!html.includes('<img'));assert(!/undefined|NaN|null/.test(html));assert(typeof ui.homeCard()==='string');
  }
  for(let i=0;i<5;i++)for(let n=0;n<=5;n++)assert.equal((sceneSvg(i,n).match(/class="k on/g)||[]).length,n);
});
test('the plan is offered only where progress is synced',()=>{
  const app=fs.readFileSync(new URL('../web/assets/app.js',import.meta.url),'utf8');
  assert(app.includes("SYNCED ? [['plan'"));assert(app.includes('SYNCED ? plan.page()'));assert(app.includes('SYNCED?plan.homeCard()'));
  assert(build('github').includes('plan-ui.mjs'));
});
