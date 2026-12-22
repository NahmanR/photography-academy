import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {mergeBackup,parseTimeTokens} from '../web/assets/state-core.mjs';
import {mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION} from '../web/assets/photoshop-continuity.mjs';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const context = {window:{}};
context.URLSearchParams = URLSearchParams;
vm.createContext(context);
for (const file of ['course-data.js','expansion-data.js']) vm.runInContext(fs.readFileSync(path.join(root,'web/assets',file),'utf8'),context);
const original = context.window.COURSE_DATA;
const additions = context.window.COURSE_EXPANSIONS;
assert.equal(additions.length,3);
const allData = [original,...additions];
const numbers = allData.flatMap((data)=>data.lessons.map((lesson)=>lesson.number));
const moduleIds = allData.flatMap((data)=>data.modules.map((module)=>module.id));
assert.equal(new Set(numbers).size,numbers.length,'Lesson IDs collide');
assert.equal(new Set(moduleIds).size,moduleIds.length,'Module IDs collide');
for (const data of additions) {
  assert.equal(data.course.lessonCount,data.lessons.length);
  assert.equal(data.course.moduleCount,data.modules.length);
  assert.equal(new Set(data.videos.map((video)=>video.id)).size,data.videos.length);
  for (const lesson of data.lessons) {
    assert(lesson.title && lesson.importance && lesson.topic);
    assert(lesson.summary.length >= 3);
    assert(lesson.videos.length > 0);
    assert(lesson.videos.every((video)=>/^[A-Za-z0-9_-]{11}$/.test(video.id) && video.title && video.channel));
    assert(lesson.videos.every((video)=>video.url === `https://www.youtube.com/watch?v=${video.id}`));
    assert(lesson.relatedLessons.every((number)=>numbers.includes(number)));
    for (const exercise of lesson.exercises) assert(exercise.goal && exercise.steps.length && exercise.equipment.length && exercise.deliverable && exercise.criteria.length,`Incomplete exercise ${exercise.id}`);
  }
  for (const module of data.modules) {
    assert(module.lessonIds.every((number)=>data.lessons.some((lesson)=>lesson.number===number)));
    if (data.course.id !== 'tips') assert(data.lessons.some((lesson)=>lesson.moduleId===module.id && lesson.exercises.length),`Missing module exercise: ${module.title}`);
  }
}
assert.equal(additions[0].modules.length,12);
assert.equal(additions[0].lessons.length,48);
assert.equal(additions[1].lessons.length,15);
assert.equal(additions[2].lessons.length,20);
assert.equal(additions[0].sources.length,10,'Documentary needs ten core sources');

// Execute the real application's migration and import code with browser adapters.
const firstVideo = original.lessons[0].videos[0].id;
const legacy = {
  schemaVersion:1,courseVersion:'2026-10-28',
  progress:{lessons:{'1':{status:'completed',updatedAt:'2026-11-01T10:00:00Z'}},videos:{[`1:${firstVideo}`]:{lastTime:31,watchSeconds:45,status:'in_progress',ended:false}},lastVisited:{lessonId:1,videoId:firstVideo}},
  notes:{'1':{text:'הערה קודמת בעברית <script> remains text',videoId:firstVideo}},
  bookmarks:[{key:'lesson:1:',type:'lesson',lessonId:1,extra:''}],
  settings:{theme:'light',navCollapsed:true,toolsCollapsed:false},
};
const raw = JSON.stringify(legacy);
const storage = new Map([['videoAcademyState',raw]]);
const emptyElement = {innerHTML:'',hidden:false};
context.document = {getElementById:()=>emptyElement,addEventListener:()=>{},querySelector:()=>null,querySelectorAll:()=>[]};
context.localStorage = {getItem:(key)=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))};
context.location = {hash:'#/dashboard'};
context.navigator = {onLine:true};
context.matchMedia = ()=>({matches:false,addEventListener:()=>{}});
context.window.addEventListener = ()=>{};
const appSource = fs.readFileSync(path.join(root,'web/assets/app.js'),'utf8');
const stop=appSource.indexOf('  const features=createLearningUI(');
assert(stop>0,'Missing application feature bootstrap');
context.mergeBackup=mergeBackup;context.parseTimeTokens=parseTimeTokens;context.mergedLessonStatus=mergedLessonStatus;context.canonicalLessonNumber=canonicalLessonNumber;context.PS_VIDEO_VERSION=PS_VIDEO_VERSION;
let instrumented=appSource.slice(0,stop);
instrumented=instrumented.replace("const {AcademyStore} = await import('./storage.mjs');",'const AcademyStore=class {async init(seed){return seed;}save(){return Promise.resolve(true);}backup(){return Promise.resolve({});}sync(){}};');
instrumented=instrumented.replace("const {mergeBackup,parseTimeTokens} = await import('./state-core.mjs');",'');
instrumented=instrumented.replace("const {createLearningUI} = await import('./learning-ui.mjs');",'');
instrumented=instrumented.replace("const {createPhotoshopUI} = await import('./photoshop-ui.mjs');",'');
instrumented=instrumented.replace("const {mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION} = await import('./photoshop-continuity.mjs');",'');
instrumented+='window.testApi={getState:()=>state,courseProgress,exerciseProgress,setLessonStatus,sanitizeImport,mergeImported,escapeHtml,handleAction,courses:COURSES};})();';
await vm.runInContext(instrumented,context);
const api = context.window.testApi;
assert.equal(storage.get('videoAcademyState:before-multicourse-v2'),raw,'Pre-upgrade backup must be byte-identical');
assert.equal(api.getState().schemaVersion,3);
assert.equal(JSON.stringify(api.getState().progress.lessons),JSON.stringify(legacy.progress.lessons),'Legacy statuses changed');
assert.equal(JSON.stringify(api.getState().notes),JSON.stringify(legacy.notes),'Legacy notes changed');
assert.equal(JSON.stringify(api.getState().bookmarks),JSON.stringify(legacy.bookmarks),'Legacy bookmarks changed');
assert.equal(api.getState().settings.theme,'light');
assert.equal(api.getState().progress.lastVisitedByCourse.video.lessonId,1);
assert.equal(api.courseProgress(api.courses[0]).completed,1);
assert.equal(api.courseProgress(api.courses[1]).completed,0);
const firstDoc = additions[0].lessons[0].number;
api.setLessonStatus(firstDoc,'completed');
assert.equal(api.courseProgress(api.courses[1]).completed,1);
assert.equal(api.courseProgress(api.courses[0]).completed,1,'Documentary changes affected original course');
const exerciseLesson = additions[0].lessons.find((lesson)=>lesson.exercises.length);
const exerciseId = exerciseLesson.exercises[0].id;
const button = {dataset:{action:'toggle-exercise',exerciseId},setAttribute:()=>{},classList:{toggle:()=>{}}};
api.handleAction(button,{});
assert.equal(api.exerciseProgress(api.courses[1]).completed,1);
assert.equal(api.getState().progress.lessons[exerciseLesson.number],undefined,'Exercise completion must not complete viewing');
const imported = api.sanitizeImport({backupSchemaVersion:1,data:legacy}).data;
assert.equal(imported.progress.lessons['1'].status,'completed');
assert.equal(imported.notes['1'].text,legacy.notes['1'].text);
api.mergeImported(imported);
assert.equal(api.getState().progress.lessons[firstDoc].status,'completed','Legacy import merge lost new-course progress');
assert.equal(api.getState().exercises[exerciseId].completed,true,'Legacy import merge lost exercises');
assert.throws(()=>api.sanitizeImport({schemaVersion:999,progress:{}}));
assert.throws(()=>api.sanitizeImport({schemaVersion:2}));
const invalidVideo = api.sanitizeImport({schemaVersion:2,progress:{videos:{'1:fake':{watchSeconds:99999}}}}).data;
assert.equal(Object.keys(invalidVideo.progress.videos).length,0);
assert(!api.escapeHtml(legacy.notes['1'].text).includes('<script>'));
console.log(JSON.stringify({ok:true,courses:4,originalLessons:87,newLessons:additions.reduce((sum,data)=>sum+data.lessons.length,0),migration:'v1→v3 preserved',isolation:'passed',exercises:'separate',legacyImport:'passed'},null,2));
