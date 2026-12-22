import fs from 'node:fs';
import assert from 'node:assert/strict';
const version='photoshop-video-2',date='2026-11-12';
const groups=['01-04','05-08','09-12'].flatMap(range=>JSON.parse(fs.readFileSync('content/photoshop-video-'+range+'.json','utf8'))).sort((a,b)=>a.index-b.index);
const legacy=JSON.parse(fs.readFileSync('content/photoshop-legacy.json','utf8')).lessons;
const expected=[3,3,5,5,5,4,6,3,6,3,3,4];
assert.equal(groups.length,12);assert.equal(legacy.length,72);
const modules=[],lessons=[],videos=[],aliases={};
const duration=n=>n==null?'משך לא אומת':(n>=3600?Math.floor(n/3600)+':'+String(Math.floor(n/60)%60).padStart(2,'0'):Math.floor(n/60))+':'+String(n%60).padStart(2,'0');
const sourceNumbers=new Set(),videoIds=new Set();
for(const [index,group] of groups.entries()){
  assert.equal(group.lessons.length,expected[index],'Unexpected module lesson count: '+group.index);
  const module={id:400+group.index,number:String(group.index).padStart(2,'0'),title:group.title,level:group.lessons.at(-1).level,goals:[group.goal],category:'Photoshop',software:'Adobe Photoshop',lessonIds:[],lessonCount:group.lessons.length};
  for(const item of group.lessons){
    const content=structuredClone(item),displayNumber=lessons.length+1,oldNumbers=content.legacyNumbers.map(Number),number=oldNumbers[0];
    assert(oldNumbers.length&&oldNumbers.every(n=>n>=4001+(group.index-1)*6&&n<=4006+(group.index-1)*6),'Invalid continuity map');
    oldNumbers.forEach(n=>{assert(!sourceNumbers.has(n),'Legacy ID mapped twice');sourceNumbers.add(n);aliases[n]=number;});
    assert(content.objective&&content.theory.length>=2&&content.steps.length>=6&&content.summary.length>=3&&content.sources.length>0&&content.quiz.length>=2);
    const v=content.video;
    assert(/^[a-zA-Z0-9_-]{11}$/.test(v?.id)&&v.title&&v.channel,'Missing real video');assert(!videoIds.has(v.id),'Duplicate central video '+v.id);videoIds.add(v.id);
    assert(v.url==='https://www.youtube.com/watch?v='+v.id,'Direct URL mismatch');
    assert(v.durationSeconds==null||(Number.isInteger(v.durationSeconds)&&v.durationSeconds>0));
    assert(v.verification,'Video evidence required');
    const segments=Array.isArray(v.segments)?v.segments:[];for(const part of segments)assert(Number.isInteger(part.start)&&Number.isInteger(part.end)&&part.end>part.start&&part.end<=v.durationSeconds,'Invalid source chapter');
    const selectedSeconds=segments.length?segments.reduce((n,p)=>n+p.end-p.start,0):v.durationSeconds;
    const video={order:1,id:v.id,title:v.title,url:v.url,channel:v.channel,language:!v.language||v.language.toLowerCase()==='english'?'אנגלית':v.language,publishedAt:v.publishedDate||'לא אומת',level:content.level+' (הערכה פדגוגית)',fullDuration:duration(v.durationSeconds),fullDurationSeconds:v.durationSeconds,selectedDuration:duration(selectedSeconds),selectedDurationSeconds:selectedSeconds,content:v.summary,reason:v.why,recommendedParts:v.watchAdvice||'הסרטון המלא',segments,currencyNote:content.versionNote||'',verification:date+' · דף YouTube ומטא־דאטה של היוצר',verificationDetail:'אומתו כותרת, ערוץ, משך, זמינות והרשאת הטמעה במטא־דאטה. לא נטען שכל הסרטון נוגן ידנית; ניגון בפועל כפוף ל־YouTube ולמכשיר.',embeddable:v.embeddable===true,thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg',lessonIds:[number],courseIds:['photoshop']};
    content.quiz=content.quiz.map((q,i)=>{assert(q.options[q.correct]&&q.explanation);const target=(displayNumber*2+i)%q.options.length,shift=(q.correct-target+q.options.length)%q.options.length;return {...q,options:[...q.options.slice(shift),...q.options.slice(0,shift)],correct:target};});
    const exercise={...content.exercise,id:'psv2-ex-'+number};
    const lesson={id:'ps-video-'+number,number,displayNumber,moduleId:module.id,courseId:'photoshop',catalogVersion:version,legacyNumbers:oldNumbers,title:content.title,topic:content.objective,category:'Photoshop',software:'Adobe Photoshop',level:content.level,type:'ליבה',duration:duration(selectedSeconds),durationSeconds:selectedSeconds,unknownDurationCount:v.durationSeconds==null?1:0,videos:[video],concepts:content.terms.map(x=>x.term),conceptDefinitions:content.terms,learning:{principle:content.objective,professionalUse:content.videoContext||content.theory[0],analysis:content.theory[1]},importance:content.objective,prerequisites:lessons.length?[lessons.at(-1).number]:[],prerequisitesText:lessons.length?'מומלץ להכיר את השיעור הקודם במסלול. כל השיעורים פתוחים.':'אין צורך בניסיון קודם. צפייה בסרטון ולאחריה קריאה ותרגול ב־Photoshop למחשב.',summary:content.summary,additionalInfo:content.versionNote||'',references:content.sources,relatedLessons:[],connectionNext:'',exercises:[exercise],ps:content};
    module.lessonIds.push(number);lessons.push(lesson);videos.push(video);
  }
  const own=lessons.filter(l=>l.moduleId===module.id);module.durationSeconds=own.reduce((n,l)=>n+(l.durationSeconds||0),0);module.duration=duration(module.durationSeconds);module.unknownDurationCount=own.filter(l=>l.durationSeconds==null).length;
  module.exerciseLessonId=module.lessonIds.at(-1);module.exerciseTitle=group.lessons.at(-1).exercise.title;modules.push(module);
}
assert.equal(lessons.length,50);assert.equal(sourceNumbers.size,72);assert.equal(videoIds.size,50);
lessons.forEach((l,i)=>l.connectionNext=lessons[i+1]?'המשך: '+lessons[i+1].title+'. ההדגמה הבאה מרחיבה את העקרונות שנלמדו.':'סיימת את רצף 50 השיעורים. אפשר לחזור לכל סרטון ולכל שלב בפרויקט ולעדכן את העבודה.');
const references=[...new Map(lessons.flatMap(l=>l.references).map(r=>[r.url,r])).values()];
const total=videos.reduce((n,v)=>n+(v.selectedDurationSeconds||0),0),unknown=videos.filter(v=>v.fullDurationSeconds==null).length;
const data={schemaVersion:2,courseVersion:date+'-'+version,course:{id:'photoshop',label:'Adobe Photoshop',icon:'layers',title:'Adobe Photoshop | מהבסיס ועד לרמה מקצועית',description:'50 שיעורים המבוססים על 50 סרטוני YouTube נבחרים ב־12 מודולים. צפייה בהדגמות מקצועיות עם הסברים, תרגילים ומבחני הבנה בעברית; דגש על שכבות ומסכות, צבע, ריטוש ופוטומונטאז׳.',lessonCount:50,moduleCount:12,coreCount:50,enrichmentCount:0,uniqueVideoCount:50,totalDuration:duration(total),totalDurationSeconds:total,unknownDurationCount:unknown,sourceVerifiedAt:date,verificationDisclaimer:'כל שיעור נשען על סרטון YouTube אמיתי שנבחר לאחר השוואת מקורות. כותרות, ערוצים, משכים, זמינות והרשאת הטמעה נבדקו בדפי המקור ובמטא־דאטה של YouTube. הטמעה וניגון כפופים להרשאות YouTube, למיקום ולמכשיר. ההסברים והתרגילים בעברית הם מעטפת מקורית; הבדלי גרסה והשלמות מסומנים בכל שיעור.',learningMode:'צפייה מרכזית בסרטון, קריאה ותרגול עצמאי. צפייה, בדיקת הבנה והשלמת תרגיל נשמרות בנפרד.',weekCount:0,authored:true,videoBased:true},modules,lessons,videos,schedule:[],aliases,legacyLessons:legacy.map(l=>({...l,canonicalNumber:aliases[l.number]})),sources:videos.map(v=>({name:v.title,specialty:v.channel,contribution:v.content,why:v.reason,sourceUrl:v.url})),supplementarySources:references.map(r=>({name:r.title,why:'תיעוד ראשוני להשלמת ההדגמה ולבדיקת הבדלי גרסה.',sourceUrl:r.url})),gearReferences:[]};
fs.writeFileSync('web/assets/photoshop-data.js','window.PHOTOSHOP_COURSE = '+JSON.stringify(data,null,2)+';\n');
fs.writeFileSync('docs/photoshop-video-verification.json',JSON.stringify({checkedAt:date,count:videos.length,modules:modules.map(m=>({number:m.number,lessons:m.lessonCount})),videos:lessons.map(l=>({lesson:l.displayNumber,number:l.number,...l.ps.video}))},null,2)+'\n');
console.log(JSON.stringify({ok:true,lessons:lessons.length,modules:modules.length,uniqueVideos:videoIds.size,legacyIdsPreserved:sourceNumbers.size,seconds:total,unknown}));
