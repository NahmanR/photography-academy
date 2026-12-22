import {VERSION,flatten,inflate,changesBetween,equal} from './state-core.mjs';
import {PUBLIC_EDITION,STORAGE} from './edition.mjs';
const id=()=>crypto.randomUUID();
const clone=x=>JSON.parse(JSON.stringify(x));
// Keep offline batches bounded when study previews contain image data.
export function selectSyncOperations(groups,records,byteLimit=4*1024*1024) {
  const selected=[];let bytes=0;
  for(const group of groups.values()) {
    const op={...(group.find(op=>op.id===records[op.key]?.opId)||group.at(-1)),baseRevision:records[group[0].key]?.revision||group[0].baseRevision};
    const size=new TextEncoder().encode(JSON.stringify(op)).length;
    if(selected.length && (selected.length>=100 || bytes+size>byteLimit))break;
    selected.push({group,op});bytes+=size;
  }
  return selected;
}
const requestValue=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const completed=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('שמירה בוטלה'));});
function openDB(name) {
  return new Promise((resolve,reject)=>{
    let settled=false;
    const timeout=setTimeout(()=>{settled=true;reject(new Error('פתיחת האחסון התעכבה. נעשה שימוש בשמירה מקומית חלופית.'));},2000);
    let request;
    try{request=indexedDB.open(name,2);}catch(error){clearTimeout(timeout);reject(error);return;}
    request.onupgradeneeded=()=>{
      const db=request.result;
      for(const name of ['records','outbox','backups','meta','history']) if(!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:name==='records'?'key':'id'});
    };
    request.onsuccess=()=>{clearTimeout(timeout);if(settled){request.result.close();return;}settled=true;resolve(request.result);};
    request.onerror=()=>{clearTimeout(timeout);settled=true;reject(request.error);};
    request.onblocked=()=>{clearTimeout(timeout);settled=true;reject(new Error('יש לסגור לשונית ישנה ולנסות שוב'));};
  });
}
export class AcademyStore extends EventTarget {
  constructor(options={}) {
    super();this.options={...options,localOnly:PUBLIC_EDITION};this.tabId=id(); this.records={};this.baseline={};this.state=null;this.pending=new Map();this.db=null;
    this.status={local:'loading',cloud:this.options.localOnly?'local_only':'connecting',pending:0,lastSync:null,error:'',session:null};
    this.busy=false;this.timer=null;this.backups=[];
    try {this.device=options.deviceId||localStorage.getItem(STORAGE.device)||id();localStorage.setItem(STORAGE.device,this.device);} catch {this.device=id();}
    try{this.channel=typeof BroadcastChannel==='function'?new BroadcastChannel(STORAGE.channel):null;}catch{this.channel=null;}
    if(this.channel) this.channel.onmessage=()=>this.reloadLocal();
    window.addEventListener('online',()=>this.sync());
    window.addEventListener('focus',()=>this.sync());
    window.addEventListener('offline',()=>{this.status.cloud=this.options.localOnly?'local_only':'offline';this.emitStatus();});
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)this.sync();
      else if(this.options.cloud?.flush&&this.pending.size){this.options.cloud.flush();this.sync();}
    });
    window.addEventListener('storage',e=>{if(e.key?.startsWith((STORAGE.prefix+'record:')))this.reloadLocal();});
  }
  emitStatus(){if(window.__ACADEMY_VOLATILE_STORAGE__&&this.options.localOnly){this.status.local='failed';this.status.error='הצפייה זמינה, אך הדפדפן אינו מאפשר שמירה קבועה. יש לפתוח בדפדפן רגיל או לייצא גיבוי לפני הסגירה.';}this.status.pending=this.pending.size;this.dispatchEvent(new Event('status'));}
  async all(store) {
    if(this.db) return requestValue(this.db.transaction(store).objectStore(store).getAll());
    if(store==='records') return Object.keys(localStorage).filter(k=>k.startsWith((STORAGE.prefix+'record:'))).map(k=>JSON.parse(localStorage.getItem(k)));
    if(store==='backups')return Object.keys(localStorage).filter(k=>k.startsWith(STORAGE.prefix+'backup:')).map(k=>JSON.parse(localStorage.getItem(k)));
    if(store==='history')return Object.keys(localStorage).filter(k=>k.startsWith(STORAGE.prefix+'history:')).flatMap(k=>{try{return JSON.parse(localStorage.getItem(k))||[];}catch{return [];}});
    return [];
  }
  async getMeta(name) {
    if(this.db) return (await requestValue(this.db.transaction('meta').objectStore('meta').get(name)))?.value;
    try{return JSON.parse(localStorage.getItem((STORAGE.prefix+'meta:')+name));}catch{return null;}
  }
  async meta(name,value) {
    if(this.db){const tx=this.db.transaction('meta','readwrite');tx.objectStore('meta').put({id:name,value});await completed(tx);}
    else localStorage.setItem((STORAGE.prefix+'meta:')+name,JSON.stringify(value));
  }
  async init(seed) {
    this.defaults=clone(seed);this.defaults.workbench={};this.defaults.conflicts={};
    try {this.db=await openDB(this.options.databaseName||STORAGE.database);}catch {this.status.error='אחסון מתקדם אינו זמין. נשמר עותק מקומי בסיסי; מומלץ לייצא גיבוי.';}
    const rows=await this.all('records'); this.records=Object.fromEntries(rows.map(r=>[r.key,r]));
    // Save all original bytes before interpreting or migrating them. Never overwrite the legacy key.
    if(!await this.getMeta('upgraded')) {
      const legacy={};
      for(const key of [STORAGE.state,STORAGE.snapshots,STORAGE.preUpgrade]) {
        const raw=localStorage.getItem(key);if(raw!==null)legacy[key]=raw;
      }
      await this.saveLocalBackup('before-upgrade',legacy);
      if(!rows.length) {
        const initial=flatten(seed,this.device);
        await this.writeChanges(Object.entries(initial).map(([key,value])=>({key,value,deleted:false})),false);
      }
      await this.meta('legacyBackup',legacy);
      await this.meta('upgraded',true);
    }
    if(this.db) {
      const outbox=await this.all('outbox');
      outbox.forEach(op=>this.pending.set(op.id,op));
    } else {
      Object.values(this.records).filter(r=>r.dirty).forEach(r=>this.pending.set(r.opId,{id:r.opId,key:r.key,value:r.value,deleted:r.deleted,baseRevision:r.revision||0,createdAt:r.updatedAt}));
    }
    // A tiny synchronous write-ahead journal protects the last keystroke on abrupt close.
    const recovered=Object.keys(localStorage).filter(k=>k.startsWith((STORAGE.prefix+'wal:'))).map(key=>{
      try{return {key,op:JSON.parse(localStorage.getItem(key))};}catch{return null;}
    }).filter(x=>x&&typeof x.op?.key==='string'&&x.op.key.length<400).sort((a,b)=>a.op.createdAt.localeCompare(b.op.createdAt)||(a.op.localOrder||0)-(b.op.localOrder||0));
    for(const item of recovered){
      const current=this.records[item.op.key];
      if(current?.opId!==item.op.id){
        if(current && current.updatedAt>=item.op.createdAt && !equal(current.value,item.op.value))
          await this.writeChanges([{key:'conflict:'+id(),value:{key:item.op.key,local:item.op.value,remote:current.value,source:'recovery',createdAt:new Date().toISOString()},deleted:false}],false);
        else await this.writeChanges([{key:item.op.key,value:item.op.value,deleted:!!item.op.deleted}],false);
      }
      localStorage.removeItem(item.key);
    }
    this.records=Object.fromEntries((await this.all('records')).map(r=>[r.key,r]));
    this.state=inflate(this.records,this.defaults,this.device);
    this.baseline=flatten(this.state,this.device);this.status.local='saved';
    this.emitStatus();
    if(!this.options.localOnly&&this.options.autoConnect!==false){this.timer=setInterval(()=>{if(!document.hidden)this.sync();},15000);setTimeout(()=>this.sync(),0);}
    if(this.options.localOnly) {
      this.pending.clear();
      const day=new Date().toISOString().slice(0,10);
      if(await this.getMeta('localDailyBackup')!==day){
        await this.saveLocalBackup('daily-local',this.state);
        await this.meta('localDailyBackup',day);
      }
    }
    return clone(this.state);
  }
  async saveLocalBackup(reason,data) {
    const backup={id:id(),reason,createdAt:new Date().toISOString(),data:clone(data)};
    if(this.db){const tx=this.db.transaction('backups','readwrite');tx.objectStore('backups').put(backup);await completed(tx);}
    else localStorage.setItem((STORAGE.prefix+'backup:')+backup.id,JSON.stringify(backup));
    return backup;
  }
  save(state) {
    const next=flatten(state,this.device),changes=changesBetween(this.baseline,next);
    if(!changes.length)return Promise.resolve(true);
    const beforeBaseline=this.baseline;
    this.baseline=clone(next);this.state=clone(state);this.status.local='saving';this.emitStatus();
    const writing=this.writeChanges(changes);
    this.latestWrite=writing;
    return writing.then(()=>{this.status.local='saved';this.emitStatus();clearTimeout(this.syncDebounce);this.syncDebounce=setTimeout(()=>this.sync(),900);return true;}).catch(error=>{this.baseline=beforeBaseline;this.status.local='failed';this.status.error='השמירה במכשיר נכשלה. יש לייצא גיבוי לפני סגירה.';this.emitStatus();return false;});
  }
  async writeChanges(changes,notify=true) {
    // Transactions update individual rows, so another tab cannot erase unrelated changes.
    const ops=changes.map(change=>{
      const previous=this.records[change.key];
      return {...change,id:id(),localOrder:this.localOrder=(this.localOrder||0)+1,baseRevision:previous?.revision||0,baseLocalOp:previous?.opId||null,createdAt:new Date().toISOString()};
    });
    for(const op of ops){try{localStorage.setItem((STORAGE.prefix+'wal:')+op.id,JSON.stringify(op));}catch{/* IndexedDB is still authoritative when localStorage is full. */}}
    if(this.db) {
      const tx=this.db.transaction(['records','outbox','history'],'readwrite'),done=completed(tx);
      for(const op of ops) {
        const store=tx.objectStore('records'),r=store.get(op.key);
        r.onsuccess=()=>{
          const previous=r.result;
          if(this.options.localOnly && previous && op.key.startsWith('note:') && !equal(previous.value,op.value)) {
            const history=tx.objectStore('history');
            history.put({...previous,id:id(),savedAt:op.createdAt,order:op.localOrder});
            const read=history.getAll();
            read.onsuccess=()=>read.result.filter(row=>row.key===op.key).sort((a,b)=>b.savedAt.localeCompare(a.savedAt)||(b.order||0)-(a.order||0)).slice(30).forEach(row=>history.delete(row.id));
          }
          if(previous && previous.opId!==op.baseLocalOp && previous.writer!==this.tabId && !equal(previous.value,op.value) && /^note:|^exercise:|^work:/.test(op.key)) {
            const conflictId=id(),conflict={key:'conflict:'+conflictId,value:{key:op.key,local:op.value,remote:previous.value,source:'tabs',createdAt:op.createdAt},deleted:false,revision:0,updatedAt:op.createdAt,opId:id(),dirty:!this.options.localOnly};
            store.put(conflict);
            const conflictOp={id:conflict.opId,key:conflict.key,value:conflict.value,deleted:false,baseRevision:0,createdAt:op.createdAt};
            if(!this.options.localOnly)tx.objectStore('outbox').put(conflictOp);
          }
          const row={key:op.key,value:op.value,deleted:op.deleted,revision:previous?.revision||op.baseRevision,updatedAt:op.createdAt,opId:op.id,writer:this.tabId,dirty:!this.options.localOnly};
          store.put(row);if(!this.options.localOnly)tx.objectStore('outbox').put(op);
        };
      }
      await done;
    } else {
      for(const op of ops) {
        const row={key:op.key,value:op.value,deleted:op.deleted,revision:op.baseRevision,updatedAt:op.createdAt,opId:op.id,writer:this.tabId,dirty:!this.options.localOnly};
        if(this.options.localOnly && op.key.startsWith('note:')) {
          const previous=this.records[op.key],key=STORAGE.prefix+'history:'+op.key;
          if(previous && !equal(previous.value,op.value)) {
            let history=[];try{history=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
            localStorage.setItem(key,JSON.stringify([{...previous,id:id(),savedAt:op.createdAt},...history].slice(0,30)));
          }
        }
        localStorage.setItem((STORAGE.prefix+'record:')+op.key,JSON.stringify(row));
      }
    }
    for(const op of ops){try{localStorage.removeItem((STORAGE.prefix+'wal:')+op.id);}catch{}}
    ops.forEach(op=>{this.records[op.key]={key:op.key,value:op.value,deleted:op.deleted,revision:this.records[op.key]?.revision||op.baseRevision,updatedAt:op.createdAt,opId:op.id,writer:this.tabId,dirty:!this.options.localOnly};if(!this.options.localOnly)this.pending.set(op.id,op);});
    if(notify)this.channel?.postMessage({changed:true});
  }
  async reloadLocal() {
    if(!this.defaults)return;
    const rows=await this.all('records');
    this.records=Object.fromEntries(rows.map(r=>[r.key,r]));
    if(this.db){this.pending.clear();(await this.all('outbox')).forEach(op=>this.pending.set(op.id,op));}
    this.refreshState('tab');
  }
  refreshState(source) {
    const before=this.state?flatten(this.state,this.device):{};
    this.state=inflate(this.records,this.defaults,this.device);this.baseline=flatten(this.state,this.device);
    if(!equal(before,this.baseline))this.dispatchEvent(new CustomEvent('change',{detail:{state:clone(this.state),source}}));this.emitStatus();
  }
  async api(path,options={}) {
    if(this.options.localOnly) {
      const request=new URL(path,'https://local.invalid');
      if(request.pathname==='/api/history' && (!options.method||options.method==='GET')) {
        const key=request.searchParams.get('key');
        return {versions:(await this.all('history')).filter(row=>row.key===key).sort((a,b)=>(b.savedAt||b.updatedAt).localeCompare(a.savedAt||a.updatedAt)).slice(0,30)};
      }
      throw new Error('גרסת השיתוף שומרת נתונים במכשיר בלבד ואינה מחוברת לענן.');
    }
    return this.options.cloud(path,options);
  }
  async sync() {
    if(this.options.localOnly){this.status.cloud='local_only';this.emitStatus();return;}
    if(this.busy||!this.defaults)return;
    if(!navigator.onLine){this.status.cloud=this.options.localOnly?'local_only':'offline';this.emitStatus();return;}
    this.busy=true;let retry=1000;
    try {
      await this.latestWrite;
      const session=await this.api('/api/session');
      const bound=await this.getMeta('account');
      if(bound && bound!==session.userId)throw new Error('נתוני המכשיר שייכים לחשבון אחר. יש לייצא אותם לפני מעבר חשבון.');
      if(!bound)await this.meta('account',session.userId);
      this.status.session=session;this.status.cloud='syncing';this.emitStatus();
      if(!await this.getMeta('cloudPreUpgrade')) {
        const legacy=await this.getMeta('legacyBackup');
        const b=await this.api('/api/backups',{method:'POST',body:JSON.stringify({reason:'before-upgrade',legacy:legacy||{}})});
        if(!b.verified)throw new Error('גיבוי המקור לא אומת');
        await this.meta('cloudPreUpgrade',b.id);
      }
      // Reload the shared outbox before sending; it may contain changes from another tab.
      if(this.db){this.pending.clear();(await this.all('outbox')).forEach(op=>this.pending.set(op.id,op));}
      this.records=Object.fromEntries((await this.all('records')).map(r=>[r.key,r]));
      const groups=new Map();
      for(const op of this.pending.values()){
        const group=groups.get(op.key)||[];group.push(op);groups.set(op.key,group);
      }
      const selected=selectSyncOperations(groups,this.records);
      const response=selected.length?await this.api('/api/sync',{method:'POST',body:JSON.stringify({operations:selected.map(x=>x.op)})}):await this.api('/api/sync');
      retry=response.deferred||1000;
      const byId=new Map((response.results||[]).map(result=>[result.id,result]));
      for(const {group,op} of selected) {
        const result=byId.get(op.id);
        if(!result)continue;
        if(result.accepted) await this.acknowledge(group,result.record);
        else {
          const remote=result.record;
          if(op.key.startsWith('video:')||op.key.startsWith('resume:')||op.key.startsWith('device:')) {
            // Stale background/offline playback never overrides a newer server checkpoint.
            await this.acknowledge(group,remote);
            if(op.key.startsWith('video:') && !op.deleted && op.value && !equal(op.value,remote?.value)) {
              const parts=op.key.split(':'), checkpointKey='work:'+id();
              await this.writeChanges([{key:checkpointKey,value:{id:checkpointKey.slice(5),type:'checkpoint',lessonId:Number(parts[1]),videoId:parts[2],seconds:op.value.lastTime||0,title:'נקודת צפייה ממכשיר נוסף',progress:op.value,updatedAt:op.createdAt},deleted:false}]);
            }
          } else {
            await this.acknowledge(group,remote);
            const same=equal(op.value,remote?.value)&&!!op.deleted===!!remote?.deleted;
            if(!same)await this.writeChanges([{key:'conflict:'+id(),value:{key:op.key,local:op.deleted?null:op.value,remote:remote?.deleted?null:remote?.value,source:'cloud',createdAt:new Date().toISOString()},deleted:false}]);
          }
        }
      }
      // Pull only clean rows. Never replace a newer unsent local edit.
      const dirtyKeys=new Set([...this.pending.values()].map(op=>op.key));
      if(this.db) {
        const tx=this.db.transaction('records','readwrite'),done=completed(tx),store=tx.objectStore('records');
        for(const row of response.records||[]) {
          const get=store.get(row.key);
          get.onsuccess=()=>{if(!get.result?.dirty&&!dirtyKeys.has(row.key))store.put({...row,dirty:false});};
        }
        await done;
      } else {
        for(const row of response.records||[])if(!dirtyKeys.has(row.key))localStorage.setItem((STORAGE.prefix+'record:')+row.key,JSON.stringify({...row,dirty:false}));
      }
      this.records=Object.fromEntries((await this.all('records')).map(r=>[r.key,r]));
      const today=new Date().toISOString().slice(0,10);
      if(!this.pending.size && await this.getMeta('dailyBackup')!==today) {
        const backup=await this.api('/api/backups',{method:'POST',body:JSON.stringify({reason:'daily'})});
        if(backup.verified)await this.meta('dailyBackup',today);
      }
      this.status.lastSync=new Date().toISOString();this.status.cloud=response.problem?'error':'synced';this.status.error=response.problem||'';this.refreshState('cloud');
      this.channel?.postMessage({changed:true});
    } catch(error) {
      this.status.cloud=error.status===401?'signed_out':navigator.onLine?'error':'offline';this.status.error=error.message;this.emitStatus();
    } finally {this.busy=false;clearTimeout(this.retryTimer);if(this.pending.size && this.status.cloud==='synced')this.retryTimer=setTimeout(()=>this.sync(),retry);}
  }
  async acknowledge(group,serverRecord) {
    const ids=new Set(group.map(op=>op.id)),key=group[0].key;
    if(this.db){
      const tx=this.db.transaction(['records','outbox','history'],'readwrite'),done=completed(tx),store=tx.objectStore('records'),get=store.get(key);
      group.forEach(op=>tx.objectStore('outbox').delete(op.id));
      get.onsuccess=()=>{
        const current=get.result;
        if(!current || ids.has(current.opId)) {
          if(serverRecord)store.put({...serverRecord,dirty:false});
          else store.delete(key);
        } else store.put({...current,revision:serverRecord?.revision||current.revision});
      };
      await done;
    }else if(serverRecord)localStorage.setItem((STORAGE.prefix+'record:')+key,JSON.stringify({...serverRecord,dirty:false}));
    group.forEach(op=>this.pending.delete(op.id));
    if(serverRecord)this.records[key]=serverRecord;
  }
  async backup(reason,state=null) {
    await this.latestWrite;
    const local=await this.saveLocalBackup(reason,state||this.state);
    if(!this.options.localOnly&&navigator.onLine&&this.status.session) {
      const cloud=await this.api('/api/backups',{method:'POST',body:JSON.stringify({reason,legacy:state?{state}:undefined})});
      return {...local,cloud};
    }
    return local;
  }
  async listBackups() {
    const local=await this.all('backups');
    let cloud=[];
    if(!this.options.localOnly&&navigator.onLine&&this.status.session)cloud=(await this.api('/api/backups')).backups;
    return {local,cloud};
  }
  dispose(){clearInterval(this.timer);clearTimeout(this.retryTimer);clearTimeout(this.syncDebounce);this.channel?.close();this.db?.close();}
  async localBackup(id) {
    const backup=(await this.all('backups')).find(row=>row.id===id);
    if(!backup)throw new Error('הגיבוי המקומי לא נמצא.');
    const rows=backup.data?.progress?Object.entries(flatten(backup.data,this.device)).map(([key,value])=>({key,value,deleted:false})):[];
    return {...backup,records:rows,legacy:rows.length?null:backup.data};
  }
  async cloudBackup(id){return this.api('/api/backups/'+encodeURIComponent(id));}
  async resolveConflict(conflictId,value) {
    const key='conflict:'+conflictId,conflict=this.records[key]?.value;
    if(!conflict)return;
    await this.writeChanges([{key:conflict.key,value,deleted:value===null},{key,value:null,deleted:true}]);
    this.records=Object.fromEntries((await this.all('records')).map(r=>[r.key,r]));this.refreshState('resolve');this.sync();
  }
  async restoreRecords(rows) {
    if(!Array.isArray(rows)||rows.length>10000)throw new Error('מבנה גיבוי לא תקין');
    for(const row of rows)if(!row||typeof row.key!=='string'||!/^(lesson|video|note|exercise|review|work|conflict|bookmark|resume|setting|device):[^\u0000-\u001f]{1,350}$/.test(row.key)||JSON.stringify(row).length>1100000)throw new Error('רשומה לא תקינה בגיבוי');
    await this.backup('before-restore',this.state);
    await this.writeChanges(rows.map(row=>({key:row.key,value:row.value,deleted:!!row.deleted})));
    this.records=Object.fromEntries((await this.all('records')).map(r=>[r.key,r]));this.refreshState('restore');this.sync();
  }
}
