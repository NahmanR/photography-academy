import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION,legacyHasData} from '../web/assets/photoshop-continuity.mjs';
import {mergeBackup,parseTimeTokens,flatten} from '../web/assets/state-core.mjs';
import {STORAGE,EDITION} from '../web/assets/edition.mjs';
import {quizKey} from '../web/assets/photoshop-ui.mjs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
function data(){const c={window:{}};vm.createContext(c);for(const f of ['course-data','expansion-data','photoshop-data'])vm.runInContext(read('web/assets/'+f+'.js'),c);return c;}
async function harness(seed,hash){
 const c=data(),map=new Map([[STORAGE.state,JSON.stringify(seed)]]),el={innerHTML:'',hidden:false};
 Object.assign(c,{URLSearchParams,localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v))},location:{hash},navigator:{onLine:true},matchMedia:()=>({matches:false}),document:{getElementById:()=>el,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}},mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION,mergeBackup,parseTimeTokens,STORAGE,EDITION,createClaudeCloud:()=>null,createGithubCloud:()=>null,setTimeout});
 c.window.addEventListener=()=>{};
 let source=read('web/assets/app.js');source=source.slice(0,source.indexOf('  const features=createLearningUI('));
 source=source.replace("const {AcademyStore} = await import('./storage.mjs');",'const AcademyStore=class {async init(seed){this.state=seed;return seed;}save(){return Promise.resolve(true);}backup(){return Promise.resolve({});}async sync(){}};');
 for(const line of ["const {createGithubCloud} = await import('./github-cloud.mjs');","const {STORAGE,EDITION} = await import('./edition.mjs');","const {createClaudeCloud} = await import('./claude-cloud.mjs');","const {mergeBackup,parseTimeTokens} = await import('./state-core.mjs');","const {createLearningUI} = await import('./learning-ui.mjs');","const {createPhotoshopUI} = await import('./photoshop-ui.mjs');","const {createPlanUI} = await import('./plan-ui.mjs');","const {mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION} = await import('./photoshop-continuity.mjs');"])source=source.replace(line,'');
 source+='window.qa={getState:()=>state,parseRoute,currentLesson,getLessonStatus,setLessonStatus,sanitizeImport,notesPage,describeBookmark,courses:COURSES};})();';await vm.runInContext(source,c);return c;
}
const seed=()=>({schemaVersion:3,progress:{lessons:{1:{status:'completed'}},videos:{},lastVisitedByCourse:{},lastWatchedByCourse:{}},notes:{1:{text:'הערה בקורס המקורי',updatedAt:'2026-11-12'}},workbench:{},exercises:{},reviews:{},bookmarks:[],settings:{theme:'dark'}});
test('consolidated completion is derived without mutating any old personal record',()=>{
 const p=data().window.PHOTOSHOP_COURSE,l=p.lessons.find(l=>l.legacyNumbers.length>1),s=seed();
 s.progress.lessons[l.legacyNumbers[0]]={status:'completed'};const before=JSON.stringify(s);
 assert.equal(mergedLessonStatus(l,s),'in_progress');assert.equal(JSON.stringify(s),before);
 l.legacyNumbers.forEach(n=>s.progress.lessons[n]={status:'completed'});assert.equal(mergedLessonStatus(l,s),'completed');
 s.progress.lessons[l.number]={status:'not_started',catalogVersion:PS_VIDEO_VERSION};assert.equal(mergedLessonStatus(l,s),'not_started');
});
test('old routes, notes, bookmarks, exercises and quiz answers remain accessible and importable',async()=>{
 const p=data().window.PHOTOSHOP_COURSE,old=p.legacyLessons.find(l=>p.aliases[l.number]!==l.number),s=seed();
 s.notes[old.number]={text:'הערה מהשיעור שמוזג <script>',updatedAt:'2026-11-12'};
 s.progress.lessons[old.number]={status:'completed'};s.progress.lastVisitedByCourse.photoshop={lessonId:old.number};
 s.exercises[old.exercises[0].id]={completed:true,steps:{0:true},reflection:'מקור שמור'};
 s.workbench['ps-quiz-'+old.number]={type:'photoshop-quiz',answers:{0:1},checked:true};
 s.bookmarks.push({key:'lesson:'+old.number+':',type:'lesson',lessonId:old.number,extra:''});
 const c=await harness(s,'#/lesson/'+old.number),api=c.window.qa,current=api.getState();
 assert.equal(api.parseRoute().id,p.aliases[old.number]);assert.equal(api.currentLesson().number,p.aliases[old.number]);
 assert.equal(api.courses[4].lessons.length,50);assert.equal(JSON.stringify(flatten(current)),JSON.stringify(flatten({...current,...s,settings:current.settings}))); // Opening does not rewrite learning maps.
 const restored=api.sanitizeImport({backupSchemaVersion:3,data:s}).data;
 assert.equal(restored.notes[old.number].text,s.notes[old.number].text);assert.equal(restored.exercises[old.exercises[0].id].reflection,'מקור שמור');
 assert.equal(restored.workbench['ps-quiz-'+old.number].checked,true);assert.equal(restored.progress.lastVisitedByCourse.photoshop.lessonId,old.number);
 assert.equal(restored.bookmarks.length,1);assert(api.describeBookmark(restored.bookmarks[0]));assert(api.notesPage().includes('&lt;script&gt;'));assert(legacyHasData(old,current));
 assert.equal(current.workbench[quizKey(api.currentLesson().number)],undefined,'Old answer positions must never be reinterpreted as the new quiz');
 api.setLessonStatus(api.currentLesson().number,'completed');assert.equal(api.getLessonStatus(api.currentLesson().number),'completed');
 const roundtrip=api.sanitizeImport({backupSchemaVersion:3,data:api.getState()}).data;assert.equal(roundtrip.progress.lessons[api.currentLesson().number].catalogVersion,PS_VIDEO_VERSION);
});
