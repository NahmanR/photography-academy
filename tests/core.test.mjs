import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flatten,inflate,changesBetween,mergeBackup,parseTimeTokens} from '../web/assets/state-core.mjs';
const seed=()=>({schemaVersion:3,progress:{lessons:{},videos:{},lastVisited:null,lastVisitedByCourse:{},lastWatched:null,lastWatchedByCourse:{}},notes:{},bookmarks:[],exercises:{},reviews:{},workbench:{},conflicts:{},settings:{theme:'dark',activeCourse:'video'}});
test('legacy learning data round trips without losing notes or steps',()=>{
  const s=seed();s.notes[1]={text:'עברית English <script>',videoId:'abcdefghijk'};s.progress.lessons[1]={status:'completed'};
  s.bookmarks.push({key:'lesson:1:',type:'lesson',lessonId:1});s.exercises.x={completed:false,steps:{0:true},reflection:'מסקנה'};
  s.progress.lastWatchedByCourse.video={lessonId:1,videoId:'abcdefghijk'};
  const flat=flatten(s,'mac'),rows=Object.fromEntries(Object.entries(flat).map(([key,value])=>[key,{key,value}]));
  const result=inflate(rows,seed(),'mac');
  assert.deepEqual(result.notes,s.notes);assert.deepEqual(result.exercises,s.exercises);assert.deepEqual(result.progress.lastWatchedByCourse,s.progress.lastWatchedByCourse);assert.deepEqual(result.settings,s.settings);
});
test('device layout preferences do not override another device; theme does',()=>{
  const a=seed();a.settings.navCollapsed=true;
  const rows=Object.fromEntries(Object.entries(flatten(a,'mac')).map(([key,value])=>[key,{key,value}]));
  const phone=inflate(rows,seed(),'phone');assert.equal(phone.settings.navCollapsed,undefined);assert.equal(phone.settings.theme,'dark');
});
test('a deleted bookmark becomes a row deletion, not an entire state replacement',()=>{
  const a=seed();a.bookmarks=[{key:'lesson:1:',lessonId:1}];const b=structuredClone(a);b.bookmarks=[];
  assert.deepEqual(changesBetween(flatten(a),flatten(b)),[{key:'bookmark:lesson:1:',value:null,deleted:true}]);
});
test('stale import preserves the current note and exposes both versions',()=>{
  const a=seed(),b=seed();a.notes[1]={text:'חדש',updatedAt:'2026-11-07'};b.notes[1]={text:'ישן',updatedAt:'2026-10-01'};
  a.progress.lessons[1]={status:'completed'};b.progress.lessons[1]={status:'not_started'};
  const result=mergeBackup(a,b);assert.equal(result.state.notes[1].text,'חדש');assert.equal(result.state.progress.lessons[1].status,'completed');assert.equal(result.conflicts.length,2);
});
test('every timestamp identifies its own video; legacy timestamps retain fallback',()=>{
  const tokens=parseTimeTokens('א [[time:abcdefghijk:12]] ב [[time:zyxwvutsrqp:34]] [[time:5]]','legacyvideo');
  assert.deepEqual(tokens.filter(x=>x.seconds!==undefined).map(x=>[x.videoId,x.seconds]),[['abcdefghijk',12],['zyxwvutsrqp',34],['legacyvideo',5]]);
});

test('merging a backup keeps the furthest point and the newest resume pointer',()=>{
  const base=v=>({schemaVersion:3,progress:{lessons:{},videos:{'1:abcdefghijk':v.video},lastWatched:v.last,lastWatchedByCourse:{video:v.last},lastVisited:null,lastVisitedByCourse:{}},notes:{},bookmarks:[],exercises:{},reviews:{},workbench:{},conflicts:{},settings:{}});
  const now=base({video:{lastTime:0,furthestTime:900,updatedAt:'2026-12-01'},last:{lessonId:3,updatedAt:'2026-12-01'}}),old=base({video:{lastTime:50,furthestTime:60,updatedAt:'2026-12-02'},last:{lessonId:1,updatedAt:'2026-11-01'}});
  const {state}=mergeBackup(now,old);assert.equal(state.progress.videos['1:abcdefghijk'].furthestTime,900);assert.equal(state.progress.lastWatched.lessonId,3);
});
