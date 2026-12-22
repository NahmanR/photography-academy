import {test} from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {fakeGithub} from './fake-github.mjs';
const browser=()=>{const map=new Map();globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
  Object.defineProperty(globalThis,'localStorage',{value:new Proxy(globalThis.localStorage,{ownKeys:()=>[...map.keys()],getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})}),configurable:true,writable:true});
  globalThis.window=new EventTarget();globalThis.document=Object.assign(new EventTarget(),{hidden:false});globalThis.BroadcastChannel=undefined;
  Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true,writable:true});return map;};
const map=browser();
const {createGithubCloud,parseRepository,readKey}=await import('../web/assets/github-cloud.mjs');
const {AcademyStore}=await import('../web/assets/storage.mjs');
const seed=()=>({schemaVersion:3,progress:{lessons:{},videos:{},lastVisited:null,lastVisitedByCourse:{},lastWatched:null,lastWatchedByCourse:{}},notes:{},bookmarks:[],exercises:{},reviews:{},workbench:{},conflicts:{},settings:{theme:'dark',activeCourse:'video'}});
let count=0;
async function device(git,{gap=0,now}={}) {
  const name='gh-'+(++count),cloud=createGithubCloud({storageKey:name+'-key',request:git.handle,gap,...(now?{now}:{})});
  await cloud.connect('owner/data',git.token);
  const store=new AcademyStore({databaseName:name,deviceId:name,autoConnect:false,cloud});await store.init(seed());return {store,cloud,name};
}
const edit=async(d,run)=>{const s=structuredClone(d.store.state);run(s);await d.store.save(s);};
const post=(cloud,path,body)=>cloud(path,{method:'POST',body:JSON.stringify(body)});
test('two devices share progress through one private repository, from an empty one',async()=>{
  const git=fakeGithub(),a=await device(git);await edit(a,s=>{s.progress.lessons[11]={status:'completed'};s.notes[1]={text:'שלום מהמחשב'};});await a.store.sync();
  assert.equal(a.store.status.cloud,'synced',a.store.status.error);assert.equal(a.store.pending.size,0);
  const b=await device(git);await b.store.sync();assert.equal(b.store.state.progress.lessons[11].status,'completed');assert.equal(b.store.state.notes[1].text,'שלום מהמחשב');
  assert.equal(Object.keys(b.store.state.conflicts).length,0);assert(!Object.keys(git.records()).some(k=>k.startsWith('device:')));
  await edit(b,s=>{delete s.notes[1];});await b.store.sync();await a.store.sync();assert.equal(a.store.state.notes[1],undefined);
});
test('a save that lands between reading and writing is never overwritten',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git),b=await device(git);await a.store.sync();await b.store.sync();
  await edit(a,s=>{s.notes[1]={text:'א'};});await edit(b,s=>{s.notes[2]={text:'ב'};});
  git.state.beforePatch=()=>b.store.sync();await a.store.sync();
  assert.equal(git.records()['note:1'].value.text,'א');assert.equal(git.records()['note:2'].value.text,'ב');assert.equal(a.store.state.notes[2].text,'ב');
});
test('different edits of the same note keep both versions',async()=>{
  const git=fakeGithub(),a=await device(git),b=await device(git);await edit(a,s=>{s.notes[1]={text:'בסיס'};});await a.store.sync();await b.store.sync();
  await edit(a,s=>{s.notes[1]={text:'מחשב'};});await a.store.sync();await edit(b,s=>{s.notes[1]={text:'טלפון'};});await b.store.sync();
  assert.equal(b.store.state.notes[1].text,'מחשב');assert(Object.values(b.store.state.conflicts).some(c=>c.local?.text==='טלפון'));
  assert((await a.cloud('/api/history?key=note%3A1')).versions.some(v=>v.value.text==='בסיס'));
});
test('a lost reply does not duplicate or lose a save',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git);await a.store.sync();await edit(a,s=>{s.notes[3]={text:'פעם אחת'};});
  git.state.dropPatchReply=true;await a.store.sync();assert.equal(a.store.status.cloud,'error');await a.store.sync();
  assert.equal(a.store.status.cloud,'synced');assert.equal(git.records()['note:3'].revision,1);assert.equal(Object.keys(a.store.state.conflicts).length,0);
});
test('playback is grouped into one commit a minute and flushed on request',async()=>{
  let time=Date.parse('2026-12-22T10:00:00Z');const git=fakeGithub({empty:false}),a=await device(git,{gap:60000,now:()=>time});await a.store.sync();
  const commits=()=>git.calls.filter(c=>c.startsWith('PATCH')).length,start=commits();
  for(let i=1;i<=5;i++){time+=5000;await edit(a,s=>{s.progress.videos['1:abcdefghijk']={status:'in_progress',lastTime:i*5};});await a.store.sync();}
  assert.equal(commits(),start);assert(a.store.pending.size>0);
  a.cloud.flush();await a.store.sync();assert.equal(commits(),start+1);assert.equal(git.records()['video:1:abcdefghijk'].value.lastTime,25);assert.equal(a.store.pending.size,0);a.store.dispose();
});
const git_key='github_pat_'+'c'.repeat(82);
test('a public repository, a wrong key and a read-only key are refused without writing',async()=>{
  const open=fakeGithub({isPrivate:false}),cloud=createGithubCloud({storageKey:'x',request:open.handle});
  await assert.rejects(cloud.connect('owner/data',open.token),/ציבורי/);assert.equal(localStorage.getItem('x'),null);assert.equal(cloud.info(),null);
  await assert.rejects(cloud.connect('owner/data','github_pat_'+'b'.repeat(82)),/שגוי/);await assert.rejects(cloud.connect('owner',git_key),/בצורה/);
  const git=fakeGithub({empty:false}),a=await device(git);git.state.write=false;await edit(a,s=>{s.notes[1]={text:'נשאר'};});await a.store.sync();
  assert.match(a.store.status.error,/Contents/);assert(a.store.pending.size>0);assert.equal(a.store.state.notes[1].text,'נשאר');
});
test('offline work waits and an expired key keeps everything local',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git);await a.store.sync();git.state.offline=true;await edit(a,s=>{s.notes[1]={text:'בדרך'};});await a.store.sync();assert.equal(a.store.status.cloud,'error');
  git.state.offline=false;git.state.token='other';await a.store.sync();assert.equal(a.store.status.cloud,'signed_out');assert.equal(a.store.state.notes[1].text,'בדרך');
  git.state.token=git.token;await a.store.sync();assert.equal(git.records()['note:1'].value.text,'בדרך');
});
test('damaged data in the repository is reported, never replaced',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git);await a.store.sync();await edit(a,s=>{s.notes[1]={text:'קיים'};});await a.store.sync();
  git.seed({'records.json':'{"records":5}'});await edit(a,s=>{s.notes[2]={text:'חדש'};});await a.store.sync();
  assert.equal(a.store.status.cloud,'error');assert.equal(git.files().get('records.json'),'{"records":5}');assert.equal(a.store.state.notes[1].text,'קיים');
});
test('preview pictures live in files of their own and backups are verified',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git),image={type:'photoshop-image',dataUrl:'data:image/jpeg;base64,/9j/2Q=='};
  await post(a.cloud,'/api/sync',{operations:[{id:'op-image-1',key:'work:ps-image-4001-before',value:image,baseRevision:0},{id:'op-note-1',key:'note:1',value:{text:'x'},baseRevision:0}]});
  assert.equal(git.records()['work:ps-image-4001-before'].value,null);
  const b=await device(git);assert.deepEqual((await b.cloud('/api/sync')).records.find(r=>r.key.startsWith('work:')).value,image);
  const m=await post(a.cloud,'/api/backups',{reason:'manual'}),d=await post(a.cloud,'/api/backups',{reason:'daily'}),again=await post(b.cloud,'/api/backups',{reason:'daily'});
  assert.equal(m.record_count,2);assert.equal(d.record_count,1);assert.equal(again.checksum,d.checksum);assert.equal((await b.cloud('/api/backups')).backups.length,2);assert.equal((await b.cloud('/api/backups/'+m.id)).records.length,2);
  await post(a.cloud,'/api/sync',{operations:[{id:'op-image-2',key:'work:ps-image-4001-before',deleted:true,baseRevision:1}]});assert(![...git.files().keys()].some(k=>k.startsWith('images/')));
});
test('the key stays out of exports, backups and the repository',async()=>{
  const git=fakeGithub({empty:false}),a=await device(git);await edit(a,s=>{s.notes[1]={text:'x'};});await a.store.sync();await a.store.backup('manual',a.store.state);
  assert(![...git.files().values()].join().includes(git.token));assert(!JSON.stringify([a.store.state,await a.store.listBackups()]).includes(git.token));
  a.cloud.disconnect();assert.equal(localStorage.getItem(a.name+'-key'),null);await a.store.sync();assert.equal(a.store.status.cloud,'signed_out');
  assert.equal(parseRepository('https://github.com/owner/data.git'),'owner/data');assert.equal(parseRepository('../x/y'),null);
});
test('whatever is pasted as a key gets a clear answer',()=>{
  assert.equal(readKey(' \u200f'+git_key+'\n'),git_key);assert.equal(readKey('token: '+git_key),git_key);
  assert.throws(()=>readKey('https://github.com/owner/data'),/קישור/);assert.throws(()=>readKey('my-saved-password!'),/לא מפתח/);
  assert.throws(()=>readKey(git_key.slice(0,48)),/רק חלק/);assert.throws(()=>readKey(''),/ריק/);
});
