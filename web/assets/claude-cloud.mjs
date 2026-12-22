// Cloud side of the private edition: the artifact's own database, behind the same
// requests the sync engine in storage.mjs already makes (session, sync, history, backups).
const DAY=86400000,PART=60000;
const fail=(message,status=503)=>Object.assign(new Error(message),{status});
const live_=x=>JSON.parse(JSON.stringify(x));
// Database ids take only some characters; keys may hold any.
export function docId(key) {
  const id=String(key).replace(/~/g,'~7E').replace(/[^A-Za-z0-9_\-:.~]/gu,c=>encodeURIComponent(c).replace(/%/g,'~'));
  if(id.length<=180&&id!=='.'&&id!=='..')return id;
  let h=5381;for(const c of String(key))h=(h*33^c.codePointAt(0))>>>0;
  return id.slice(0,160)+'~~'+h.toString(36);
}
export function splitText(text,size=PART) {
  const parts=[];
  for(let i=0;i<text.length;){let end=Math.min(text.length,i+size);const c=text.charCodeAt(end-1);if(end<text.length&&c>=0xd800&&c<=0xdbff)end--;parts.push(text.slice(i,end));i=end;}
  return parts;
}
// Daily copies: every one for 30 days, then the newest of each calendar week up to 8 weeks.
export function expiredBackups(rows,now=Date.now()) {
  const weeks=new Set(),old=[];let others=0;
  for(const row of [...rows].sort((a,b)=>b.created_at.localeCompare(a.created_at))) {
    if(row.reason!=='daily'){if(++others>60)old.push(row);continue;}
    const time=Date.parse(row.created_at),age=(now-time)/DAY,week=Math.floor(time/DAY/7);
    if(age<=30||(age<=56&&!weeks.has(week)))weeks.add(week);else old.push(row);
  }
  return old;
}
async function digest(text) {
  const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
async function pool(items,size,run) {
  const queue=[...items];await Promise.all(Array.from({length:size},async()=>{while(queue.length)await run(queue.shift());}));
}
export function createClaudeCloud({use=name=>globalThis.claude?.use?.(name)??null,wait=10000}={}) {
  let connection=null,confirmed=false,dead=false;
  const rows=new Map(),waiting=new Set();
  const connect=()=>connection||=(async()=>{
    const [db,user]=await Promise.all([use('db'),use('user')]);
    const id=await user?.id?.();
    if(!db||!id)throw fail('השמירה בענן אינה זמינה בתצוגה הזאת. הנתונים נשמרים בינתיים בדפדפן.',401);
    db.collection('records').onSnapshot(snap=>{
      for(const doc of snap.docs){const row=doc.data();if(row?.key&&(row.revision||0)>=(rows.get(row.key)?.revision||0))rows.set(row.key,row);}
      if(!snap.metadata.fromCache){confirmed=true;waiting.forEach(done=>done());waiting.clear();}
    },()=>{dead=true;confirmed=false;connection=null;waiting.forEach(done=>done());waiting.clear();});
    return {db,id};
  })().catch(error=>{connection=null;throw error;});
  // Never write before the stored state has been confirmed: a cached or missing read is not proof that nothing is stored.
  async function open() {
    dead=false;const session=await connect();
    if(!confirmed)await new Promise(done=>{waiting.add(done);setTimeout(done,wait);});
    if(!confirmed||dead)throw fail('הענן לא ענה עדיין. השינויים נשמרים במכשיר ויישלחו שוב.');
    return session;
  }
  const list=()=>[...rows.values()].map(live_);
  const explain=error=>fail(error?.code==='quota_exceeded'?'מקום האחסון בענן מלא. יש לייצא גיבוי ולמחוק תמונות או גיבויים ישנים.':error?.code==='invalid_argument'?'פריט אחד גדול מדי לשמירה בענן ונשאר במכשיר. כדאי לקצר אותו.':'השמירה בענן לא הושלמה. המידע נשמר במכשיר ויישלח שוב.');
  async function keepHistory(db,before,now) {
    if(!before||before.deleted||!before.value?.text)return;
    const ref=db.doc('history/'+docId(before.key)),snap=await ref.get(),versions=snap.exists?[...snap.data().versions]:[];
    // One version per two minutes of typing, or whenever text was cut.
    const latest=versions[0],cut=latest&&before.value.text.length<latest.value.text.length*.8;
    if(latest&&!cut&&Date.parse(now)-Date.parse(latest.savedAt)<120000)return;
    versions.unshift({key:before.key,value:before.value,deleted:false,updatedAt:before.updatedAt,savedAt:now});
    while(versions.length>30||(versions.length>1&&new TextEncoder().encode(JSON.stringify(versions)).length>200000))versions.pop();
    await ref.set({key:before.key,versions});
  }
  async function apply(db,op) {
    const current=rows.get(op.key)||null;
    if(current?.opId===op.id)return {id:op.id,accepted:true,duplicate:true,record:live_(current)};
    // Panel layout belongs to one device and is not worth a cloud document.
    if(op.key.startsWith('device:'))return {id:op.id,accepted:true,record:{key:op.key,value:op.value??null,deleted:!!op.deleted,revision:(op.baseRevision||0)+1,updatedAt:op.createdAt,opId:op.id}};
    // A browser opened for the first time holds defaults only: the stored preference wins, without a conflict.
    if(op.key.startsWith('setting:')&&current&&!op.baseRevision)return {id:op.id,accepted:true,record:live_(current)};
    if((current?.revision||0)!==(op.baseRevision||0)&&current)return {id:op.id,accepted:false,record:live_(current)};
    const now=new Date().toISOString();
    const row={key:op.key,value:op.deleted?null:op.value,deleted:!!op.deleted,revision:(current?.revision||0)+1,updatedAt:now,opId:op.id};
    if(op.key.startsWith('note:'))await keepHistory(db,current,now);
    await db.doc('records/'+docId(op.key)).set(live_(row));
    if((rows.get(op.key)?.revision||0)<=row.revision)rows.set(op.key,row);
    return {id:op.id,accepted:true,record:live_(row)};
  }
  async function sync(operations=[]) {
    const {db}=await open(),results=[];let problem=null;
    await pool(operations,4,async op=>{
      if(problem&&problem.code!=='invalid_argument')return;
      try{results.push(await apply(db,op));}catch(error){problem=error;}
    });
    if(problem&&!results.length)throw explain(problem);
    return {results,records:list(),problem:problem?explain(problem).message:''};
  }
  const backupRows=async db=>(await db.collection('backups').get()).docs.map(d=>d.data()).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  async function readBackup(db,meta) {
    let text='';for(let i=0;i<meta.parts;i++){const part=await db.doc('backups/'+meta.id+'/parts/p'+i).get();if(!part.exists)throw fail('קובץ הגיבוי אינו שלם.',404);text+=part.data().text;}
    if(await digest(text)!==meta.checksum)throw fail('בדיקת התקינות של הגיבוי נכשלה.',409);
    return JSON.parse(text);
  }
  async function removeBackup(db,meta) {
    for(let i=0;i<meta.parts;i++)await db.doc('backups/'+meta.id+'/parts/p'+i).delete();
    await db.doc('backups/'+meta.id).delete();
  }
  async function backup(reason,legacy) {
    const {db}=await open(),created_at=new Date().toISOString(),daily=reason==='daily';
    const useful=legacy&&Object.keys(legacy).length;
    if(reason==='before-upgrade'&&!useful)return {id:'none',verified:true};
    const id=daily?'daily-'+created_at.slice(0,10):'b-'+crypto.randomUUID();
    if(daily){const old=await db.doc('backups/'+id).get();if(old.exists&&old.data().verified)return old.data();}
    // Preview pictures stay in the records themselves; daily copies skip them so they do not fill the database.
    const records=list().filter(r=>!daily||!r.key.startsWith('work:ps-image-'));
    if(daily&&!records.length)return {id:'none',verified:true};
    const text=JSON.stringify({backupSchemaVersion:3,app:'photography-academy',createdAt:created_at,reason,records,...(useful?{legacy}:{})});
    const parts=splitText(text),checksum=await digest(text);
    try{for(let i=0;i<parts.length;i++)await db.doc('backups/'+id+'/parts/p'+i).set({text:parts[i]});}catch(error){throw explain(error);}
    const meta={id,reason,created_at,record_count:records.filter(r=>!r.deleted).length,checksum,parts:parts.length,verified:true};
    await readBackup(db,meta);await db.doc('backups/'+id).set(meta);
    for(const old of expiredBackups(await backupRows(db)))await removeBackup(db,old);
    return meta;
  }
  return async function cloud(path,options={}) {
    const url=new URL(path,'https://local.invalid'),post=options.method==='POST',body=post?JSON.parse(options.body||'{}'):{};
    if(url.pathname==='/api/session')return {signedIn:true,userId:(await connect()).id,email:'',protocol:3};
    if(url.pathname==='/api/sync')return sync(post?body.operations:[]);
    if(url.pathname==='/api/backups')return post?backup(String(body.reason||'manual').slice(0,80),body.legacy):{backups:(await backupRows((await open()).db)).slice(0,100)};
    if(url.pathname.startsWith('/api/backups/')) {
      const {db}=await open(),meta=await db.doc('backups/'+decodeURIComponent(url.pathname.split('/').at(-1))).get();
      if(!meta.exists)throw fail('הגיבוי לא נמצא.',404);return readBackup(db,meta.data());
    }
    if(url.pathname==='/api/history') {
      const key=url.searchParams.get('key'),{db}=await open(),snap=await db.doc('history/'+docId(key)).get(),current=rows.get(key);
      return {versions:[...(current&&!current.deleted?[live_(current)]:[]),...(snap.exists?live_(snap.data().versions):[])]};
    }
    throw fail('הפעולה לא נמצאה.',404);
  };
}
