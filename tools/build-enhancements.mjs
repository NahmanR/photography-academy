import fs from 'node:fs';
import vm from 'node:vm';
const context={window:{}};vm.createContext(context);
const enhancements=JSON.parse(fs.readFileSync('content/enhancements.json','utf8'));
vm.runInContext(fs.readFileSync('web/assets/expansion-data.js','utf8'),context);
const additions=context.window.COURSE_EXPANSIONS;
const docPrereqs=[[],[1001],[1005],[1005],[1004,1005],[1017],[1013],[1025],[1004],[1025],[1013,1025],[1029,1033,1037]];
const lightPrereqs=[[],[2001],[2001,2004],[2001,2003],[2001,2003],[2001]];
for(const course of additions) {
  for(const lesson of course.lessons) {
    const index=course.modules.findIndex(m=>m.id===lesson.moduleId);
    const prereqs=course.course.id==='documentary'?docPrereqs[index]:course.course.id==='lighting'?lightPrereqs[index]:[];
    lesson.prerequisites=prereqs.filter(n=>n!==lesson.number);
    lesson.prerequisitesText=lesson.prerequisites.length?'ידע רלוונטי: '+lesson.prerequisites.map(n=>'שיעור '+(n>=1000?n%1000:n)).join(', ')+'. זהו ידע מומלץ, ללא נעילה.':course.course.id==='tips'?'שיעור עצמאי. ניסיון קודם בצילום; סדר המסלול הוא המלצה בלבד.':'אין תנאי קדם מחייב. סדר הצפייה המומלץ מופיע בסילבוס.';
    if(course.course.id==='tips')lesson.type=enhancements.tipsEnrichment.includes(lesson.displayNumber)?'העשרה':'ליבה';
    const links=enhancements.relatedLessons[lesson.number]||[];
    lesson.relatedLessons=[...new Set([...(lesson.relatedLessons||[]),...links])];
  }
  course.course.coreCount=course.lessons.filter(l=>l.type==='ליבה').length;
  course.course.enrichmentCount=course.lessons.length-course.course.coreCount;
}
const documentary=additions.find(c=>c.course.id==='documentary');
const source=documentary.sources.find(s=>/magnum/i.test(s.name));
if(source)Object.assign(source,{name:'Matt Black, צלם Magnum',specialty:'תיעוד חברתי ארוך טווח ו־American Geography',contribution:'ניתוח הקשר בין מקום, עוני ומבנה חברתי באמצעות עבודת הצלם עצמו.',why:'מקור ראשוני שכבר נלמד בשיעור 41. הסרטון פורסם בערוץ Matt Black.',sourceUrl:'https://www.youtube.com/watch?v=0fFrAwzPU7w'});
documentary.supplementarySources=documentary.supplementarySources.filter(s=>!/^Matt Black/i.test(s.name));
fs.writeFileSync('web/assets/expansion-data.js','window.COURSE_EXPANSIONS = '+JSON.stringify(additions,null,2)+';\n');
fs.writeFileSync('web/assets/enhancements.js','window.LEARNING_ENHANCEMENTS = '+JSON.stringify(enhancements)+';\n');
console.log('Metadata updated without changing lesson IDs, order, videos or durations');
