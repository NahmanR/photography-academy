import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, 'content', name), 'utf8'));
const duration = (seconds) => {
  if (!Number.isFinite(seconds)) return 'לא אומת';
  const value = Math.round(seconds);
  const h = Math.floor(value / 3600), m = Math.floor(value % 3600 / 60), s = value % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
const string = (value) => Array.isArray(value) ? value.join(' ') : String(value || '');
const list = (value) => Array.isArray(value) ? value : value ? [value] : [];
const assert = (condition, message) => { if (!condition) throw new Error(message); };

function makeCourse(config, inputs) {
  const rawModules = inputs.flatMap((input) => input.modules);
  const rawLessons = inputs.flatMap((input) => input.lessons);
  const modules = rawModules.map((module, index) => ({
    id: config.moduleBase + index + 1,
    number: String(index + 1).padStart(2, '0'),
    title: module.title, level: module.level || 'בינוני',
    goals: list(module.goal || module.goals).map(string), category: config.category,
    software: 'ללא', key: module.key, lessonIds: [],
  }));
  const modulesByKey = new Map(modules.map((module) => [module.key, module]));
  assert(modulesByKey.size === modules.length, `${config.id}: duplicate module key`);
  let index = 0;
  const lessons = rawModules.flatMap((rawModule) => rawLessons.filter((lesson) => lesson.moduleKey === rawModule.key).map((raw) => {
    index += 1;
    const module = modulesByKey.get(raw.moduleKey);
    const number = config.lessonBase + index;
    module.lessonIds.push(number);
    const rawVideos = raw.videos || [raw.video];
    const videos = rawVideos.filter(Boolean).map((video, videoIndex) => {
      assert(/^[A-Za-z0-9_-]{11}$/.test(video.id), `${config.id}: invalid ID in ${raw.title}`);
      assert(video.title && video.channel && video.description && video.why, `Incomplete video: ${video.id}`);
      const seconds = Number.isFinite(video.durationSeconds) && video.durationSeconds > 0 ? video.durationSeconds : null;
      const segments = list(video.segments).filter((segment) => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start && (seconds === null || segment.end <= seconds)).map((segment) => ({ ...segment, label: `${duration(segment.start)}–${duration(segment.end)}${segment.label ? ` · ${segment.label}` : ''}` }));
      const selected = segments.length ? segments.reduce((sum, segment) => sum + segment.end - segment.start, 0) : seconds;
      const verified = video.verification || {};
      return {
        order: videoIndex + 1, id: video.id, title: video.title,
        channel: video.channel, url: `https://www.youtube.com/watch?v=${video.id}`,
        language: video.language || 'אנגלית', publishedAt: video.publishedAt ? video.publishedAt.split('T')[0] : 'לא אומת', level: raw.level || 'בינוני',
        fullDuration: duration(seconds), fullDurationSeconds: seconds,
        selectedDuration: duration(selected), selectedDurationSeconds: selected,
        content: string(video.description), reason: string(video.why),
        recommendedParts: segments.length ? segments.map((segment) => segment.label).join(' · ') : 'הסרטון המלא',
        segments, currencyNote: string(video.currencyNote || raw.currencyNote),
        verification: verified, verificationDetail: `בדיקה: ${verified.checkedAt || '2026-11-06'}. ${string(verified.method)}. ${string(verified.availability)}${verified.embeddable === true ? ' · ההטמעה מותרת לפי נתוני הנגן בזמן הבדיקה.' : verified.embeddable === false ? ' · ההטמעה חסומה; יש לפתוח ב־YouTube.' : ' · הרשאת ההטמעה לא אומתה; קישור חלופי זמין.'}`,
        thumbnail: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
      };
    });
    assert(videos.length > 0, `No video for ${raw.title}`);
    const points = list(raw.learning).map(string);
    const definitions = list(raw.concepts).map((concept) => typeof concept === 'string' ? {term:concept,definition:''} : concept);
    const total = videos.every((video) => video.selectedDurationSeconds !== null) ? videos.reduce((sum, video) => sum + video.selectedDurationSeconds, 0) : null;
    const softwareText = `${raw.title} ${raw.topic} ${videos.map((video) => video.title).join(' ')}`;
    const software = /lightroom/i.test(softwareText) ? 'Adobe Lightroom Classic' : /photoshop/i.test(softwareText) ? 'Adobe Photoshop' : 'ללא';
    const exercises = list(raw.exercise).map((exercise, exerciseIndex) => ({ ...exercise, id: `${config.id}:lesson-${index}:${exerciseIndex+1}` }));
    return {
      id: `${config.id}-lesson-${index}`, number, displayNumber:index, courseId:config.id,
      title:raw.title, moduleId:module.id, type:'ליבה', level:raw.level || 'בינוני', topic:raw.topic,
      software, category:software !== 'ללא' ? 'עריכת סטילס ב־Adobe' : config.category,
      duration:duration(total), durationSeconds:total,
      learning: {
        principle: `${string(raw.objective)} ${points[0] || ''}`.trim(),
        professionalUse: points.slice(1,3).join(' ') || string(raw.importance),
        analysis: points.slice(3).join(' ') || string(raw.summary?.[0]),
      },
      importance:string(raw.importance), concepts:definitions.map((concept) => concept.term), conceptDefinitions:definitions,
      prerequisitesText:index === 1 ? 'ניסיון קודם בצילום. אין צורך בשיעור קודם במסלול.' : `השיעורים הקודמים במסלול, ובמיוחד שיעור ${index-1}.`,
      prerequisites:index > 1 ? [number - 1] : [], videos,
      additionalInfo:string(raw.additionalInfo), summary:list(raw.summary).map(string),
      connectionNext:string(raw.next), exercises, references:list(raw.references), relatedLessons:[],
    };
  }));
  assert(lessons.length === rawLessons.length, `${config.id}: an orphaned lesson references a missing module`);
  modules.forEach((module, moduleIndex) => {
    const raw = rawModules[moduleIndex];
    const ownLessons = lessons.filter((lesson) => lesson.moduleId === module.id);
    assert(ownLessons.length > 0, `${config.id}: empty module ${module.title}`);
    if (raw.exercise) {
      const last = ownLessons.at(-1);
      last.exercises = last.exercises.filter((exercise) => exercise.title !== raw.exercise.title);
      last.exercises.push({...raw.exercise, id:`${config.id}:module-${moduleIndex+1}`});
      module.exerciseLessonId = last.number;
      module.exerciseTitle = raw.exercise.title;
    }
    module.lessonCount = ownLessons.length;
    module.durationSeconds = ownLessons.reduce((sum, lesson) => sum + (lesson.durationSeconds || 0), 0);
    module.duration = duration(module.durationSeconds) + (ownLessons.some((lesson) => lesson.durationSeconds === null) ? ' + משך שלא אומת' : '');
    delete module.key;
  });
  const videoMap = new Map();
  lessons.forEach((lesson) => lesson.videos.forEach((video) => {
    if (!videoMap.has(video.id)) videoMap.set(video.id, {...video, lessonIds:[]});
    videoMap.get(video.id).lessonIds.push(lesson.number);
  }));
  const videos = [...videoMap.values()];
  const unknown = lessons.filter((lesson) => lesson.durationSeconds === null).length;
  const total = lessons.reduce((sum, lesson) => sum + (lesson.durationSeconds || 0), 0);
  const sourceMap = new Map(inputs.flatMap((input) => input.sources || []).map((source) => [source.name.toLowerCase().replace(/[^a-z0-9]/g,''), source]));
  return {
    schemaVersion:1, courseVersion:'2026-11-06-expansion-1',
    course:{id:config.id,label:config.label,icon:config.icon,title:config.title,description:config.description,
      lessonCount:lessons.length,moduleCount:modules.length,coreCount:lessons.length,enrichmentCount:0,
      uniqueVideoCount:videos.length,totalDuration:duration(total),totalDurationSeconds:total,unknownDurationCount:unknown,
      sourceVerifiedAt:'2026-11-06',verificationDisclaimer:'הכותרות, הערוצים והקישורים נבדקו מול מקורות YouTube והיוצרים. משכי זמן והרשאות הטמעה מוצגים רק כשאומתו ומפורטים בכל שיעור. התאמת התוכן נבחנה לפי תיאורים ופרקים; לא בוצעה צפייה מלאה בכל הסרטונים. זמינות והרשאות עשויות להשתנות.',
      learningMode:config.learningMode,weekCount:0},
    modules,lessons,videos,schedule:[],sources:[...sourceMap.values()],
    supplementarySources: inputs.flatMap((input) => input.supplementarySources || []),
    gearReferences:inputs.flatMap((input) => [...(input.gearReferences || []), ...(input.legalReferences || [])]),
  };
}

const documentary = makeCourse({id:'documentary',label:'צילום דוקומנטרי',icon:'eye',moduleBase:100,lessonBase:1000,category:'צילום דוקומנטרי',title:'צילום דוקומנטרי וסיפור בתמונות',description:'מהתבוננות ורגעים אנושיים לצילום רחוב, פוטוג׳ורנליזם ועריכת סדרה. מסלול סטילס מעמיק עם תרגול ופרויקט אישי של 10–15 תמונות.',learningMode:'צפייה, ניתוח עבודות ותרגול עצמאי. השלמת תרגול נפרדת מהשלמת צפייה.'},[read('doc_foundations.json'),read('doc_narrative.json')]);
const lighting = makeCourse({id:'lighting',label:'תאורה לצילום סטילס',icon:'sun',moduleBase:200,lessonBase:2000,category:'תאורת סטילס',title:'תאורה לצילום סטילס',description:'איכות האור, חלון, אור זמין ותאורה לפורטרטים. הבנת פלאש לצד תרגול שאפשר להתחיל באור טבעי ובציוד ביתי.',learningMode:'מסלול קצר עם תרגול. אין הנחה שבבעלותך פלאש או תאורת סטודיו.'},[read('lighting.json')]);
const tips = makeCourse({id:'tips',label:'טיפים והעשרה',icon:'info',moduleBase:300,lessonBase:3000,category:'ציוד ושיטות צילום',title:'טיפים והעשרה בצילום',description:'שיעורים ממוקדים ל־Sony A7 V, עדשות זום, תנועה, Lightroom Classic וזרימת עבודה. דגש על סטילס ועל הציוד שברשותך.',learningMode:'שיעורים ממוקדים ותרגול קצר כשמתאים. טכניקות כלליות מסומנות בנפרד מהדרכות לדגם המדויק.'},[read('tips.json')]);

// A few recommendations connect topics without copying lessons or videos.
const byTitle = (course, expression) => course.lessons.find((lesson) => expression.test(lesson.title));
const recommend = (from, to) => { if (from && to && from.courseId !== to.courseId) from.relatedLessons = [to.number]; };
recommend(byTitle(documentary, /פורטרט.*סביבת|סביבת.*פורטרט/), byTitle(lighting, /חלון/));
recommend(byTitle(documentary, /פוקוס|עבודה מהירה|צילום.*בתנועה/), byTitle(tips, /פוקוס|Eye AF/));
recommend(byTitle(documentary, /מצלמה מוכנה לרחוב/), byTitle(tips, /פוקוס|Eye AF/));
recommend(byTitle(documentary, /מיון|בחירת תמונות|בחירה ועריכה/), byTitle(tips, /מיון|סינון/));
recommend(byTitle(lighting, /חשיפה|אור.*קשה/), byTitle(tips, /היסטוגרמה|חשיפה/));

const docCollections = documentary.lessons.find((lesson) => /אוספים וגרסאות/.test(lesson.title));
const tipsCollections = tips.lessons.find((lesson) => /Collections/.test(lesson.title));
if (docCollections && tipsCollections) {
  docCollections.relatedLessons = [tipsCollections.number];
  docCollections.additionalInfo += ' ההדרכה הטכנית מופיעה גם במסלול הטיפים. כאן התוספת היא שימוש באוספים לבניית חלופות רצף דוקומנטרי; אם כבר צפית בה, אפשר לעבור להסברים ולתרגול המודול בלי צפייה כפולה.';
}

const output = [documentary,lighting,tips];
assert(documentary.lessons.length >= 40 && documentary.lessons.length <= 60, 'Documentary lesson count out of range');
assert(lighting.lessons.length >= 12 && lighting.lessons.length <= 18, 'Lighting lesson count out of range');
assert(tips.lessons.length >= 15 && tips.lessons.length <= 25, 'Tips lesson count out of range');
fs.writeFileSync(path.join(root,'web/assets/expansion-data.js'),`window.COURSE_EXPANSIONS = ${JSON.stringify(output,null,2)};\n`);
console.log(JSON.stringify(output.map((data) => ({course:data.course.id,modules:data.modules.length,lessons:data.lessons.length,videos:data.videos.length,exercises:data.lessons.reduce((sum,lesson) => sum + lesson.exercises.length,0),duration:data.course.totalDuration,unknown:data.course.unknownDurationCount})),null,2));
