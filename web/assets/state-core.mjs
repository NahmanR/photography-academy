// Pure transformations shared by the application and regression tests.
export const VERSION = 3;
const copy = x => x == null ? x : JSON.parse(JSON.stringify(x));
export const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const safe = key => !['__proto__','constructor','prototype'].includes(key);
export function flatten(state, device = 'default') {
  const rows = {};
  const addMap = (prefix,map) => Object.entries(map || {}).forEach(([k,v]) => { if(safe(k)) rows[prefix+':'+k]=copy(v); });
  addMap('lesson',state.progress?.lessons);
  addMap('video',state.progress?.videos);
  addMap('note',state.notes);
  addMap('exercise',state.exercises);
  addMap('review',state.reviews);
  addMap('work',state.workbench);
  addMap('conflict',state.conflicts);
  (state.bookmarks || []).forEach(x => rows['bookmark:'+x.key]=copy(x));
  for (const key of ['lastVisited','lastWatched']) {
    if(state.progress?.[key]) rows['resume:'+key]=copy(state.progress[key]);
    addMap('resume:'+key+'ByCourse',state.progress?.[key+'ByCourse']);
  }
  Object.entries(state.settings || {}).forEach(([k,v]) => {
    if(safe(k)) rows[(k==='theme'?'setting:':'device:'+device+':')+k]=copy(v);
  });
  return rows;
}
export function inflate(records, defaults, device='default') {
  const state=copy(defaults);
  state.schemaVersion=VERSION;
  state.notes={}; state.bookmarks=[]; state.exercises={}; state.reviews={}; state.workbench={}; state.conflicts={};
  state.progress={...state.progress,lessons:{},videos:{},lastVisited:null,lastVisitedByCourse:{},lastWatched:null,lastWatchedByCourse:{}};
  const maps={lesson:state.progress.lessons,video:state.progress.videos,note:state.notes,exercise:state.exercises,review:state.reviews,work:state.workbench,conflict:state.conflicts};
  Object.values(records).forEach(row=>{
    if(row.deleted) return;
    const split=row.key.indexOf(':'), kind=row.key.slice(0,split), id=row.key.slice(split+1), value=copy(row.value);
    if(!safe(id)) return;
    if(maps[kind]) maps[kind][id]=value;
    else if(kind==='bookmark') state.bookmarks.push(value);
    else if(kind==='setting') state.settings[id]=value;
    else if(kind==='device' && id.startsWith(device+':')) state.settings[id.slice(device.length+1)]=value;
    else if(kind==='resume') {
      const courseMarker=id.indexOf('ByCourse:');
      if(courseMarker>=0) {
        const field=id.slice(0,courseMarker)+'ByCourse', course=id.slice(courseMarker+9);
        if(safe(course)) state.progress[field][course]=value;
      } else if(['lastVisited','lastWatched'].includes(id)) state.progress[id]=value;
    }
  });
  return state;
}
export function changesBetween(before,after) {
  return [...new Set([...Object.keys(before),...Object.keys(after)])]
    .filter(key=>!equal(before[key],after[key]))
    .map(key=>({key,value:after[key]===undefined?null:copy(after[key]),deleted:after[key]===undefined}));
}
export function parseTimeTokens(text, fallbackVideo) {
  return String(text || '').split(/(\[\[time:(?:[A-Za-z0-9_-]{11}:)?\d+\]\])/g).map(text=>{
    const m=text.match(/^\[\[time:(?:([A-Za-z0-9_-]{11}):)?(\d+)\]\]$/);
    return m?{videoId:m[1]||fallbackVideo,seconds:Number(m[2])}:{text};
  });
}
// Never silently overwrite a different nonempty imported note or explicit status.
export function mergeBackup(current, imported) {
  const out=copy(current), conflicts=[];
  const mergeMap=(dst,src,kind)=>{
    Object.entries(src || {}).forEach(([id,value])=>{
      if(!safe(id)) return;
      const old=dst[id];
      if(old===undefined || equal(old,value)) {dst[id]=copy(value);return;}
      const sameContent=kind==='note'?old.text===value.text:kind==='lesson'?old.status===value.status:false;
      if(sameContent) return;
      if(['note','lesson','exercise','work'].includes(kind)) {
        conflicts.push({key:kind+':'+id,local:copy(old),remote:copy(value),source:'import'});
        return;
      }
      if(new Date(value?.updatedAt||0)>new Date(old?.updatedAt||0)) dst[id]=copy(value);
    });
  };
  out.progress={...out.progress,lessons:{...out.progress.lessons},videos:{...out.progress.videos}};
  mergeMap(out.progress.lessons,imported.progress?.lessons,'lesson');
  mergeMap(out.progress.videos,imported.progress?.videos,'video');
  for(const [id,value] of Object.entries(out.progress.videos)) {
    const points=[current.progress?.videos?.[id]?.furthestTime,imported.progress?.videos?.[id]?.furthestTime].filter(Number.isFinite);
    if(points.length) out.progress.videos[id]={...value,furthestTime:Math.max(...points)};
  }
  const newest=(a,b)=>!b?a:!a||(Date.parse(b.updatedAt)||0)>(Date.parse(a.updatedAt)||0)?copy(b):a;
  for(const field of ['lastVisited','lastWatched']) {
    out.progress[field]=newest(out.progress[field],imported.progress?.[field])||null;
    const map={...out.progress[field+'ByCourse']};
    for(const [course,entry] of Object.entries(imported.progress?.[field+'ByCourse']||{})) if(safe(course)) map[course]=newest(map[course],entry);
    out.progress[field+'ByCourse']=map;
  }
  for(const [field,kind] of [['notes','note'],['exercises','exercise'],['workbench','work']]) {
    out[field]={...(out[field]||{})}; mergeMap(out[field],imported[field],kind);
  }
  out.reviews={...out.reviews,...imported.reviews};
  const bookmarks=new Map((out.bookmarks||[]).map(x=>[x.key,x]));
  (imported.bookmarks||[]).forEach(x=>{if(!bookmarks.has(x.key)) bookmarks.set(x.key,copy(x));});
  out.bookmarks=[...bookmarks.values()];
  return {state:out,conflicts};
}
