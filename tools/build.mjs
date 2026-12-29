// Builds the editions from web/: dist/claude/index.html (private Claude page), dist/share/photography-academy.html
// (clean copy) and docs/index.html (GitHub Pages, embedded player, online saving in a private repository).
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const MODULES=['edition','state-core','claude-cloud','github-cloud','storage','plan-data','plan-scenes','plan-ui','learning-ui','photoshop-continuity','photoshop-ui'];
const DATA=['course-data.js','expansion-data.js','enhancements.js','photoshop-data.js','photoshop-photo.js'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inline=code=>code.replace(/<\/script/gi,'<\\/script').replace(/<!--/g,'<\\!--');
function bundle(name) {
  const names=[];
  const code=read(`web/assets/${name}.mjs`)
    .replace(/^import (\{[^}]*\}) from '\.\/([\w.-]+)';$/gm,(_,what,from)=>`const ${what}=__academyModules["${from}"];`)
    .replace(/^export ((?:async )?function|const|class) ([\w$]+)/gm,(_,kind,id)=>{names.push(id);return kind+' '+id;});
  if(/^(import|export)\b/m.test(code))throw new Error('Unsupported module syntax in '+name);
  return `__academyModules["${name}.mjs"]=(()=>{\n${code}\nreturn {${names.join(',')}};\n})();`;
}
export function courses() {
  const window={};for(const file of DATA.slice(0,4))new Function('window',read('web/assets/'+file))(window);
  return [window.COURSE_DATA,...window.COURSE_EXPANSIONS,window.PHOTOSHOP_COURSE];
}
// Readable without scripts, for file previews that do not run them.
function fallback() {
  const all=courses(),total=all.reduce((n,c)=>n+c.lessons.length,0);
  return `<main id="main-content" class="standalone-fallback"><h1>מסלולי הלימוד שלי</h1><p>חמישה מסלולים · ${total} שיעורים · גרסת שיתוף נקייה</p><p class="verification-note">תצוגת קריאה זמינה גם בתצוגה מקדימה. כדי להשתמש בהערות ובשמירת התקדמות, יש לפתוח את הקובץ בדפדפן שמאפשר הפעלת האתר. אין בקובץ התקדמות או הערות של אדם אחר.</p>${all.map(c=>`<details class="fallback-course"><summary><strong>${esc(c.course.title)}</strong><span>${c.modules.length} מודולים · ${c.lessons.length} שיעורים</span></summary><p>${esc(c.course.description)}</p>${c.modules.map(m=>`<details class="fallback-module"><summary>${esc(m.title)}</summary>${m.lessonIds.map(n=>{
    const l=c.lessons.find(x=>x.number===n),e=l.exercises||[];
    const body=l.ps?.theory?.length?l.ps.theory:[l.learning.principle,l.learning.professionalUse,l.learning.analysis];
    return `<details class="fallback-lesson" id="share-lesson-${n}"><summary>${l.displayNumber||n}. ${esc(l.title)}</summary>${body.filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('')}${l.videos.map(v=>`<p><a target="_blank" rel="noopener noreferrer" href="${esc(v.url)}">${esc(v.title)} · פתיחה ב־YouTube</a></p>`).join('')}${l.ps?.steps?.length?`<h3>שלבים</h3><ol>${l.ps.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}<h3>נקודות מפתח</h3><ul>${l.summary.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>${e.map(x=>`<h3>תרגול: ${esc(x.title)}</h3><p>${esc(x.goal)}</p><ol>${(x.steps||[]).map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`).join('')}</details>`;}).join('')}</details>`).join('')}</details>`).join('')}</main>`;
}
export function build(edition) {
  const share=edition==='share',claude=edition==='claude',prefix={share:'sharedPhotoAcademy:v2:',claude:'photoAcademyClaude:v1:',github:'photoAcademyGithub:v1:'}[edition];
  // The Pages site holds a key in the browser, so the page may talk to GitHub's API and to nothing else.
  const policy="default-src 'none'; script-src 'unsafe-inline' https://www.youtube.com; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob: https://i.ytimg.com https://img.youtube.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com; connect-src https://api.github.com; base-uri 'none'; form-action 'none'";
  const app=read('web/assets/app.js').replace(/await import\('\.\/([\w.-]+)'\)/g,'__academyModules["$1"]');
  const code=['(()=>{',!claude?'window.__ACADEMY_STANDALONE__=true;':'','const __academyModules=Object.create(null);',read('tools/prelude.js'),...MODULES.map(bundle),app,'})();'].join('\n').replace("'__EDITION__'",`'${edition}'`);
  const icon=`data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%237896F8'/%3E%3Cpath d='M18 18h20a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H18V18Zm9 8v12l11-6-11-6Z' fill='%23111318'/%3E%3C/svg%3E`;
  const loading='<main class="page"><p role="status">טוען את סביבת הלמידה ואת הנתונים השמורים…</p></main>';
  return `<!DOCTYPE html>
<html lang="he" dir="rtl" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1${!claude?', viewport-fit=cover':''}">
  <title>${share?'Photography Academy | גרסת שיתוף נקייה':'אקדמיית צילום, וידאו ו־Adobe'}</title>
  ${edition==='github'?`<meta http-equiv="Content-Security-Policy" content="${policy}">`:''}
  ${!claude?'':'<meta name="claude:search" content="אתר לימוד בעברית לצילום, וידאו ותוכנות Adobe: חמישה מסלולים, 220 שיעורים ו־261 סרטוני YouTube נבחרים. עוקבים בו אחרי התקדמות, כותבים הערות, שומרים סימניות ומסמנים תרגילים. ממשק כהה מימין לשמאל, בסגנון סביבת העבודה של Adobe. נקרא גם Photography Academy.">\n  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700;800&display=swap">'}
  ${!claude?'<meta name="robots" content="noindex">\n  <meta name="referrer" content="strict-origin-when-cross-origin">':''}
  <meta name="theme-color" content="#111318">
  <meta name="description" content="סביבת לימוד אישית לצילום דוקומנטרי, תאורת סטילס, צילום וידאו ופוסט־פרודקשן ב־Adobe.">
  <link rel="icon" href="${icon}">
  <style>${read('web/assets/styles.css')}</style>
  <style>${read('web/assets/photoshop.css')}</style>
  <style>${read('web/assets/plan.css')}</style>
  <script>
    (() => {
      try {
        const theme = localStorage.getItem('${prefix}theme') || 'dark';
        document.documentElement.dataset.theme = theme === 'system'
          ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
          : theme;
      } catch (_) {}
    })();
  </script>
  ${share?'<style>.standalone-fallback{max-width:1100px;margin:auto;padding:clamp(16px,4vw,48px);line-height:1.8}.standalone-fallback details{border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0;background:var(--surface)}.standalone-fallback summary{cursor:pointer;overflow-wrap:anywhere}.fallback-course>summary span{display:block;color:var(--muted);font-size:.9rem}.standalone-fallback a{overflow-wrap:anywhere}.standalone-fallback p{max-width:85ch}.standalone-fallback li{margin:8px 0}</style>':''}
</head>
<body>
  <a class="skip-link" href="#main-content">דלג לתוכן הראשי</a>
  <div id="offline-banner" class="offline-banner" role="status" hidden>
    אין חיבור לאינטרנט. תוכן שנשמר במכשיר זמין; ${share?'שינויים נשמרים בדפדפן הזה בלבד':'שינויים ימתינו לסנכרון'}. YouTube דורש חיבור.
  </div>
  <div id="app" aria-live="polite">${share?fallback():loading}</div>
  <div id="toast-region" class="toast-region" aria-live="polite" aria-atomic="true"></div>
  <div id="modal-root"></div>
  ${share?'<noscript>\n    <div class="noscript">תצוגת הקריאה זמינה. שמירת התקדמות והערות דורשת פתיחה בדפדפן שמפעיל JavaScript.</div>\n  </noscript>':''}
${DATA.map(file=>`  <script>${inline(read('web/assets/'+file))}</script>`).join('\n')}
  <script>${inline(code)}</script>
</body>
</html>
`;
}
if(process.argv[1]===import.meta.filename) {
  for(const [edition,file] of [['claude','dist/claude/index.html'],['share','dist/share/photography-academy.html'],['github','docs/index.html']]) {
    const html=build(edition),target=path.join(root,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,html);
    console.log(edition,file,Buffer.byteLength(html));
  }
}
