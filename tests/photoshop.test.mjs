import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {assessQuiz,quizKey,previewKey,validPreview,studyOverview,createPhotoshopUI} from '../web/assets/photoshop-ui.mjs';
import {flatten,inflate,mergeBackup} from '../web/assets/state-core.mjs';
import {selectSyncOperations} from '../web/assets/storage.mjs';
import {createClaudeCloud} from '../web/assets/claude-cloud.mjs';
import {fakeClaude} from './fake-claude.mjs';

function catalog(){const context={window:{}};vm.createContext(context);for(const name of ['course-data.js','expansion-data.js','photoshop-data.js'])vm.runInContext(fs.readFileSync(new URL('../web/assets/'+name,import.meta.url),'utf8'),context);return {old:[context.window.COURSE_DATA,...context.window.COURSE_EXPANSIONS],ps:context.window.PHOTOSHOP_COURSE};}
const seed=()=>({schemaVersion:3,progress:{lessons:{1:{status:'completed'}},videos:{},lastVisitedByCourse:{},lastWatchedByCourse:{}},notes:{1:{text:'הערה מקורית'}},exercises:{},reviews:{},bookmarks:[],settings:{theme:'dark'},workbench:{},conflicts:{}});
test('Photoshop provides exactly 50 video lessons and 12 modules without reusing any existing ID',()=>{
 const {old,ps}=catalog();assert.equal(old.flatMap(c=>c.lessons).length,170);assert.equal(ps.lessons.length,50);assert.equal(ps.modules.length,12);
 const numbers=[...old,ps].flatMap(c=>c.lessons.map(l=>l.number));assert.equal(new Set(numbers).size,220);
 const moduleIds=[...old,ps].flatMap(c=>c.modules.map(m=>m.id));assert.equal(new Set(moduleIds).size,47);
 assert.equal(ps.videos.length,50);assert.equal(new Set(ps.videos.map(v=>v.id)).size,50);assert(ps.course.totalDurationSeconds>0);assert.equal(ps.legacyLessons.length,72);assert.equal(Object.keys(ps.aliases).length,72);assert.equal(ps.lessons.reduce((n,l)=>n+l.durationSeconds,0),ps.course.totalDurationSeconds);assert(ps.lessons.every(l=>l.videos.length===1&&l.videos[0].embeddable&&l.videos[0].fullDurationSeconds>0));
 for(const lesson of ps.lessons){
  const p=lesson.ps;assert(p.objective&&p.theory.length>=2&&p.steps.length>=6&&p.summary.length>=3);assert(p.mistakes.length>=2);assert(p.quiz.length>=2);assert(lesson.exercises.length);
  const words=JSON.stringify(p).split(/\s+/).length;assert(words>=200,'Substantive content expected: '+lesson.number+' '+words);
  assert(lesson.references.length>0);assert(lesson.references.every(ref=>/^https:\/\/(?:[\w-]+\.)?(?:adobe\.com|moma\.org|worldpressphoto\.org)\//.test(ref.url)));
  for(const q of p.quiz){assert(q.options.length>=3);assert(q.options[q.correct]);assert(q.explanation);}
 }
 assert(ps.lessons.some(l=>JSON.stringify(l.ps).includes('2000')&&JSON.stringify(l.ps).includes('270')));
 assert(old[0].lessons.every(l=>!(l.exercises||[]).length),'Original video course remains watch-only');
});
test('knowledge checks are independent of lesson completion and preserve original learning data',()=>{
 const {ps}=catalog(),lesson=ps.lessons[0],state=seed(),before=structuredClone(state);
 state.workbench[quizKey(lesson.number)]={type:'photoshop-quiz',lessonId:lesson.number,answers:Object.fromEntries(lesson.ps.quiz.map((q,i)=>[i,q.correct])),checked:true};
 assert(assessQuiz(lesson,state.workbench[quizKey(lesson.number)].answers).every(result=>result.correct));
 assert(assessQuiz(lesson,{}).every(result=>!result.answered));assert.equal(studyOverview(ps,state).quizzes,1);
 assert.deepEqual(state.progress,before.progress);assert.deepEqual(state.notes,before.notes);assert.equal(state.progress.lessons[lesson.number],undefined);
});
test('Photoshop answers, preview images and project checklists round trip through existing backups',()=>{
 const current=seed(),n=4001;current.workbench[quizKey(n)]={type:'photoshop-quiz',answers:{0:1},checked:false};
 current.workbench[previewKey(n,'before')]={type:'photoshop-image',dataUrl:'data:image/jpeg;base64,/9j/2Q==',width:100,height:100};
 current.exercises['ps-ex-1']={started:true,completed:false,steps:{0:true},reflection:'הערכה עצמית'};
 const records=Object.fromEntries(Object.entries(flatten(current,'mac')).map(([key,value])=>[key,{key,value}]));
 const restored=inflate(records,seed(),'mac');assert.deepEqual(restored.workbench,current.workbench);assert.deepEqual(restored.exercises,current.exercises);assert.deepEqual(restored.notes,current.notes);
 const incoming=structuredClone(current);incoming.workbench[quizKey(n)].answers={0:2};const merge=mergeBackup(current,incoming);assert(merge.conflicts.some(c=>c.key==='work:'+quizKey(n)));assert.deepEqual(merge.state.notes,current.notes);
});
test('only bounded JPEG preview data is accepted for display',()=>{
 assert(validPreview({dataUrl:'data:image/jpeg;base64,/9j/2Q=='}));
 assert(!validPreview({dataUrl:'data:image/svg+xml,<svg onload="alert(1)"/>'}));
 assert(!validPreview({dataUrl:'https://external.invalid/tracker.jpg'}));
 assert(!validPreview({dataUrl:'data:image/jpeg;base64,'+'a'.repeat(90000)}));
});
test('offline sync batches stay below the byte budget without losing or reordering operations',()=>{
 const rows=Array.from({length:100},(_,i)=>({id:'image-operation-'+i,key:'work:ps-image-'+i,value:{text:'א'.repeat(45000)},baseRevision:0}));
 const groups=new Map(rows.map(op=>[op.key,[op]])),selected=selectSyncOperations(groups,{});
 assert(selected.length>0&&selected.length<100);assert(Buffer.byteLength(JSON.stringify(selected.map(x=>x.op)))<4*1024*1024+1000);
 assert.deepEqual(selected.map(x=>x.op.id),rows.slice(0,selected.length).map(x=>x.id));
});
test('Photoshop records and preview images reach the cloud and a verified manual backup',async()=>{
 const fake=fakeClaude(),run=createClaudeCloud({use:fake.use});
 const operations=[{id:'ps-quiz-operation-123',key:'work:psv2-quiz-4001',value:{type:'photoshop-quiz',answers:{0:1},checked:true},baseRevision:0},{id:'ps-image-operation-123',key:'work:ps-image-4001-before',value:{type:'photoshop-image',dataUrl:'data:image/jpeg;base64,/9j/2Q==',width:100,height:100},baseRevision:0}];
 const written=await run('/api/sync',{method:'POST',body:JSON.stringify({operations})});assert(written.results.every(r=>r.accepted));
 const manual=await run('/api/backups',{method:'POST',body:JSON.stringify({reason:'manual'})});assert.equal(manual.record_count,2);
 const daily=await run('/api/backups',{method:'POST',body:JSON.stringify({reason:'daily'})});assert.equal(daily.record_count,1);
});
test('finishing a saved quiz after navigation does not replace the next lesson content',async()=>{
 const {ps}=catalog(),first=ps.lessons[0];let active=first,release;
 const state=seed();state.workbench[quizKey(first.number)]={answers:Object.fromEntries(first.ps.quiz.map((q,i)=>[i,q.correct]))};
 const persisted=new Promise(resolve=>{release=resolve;});
 const ui=createPhotoshopUI({lessons:ps.lessons,getState:()=>state,currentLesson:()=>active,persist:()=>persisted});
 const saving=ui.handle('ps-check-quiz',{dataset:{psLesson:String(first.number)}});
 active=ps.lessons[1];release(true);await saving;
 assert.equal(state.workbench[quizKey(first.number)].checked,true);
 assert.equal(state.workbench[quizKey(active.number)],undefined);
 // No DOM exists here: touching the next page would also make this test fail.
});
