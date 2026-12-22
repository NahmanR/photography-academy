import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {AcademyStore} from '../web/assets/storage.mjs';
import {createClaudeCloud,docId,splitText,expiredBackups} from '../web/assets/claude-cloud.mjs';
import {fakeClaude} from './fake-claude.mjs';
import {STORAGE} from '../web/assets/edition.mjs';
let cloud=async()=>{throw new Error('not connected');};
const device=(fake,wait=200)=>{const run=createClaudeCloud({use:fake.use,wait});return run;};
const stores=[];
const seed=()=>({schemaVersion:3,progress:{lessons:{},videos:{},lastVisited:null,lastVisitedByCourse:{},lastWatched:null,lastWatchedByCourse:{}},notes:{},bookmarks:[],exercises:{},reviews:{},workbench:{},conflicts:{},settings:{theme:'dark',activeCourse:'video'},updatedAt:'2026-01-01'});
function browser() {
  globalThis.indexedDB=new IDBFactory();
  const map=new Map();
  globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,String(v));Object.defineProperty(globalThis.localStorage,k,{value:String(v),enumerable:true,configurable:true,writable:true});},removeItem:k=>{map.delete(k);delete globalThis.localStorage[k];}};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;
  Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
  return map;
}
async function store(name,deviceId='mac',link=cloud) {
  const s=new AcademyStore({databaseName:name,deviceId,autoConnect:false,cloud:link});stores.push(s);await s.init(seed());return s;
}
afterEach(()=>{stores.splice(0).forEach(s=>s.dispose());});
test('two stale tabs updating different records preserve both changes',async()=>{
  browser();const a=await store('shared'),b=await store('shared');
  a.channel.close();a.channel=null;b.channel.close();b.channel=null;
  const stateA=structuredClone(a.state),stateB=structuredClone(b.state);
  stateA.notes[1]={text:'נשמר בלשונית א׳',updatedAt:'2026-11-07'};
  stateB.progress.lessons[2]={status:'completed',updatedAt:'2026-11-07'};
  assert.equal(await a.save(stateA),true);assert.equal(await b.save(stateB),true);
  await a.reloadLocal();assert.equal(a.state.notes[1].text,'נשמר בלשונית א׳');assert.equal(a.state.progress.lessons[2].status,'completed');
});
test('same-note local collision retains an explicit conflict copy',async()=>{
  browser();const a=await store('same'),b=await store('same');a.channel.close();a.channel=null;b.channel.close();b.channel=null;
  const x=structuredClone(a.state),y=structuredClone(b.state);x.notes[1]={text:'גרסה א׳'};y.notes[1]={text:'גרסה ב׳'};
  await a.save(x);await b.save(y);await b.reloadLocal();
  const conflicts=Object.values(b.state.conflicts);assert.equal(conflicts.length,1);assert.equal(conflicts[0].remote.text,'גרסה א׳');assert.equal(conflicts[0].local.text,'גרסה ב׳');
});
test('corrupt legacy bytes remain intact in a durable pre-upgrade copy',async()=>{
  const map=browser();map.set(STORAGE.state,'{broken original bytes');
  const s=await store('corrupt');const backups=await s.all('backups');
  assert.equal(map.get(STORAGE.state),'{broken original bytes');
  assert.equal(backups[0].data[STORAGE.state],'{broken original bytes');
});
test('failed write is reported and a retry really writes the same note',async()=>{
  browser();const s=await store('failure'),real=s.db.transaction.bind(s.db);
  s.db.transaction=()=>{throw new Error('QuotaExceededError');};
  const state=structuredClone(s.state);state.notes[1]={text:'לא לאבד'};
  assert.equal(await s.save(state),false);assert.equal(s.status.local,'failed');
  s.db.transaction=real;
  assert.equal(await s.save(state),true);await s.reloadLocal();assert.equal(s.state.notes[1].text,'לא לאבד');
});
test('note typing is queued immediately without a debounce loss window',async()=>{
  browser();const s=await store('immediate');const state=structuredClone(s.state);state.notes[1]={text:'תו אחרון'};
  const saved=s.save(state);await saved;
  const again=await store('immediate');assert.equal(again.state.notes[1].text,'תו אחרון');
});
test('two device databases synchronize, retain conflicts, and do not resurrect deletions',async()=>{
  browser();const fake=fakeClaude();
  const mac=await store('mac','mac',device(fake)),phone=await store('phone','phone',device(fake));
  let s=structuredClone(mac.state);s.notes[1]={text:'משותף'};await mac.save(s);await mac.sync();await phone.sync();
  assert.equal(phone.state.notes[1].text,'משותף');
  const a=structuredClone(mac.state),b=structuredClone(phone.state);a.notes[1]={text:'שינוי במחשב'};b.notes[1]={text:'שינוי בטלפון'};
  await mac.save(a);await mac.sync();await phone.save(b);await phone.sync();
  assert.equal(phone.state.notes[1].text,'שינוי במחשב');
  assert(Object.values(phone.state.conflicts).some(c=>c.local?.text==='שינוי בטלפון'&&c.remote?.text==='שינוי במחשב'));
  await phone.sync();await mac.sync();
  assert(Object.values(mac.state.conflicts).some(c=>c.local?.text==='שינוי בטלפון'));
  const c=structuredClone(mac.state);delete c.notes[1];await mac.save(c);await mac.sync();await phone.sync();
  assert.equal(phone.state.notes[1],undefined);
  assert.equal(mac.status.cloud,'synced');
});
test('offline edits stay local and synchronize after reconnection',async()=>{
  browser();const fake=fakeClaude();
  const s=await store('offline','mac',device(fake));navigator.onLine=false;
  const state=structuredClone(s.state);state.exercises.x={completed:false,steps:{0:true},reflection:'מסקנה מהשטח'};
  await s.save(state);await s.sync();assert.equal(s.status.cloud,'offline');assert(s.pending.size>0);
  navigator.onLine=true;await s.sync();
  assert.equal(fake.docs.get('records/exercise:x').value.reflection,'מסקנה מהשטח');
});
test('write-ahead journal recovers a keystroke even when the first database write fails',async()=>{
  browser();const s=await store('wal'),real=s.db.transaction.bind(s.db);
  s.db.transaction=()=>{throw new Error('Temporary database failure');};
  const state=structuredClone(s.state);state.notes[5]={text:'השינוי האחרון לפני הסגירה'};
  assert.equal(await s.save(state),false);s.db.transaction=real;
  const reopened=await store('wal');
  assert.equal(reopened.state.notes[5].text,'השינוי האחרון לפני הסגירה');
});
test('rapid successive writes in one tab do not create false conflicts',async()=>{
  browser();const s=await store('fast');
  const a=structuredClone(s.state);a.notes[1]={text:'א'};
  const writeA=s.save(a);
  const b=structuredClone(a);b.notes[1]={text:'אב'};
  const writeB=s.save(b);
  await Promise.all([writeA,writeB]);await s.reloadLocal();
  assert.equal(s.state.notes[1].text,'אב');
  assert.equal(Object.keys(s.state.conflicts).length,0);
});

const post=(run,path,body)=>run(path,{method:'POST',body:JSON.stringify(body)});
test('a new device receives stored progress and never overwrites it with defaults',async()=>{
  browser();const fake=fakeClaude({cachedFirst:true}),a=await store('one','one',device(fake));
  const s=structuredClone(a.state);s.settings.theme='light';s.progress.lessons[11]={status:'completed'};await a.save(s);await a.sync();
  const b=await store('two','two',device(fake));await b.sync();
  assert.equal(b.state.progress.lessons[11].status,'completed');assert.equal(b.state.settings.theme,'light');
  assert.equal(Object.keys(b.state.conflicts).length,0);assert.equal(b.pending.size,0);
  assert(![...fake.docs.keys()].some(k=>k.startsWith('records/device')));
});
test('nothing is written until the stored state is confirmed',async()=>{
  browser();const fake=fakeClaude({cachedFirst:true});fake.state.silent=true;
  const s=await store('silent','x',device(fake,30));const n=structuredClone(s.state);n.notes[1]={text:'ממתין'};await s.save(n);await s.sync();
  assert.equal(fake.writes(),0);assert.equal(s.status.cloud,'error');assert(s.pending.size>0);assert.equal(s.state.notes[1].text,'ממתין');
});
test('an interrupted save stays queued and completes later',async()=>{
  browser();const fake=fakeClaude(),s=await store('retry','x',device(fake));await s.sync();
  fake.state.fail={code:'unavailable'};const n=structuredClone(s.state);n.notes[2]={text:'לא לאבד'};await s.save(n);await s.sync();
  assert.equal(s.status.cloud,'error');assert(s.pending.size>0);
  fake.state.fail=null;await s.sync();assert.equal(fake.docs.get('records/note:2').value.text,'לא לאבד');assert.equal(s.status.cloud,'synced');
});
test('one oversized item does not block the others',async()=>{
  browser();const fake=fakeClaude(),s=await store('big','x',device(fake));
  const n=structuredClone(s.state);n.notes[1]={text:'א'.repeat(200000)};n.notes[2]={text:'קצר'};await s.save(n);await s.sync();
  assert.equal(fake.docs.get('records/note:2').value.text,'קצר');assert.equal(s.status.cloud,'error');assert.match(s.status.error,/גדול מדי/);assert.equal(s.state.notes[1].text.length,200000);
});
test('without a database the app keeps working locally',async()=>{
  browser();const s=await store('none','x',createClaudeCloud({use:async()=>null}));const n=structuredClone(s.state);n.notes[1]={text:'מקומי'};
  assert.equal(await s.save(n),true);await s.sync();assert.equal(s.status.cloud,'signed_out');assert.equal(s.state.notes[1].text,'מקומי');
});
test('backups are split, verified, idempotent per day and detect damage',async()=>{
  const fake=fakeClaude(),run=device(fake);
  await post(run,'/api/sync',{operations:[1,2,3].map(i=>({id:'op-'+i,key:'note:'+i,value:{text:'שלום 😀 '.repeat(9000)},deleted:false,baseRevision:0,createdAt:'2026'}))});
  const a=await post(run,'/api/backups',{reason:'daily'}),b=await post(run,'/api/backups',{reason:'daily'});
  assert(a.verified&&a.parts>1);assert.equal(a.checksum,b.checksum);assert.equal((await run('/api/backups')).backups.length,1);
  assert.equal((await run('/api/backups/'+a.id)).records.length,3);
  fake.docs.get('backups/'+a.id+'/parts/p0').text='x';await assert.rejects(run('/api/backups/'+a.id),/התקינות/);
});
test('note versions are kept and limited',async()=>{
  const fake=fakeClaude(),run=device(fake);
  for(const [i,text] of [['a','טקסט ארוך ומפורט מאוד'],['b','טקסט ארוך ומפורט מאוד!'],['c','קצר'],['d','']].entries())await post(run,'/api/sync',{operations:[{id:'v'+i,key:'note:1',value:{text:text[1]},deleted:false,baseRevision:i,createdAt:'2026'}]});
  const {versions}=await run('/api/history?key=note%3A1');assert(versions.some(v=>v.value.text==='טקסט ארוך ומפורט מאוד'));assert(versions.length>=2&&versions.length<=31);
});
test('retention keeps thirty days and then weekly copies up to eight weeks',()=>{
  let rows=[];const day=86400000,start=Date.parse('2026-01-01T09:00:00Z');
  for(let i=0;i<120;i++){const now=start+i*day;rows.push({id:'d'+i,reason:'daily',created_at:new Date(now).toISOString()});const gone=new Set(expiredBackups(rows,now));rows=rows.filter(r=>!gone.has(r));}
  const ages=rows.map(r=>119-Number(r.id.slice(1)));assert.equal(ages.filter(a=>a<=30).length,31);
  const older=ages.filter(a=>a>30);assert(older.length>=3&&older.length<=4,String(older));assert(Math.max(...older)<=56);
});
test('record keys become safe and distinct database ids',()=>{
  const keys=['bookmark:section:12:מושגים','a/b','a~2Fb','video:1:Ow7w7FUAkdk','x'.repeat(300),'x'.repeat(299)+'y'];
  const ids=keys.map(docId);assert.equal(new Set(ids).size,keys.length);ids.forEach(i=>assert.match(i,/^[A-Za-z0-9_\-:.~]{1,200}$/));
  assert.equal(splitText('😀'.repeat(50),7).join(''),'😀'.repeat(50));
});
