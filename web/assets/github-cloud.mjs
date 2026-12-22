// Online saving for the GitHub Pages edition: a private repository of the owner, reached from the
// browser with a key that opens only that repository. Answers the same requests as claude-cloud.mjs.
// Every save is one commit that moves the branch forward only, so two devices never overwrite each other.
import {docId,expiredBackups} from './claude-cloud.mjs';
const API='https://api.github.com';
const fail=(message,status=503)=>Object.assign(new Error(message),{status});
const copy=x=>JSON.parse(JSON.stringify(x));
const external=key=>key.startsWith('work:ps-image-');
const conflict=error=>error?.status===409||error?.status===422;
async function digest(text) {
  const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
export function parseRepository(text) {
  const match=String(text||'').trim().replace(/^https:\/\/github\.com\//i,'').replace(/(\.git)?\/*$/,'').match(/^([A-Za-z0-9-]{1,39})\/([\w.-]{1,100})$/);
  return match?match[1]+'/'+match[2]:null;
}
// Finds the key in whatever was pasted, or says what was pasted instead of it.
export function readKey(text) {
  const clean=String(text||'').replace(/[\s\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,'');
  const key=clean.match(/github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9]+/)?.[0];
  if(!clean)throw fail('שדה המפתח ריק. מעתיקים את המפתח מ־GitHub ומדביקים כאן.',400);
  if(!key&&/github\.com|^https?:|^www\./i.test(clean))throw fail('הודבק קישור במקום מפתח. המפתח מופיע ב־GitHub אחרי לחיצה על Generate token, ומתחיל ב־github_pat_.',400);
  if(!key)throw fail('זה לא מפתח של GitHub. המפתח מופיע אחרי לחיצה על Generate token, ומתחיל ב־github_pat_. ייתכן שהדפדפן מילא סיסמה שמורה.',400);
  if(key.startsWith('github_pat_')&&key.length<80)throw fail('הודבק רק חלק מהמפתח. ב־GitHub לוחצים על סמל ההעתקה שליד המפתח ומדביקים שוב.',400);
  return key;
}
// What one change does to the stored record: the answer for the sync engine, and the row to store (if any).
export function resolveOperation(current,op,now) {
  const answer=(accepted,record)=>({result:{id:op.id,accepted,record:record?copy(record):null},row:null});
  if(current?.opId===op.id)return answer(true,current);
  if(op.key.startsWith('device:'))return answer(true,{key:op.key,value:op.value??null,deleted:!!op.deleted,revision:(op.baseRevision||0)+1,updatedAt:op.createdAt,opId:op.id});
  if(op.key.startsWith('setting:')&&current&&!op.baseRevision)return answer(true,current);
  if(current&&current.revision!==(op.baseRevision||0))return answer(false,current);
  const row={key:op.key,value:op.deleted?null:op.value,deleted:!!op.deleted,revision:(current?.revision||0)+1,updatedAt:now,opId:op.id};
  return {result:{id:op.id,accepted:true,record:copy(row)},row};
}
export function addVersion(versions,before,now) {
  if(!before||before.deleted||!before.value?.text)return null;
  const latest=versions[0],cut=latest&&before.value.text.length<latest.value.text.length*.8;
  if(latest&&!cut&&Date.parse(now)-Date.parse(latest.savedAt)<120000)return null;
  return [{key:before.key,value:before.value,deleted:false,updatedAt:before.updatedAt,savedAt:now},...versions].slice(0,30);
}
export function createGithubCloud({storageKey,store=globalThis.localStorage,request=(...a)=>fetch(...a),now=()=>Date.now(),gap=60000}={}) {
  let access=null;try{access=JSON.parse(store.getItem(storageKey)||'null');}catch{access=null;}
  let repo=null,checkedAt=0,head=null,tree=null,etag=null,loaded=false,lastWrite=-Infinity,force=false,queue=Promise.resolve();
  let rows=new Map();const past=new Set();
  const reset=()=>{repo=null;checkedAt=0;head=null;tree=null;etag=null;loaded=false;lastWrite=-Infinity;rows=new Map();past.clear();};
  async function call(path,{method='GET',body,raw=false,headers={},allow=[]}={}) {
    let response;
    try {response=await request(API+path,{method,cache:'no-store',headers:{accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',authorization:'Bearer '+access.token,'x-github-api-version':'2022-11-28',...headers},...(body?{body:JSON.stringify(body)}:{})});}
    catch {throw fail('אין כרגע חיבור ל־GitHub. השינויים נשמרים במכשיר ויישלחו שוב.');}
    if(response.ok)return {status:response.status,etag:response.headers.get('etag'),data:raw?await response.text():await response.json()};
    if(allow.includes(response.status))return {status:response.status,etag:null,data:null};
    if(response.status===401)throw fail('מפתח הגישה שגוי, פג או בוטל. יש ליצור מפתח חדש ולהתחבר שוב.',401);
    if(response.status===429||(response.status===403&&(response.headers.get('x-ratelimit-remaining')==='0'||response.headers.get('retry-after'))))throw fail('GitHub ביקש להמתין מעט. השינויים שמורים במכשיר ויישלחו שוב.',429);
    if(response.status===403)throw fail('למפתח חסרה הרשאה. נדרש Contents: Read and write למאגר הנתונים.',403);
    if(response.status===404)throw fail('המאגר לא נמצא, או שהמפתח לא מאפשר גישה אליו.',404);
    throw fail('GitHub לא השלים את הפעולה. השינויים שמורים במכשיר ויישלחו שוב.',response.status);
  }
  const base=()=>'/repos/'+access.repo;
  const file=async(path,at=head)=>at?(await call(base()+'/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+at,{raw:true,allow:[404]})).data:null;
  async function open() {
    if(!access)throw fail('השמירה אונליין עוד לא חוברת. בינתיים הכול נשמר בדפדפן הזה.',401);
    if(repo&&now()-checkedAt<600000)return;
    const {data}=await call(base());
    // Personal notes must never land in a repository that anyone can read.
    if(data.private!==true)throw fail('המאגר הזה ציבורי. כדי להגן על ההערות וההתקדמות, השמירה פועלת רק עם מאגר פרטי.',403);
    repo={id:data.id,branch:data.default_branch||'main'};checkedAt=now();
  }
  async function load() {
    const ref=await call(base()+'/git/ref/heads/'+encodeURIComponent(repo.branch),{allow:[304,404,409],headers:etag?{'if-none-match':etag}:{}});
    if(ref.status===304)return;
    if(ref.status!==200){if(head)throw fail('ענף הנתונים לא נמצא. לא בוצע שינוי.');loaded=true;return;}
    const sha=ref.data.object.sha;
    if(sha===head||past.has(sha)){if(sha===head)etag=ref.etag;return;}
    const [commit,text]=await Promise.all([call(base()+'/git/commits/'+sha),file('records.json',sha)]);
    const next=new Map();
    if(text) {
      const list=JSON.parse(text).records;if(!Array.isArray(list))throw fail('קובץ הנתונים אינו תקין. לא בוצע שינוי.',409);
      for(const {file:where,...row} of list) {
        if(where) {
          const known=rows.get(row.key);
          if(known?.opId===row.opId)row.value=known.value;
          else {const content=await file(where,sha);if(!content)throw fail('תמונה שמורה חסרה במאגר. לא בוצע שינוי.',409);row.value=JSON.parse(content);}
        }
        next.set(row.key,row);
      }
    }
    if(head)past.add(head);
    rows=next;head=sha;tree=commit.data.tree.sha;etag=ref.etag;loaded=true;
  }
  async function commit(files,message) {
    if(!head) {
      const text='# Photography Academy\n\nנתוני הלמידה האישיים של אתר הלימוד. האתר מעדכן את הקבצים לבדו; אין לערוך אותם ואין להפוך את המאגר לציבורי.\n';
      const bytes=new TextEncoder().encode(text);let binary='';bytes.forEach(b=>{binary+=String.fromCharCode(b);});
      const made=await call(base()+'/contents/README.md',{method:'PUT',body:{message:'Start',content:btoa(binary),branch:repo.branch}});
      head=made.data.commit.sha;tree=made.data.commit.tree.sha;
    }
    const entries=Object.entries(files).map(([path,content])=>({path,mode:'100644',type:'blob',...(content===null?{sha:null}:{content})}));
    const made=(await call(base()+'/git/trees',{method:'POST',body:{base_tree:tree,tree:entries}})).data.sha;
    const sha=(await call(base()+'/git/commits',{method:'POST',body:{message,tree:made,parents:[head]}})).data.sha;
    await call(base()+'/git/refs/heads/'+encodeURIComponent(repo.branch),{method:'PATCH',body:{sha,force:false}});
    past.add(head);head=sha;tree=made;etag=null;lastWrite=now();force=false;
  }
  // Re-reads and redoes the change when another device saved in between.
  async function change(run) {
    for(let attempt=0;;attempt++) {
      await load();
      try{return await run();}
      catch(error){if(!conflict(error)||error.message==='stop'||attempt>=3)throw error;etag=null;}
    }
  }
  const pack=map=>JSON.stringify({version:1,records:[...map.values()].sort((a,b)=>a.key<b.key?-1:1).map(row=>external(row.key)&&!row.deleted?{...row,value:null,file:'images/'+docId(row.key)+'.json'}:row)},null,1)+'\n';
  const list=()=>[...rows.values()].map(copy);
  async function sync(operations) {
    await open();
    const wait=lastWrite+gap-now();
    // One commit a minute is plenty while a video plays; the changes are already safe on the device.
    if(operations.length&&!force&&loaded&&wait>0)return {results:[],records:list(),deferred:wait};
    return change(async()=>{
      const next=new Map(rows),files={},results=[],at=new Date(now()).toISOString();let changed=false;
      for(const op of operations) {
        const before=next.get(op.key)||null,{result,row}=resolveOperation(before,op,at);
        results.push(result);if(!row)continue;
        if(op.key.startsWith('note:')&&before) {
          const path='history/'+docId(op.key)+'.json',old=files[path]||await file(path),versions=addVersion(old?JSON.parse(old).versions:[],before,at);
          if(versions)files[path]=JSON.stringify({key:op.key,versions});
        }
        const path='images/'+docId(op.key)+'.json';
        if(external(op.key)) {
          if(!row.deleted)files[path]=JSON.stringify(row.value);
          else if(before&&!before.deleted)files[path]=null;
        }
        next.set(op.key,row);changed=true;
      }
      if(changed){files['records.json']=pack(next);await commit(files,'Save progress');rows=next;}
      return {results,records:list()};
    });
  }
  const index=async()=>{const text=await file('backups/index.json');return text?JSON.parse(text):[];};
  async function readBackup(id) {
    const meta=(await index()).find(b=>b.id===id),text=meta&&await file('backups/'+meta.id+'.json');
    if(!text)throw fail('הגיבוי לא נמצא.',404);
    if(await digest(text)!==meta.checksum)throw fail('בדיקת התקינות של הגיבוי נכשלה.');
    return JSON.parse(text);
  }
  async function backup(reason,legacy) {
    await open();
    const useful=legacy&&Object.keys(legacy).length,daily=reason==='daily';
    if(reason==='before-upgrade'&&!useful)return {id:'none',verified:true};
    return change(async()=>{
      const created_at=new Date(now()).toISOString(),id=daily?'daily-'+created_at.slice(0,10):'b-'+globalThis.crypto.randomUUID();
      const kept=await index(),old=kept.find(b=>b.id===id);if(old)return old;
      const records=list().filter(r=>!daily||!external(r.key));
      if(daily&&!records.length)return {id:'none',verified:true};
      const text=JSON.stringify({backupSchemaVersion:3,app:'photography-academy',createdAt:created_at,reason,records,...(useful?{legacy}:{})});
      const meta={id,reason,created_at,record_count:records.filter(r=>!r.deleted).length,checksum:await digest(text),verified:true};
      const all=[meta,...kept],gone=new Set(expiredBackups(all,now()).map(b=>b.id)),files={['backups/'+id+'.json']:text};
      gone.forEach(x=>{files['backups/'+x+'.json']=null;});
      files['backups/index.json']=JSON.stringify(all.filter(b=>!gone.has(b.id)),null,1)+'\n';
      const last=lastWrite;await commit(files,'Backup');lastWrite=last;
      await readBackup(id);return meta;
    });
  }
  async function answer(path,options) {
    const url=new URL(path,'https://local.invalid'),post=options.method==='POST',body=post?JSON.parse(options.body||'{}'):{};
    if(url.pathname==='/api/session'){await open();return {signedIn:true,userId:'github-'+repo.id,email:'',protocol:3};}
    if(url.pathname==='/api/sync')return sync(post?body.operations:[]);
    if(url.pathname==='/api/backups'&&post)return backup(String(body.reason||'manual').slice(0,80),body.legacy);
    await open();await load();
    if(url.pathname==='/api/backups')return {backups:(await index()).slice(0,100)};
    if(url.pathname.startsWith('/api/backups/'))return readBackup(decodeURIComponent(url.pathname.split('/').at(-1)));
    if(url.pathname==='/api/history') {
      const key=url.searchParams.get('key'),text=await file('history/'+docId(key)+'.json'),current=rows.get(key);
      return {versions:[...(current&&!current.deleted?[copy(current)]:[]),...(text?JSON.parse(text).versions:[])]};
    }
    throw fail('הפעולה לא נמצאה.',404);
  }
  // One request at a time: the head, the rows and the branch always belong together.
  const cloud=(path,options={})=>{const run=queue.then(()=>answer(path,options));queue=run.catch(()=>{});return run;};
  cloud.flush=()=>{force=true;};
  cloud.info=()=>access?{repo:access.repo}:null;
  cloud.connect=async(where,token)=>{
    const target=parseRepository(where),key=readKey(token);
    if(!target)throw fail('יש לכתוב את המאגר בצורה שם־משתמש/שם־מאגר.',400);
    const run=queue.then(async()=>{
      const before=access;reset();access={repo:target,token:key};
      try{await open();await load();store.setItem(storageKey,JSON.stringify(access));}
      catch(error){access=before;reset();throw error;}
    });
    queue=run.catch(()=>{});return run;
  };
  cloud.disconnect=()=>{access=null;reset();store.removeItem(storageKey);};
  return cloud;
}
