// In-memory stand-in for the artifact database, with the same limits the sync layer relies on.
export function fakeClaude({id='owner',cachedFirst=false}={}) {
  const docs=new Map(),listeners=new Set();let writes=0;const state={fail:null,silent:false};
  const seg=p=>p.split('/');
  const check=(p,even)=>{const s=seg(p);if((s.length%2===0)!==even||s.some(x=>!/^[A-Za-z0-9_\-.~:@+]+$/.test(x)||x==='.'||x==='..'||x.length>200))throw new TypeError('bad path '+p);};
  const snap=(p,cache=false)=>({id:seg(p).at(-1),exists:docs.has(p),data:()=>docs.has(p)?JSON.parse(JSON.stringify(docs.get(p))):undefined,metadata:{fromCache:cache,hasPendingWrites:false}});
  const query=(c,cache=false)=>({docs:cache?[]:[...docs.keys()].filter(p=>p.startsWith(c+'/')&&seg(p).length===seg(c).length+1).map(p=>snap(p)),metadata:{fromCache:cache}});
  const notify=p=>listeners.forEach(l=>{if(seg(p).slice(0,-1).join('/')===l.c)queueMicrotask(()=>l.next(query(l.c)));});
  const write=async(p,data)=>{await null;if(state.fail)throw state.fail;if(data&&new TextEncoder().encode(JSON.stringify(data)).length>262144)throw {code:'invalid_argument'};writes++;if(data)docs.set(p,JSON.parse(JSON.stringify(data)));else docs.delete(p);notify(p);};
  const db={
    doc(p){check(p,true);return {id:seg(p).at(-1),path:p,get:async()=>snap(p),set:d=>write(p,d),delete:()=>write(p,null)};},
    collection(c){check(c,false);return {path:c,doc:i=>db.doc(c+'/'+i),get:async()=>query(c),onSnapshot(next){const l={c,next};listeners.add(l);if(cachedFirst)queueMicrotask(()=>next(query(c,true)));if(!state.silent)setTimeout(()=>next(query(c)),5);return()=>listeners.delete(l);}};}
  };
  return {docs,state,writes:()=>writes,use:async name=>name==='db'?db:name==='user'?{id:async()=>id}:null};
}
