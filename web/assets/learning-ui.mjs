import {planLabel} from './plan-ui.mjs';
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const norm=x=>String(x||'').normalize('NFKD').toLowerCase().replace(/[\u0591-\u05c7]/g,'').trim();
const url=x=>{try{const u=new URL(x);return u.protocol==='https:'?u.href:'';}catch{return '';}};
const textValue=x=>typeof x==='object'?x?.text||JSON.stringify(x,null,2):String(x??'מחיקה');
const now=()=>new Date().toISOString();
export function createLearningUI(ctx) {
  const state=()=>ctx.getState();
  const currentExercises=ctx.lessons.flatMap(lesson=>(lesson.exercises||[]).map(exercise=>({lesson,exercise})));
  const allExercises=[...currentExercises,...(ctx.legacyLessons||[]).flatMap(lesson=>(lesson.exercises||[]).map(exercise=>({lesson,exercise})))];
  let backups={local:[],cloud:[]},backupPreview=null,historyPreview=null;
  const page=(title,lead,body)=>'<main id="main-content" class="main-panel"><div class="page narrow"><div class="page-heading"><div><p class="eyebrow">סביבת הלמידה האישית</p><h1>'+title+'</h1><p class="lead">'+lead+'</p></div></div>'+body+'</div></main>';
  const button=(action,label,data='')=>'<button class="button small-button" type="button" data-action="feature-'+action+'" '+data+'>'+label+'</button>';
  const field=(label,value,data,tag='input')=>'<label class="field"><span>'+label+'</span><'+tag+' class="'+(tag==='textarea'?'textarea':'input')+'" '+data+' '+(tag==='input'?'value="'+esc(value)+'">': '>'+esc(value)+'</textarea>')+'</label>';
  const link=(lesson,label)=>'<a class="button small-button" href="#/lesson/'+(lesson.canonicalNumber||lesson.number)+(lesson.legacy?'?section=ps-legacy':'')+'">'+esc(label||lesson.title)+'</a>';
  function mutate(fn){const s=state();fn(s);s.updatedAt=now();return ctx.persist();}
  function activePractice() {
    return allExercises.filter(x=>!state().exercises[x.exercise.id]?.completed)
      .sort((a,b)=>Date.parse(state().exercises[b.exercise.id]?.updatedAt||0)-Date.parse(state().exercises[a.exercise.id]?.updatedAt||0))[0];
  }
  function activePracticeCard() {
    const active=activePractice();
    if(!active)return '';
    const progress=state().exercises[active.exercise.id];
    if(!progress?.started && !Object.values(progress?.steps||{}).some(Boolean))return '';
    return '<section class="home-resume practice-resume"><div><span class="small muted">תרגול פעיל · '+esc(ctx.courseName(active.lesson.courseId))+'</span><h2>'+esc(active.exercise.title)+'</h2><p class="small muted">'+Object.values(progress.steps||{}).filter(Boolean).length+'/'+active.exercise.steps.length+' שלבים סומנו</p></div><a class="button" href="#/practice">המשך בתרגול</a></section>';
  }
  function exerciseTracking(exercise) {
    const p=state().exercises[exercise.id]||{};
    return '<details class="practice-tracker" '+(p.started&&!p.completed?'open':'')+'><summary>השלבים וההערות שלי</summary><div class="tracker-body"><p class="small muted">הסימונים נפרדים מהשלמת הצפייה. אין הגשה או ציון.</p>'+
      exercise.steps.map((step,index)=>'<label class="step-check"><input type="checkbox" data-exercise-step="'+esc(exercise.id)+'" data-step="'+index+'" '+(p.steps?.[index]?'checked':'')+'><span>'+esc(step)+'</span></label>').join('')+
      field('גרסה נוכחית או שלב בפרויקט',p.version||'','data-exercise-field="version" data-exercise-id="'+esc(exercise.id)+'"')+
      field('מסקנות מהצילום וההערכה העצמית',p.reflection||'','data-exercise-field="reflection" data-exercise-id="'+esc(exercise.id)+'"','textarea')+
      field('קישור לסדרה או לתוצר, אם קיים',p.artifactUrl||'','type="url" dir="ltr" data-exercise-field="artifactUrl" data-exercise-id="'+esc(exercise.id)+'"')+
      (url(p.artifactUrl)?'<a href="'+esc(url(p.artifactUrl))+'" target="_blank" rel="noopener noreferrer">פתיחת התוצר</a>':'')+'</div></details>';
  }
  function practicePage() {
    const items=allExercises.filter(x=>(!x.lesson.legacy||state().exercises[x.exercise.id])&&(!state().settings.practiceCourse||x.lesson.courseId===state().settings.practiceCourse));
    const filter='<label class="field"><span>מסלול</span><select class="select" data-feature-select="practiceCourse"><option value="">כל מסלולי הסטילס</option>'+ctx.courses.filter(c=>c.course.id!=='video').map(c=>'<option value="'+c.course.id+'" '+(state().settings.practiceCourse===c.course.id?'selected':'')+'>'+esc(c.course.label)+'</option>').join('')+'</select></label>';
    return page('תרגול ויישום','התרגולים שכבר נמצאים בקורסים, עם שלבים ומסקנות. קורס הווידאו נשאר מסלול צפייה בלבד.',filter+'<section class="practice-list">'+items.map(({lesson,exercise})=>{
      const p=state().exercises[exercise.id]||{};
      return '<article class="panel"><div class="section-heading"><div><p class="small muted">'+esc(ctx.courseName(lesson.courseId))+(lesson.legacy?' · מהמבנה הקודם':' · שיעור '+lesson.displayNumber)+'</p><h2>'+esc(exercise.title)+'</h2></div><span class="status-pill '+(p.completed?'completed':p.started?'in_progress':'not_started')+'">'+(p.completed?'בוצע':p.started?'בתהליך':'טרם התחיל')+'</span></div><p>'+esc(exercise.goal)+'</p><div class="settings-actions">'+link(lesson,'להנחיות המלאות')+button('start-practice','הפוך לתרגול פעיל','data-id="'+esc(exercise.id)+'"')+'</div>'+exerciseTracking(exercise)+'</article>';
    }).join('')+'</section>');
  }
  const glossary=new Map();
  ctx.lessons.forEach(lesson=>(lesson.concepts||[]).forEach(term=>{
    const key=norm(term),item=glossary.get(key)||{term,definitions:[],lessons:[]};
    const def=lesson.conceptDefinitions?.find(x=>norm(x.term)===key)?.definition||ctx.enhancements.definitions?.[term];
    if(def&&!item.definitions.includes(def))item.definitions.push(def);
    item.lessons.push(lesson);glossary.set(key,item);
  }));
  function glossaryPage(query='') {
    const q=norm(query),entries=[...glossary.values()].filter(x=>norm(x.term+' '+x.definitions.join(' ')).includes(q)).sort((a,b)=>a.term.localeCompare(b.term));
    return page('מושגים וטכניקות','מילון מתוך תוכני הקורס, עם קישורים לשיעורים שבהם כל מושג נלמד.',
      field('חיפוש בעברית או באנגלית',query,'id="glossary-query" data-feature-query="glossary"')+
      '<p class="small muted">'+entries.length+' מושגים</p><div class="glossary-list">'+entries.map(x=>'<article class="panel"><h2><bdi>'+esc(x.term)+'</bdi></h2>'+(x.definitions.length?x.definitions.slice(0,2).map(d=>'<p>'+esc(d)+'</p>').join(''):'<p class="small muted">הסבר בהקשר המקצועי נמצא בשיעורים המקושרים.</p>')+'<div class="related-links">'+x.lessons.slice(0,6).map(l=>link(l)).join('')+'</div></article>').join('')+'</div>');
  }
  const kinds={selection:'יומן בחירה והוצאה',comparison:'השוואת משתנה אחד',sequence:'מפת תפקידים לסדרה',influence:'יומן השפעה אישית'};
  const roles=['פתיחה','הקשר','פעולה','פרט','מעבר','סיום'];
  function entryEditor(entry) {
    const key=entry.id,data='data-work-id="'+esc(key)+'"';
    let fields=field('כותרת',entry.title||'',data+' data-work-field="title"');
    if(entry.type==='selection')fields+=field('למה התמונה נכנסה או יצאה מהסדרה?',entry.reason||'',data+' data-work-field="reason"','textarea')+field('תפקיד התמונה בסיפור',entry.role||'',data+' data-work-field="role"');
    if(entry.type==='comparison')fields+=field('המשתנה שהשתנה',entry.variable||'',data+' data-work-field="variable"')+field('מה השתנה בתוצאה?',entry.reflection||'',data+' data-work-field="reflection"','textarea');
    if(entry.type==='influence')fields+=field('הצלם או השיעור שהשפיעו עליי',entry.source||'',data+' data-work-field="source"')+field('עיקרון שאאמץ',entry.adopt||'',data+' data-work-field="adopt"','textarea')+field('במה אשמור על גישה משלי?',entry.difference||'',data+' data-work-field="difference"','textarea');
    if(entry.type==='sequence'){
      fields+='<p class="small muted">תמונה אחת בכל שורה: מספר או שם, ותפקידה בסדרה. זו מפת עבודה אישית.</p>'+field('הרצף הנוכחי',entry.sequence||'',data+' data-work-field="sequence"','textarea')+'<div class="role-chips">'+roles.map(r=>'<span class="concept-tag">'+r+'</span>').join('')+field('אילו תפקידים חוזרים ואילו חסרים?',entry.reflection||'',data+' data-work-field="reflection"','textarea');
    }
    if(entry.type!=='influence') {
      fields+=field('קישור לתמונה או לסדרה',entry.imageUrl||'',data+' data-work-field="imageUrl" type="url" dir="ltr"');
      if(entry.type==='comparison')fields+=field('קישור לתמונה השנייה',entry.image2Url||'',data+' data-work-field="image2Url" type="url" dir="ltr"');
      const links=[entry.imageUrl,entry.image2Url].filter(x=>url(x));
      fields+=links.map((x,i)=>'<a class="button small-button" href="'+esc(url(x))+'" target="_blank" rel="noopener noreferrer">פתיחת תמונה '+(i+1)+'</a>').join(' ');
    }
    return '<article class="panel work-entry"><div class="section-heading"><h2>'+esc(kinds[entry.type])+'</h2>'+button('delete-work','מחיקה','data-id="'+esc(key)+'"')+'</div>'+fields+'<p class="small muted">נשמר אוטומטית · קישורי תמונות אינם עותק גיבוי של קובצי המקור.</p></article>';
  }
  const situations={
    street:{name:'אנשים בתנועה ברחוב',ids:[1019,3001,3010]},
    portrait:{name:'פורטרט סביבתי',ids:[1021,2004,3008]},
    light:{name:'אור קשה או משתנה',ids:[2001,2011,3004]},
    sequence:{name:'בחירה ועריכת סדרה',ids:[1027,1038,3015]}
  };
  function fieldCard() {
    const value=state().workbench?.fieldcard||{},situation=value.situation||'street',chosen=situations[situation]||situations.street;
    const ids=[...chosen.ids],tele=String(value.lens||'').includes('70–200');if(situation==='street')ids[2]=tele?3009:3006;if(situation==='portrait')ids[2]=tele?3007:3008;
    const lessons=ids.map(n=>ctx.lessons.find(l=>l.number===n)).filter(Boolean);
    return '<section class="panel field-card"><h2>כרטיס יציאה לשטח</h2><div class="form-grid"><label class="field"><span>סיטואציה</span><select class="select" data-fieldcard="situation">'+Object.entries(situations).map(([k,v])=>'<option value="'+k+'" '+(situation===k?'selected':'')+'>'+v.name+'</option>').join('')+'</select></label><label class="field"><span>העדשה איתי</span><select class="select" data-fieldcard="lens">'+['Sigma 24–70mm f/2.8','Sony 70–200mm f/2.8 GM II'].map(x=>'<option '+(value.lens===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label></div><p class="small muted">Sony A7 V · העדשה היא תזכורת לציוד שנבחר, לא הוראת הגדרות אוטומטית. עד שלושה מקורות קיימים לחזרה ממוקדת.</p><div class="related-links">'+lessons.map(l=>link(l)).join('')+'</div>'+field('הכוונה שלי לצילום הקרוב',value.intention||'','data-fieldcard="intention"','textarea')+'<p class="small muted">הכרטיס וההסברים זמינים לאחר שמירה מקומית. הסרטונים דורשים אינטרנט.</p></section>';
  }
  function studioPage() {
    const entries=Object.values(state().workbench||{}).filter(x=>kinds[x.type]).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
    return page('מחברת הצלם','בחירה, השוואה ופיתוח שפה אישית. כלים אישיים למסלולי הסטילס, ללא הגשות או ציונים.',
      fieldCard()+'<div class="section-heading"><h2>רשומה חדשה</h2></div><div class="settings-actions">'+Object.entries(kinds).map(([key,label])=>button('new-work',label,'data-kind="'+key+'"')).join('')+'</div><section class="work-list">'+entries.map(entryEditor).join('')+'</section>');
  }
  function checkpoints(lesson,video) {
    const chapters=ctx.enhancements.chapters?.[video?.id]||[];
    const points=Object.entries(state().workbench||{}).filter(([,x])=>x.type==='checkpoint'&&x.lessonId===lesson.number&&x.videoId===video?.id);
    if(!video)return '';
    const buttons=chapters.map(c=>ctx.seekControl(video,c.start,ctx.timestamp(c.start)+' · '+esc(c.title))).join('');
    return '<section class="chapter-panel"><div class="section-heading"><h2>פרקים ונקודות חזרה</h2>'+button('checkpoint','שמור נקודת חזרה')+'</div>'+
      (chapters.length?'<p class="small muted">פרקי מקור מתיאור היוצר · אומתו ב־7.11.2026</p><div class="chapter-list">'+buttons+'</div>':lesson.ps&&video.segments?.length?'<p class="small muted">מקטעי הצפייה שנבחרו לפי פרקי היוצר מוצגים מעל. אפשר לשמור גם נקודות חזרה אישיות.</p>':video.fullDurationSeconds>3600?'<p class="small muted">לא אומתו פרקי יוצר להרצאה זו. אפשר לשמור נקודות חזרה אישיות בזמן הצפייה.</p>':'')+
      points.map(([key,p])=>'<div class="checkpoint-row"><button class="button small-button" data-action="open-note-time" data-lesson-id="'+lesson.number+'" data-video-id="'+esc(p.videoId)+'" data-time="'+p.seconds+'">'+ctx.timestamp(p.seconds)+' · '+esc(p.title)+'</button>'+button('delete-work','הסר','data-id="'+esc(key)+'"')+'</div>').join('')+'</section>';
  }
  function cloudLabel() {
    const s=ctx.storage.status;
    if(s.local==='failed')return 'שמירה נכשלה';
    if(s.local==='saving')return 'שומר במכשיר…';
    if(ctx.storage.options.localOnly)return 'נשמר בדפדפן זה בלבד';
    if(ctx.github&&s.cloud==='signed_out')return 'נשמר בדפדפן · לא מחובר';
    if(s.cloud==='synced'&&!s.pending)return 'מסונכרן לענן';
    if(s.cloud==='error')return 'נשמר במכשיר · הסנכרון מושהה';
    if(s.cloud==='syncing'||s.pending)return navigator.onLine?'ממתין לסנכרון':'נשמר במכשיר · ללא רשת';
    if(s.cloud==='signed_out')return 'הענן לא זמין · נשמר בדפדפן';
    return 'נשמר במכשיר';
  }
  function cloudSettings() {
    const s=ctx.storage.status,conflicts=Object.keys(state().conflicts||{}).length;
    if(ctx.storage.options.localOnly)return '<article class="settings-card cloud-settings" style="grid-column:1/-1"><div class="section-heading"><h2>שמירה וגיבויים מקומיים</h2><span class="sync-status">'+esc(cloudLabel())+'</span></div><p>ההתקדמות, ההערות, הסימניות והתרגולים נשמרים אוטומטית במכשיר הזה. נתוני הדפדפן אינם מסתנכרנים בין מכשירים.</p>'+(s.error?'<p class="save-error" role="status">'+esc(s.error)+'</p>':'')+'<div class="settings-actions">'+button('backup','צור גיבוי מקומי')+button('list-backups','גיבויים וגרסאות')+(conflicts?'<a class="button" href="#/conflicts">בדיקת '+conflicts+' התנגשויות</a>':'')+'</div><div id="cloud-backup-list">'+backupList()+'</div></article>';
    if(ctx.github&&!ctx.github.info())return githubConnect(conflicts);
    return '<article class="settings-card cloud-settings" style="grid-column:1/-1"><div class="section-heading"><h2>חשבון, סנכרון וגיבוי בענן</h2><span class="sync-status">'+esc(cloudLabel())+'</span></div><p>'+(ctx.github?'נשמר במאגר הפרטי <bdi dir="ltr">'+esc(ctx.github.info().repo)+'</bdi>. במכשיר נוסף מתחברים לאותו מאגר, וההתקדמות מופיעה גם שם.':esc(s.session?.email||'ההתקדמות וההערות נשמרות במסד הנתונים הפרטי של האתר ב־Claude, וזמינות בכל מכשיר שבו נכנסת לחשבון שלך.'))+'</p><p class="small muted">שינויים נשמרים אוטומטית במכשיר ומסונכרנים בחיבור פעיל. גיבויים נפרדים נשמרים בנוסף לסנכרון.</p>'+
      (s.error?'<p class="save-error" role="status">'+esc(s.error)+'</p>':'')+
      '<p class="small muted">'+s.pending+' פעולות ממתינות'+(s.lastSync?' · סנכרון אחרון '+new Date(s.lastSync).toLocaleString('he-IL'):'')+'</p><div class="settings-actions">'+button('sync','סנכרן עכשיו')+button('backup','צור גיבוי עכשיו')+button('list-backups','גיבויים וגרסאות')+
      (conflicts?'<a class="button" href="#/conflicts">בדיקת '+conflicts+' התנגשויות</a>':'')+
      (ctx.github?button('github-disconnect','ניתוק המכשיר'):'')+'</div><div id="cloud-backup-list">'+backupList()+'</div></article>';
  }
  function githubConnect(conflicts) {
    const s=ctx.storage.status,owner=/^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname)?.[1]||'';
    const create='https://github.com/settings/personal-access-tokens/new?name='+encodeURIComponent('Photography Academy')+'&description='+encodeURIComponent('Saves learning progress to one private repository')+(owner?'&target_name='+encodeURIComponent(owner):'')+'&expires_in=366&contents=write';
    return '<article class="settings-card cloud-settings" style="grid-column:1/-1"><div class="section-heading"><h2>שמירה אונליין</h2><span class="sync-status">'+esc(cloudLabel())+'</span></div><p>מחברים כל מכשיר פעם אחת למאגר הפרטי שלך ב־GitHub, וההתקדמות וההערות מסתנכרנות ביניהם. עד אז הכול נשמר בדפדפן הזה.</p>'+
      '<ol class="connect-steps"><li><a href="'+esc(create)+'" target="_blank" rel="noopener noreferrer">יצירת מפתח גישה ב־GitHub</a>. תחת <bdi dir="ltr">Repository access</bdi> בוחרים <bdi dir="ltr">Only select repositories</bdi> ואת מאגר הנתונים בלבד.</li><li>לוחצים <bdi dir="ltr">Generate token</bdi>, מעתיקים בסמל ההעתקה את המפתח שמתחיל ב־<bdi dir="ltr">github_pat_</bdi>, ומדביקים כאן. GitHub מציג אותו פעם אחת בלבד.</li></ol>'+
      '<form data-github-connect><div class="field"><label for="github-repo">מאגר הנתונים הפרטי</label><input id="github-repo" class="input" dir="ltr" autocomplete="off" spellcheck="false" value="'+esc(owner?owner+'/photography-academy-data':'')+'" placeholder="user/photography-academy-data"></div><div class="field"><label for="github-key">מפתח גישה</label><input id="github-key" class="input" type="password" dir="ltr" autocomplete="new-password" data-1p-ignore data-lpignore="true" spellcheck="false" placeholder="github_pat_…"></div>'+
      '<p class="save-error" role="alert" data-github-error hidden></p><div class="settings-actions"><button class="button primary" type="submit">חיבור ושמירה אונליין</button>'+button('backup','צור גיבוי מקומי')+button('list-backups','גיבויים וגרסאות')+(conflicts?'<a class="button" href="#/conflicts">בדיקת '+conflicts+' התנגשויות</a>':'')+'</div></form>'+
      '<p class="small muted">המפתח נשמר בדפדפן הזה בלבד ופותח רק את מאגר הנתונים. אין להתחבר ממחשב ציבורי. אפשר לבטל אותו ב־GitHub בכל רגע.</p><div id="cloud-backup-list">'+backupList()+'</div></article>';
  }
  if(ctx.github)document.addEventListener('submit',async event=>{
    const form=event.target;if(!form.matches?.('[data-github-connect]'))return;
    event.preventDefault();
    const submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-github-error]');
    submit.disabled=true;error.hidden=true;
    try {
      await ctx.github.connect(form.querySelector('#github-repo').value,form.querySelector('#github-key').value);
      await ctx.persist();ctx.github.flush();await ctx.storage.sync();
      if(ctx.storage.status.cloud==='error')ctx.toast(ctx.storage.status.error,'warning');else ctx.toast('המכשיר מחובר. ההתקדמות נשמרת אונליין.','success');
      ctx.render();
    } catch(problem){error.textContent=problem.message;error.hidden=false;submit.disabled=false;}
  });
  function backupList() {
    if(!backups.cloud.length&&!backups.local.length)return '<p class="small muted">לחיצה על „גיבויים וגרסאות” תטען את הגיבויים הזמינים. שלוש נקודות השחזור הישנות נשמרות גם בהמשך העמוד.</p>';
    return '<div class="snapshot-list">'+backups.cloud.slice(0,40).map(b=>'<div class="snapshot-row"><span>'+new Date(b.created_at).toLocaleString('he-IL')+' · '+esc(b.reason)+' · '+b.record_count+' רשומות · '+(b.verified?'אומת':'טרם אומת')+'</span>'+button('preview-backup','עיון ושחזור','data-id="'+esc(b.id)+'"')+'</div>').join('')+
      '<details '+(ctx.storage.options.localOnly?'open':'')+'><summary>עותקים מקומיים</summary>'+backups.local.slice().reverse().slice(0,20).map(b=>'<div class="snapshot-row"><span>'+esc(b.reason)+' · '+new Date(b.createdAt).toLocaleString('he-IL')+'</span>'+(b.data?.progress?button('preview-backup','עיון ושחזור','data-id="'+esc(b.id)+'"'):'')+button('download-local','הורדה','data-id="'+esc(b.id)+'"')+'</div>').join('')+'</details></div>';
  }
  function recordLabel(key) {
    if(key.startsWith('work:plan-'))return planLabel(key.slice(5));
    if(key.startsWith('work:ps-quiz-')||key.startsWith('work:psv2-quiz-'))return 'בדיקת הבנה ב־Photoshop';
    if(key.startsWith('work:ps-image-'))return 'תמונת תצוגה ב־Photoshop';
    const parts=key.split(':'),kind=parts[0],lesson=ctx.lessons.find(l=>l.number===Number(parts[1]));
    if(lesson)return ({note:'הערה',lesson:'מצב צפייה',video:'מיקום צפייה',review:'לצפייה חוזרת'}[kind]||'פריט')+' · '+lesson.title;
    if(kind==='exercise')return 'תרגול · '+(allExercises.find(x=>x.exercise.id===key.slice(9))?.exercise.title||'מעקב אישי');
    return ({conflict:'גרסאות שנשמרו לבדיקה',work:'רשומה במחברת הצלם',setting:'העדפת תצוגה',bookmark:'פריט שמור',resume:'נקודת המשך',device:'העדפת מכשיר'}[kind]||'פריט אישי');
  }
  function recordText(value) {
    if(value?.type==='plan-task')return [value.custom?.title,value.done?'בוצע':'',value.removed?'הוסר':'',Number.isInteger(value.week)?'שבוע '+(value.week+1):'',value.note].filter(Boolean).join(' · ')||'לא בוצע';
    if(value?.type==='plan-settings')return 'תאריך התחלה '+value.start;
    if(value?.type==='plan-shift')return 'יום עבודה '+value.date;
    if(value?.type==='photoshop-image')return 'עותק תצוגה · '+(value.side==='before'?'לפני':'אחרי')+' · שיעור '+value.lessonId+' · '+value.width+'×'+value.height;
    if(value?.type==='photoshop-quiz')return 'תשובות שנשמרו: '+Object.entries(value.answers||{}).map(([q,a])=>'שאלה '+(Number(q)+1)+': אפשרות '+(Number(a)+1)).join(' · ')+(value.checked?' · נבדקו':' · טרם נבדקו');
    if(value?.source && value?.key)return recordLabel(value.key)+'\nגרסה מקומית: '+recordText(value.local)+'\nגרסה נוספת: '+recordText(value.remote);
    if(value?.lessonId){const l=ctx.lessons.find(l=>l.number===Number(value.lessonId));if(l)return l.title;}
    if(value===true)return 'מסומן';if(value===false)return 'לא מסומן';
    if(typeof value==='string'&&['dark','light','system'].includes(value))return {dark:'מצב כהה',light:'מצב בהיר',system:'לפי המערכת'}[value];
    if(value?.status)return ({completed:'הושלם',in_progress:'בתהליך',not_started:'לא נצפה'}[value.status]||value.status)+(Number.isFinite(value.lastTime)?' · מיקום '+ctx.timestamp(value.lastTime):'');
    if(value&&typeof value.completed==='boolean')return (value.completed?'תרגול בוצע':'תרגול טרם הושלם')+(value.reflection?'\n'+value.reflection:'');
    if(value?.type)return [value.title,value.reason,value.reflection,value.sequence,value.adopt,value.difference].filter(Boolean).join('\n');
    return textValue(value);
  }
  function conflictsPage() {
    const entries=Object.entries(state().conflicts||{});
    return page('יישוב גרסאות','שתי גרסאות נשמרו. אפשר לבחור אחת או למזג הערות, בלי לאבד את המקור.',
      entries.length?entries.map(([id,c])=>'<article class="panel"><h2>'+esc(recordLabel(c.key))+'</h2><div class="conflict-columns"><section><h3>השינוי המקומי או המיובא</h3><pre>'+esc(recordText(c.local))+'</pre>'+button('resolve-local','שמור גרסה זו','data-id="'+esc(id)+'"')+'</section><section><h3>הגרסה הקיימת או בענן</h3><pre>'+esc(recordText(c.remote))+'</pre>'+button('resolve-remote','שמור גרסה זו','data-id="'+esc(id)+'"')+'</section></div>'+
      (c.key.startsWith('note:')?field('מיזוג ידני',textValue(c.remote)+'\n\n'+textValue(c.local),'data-merge-conflict="'+esc(id)+'"','textarea')+button('resolve-merge','שמור את הטקסט הממוזג','data-id="'+esc(id)+'"'):'')+'</article>').join(''):'<div class="empty-state"><p>אין גרסאות הממתינות לבדיקה.</p></div>');
  }
  function showModal(title,body) {
    ctx.modalRoot.innerHTML='<div class="modal-backdrop" data-action="close-modal-backdrop"><section class="modal wide-modal" role="dialog" aria-modal="true" aria-labelledby="feature-modal-title"><header class="modal-header"><h2 id="feature-modal-title">'+esc(title)+'</h2><button class="icon-button" data-action="close-modal" aria-label="סגירה">'+ctx.icon('close')+'</button></header><div class="modal-body">'+body+'</div></section></div>';
  }
  async function handle(action,node) {
    const name=action.replace('feature-',''),id=node.dataset.id;
    if(name==='github-disconnect'){ctx.confirm('ניתוק המכשיר','מפתח הגישה יימחק מהדפדפן הזה. ההתקדמות נשארת גם בדפדפן וגם במאגר הפרטי.','נתק',()=>{ctx.github.disconnect();ctx.storage.status.session=null;ctx.storage.sync();ctx.render();});return;}
    if(name==='sync'){ctx.github?.flush();await ctx.persist();await ctx.storage.sync();ctx.toast(cloudLabel());return;}
    if(name==='backup'){const b=await ctx.storage.backup('manual',state());ctx.toast(ctx.storage.options.localOnly?'עותק מקומי נשמר. אפשר לייצא JSON לשמירת עותק מחוץ לדפדפן.':b.cloud?.verified?'הגיבוי נשמר במכשיר ובענן ואומת.':'עותק מקומי נשמר. הגיבוי לענן ידרוש חיבור והתחברות.');return;}
    if(name==='list-backups'){backups=await ctx.storage.listBackups();document.getElementById('cloud-backup-list').innerHTML=backupList();return;}
    if(name==='download-local'){const b=backups.local.find(x=>x.id===id);if(b)ctx.download('academy-local-'+id+'.json',JSON.stringify(b.data,null,2));return;}
    if(name==='preview-backup'){
      backupPreview=ctx.storage.options.localOnly?await ctx.storage.localBackup(id):await ctx.storage.cloudBackup(id);
      const rows=(backupPreview.records||[]).filter(x=>!x.deleted&&!x.key.startsWith('device:'));
      showModal('עיון בגיבוי ושחזור פריטים','<p class="small muted">שחזור יוצר גרסה חדשה ושומר גיבוי של המצב הנוכחי. פריטים אחרים אינם נמחקים.</p>'+
        rows.map((r,index)=>'<article class="backup-preview-row" data-record-key="'+esc(r.key)+'"><strong>'+esc(recordLabel(r.key))+'</strong><pre>'+esc(recordText(r.value)).slice(0,1800)+'</pre>'+button('restore-record','שחזר פריט','data-index="'+index+'"')+'</article>').join('')+
        (backupPreview.legacy?'<details><summary>עותק המקור שלפני השדרוג</summary><p class="small muted">נשמר ללא שינוי. ניתן להוריד ולייבא דרך מנגנון הגיבוי.</p>'+button('download-legacy','הורד עותק מקור')+'</details>':'')+
        (rows.length?button('restore-all','שחזר את פריטי הגיבוי'):'<p>הגיבוי אינו כולל עדיין רשומות ענן. עותק המקור, אם קיים, זמין להורדה.</p>'));return;
    }
    if(name==='download-legacy'){
      const raw=backupPreview?.legacy?.videoAcademyState||backupPreview?.legacy?.state;
      if(raw)ctx.download('academy-before-upgrade.json',typeof raw==='string'?raw:JSON.stringify(raw,null,2));
      else ctx.toast('אין בגיבוי זה עותק מצב ישן.');return;
    }
    if(name==='restore-record'||name==='restore-all'){
      const rows=(backupPreview?.records||[]).filter(x=>!x.deleted&&!x.key.startsWith('device:'));
      const selected=name==='restore-record'?[rows[Number(node.dataset.index)]]:rows;
      ctx.confirm('שחזור מהגיבוי','יישמר עותק של המצב הנוכחי לפני השחזור. פריטים אחרים לא יימחקו.','שחזר',async()=>{try{await ctx.storage.restoreRecords(selected);ctx.closeModal();ctx.render();ctx.toast('הפריטים שוחזרו.');}catch(e){ctx.toast(e.message,'warning');}},true);return;
    }
    if(name==='note-history'){
      const lesson=ctx.currentLesson();if(!lesson)return;
      historyPreview={key:'note:'+lesson.number,rows:(await ctx.storage.api('/api/history?key='+encodeURIComponent('note:'+lesson.number))).versions};
      showModal('גרסאות הערה',historyPreview.rows.length?historyPreview.rows.map((r,index)=>'<article class="backup-preview-row"><strong>'+new Date(r.updatedAt).toLocaleString('he-IL')+'</strong><pre>'+esc(textValue(r.value))+'</pre>'+button('restore-history','שחזר גרסה','data-index="'+index+'"')+'</article>').join(''):'<p>עדיין אין גרסאות קודמות שמורות להערה זו.</p>');return;
    }
    if(name==='restore-history'){const row=historyPreview?.rows[Number(node.dataset.index)];if(row)ctx.confirm('שחזור גרסת הערה','הגרסה הנוכחית תישמר לפני השחזור.','שחזר',async()=>{await ctx.storage.restoreRecords([row]);ctx.closeModal();ctx.render();},true);return;}
    if(name.startsWith('resolve-')){
      const c=state().conflicts[id];if(!c)return;
      let value=name==='resolve-local'?c.local:c.remote;
      if(name==='resolve-merge'){const text=document.querySelector('[data-merge-conflict="'+CSS.escape(id)+'"]').value;value={...(c.remote||c.local||{}),text,updatedAt:now()};}
      await ctx.storage.resolveConflict(id,value);ctx.render();return;
    }
    if(name==='start-practice'){node.disabled=true;await mutate(s=>{s.exercises[id]={completed:false,...(s.exercises[id]||{}),started:true,updatedAt:now()};});node.disabled=false;node.textContent='תרגול פעיל';const card=node.closest('article');const details=card?.querySelector('details');if(details)details.open=true;const status=card?.querySelector('.status-pill');if(status){status.className='status-pill in_progress';status.textContent='בתהליך';}return;}
    if(name==='new-work'){
      const key=crypto.randomUUID();await mutate(s=>{s.workbench[key]={id:key,type:node.dataset.kind,title:'',updatedAt:now()};});ctx.render();document.querySelector('[data-work-id="'+key+'"]')?.focus();return;
    }
    if(name==='delete-work'){ctx.confirm('מחיקת רשומה','הרשומה תוסר. יישמר עותק לשחזור.','מחק',async()=>{await ctx.storage.backup('before-delete',state());await mutate(s=>delete s.workbench[id]);ctx.closeModal();ctx.render();},true);return;}
    if(name==='checkpoint'){
      const lesson=ctx.currentLesson(),video=ctx.currentVideo();if(!lesson||!video)return;
      const seconds=Math.floor(ctx.currentTime()||0),key=crypto.randomUUID();
      await mutate(s=>{s.workbench[key]={id:key,type:'checkpoint',lessonId:lesson.number,videoId:video.id,seconds,title:video.title,updatedAt:now()};});
      ctx.refreshCheckpoints();ctx.toast('נקודת החזרה נשמרה.');return;
    }
  }
  function input(target) {
    if(target.dataset.exerciseField){
      const id=target.dataset.exerciseId,field=target.dataset.exerciseField;
      mutate(s=>{s.exercises[id]={...(s.exercises[id]||{}),[field]:target.value,started:true,updatedAt:now()};});return true;
    }
    if(target.dataset.workField){mutate(s=>{const e=s.workbench[target.dataset.workId];if(e){e[target.dataset.workField]=target.value;e.updatedAt=now();}});return true;}
    if(target.dataset.fieldcard){mutate(s=>{s.workbench.fieldcard={...(s.workbench.fieldcard||{}),[target.dataset.fieldcard]:target.value,updatedAt:now()};});return true;}
    return false;
  }
  function change(target) {
    if(target.dataset.exerciseField==='artifactUrl'||['imageUrl','image2Url'].includes(target.dataset.workField)){input(target);ctx.render();return true;}
    if(target.dataset.exerciseStep){const id=target.dataset.exerciseStep;mutate(s=>{const p=s.exercises[id]||{};s.exercises[id]={...p,steps:{...p.steps,[target.dataset.step]:target.checked},started:true,updatedAt:now()};});return true;}
    if(target.dataset.featureSelect){mutate(s=>{s.settings[target.dataset.featureSelect]=target.value;});ctx.render();return true;}
    if(target.dataset.fieldcard){input(target);if(target.tagName==='SELECT')ctx.render();return true;}
    return false;
  }
  return {practicePage,studioPage,glossaryPage,cloudSettings,cloudLabel,conflictsPage,checkpoints,exerciseTracking,activePracticeCard,handle,input,change};
}
