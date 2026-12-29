(async () => {
  'use strict';

  const ORIGINAL = window.COURSE_DATA;
  if(!ORIGINAL?.lessons || !Array.isArray(ORIGINAL.lessons)) throw new Error('נתוני הקורס לא נטענו. נסה לרענן בחיבור פעיל.');
  const COURSES = [
    { ...ORIGINAL, course: { ...ORIGINAL?.course, id: 'video', label: 'וידאו ועריכה', icon: 'video' } },
    ...(window.COURSE_EXPANSIONS || []),
    ...(window.PHOTOSHOP_COURSE ? [window.PHOTOSHOP_COURSE] : []),
  ];
  const coursesById = new Map(COURSES.map((data) => [data.course.id, data]));
  const allLessons = COURSES.flatMap((data) => data.lessons.map((lesson) => ({ ...lesson, courseId: data.course.id })));
  const allModules = COURSES.flatMap((data) => data.modules.map((module) => ({ ...module, courseId: data.course.id })));
  const definitions=window.LEARNING_ENHANCEMENTS?.definitions||{};
  allLessons.forEach(lesson=>{
    if(!lesson.conceptDefinitions?.length)lesson.conceptDefinitions=(lesson.concepts||[]).map(term=>({term,definition:definitions[term]||''}));
  });
  const videoRegistry = new Map();
  COURSES.flatMap((data) => data.videos).forEach((video) => {
    const existing = videoRegistry.get(video.id);
    if (existing) existing.lessonIds = [...new Set([...existing.lessonIds, ...video.lessonIds])];
    else videoRegistry.set(video.id, {...video,lessonIds:[...video.lessonIds]});
  });
  const allVideos = [...videoRegistry.values()];
  let DATA = COURSES[0];
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const toastRegion = document.getElementById('toast-region');
  const offlineBanner = document.getElementById('offline-banner');

  if (!DATA || !Array.isArray(DATA.lessons)) {
    app.innerHTML = '<main class="page"><div class="empty-state"><div><h1>נתוני הקורס לא נטענו</h1><p>ודא שקובץ נתוני הקורס נמצא לצד קובצי האתר ורענן את הדף.</p></div></div></main>';
    return;
  }

  const {STORAGE,EDITION} = await import('./edition.mjs');
  // The Claude edition runs inside a page that cannot embed YouTube, so videos open beside it.
  const CLAUDE = EDITION === 'claude';
  const GITHUB = EDITION === 'github';
  const SYNCED = CLAUDE || GITHUB;
  const STORAGE_KEY = STORAGE.state;
  const STATE_VERSION = 3;
  const PRE_UPGRADE_KEY = STORAGE.preUpgrade;
  const SNAPSHOTS_KEY = STORAGE.snapshots;
  const STATUS = {
    not_started: 'לא נצפה',
    in_progress: 'בתהליך',
    completed: 'הושלם',
  };

  const legacyLessons=window.PHOTOSHOP_COURSE?.legacyLessons||[];
  const photoshopAliases=window.PHOTOSHOP_COURSE?.aliases||{};
  const lessonsByNumber = new Map([...legacyLessons,...allLessons].map((lesson) => [lesson.number, lesson]));
  const modulesById = new Map(allModules.map((module) => [module.id, module]));

  const ICONS = {
    layers: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 12h10M7 16h6"/>',
    home: '<path d="M3 10.8 12 3l9 7.8"/><path d="M5.5 9.5V21h13V9.5M9 21v-7h6v7"/>',
    modules: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    play: '<path d="m9 7 8 5-8 5Z"/>',
    video: '<rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 10 4-2v8l-4-2Z"/>',
    library: '<path d="M4 4h5v16H4zM10.5 4h4v16h-4zM16 5l4-1 2 15-4 1z"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
    note: '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16"/>',
    moon: '<path d="M20 15.2A8 8 0 0 1 8.8 4a8 8 0 1 0 11.2 11.2Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.4 2.4 0 1 1 3.6 2.1c-.9.5-1.3 1-1.3 1.9M12 17h.01"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    circle: '<circle cx="12" cy="12" r="8"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>',
    chevronLeft: '<path d="m14.5 6-6 6 6 6"/>',
    chevronRight: '<path d="m9.5 6 6 6-6 6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  };

  function icon(name, label = '') {
    const aria = label ? ` role="img" aria-label="${escapeAttr(label)}"` : ' aria-hidden="true"';
    return `<span class="icon"${aria}><svg viewBox="0 0 24 24">${ICONS[name] || ICONS.circle}</svg></span>`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function escapeAttr(value) {
    return escapeHtml(value).replaceAll('`', '&#096;');
  }

  function normalize(value) {
    return String(value ?? '')
      .normalize('NFKD')
      .toLocaleLowerCase('he')
      .replace(/[\u0591-\u05C7]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function pad(number) {
    return String(number).padStart(2, '0');
  }

  function lessonLabel(number) {
    return pad(lessonsByNumber.get(number)?.displayNumber || number);
  }

  function adjacentLesson(lesson, direction) {
    const lessons = coursesById.get(lesson.courseId)?.lessons || DATA.lessons;
    const index = lessons.findIndex((item) => item.number === lesson.number);
    return lessons[index + direction] || null;
  }

  function rememberLesson(lesson, videoId) {
    const entry = { lessonId: lesson.number, videoId: videoId || null, updatedAt: new Date().toISOString() };
    state.progress.lastVisited = entry;
    state.progress.lastVisitedByCourse[lesson.courseId || DATA.course.id] = entry;
  }

  function formatDuration(seconds, compact = false) {
    const safe = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (compact) return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
    if (hours) return `${hours} שעות ו־${minutes} דקות`;
    if (minutes) return `${minutes} דקות`;
    return `${secs} שניות`;
  }

  function formatPercent(value) {
    return `${Math.round(Math.max(0, Math.min(100, value || 0)))}%`;
  }

  function timestamp(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function defaultState() {
    return {
      schemaVersion: STATE_VERSION,
      courseVersion: DATA.courseVersion,
      progress: { lessons: {}, videos: {}, lastVisited: null, lastVisitedByCourse: {}, lastWatched:null,lastWatchedByCourse:{} },
      workbench:{}, conflicts:{},
      notes: {},
      bookmarks: [],
      exercises: {},
      reviews: {},
      settings: { theme: 'dark', navCollapsed: false, toolsCollapsed: false, activeCourse: 'video' },
      updatedAt: new Date().toISOString(),
    };
  }

  let storageWarning = '';

  function loadState() {
    const fallback = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid root');
      if (!parsed.schemaVersion || parsed.schemaVersion < STATE_VERSION) {
        // Keep the exact pre-upgrade bytes, including legacy keys and notes.
        try {
          if (!localStorage.getItem(PRE_UPGRADE_KEY)) localStorage.setItem(PRE_UPGRADE_KEY, raw);
        } catch (_) {
          storageWarning = 'נתוני הלמידה הקיימים נטענו, אך גיבוי השדרוג לא נשמר כי האחסון חסום או מלא. מומלץ לייצא גיבוי בהגדרות.';
        }
      }
      const merged = {
        ...fallback,
        ...parsed,
        schemaVersion: STATE_VERSION,
        progress: {
          ...fallback.progress,
          ...(parsed.progress || {}),
          lessons: { ...(parsed.progress?.lessons || {}) },
          videos: { ...(parsed.progress?.videos || {}) },
          lastVisitedByCourse: { ...(parsed.progress?.lastVisitedByCourse || {}) },
        },
        notes: { ...(parsed.notes || {}) },
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        exercises: { ...(parsed.exercises || {}) },
        reviews: { ...(parsed.reviews || {}) },
        settings: { ...fallback.settings, ...(parsed.settings || {}) },
      };
      const last = merged.progress.lastVisited;
      const owner = lessonsByNumber.get(Number(last?.lessonId))?.courseId;
      if (owner && !merged.progress.lastVisitedByCourse[owner]) merged.progress.lastVisitedByCourse[owner] = last;
      return merged;
    } catch (error) {
      storageWarning = 'נתוני ההתקדמות המקומיים לא נקראו. האתר נפתח עם מצב חדש; אפשר לשחזר מגיבוי בהגדרות.';
      return fallback;
    }
  }


  const {AcademyStore} = await import('./storage.mjs');
  const {mergeBackup,parseTimeTokens} = await import('./state-core.mjs');
  const {createLearningUI} = await import('./learning-ui.mjs');
  const {createPhotoshopUI} = await import('./photoshop-ui.mjs');
  const {createPlanUI} = await import('./plan-ui.mjs');
  const {mergedLessonStatus,canonicalLessonNumber,PS_VIDEO_VERSION} = await import('./photoshop-continuity.mjs');
  const {createClaudeCloud} = await import('./claude-cloud.mjs');
  const {createGithubCloud} = await import('./github-cloud.mjs');
  const storage = new AcademyStore(CLAUDE ? {cloud:createClaudeCloud()} : GITHUB ? {cloud:createGithubCloud({storageKey:STORAGE.github})} : {});
  let state = await storage.init(loadState());
  if (SYNCED) {
    // A new device starts empty: give the stored progress a moment before the first drawing.
    await Promise.race([storage.sync(), new Promise((done) => setTimeout(done, 6000))]);
    state = clone(storage.state);
  }

  const ui = {
    navOpen: false,
    toolsOpen: false,
    toolsTab: 'toc',
    searchOpen: false,
    searchQuery: '',
    selectedVideoByLesson: {},
    moduleFilters: { query: '', domain: '', module: '', software: '', level: '', status: '', type: '' },
    videoFilters: { query: '', module: '', domain: '', sort: 'course' },
    scheduleView: 'weeks',
    pendingImport: null,
    confirmAction: null,
  };

  let player = null;
  let playerContext = null;
  let playerTick = null;
  let youtubeApiPromise = null;
  let noteSaveTimer = null;

  function safetySnapshot(reason) {
    try {
      const previous = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]');
      const snapshot = { id: Date.now().toString(36), reason, createdAt: new Date().toISOString(), data: clone(state) };
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify([snapshot, ...(Array.isArray(previous) ? previous : [])].slice(0, 3)));
      storage.backup(reason,state).catch(()=>toast('לא ניתן להשלים שמירת נקודת שחזור. מומלץ לייצא גיבוי.','warning'));
      return true;
    } catch (_) {
      toast('לא ניתן ליצור נקודת שחזור. ייצא גיבוי לפני החלפת הנתונים.', 'warning');
      return false;
    }
  }

  function exerciseProgress(data = DATA) {
    const exercises = data.lessons.flatMap((lesson) => (lesson.exercises || []));
    return { completed: exercises.filter((exercise) => state.exercises[exercise.id]?.completed).length, total: exercises.length };
  }


  function persist() {
    state.updatedAt = new Date().toISOString();
    return storage.save(state);
  }


  function applyTheme() {
    let theme = state.settings.theme || 'dark';
    if (theme === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try{localStorage.setItem(STORAGE.theme,state.settings.theme);}catch(_){}
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f5f8' : '#111318');
  }

  function getLessonStatus(number) {
    const lesson=lessonsByNumber.get(canonicalLessonNumber(number,photoshopAliases));
    const status=lesson?.catalogVersion===PS_VIDEO_VERSION?mergedLessonStatus(lesson,state):state.progress.lessons[String(number)]?.status;
    return STATUS[status] ? status : 'not_started';
  }

  function setLessonStatus(number, status) {
    if (!STATUS[status] || !lessonsByNumber.has(number)) return;
    state.progress.lessons[String(number)] = {
      ...(state.progress.lessons[String(number)] || {}),
      status,
      ...(lessonsByNumber.get(number)?.ps?{catalogVersion:PS_VIDEO_VERSION}:{}),
      updatedAt: new Date().toISOString(),
    };
    persist();
    updateProgressChrome();
  }

  function videoKey(lessonNumber, videoId) {
    return `${lessonNumber}:${videoId || 'missing'}`;
  }

  function getVideoProgress(lessonNumber, videoId) {
    return state.progress.videos[videoKey(lessonNumber, videoId)] || {
      status: 'not_started',
      lastTime: 0,
      watchSeconds: 0,
      ended: false,
    };
  }

  function setVideoProgress(lessonNumber, videoId, patch) {
    const key = videoKey(lessonNumber, videoId);
    state.progress.videos[key] = {
      ...getVideoProgress(lessonNumber, videoId),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    persist();
  }

  function courseProgress(data = DATA) {
    const completed = data.lessons.filter((lesson) => getLessonStatus(lesson.number) === 'completed');
    const inProgress = data.lessons.filter((lesson) => getLessonStatus(lesson.number) === 'in_progress');
    const completedSeconds = completed.reduce((sum, lesson) => sum + (lesson.durationSeconds || 0), 0);
    const remainingSeconds = data.lessons
      .filter((lesson) => getLessonStatus(lesson.number) !== 'completed')
      .reduce((sum, lesson) => sum + (lesson.durationSeconds || 0), 0);
    const numbers = new Set(data.lessons.map((lesson) => lesson.number));
    const actualWatchSeconds = Object.entries(state.progress.videos)
      .filter(([key]) => numbers.has(Number(key.split(':')[0])))
      .reduce((sum, [, value]) => sum + Math.max(0, Number(value.watchSeconds) || 0), 0);
    const modulesCompleted = data.modules.filter((module) =>
      module.lessonIds.every((number) => getLessonStatus(number) === 'completed')
    ).length;
    return {
      completed: completed.length,
      inProgress: inProgress.length,
      remaining: data.lessons.length - completed.length,
      percent: data.lessons.length ? (completed.length / data.lessons.length) * 100 : 0,
      completedSeconds,
      remainingSeconds,
      actualWatchSeconds,
      modulesCompleted,
    };
  }

  function moduleProgress(module) {
    const lessons = module.lessonIds.map((number) => lessonsByNumber.get(number)).filter(Boolean);
    const completed = lessons.filter((lesson) => getLessonStatus(lesson.number) === 'completed').length;
    const started = lessons.filter((lesson) => getLessonStatus(lesson.number) !== 'not_started').length;
    return { completed, started, total: lessons.length, percent: lessons.length ? (completed / lessons.length) * 100 : 0 };
  }

  function parseRoute() {
    const raw = (location.hash || '#/dashboard').replace(/^#\/?/, '');
    const [pathPart, queryPart = ''] = raw.split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const query=new URLSearchParams(queryPart);
    let id=parts[1]?(parts[0]==='course'||parts[0]==='sources'?parts[1]:Number(parts[1])):null;
    if(parts[0]==='lesson'&&photoshopAliases[id]&&photoshopAliases[id]!==id){query.set('legacy',String(id));id=canonicalLessonNumber(id,photoshopAliases);}
    return {page:parts[0]||'dashboard',id,query};
  }

  function routeHref(page, id = null, query = null) {
    let value = `#/${page}${id != null ? `/${id}` : ''}`;
    const scoped = ['modules', 'videos', 'schedule', 'progress'].includes(page);
    if (query || scoped) {
      const suffix = new URLSearchParams({ ...(scoped ? { course: DATA.course.id } : {}), ...(query || {}) }).toString();
      if (suffix) value += `?${suffix}`;
    }
    return value;
  }

  function currentLesson() {
    const route = parseRoute();
    return route.page === 'lesson' ? lessonsByNumber.get(route.id) : null;
  }

  function bookmarkKey(type, lessonId, extra = '') {
    return [type, lessonId || '', extra || ''].join(':');
  }

  function isBookmarked(type, lessonId, extra = '') {
    const key = bookmarkKey(type, lessonId, extra);
    return state.bookmarks.some((item) => item.key === key);
  }

  function toggleBookmark(type, lessonId, extra = '') {
    const key = bookmarkKey(type, lessonId, extra);
    const index = state.bookmarks.findIndex((item) => item.key === key);
    if (index >= 0) {
      state.bookmarks.splice(index, 1);
      persist();
      syncBookmarkButtons(key, false);
      toast('הפריט הוסר מהשמורים.');
      return false;
    }
    state.bookmarks.push({ key, type, lessonId: Number(lessonId), extra, createdAt: new Date().toISOString() });
    persist();
    syncBookmarkButtons(key, true);
    toast('הפריט נוסף לשמורים.', 'success');
    return true;
  }

  function syncBookmarkButtons(key, active) {
    document.querySelectorAll('[data-bookmark-key]').forEach((button) => {
      if (button.dataset.bookmarkKey === key) {
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
        button.title = active ? 'הסר מהשמורים' : 'הוסף לשמורים';
      }
    });
  }

  function toast(message, type = '', action = null) {
    const node = document.createElement('div');
    node.className = `toast ${type}`.trim();
    const symbol = type === 'success' ? icon('check') : type === 'warning' ? icon('info') : icon('circle');
    node.innerHTML = `${symbol}<span>${escapeHtml(message)}</span>${action ? `<button class="toast-action" type="button">${escapeHtml(action.label)}</button>` : '<span></span>'}`;
    if (action) node.querySelector('button')?.addEventListener('click', () => {
      action.run();
      node.remove();
    });
    toastRegion.appendChild(node);
    setTimeout(() => node.remove(), action ? 7000 : 3600);
  }

  function statusPill(status, extraClass = '') {
    return `<span class="status-pill ${status} ${extraClass}">${STATUS[status]}</span>`;
  }

  function progressBar(percent, large = false, success = false) {
    return `<div class="progress-track${large ? ' large' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}"><span class="progress-fill${success ? ' success' : ''}" style="--progress:${Math.max(0, Math.min(100, percent))}%"></span></div>`;
  }

  function topbar(route) {
    const progress = courseProgress();
    const theme = document.documentElement.dataset.theme;
    const lesson = route.page === 'lesson' ? lessonsByNumber.get(route.id) : null;
    return `
      <header class="topbar">
        <a class="brand" href="#/dashboard" aria-label="Video Academy, עמוד הבית">
          <span class="brand-mark">${icon('play')}</span>
          <span class="brand-copy"><span class="brand-title">Photography Academy</span><span class="brand-subtitle">צילום, סיפור ופוסט ב־Adobe</span></span>
        </a>
        <div class="top-search">
          <button class="top-search-button" type="button" data-action="open-search" aria-label="פתיחת חיפוש">
            ${icon('search')}<span class="search-placeholder">חיפוש בשיעורים, במושגים ובהערות</span><span class="shortcut-chip">⌘/Ctrl K</span>
          </button>
        </div>
        <div class="top-actions">
          ${!['dashboard','settings','notes','saved','studio','glossary','practice','conflicts','plan','photoshop-reference'].includes(route.page)?`<div class="top-progress" aria-label="התקדמות במסלול ${escapeAttr(DATA.course.label)}">${progressBar(progress.percent)}<span class="top-progress-copy">${formatPercent(progress.percent)}</span></div>`:''}
          <a class="sync-badge" href="#/conflicts" data-conflict-badge ${Object.keys(state.conflicts||{}).length?'':'hidden'}><span data-conflict-label>גרסאות לבדיקה</span></a><a class="sync-badge" href="#/settings" aria-label="מצב שמירה"><span data-sync-label>${features.cloudLabel()}</span></a>
          ${lesson?`<button class="icon-button" data-action="toggle-focus" aria-label="מצב למידה ממוקד" title="מצב למידה ממוקד">${icon('eye')}</button>`:''}
          ${lesson ? `<button class="icon-button" type="button" data-action="toggle-tools" aria-label="פתיחת כלי השיעור" title="כלי השיעור">${icon('panel')}</button>` : ''}
          <button class="icon-button hide-mobile" type="button" data-action="toggle-theme" aria-label="החלפת מצב תצוגה" title="מצב תצוגה">${icon(theme === 'dark' ? 'sun' : 'moon')}</button>
          <button class="icon-button hide-mobile" type="button" data-action="show-shortcuts" aria-label="קיצורי מקשים" title="קיצורי מקשים">${icon('help')}</button>
          <button class="icon-button desktop-only" type="button" data-action="toggle-nav" aria-label="צמצום הניווט" title="צמצום ניווט">${icon('menu')}</button>
          <button class="icon-button mobile-only" type="button" data-action="toggle-nav" aria-label="פתיחת הניווט" title="תפריט">${icon('menu')}</button>
        </div>
      </header>`;
  }

  const MAIN_NAV = [
    ['dashboard', 'home', 'כל המסלולים'],
    ...(SYNCED ? [['plan', 'list', 'תוכנית חופשה']] : []),
    ['course', 'play', 'מסך המסלול'],
    ['modules', 'modules', 'כל השיעורים'],
    ['videos', 'library', 'ספריית הסרטונים'],
    ['saved', 'bookmark', 'שמורים'],
    ['notes', 'note', 'הערות'],
    ['schedule', 'calendar', 'מסלול 26 שבועות'],
    ['progress', 'chart', 'התקדמות'],
    ['practice', 'check', 'תרגול ויישום'],
    ['glossary', 'info', 'מושגים וטכניקות'],
    ['studio', 'eye', 'מחברת הצלם'],
    ['settings', 'settings', 'הגדרות וגיבוי'],
  ];


  function renderMainNav(route) {
    const secondary=['videos','glossary','studio','schedule'];
    const links=(more)=>MAIN_NAV.filter(([page])=>(page!=='schedule'||DATA.course.id==='video')&&(page!=='videos'||!DATA.course.authored||DATA.course.videoBased)&&secondary.includes(page)===more).map(([page,name,label])=>`<li><a class="nav-link${route.page===page?' is-active':''}" href="${routeHref(page,page==='course'?DATA.course.id:null)}" ${route.page===page?'aria-current="page"':''}>${icon(name)}<span class="nav-link-label">${label}</span></a></li>`).join('');
    return `<ul class="nav-list">${links(false)}</ul><details class="nav-secondary" ${secondary.includes(route.page)?'open':''}><summary>ספריות וכלי למידה</summary><ul class="nav-list">${links(true)}</ul></details>`;
  }
  function resumeEntry(data=DATA) {
    const saved=data.course.authored&&!data.course.videoBased?state.progress.lastVisitedByCourse?.[data.course.id]:(state.progress.lastWatchedByCourse?.[data.course.id]||(data.course.videoBased?state.progress.lastVisitedByCourse?.[data.course.id]:null));
    const watched=saved?{...saved,lessonId:canonicalLessonNumber(saved.lessonId,photoshopAliases)}:null;
    const lesson=lessonsByNumber.get(watched?.lessonId);
    if(lesson && getLessonStatus(lesson.number)!=='completed') return watched;
    const own=data.lessons, index=lesson?own.findIndex(x=>x.number===lesson.number):-1;
    const next=own.slice(index+1).find(x=>getLessonStatus(x.number)!=='completed')||own.find(x=>getLessonStatus(x.number)!=='completed')||own[0];
    return {lessonId:next.number,videoId:next.videos[0]?.id,recommended:true};
  }
  function sidebar(route) {
    const activeModuleId = route.page === 'module'
      ? route.id
      : route.page === 'lesson' ? lessonsByNumber.get(route.id)?.moduleId : null;
    return `
      <aside class="side-nav${ui.navOpen ? ' is-open' : ''}" aria-label="ניווט ראשי">
        <div class="nav-inner">
          <div class="course-switch-wrap"><label class="small muted" for="course-switch">מסלול לימוד</label><select id="course-switch" class="select" data-change="course">${COURSES.map((data) => `<option value="${data.course.id}"${DATA.course.id === data.course.id ? ' selected' : ''}>${escapeHtml(data.course.label)}</option>`).join('')}</select></div>
          <div class="nav-section">
            <div class="nav-label"><span>סביבת הלמידה</span><span>${DATA.course.lessonCount} שיעורים</span></div>
            ${renderMainNav(route)}${DATA.course.authored?'<a class="nav-link" href="#/photoshop-reference">קיצורי Photoshop וכלים</a>':''}
          </div>
          <div class="nav-section">
            <div class="nav-label"><span>מודולים</span><span>${courseProgress().modulesCompleted}/${DATA.modules.length}</span></div>
            <ul class="module-nav-list">${DATA.modules.map((module) => {
              const moduleStatus = moduleProgress(module);
              const expanded = module.id === activeModuleId;
              return `<li>
                <a class="module-nav-link${expanded ? ' is-active' : ''}" href="${routeHref('module', module.id)}" title="${escapeAttr(module.title)}">
                  <span class="module-number">${module.number}</span>
                  <span class="module-nav-copy"><span class="module-nav-title">${escapeHtml(module.title)}</span><span class="module-nav-meta">${moduleStatus.completed}/${moduleStatus.total} · ${escapeHtml(module.duration)}</span></span>
                </a>
                ${expanded ? `<ul class="lesson-nav-list">${module.lessonIds.map((number) => {
                  const lesson = lessonsByNumber.get(number);
                  const status = getLessonStatus(number);
                  return `<li><a class="lesson-nav-link${route.page === 'lesson' && route.id === number ? ' is-active' : ''}" href="${routeHref('lesson', number)}" title="${escapeAttr(lesson.title)}">
                    <span class="lesson-nav-state ${status}"></span><span class="lesson-nav-number">${lessonLabel(number)}</span><span class="lesson-nav-title">${escapeHtml(lesson.title)}</span>
                  </a></li>`;
                }).join('')}</ul>` : ''}
              </li>`;
            }).join('')}</ul>
          </div>
        </div>
      </aside>`;
  }

  function moduleCard(module) {
    const progress = moduleProgress(module);
    return `<a class="module-card" href="${routeHref('module', module.id)}">
      <span class="module-card-top"><span class="module-card-number">MODULE ${module.number}</span><span class="badge">${escapeHtml(module.category)}</span></span>
      <h3>${escapeHtml(module.title)}</h3><p class="module-card-description">${escapeHtml(module.goals[0] || '')}</p>
      <span class="module-card-footer"><span class="module-card-meta"><span>${module.lessonCount} שיעורים · ${escapeHtml(module.duration)}</span><span>${formatPercent(progress.percent)}</span></span>${progressBar(progress.percent)}</span>
    </a>`;
  }

  function dashboardPage() {
    const progress = courseProgress();
    const fallback = DATA.lessons.find((lesson) => getLessonStatus(lesson.number) !== 'completed') || DATA.lessons[0];
    const courseLast = resumeEntry();
    const lesson = lessonsByNumber.get(courseLast?.lessonId) || fallback;
    const module = modulesById.get(lesson.moduleId);
    const lastVideoId = courseLast?.lessonId === lesson.number ? courseLast?.videoId : lesson.videos[0]?.id;
    const video = lesson.videos.find((item) => item.id === lastVideoId) || lesson.videos[0];
    const videoProgress = video ? getVideoProgress(lesson.number, video.id) : null;
    const resumeText = videoProgress?.lastTime > 5 ? `המשך מ־${timestamp(videoProgress.lastTime)}` : 'המשך ללמוד';
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">מסלול הלימוד</p><h1>${escapeHtml(DATA.course.title)}</h1><p class="lead">${escapeHtml(DATA.course.description)}</p></div><a class="button" href="#/dashboard">כל המסלולים</a></div>
      ${DATA.course.videoBased?photoshop.continuityNotice(DATA):''}
      <section class="dashboard-hero" aria-label="המשך למידה והתקדמות">
        <article class="continue-card">
          <div class="continue-copy"><span class="badge accent">${courseLast.recommended?"השיעור הבא המומלץ":DATA.course.authored?"המשך למידה":"המשך צפייה"}</span><h2 class="continue-title">${lessonLabel(lesson.number)}. ${escapeHtml(lesson.title)}</h2>
            <p class="continue-subtitle">מודול ${module.number}: ${escapeHtml(module.title)}</p>
            <p class="continue-subtitle">${video ? `הסרטון האחרון: ${escapeHtml(video.title)}` : DATA.course.authored?'מדריך כתוב עם הדגמה, תרגול ובדיקת הבנה':'לא נבחר סרטון'}</p>
            <div class="continue-actions"><a class="button primary" href="${routeHref('lesson', lesson.number, video?.id ? { video: video.id } : null)}">${icon('play')} ${resumeText}</a><a class="button" href="${routeHref('module', module.id)}">למודול</a></div>
          </div>
          <div class="continue-visual" aria-hidden="true"><span class="visual-play">${icon('play')}</span></div>
        </article>
        <article class="course-progress-card">
          <div class="course-progress-ring" style="--progress:${progress.percent}%"><span class="course-progress-number">${formatPercent(progress.percent)}</span></div>
          <div class="course-progress-lines"><div class="detail-line"><span>שיעורים שסומנו כהושלמו</span><strong>${progress.completed} מתוך ${DATA.course.lessonCount}</strong></div>
            <div class="detail-line"><span>מודולים שהושלמו</span><strong>${progress.modulesCompleted} מתוך ${DATA.course.moduleCount}</strong></div>
            <div class="detail-line"><span>${DATA.course.authored&&!DATA.course.videoBased?'היקף הלמידה':'זמן צפייה מתוכנן שנותר'}</span><strong>${DATA.course.authored&&!DATA.course.videoBased?'קריאה ותרגול בקצב אישי':formatDuration(progress.remainingSeconds)}</strong></div>${progressBar(progress.percent, true)}
          </div>
        </article>
      </section>
      <section class="stats-grid" aria-label="נתוני הקורס">
        <div class="stat"><span class="stat-label">מבנה הקורס</span><strong class="stat-value">${DATA.course.moduleCount} מודולים</strong><span class="stat-note">${DATA.course.lessonCount} שיעורים</span></div>
        ${DATA.course.authored?photoshop.stats(DATA):`<div class="stat"><span class="stat-label">משך צפייה ${DATA.course.unknownDurationCount ? 'ידוע' : 'מאומת'}</span><strong class="stat-value">${DATA.course.totalDuration}</strong><span class="stat-note">${DATA.course.uniqueVideoCount} סרטונים ייחודיים${DATA.course.unknownDurationCount ? ` · ${DATA.course.unknownDurationCount} משכים לא אומתו` : ''}</span></div>`}
        <div class="stat"><span class="stat-label">בתהליך</span><strong class="stat-value">${progress.inProgress} שיעורים</strong><span class="stat-note">${progress.remaining} טרם הושלמו</span></div>
        ${DATA.course.id === 'video' ? `<div class="stat"><span class="stat-label">מסלול מומלץ</span><strong class="stat-value">26 שבועות</strong><span class="stat-note">המלצה בלבד, ללא מועדים</span></div>` : `<div class="stat"><span class="stat-label">תרגול מעשי</span><strong class="stat-value">${exerciseProgress().completed}/${exerciseProgress().total}</strong><span class="stat-note">מסומן בנפרד מצפייה</span></div>`}
      </section>
      ${DATA.course.id !== 'video' ? `<div class="course-source-link"><a class="button" href="${routeHref('sources', DATA.course.id)}">${icon('info')} מקורות המסלול והתאמה לציוד</a>${DATA.course.authored?'<a class="button" href="#/photoshop-reference">קיצורי Photoshop וכלים</a>':''}<span class="small muted">${escapeHtml(DATA.course.learningMode)}</span></div>` : ''}
      ${DATA.course.authored?photoshop.projects(DATA):''}
      <div class="section-heading"><h2>סקירת המודולים</h2><a href="${routeHref('modules')}">כל השיעורים והמסננים</a></div>
      <section class="module-grid" aria-label="מודולי הקורס">${DATA.modules.map(moduleCard).join('')}</section>
    </div></main>`;
  }

  function homePage() {
    const recentGuide=lessonsByNumber.get(canonicalLessonNumber(state.progress.lastVisited?.lessonId,photoshopAliases))?.ps;
    let lastEntry=recentGuide && Date.parse(state.progress.lastVisited?.updatedAt||0)>Date.parse(state.progress.lastWatched?.updatedAt||0)?state.progress.lastVisited:state.progress.lastWatched;
    let last = lessonsByNumber.get(canonicalLessonNumber(lastEntry?.lessonId,photoshopAliases));
    let isNext = false;
    if (last && getLessonStatus(last.number) === 'completed') {
      const entry = resumeEntry(coursesById.get(last.courseId));
      const next = lessonsByNumber.get(entry.lessonId);
      if (next && getLessonStatus(next.number) !== 'completed') { isNext = next.number !== last.number; lastEntry = entry; last = next; }
    }
    const opened=lessonsByNumber.get(canonicalLessonNumber(state.progress.lastVisited?.lessonId,photoshopAliases));
    const descriptions={photoshop:'Photoshop מהבסיס: שכבות, מסכות, צבע, RAW, ריטוש ופוטומונטאז׳. 50 סרטוני הדרכה נבחרים עם הסברים, תרגילים ובדיקות הבנה בעברית.',video:'צילום קולנועי, סיפור ועריכה ב־Premiere Pro, לצד After Effects, Audition ו־Media Encoder.',documentary:'רגעים אנושיים, צילום רחוב וסיפור בתמונות. מצפייה וניתוח לעבודת שטח ולסדרה אישית.',lighting:'אור טבעי ומלאכותי לסטילס. הסברים ותרגולים שאפשר להתחיל ללא ציוד תאורה נוסף.',tips:'Sony A7 V, עדשות, תנועה וזרימת עבודה ב־Adobe. מקורות ממוקדים לפי הצורך.'};
    const showAddressNotice = false;
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">סביבת הלמידה האישית</p><h1>מסלולי הלימוד שלי</h1><p class="lead">חמישה מסלולים במקום אחד. לכל מסלול רצף לימוד, הערות והתקדמות משלו.</p></div></div>
      ${showAddressNotice ? `<div class="home-resume"><div><h2>כתובת האתר עודכנה</h2><p class="small muted">אם כבר למדת בכתובת הקודמת, יש לייבא את גיבוי ה־JSON שלה כדי להמשיך מהנתונים הקיימים.</p></div><a class="button" href="#/settings">ייבוא גיבוי קודם</a></div>` : ''}
      ${last ? `<div class="home-resume"><div><span class="small muted">${isNext?'השיעור הבא':last.ps?'המשך למידה':'המשך צפייה'} · ${escapeHtml(coursesById.get(last.courseId).course.label)}</span><h2>${escapeHtml(last.title)}</h2></div><a class="button primary" href="${routeHref('lesson', last.number, lastEntry?.videoId?{video:lastEntry.videoId}:null)}">${icon('play')} המשך ללמוד</a></div>` : ''}
      ${opened && opened.number!==last?.number?`<p class="recent-opened small muted">נפתח לאחרונה: <a href="${routeHref('lesson',opened.number)}">${escapeHtml(opened.title)}</a></p>`:''}
      ${SYNCED?plan.homeCard():''}
      ${features.activePracticeCard()}
      <section class="course-grid" aria-label="מסלולי הלימוד">${COURSES.map((data) => {
        const progress = courseProgress(data);
        const exercise = exerciseProgress(data);
        const entry=resumeEntry(data); const visited = lessonsByNumber.get(entry.lessonId);
        return `<article class="course-card" data-course-id="${data.course.id}"><span class="course-card-icon">${icon(data.course.icon || 'eye')}</span><div class="course-card-copy"><h2>${escapeHtml(data.course.title)}</h2><p>${escapeHtml(descriptions[data.course.id])}</p></div>
          <div class="course-card-facts"><span>${data.modules.length} מודולים · ${data.lessons.length} שיעורים</span><span>${data.course.authored&&!data.course.videoBased?'מדריכים, המחשות ותרגול בקצב אישי':escapeHtml(data.course.totalDuration)+' צפייה'+(data.course.unknownDurationCount?' ידועה':'')}</span></div>
          <div class="course-card-progress"><div class="detail-line"><span>שיעורים שהושלמו · ${progress.completed}/${data.lessons.length}</span><strong>${formatPercent(progress.percent)}</strong></div>${progressBar(progress.percent)}${exercise.total ? `<p class="small muted">תרגול: ${exercise.completed}/${exercise.total} הושלמו</p>` : ''}</div>
          <div class="course-card-actions"><a class="button primary" href="${routeHref('lesson', visited.number,entry.videoId?{video:entry.videoId}:null)}">${entry.recommended?'תחילת למידה':'המשך ללמוד'}</a><a class="course-syllabus-link" href="${routeHref('course',data.course.id)}">סילבוס המסלול</a></div>
        </article>`;
      }).join('')}</section>
      <p class="small muted local-storage-note">${CLAUDE?`ההתקדמות וההערות נשמרות אוטומטית באתר הפרטי שלך ב־Claude וזמינות בכל מכשיר. מצב השמירה מופיע בסרגל העליון.`:GITHUB?(storage.options.cloud.info()?`ההתקדמות וההערות נשמרות אוטומטית במאגר הפרטי שלך וזמינות בכל מכשיר מחובר. מצב השמירה מופיע בסרגל העליון.`:`ההתקדמות וההערות נשמרות כרגע רק בדפדפן הזה. <a href="#/settings">חיבור לשמירה אונליין</a>`):`גרסת שיתוף נקייה, ללא נתוני למידה אישיים מצורפים. כל לומד שומר התקדמות והערות בדפדפן שלו בלבד. אפשר לייצא גיבוי בהגדרות.`}</p>
    </div></main>`;
  }

  function sourcesPage() {
    return `<main id="main-content" class="main-panel"><div class="page narrow"><div class="page-heading"><div><p class="eyebrow">${escapeHtml(DATA.course.label)}</p><h1>מקורות ובחירות פדגוגיות</h1><p class="lead">המקורות נבחרו לפי עומק, התאמה לנושא ויכולת ללמד דרך עבודות אמיתיות. זו בחירה מקצועית למסלול, לא דירוג אוניברסלי.</p></div><a class="button" href="${routeHref('course', DATA.course.id)}">חזרה למסלול</a></div>
      <section class="source-details">${(DATA.sources || []).map((source) => `<article class="source-card"><h2>${escapeHtml(source.name)}</h2><p><strong>התמחות:</strong> ${escapeHtml(source.specialty)}</p><p>${escapeHtml(source.contribution)}</p><p class="muted">${escapeHtml(source.why)}</p>${safeExternalLink(source.sourceUrl, 'מקור')}</article>`).join('')}</section>
      ${DATA.supplementarySources?.length ? `<section class="panel" style="margin-top:18px"><h2>מקורות משלימים למקרי בוחן ולכלים</h2>${DATA.supplementarySources.map((source) => `<article class="reference-item"><h3>${escapeHtml(source.name)}</h3><p>${escapeHtml(source.why)}</p>${safeExternalLink(source.sourceUrl,'מקור')}</article>`).join('')}</section>` : ''}
      ${(DATA.gearReferences || []).length ? `<section class="panel"><h2>התאמה לציוד ומקורות רשמיים</h2>${DATA.gearReferences.map((ref) => `<article class="reference-item"><h3>${escapeHtml(ref.item || ref.title)}</h3><p>${escapeHtml(ref.notes || ref.summary)}</p>${safeExternalLink(ref.url, 'מסמך המקור')}</article>`).join('')}</section>` : ''}
      <p class="verification-note">${escapeHtml(DATA.course.verificationDisclaimer)}</p>
    </div></main>`;
  }

  function safeExternalLink(url, label) {
    if (!/^https:\/\//.test(String(url || ''))) return '';
    return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ${icon('external')}</a>`;
  }

  function filtersTemplate() {
    const software = [...new Set(DATA.lessons.map((lesson) => lesson.software).filter((value) => value && value !== 'ללא'))].sort();
    return `<div class="filter-bar" aria-label="סינון שיעורים">
      <div class="field"><label for="lesson-filter-query">חיפוש</label><input id="lesson-filter-query" class="input" data-filter="query" value="${escapeAttr(ui.moduleFilters.query)}" placeholder="שם שיעור, מושג, סרטון או ערוץ"></div>
      <div class="field"><label for="lesson-filter-domain">תחום</label><select id="lesson-filter-domain" class="select" data-filter="domain">
        <option value="">כל התחומים</option>${[...new Set(DATA.lessons.map((lesson) => lesson.category))].map((category) => `<option value="${escapeAttr(category)}"${ui.moduleFilters.domain === category ? ' selected' : ''}>${escapeHtml(category)}</option>`).join('')}
      </select></div>
      <div class="field"><label for="lesson-filter-module">מודול</label><select id="lesson-filter-module" class="select" data-filter="module"><option value="">כל המודולים</option>${DATA.modules.map((module) => `<option value="${module.id}"${String(module.id) === ui.moduleFilters.module ? ' selected' : ''}>${module.number}. ${escapeHtml(module.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="lesson-filter-software">תוכנה</label><select id="lesson-filter-software" class="select" data-filter="software"><option value="">כל התוכנות</option><option value="ללא"${ui.moduleFilters.software === 'ללא' ? ' selected' : ''}>ללא תוכנה</option>${software.map((value) => `<option value="${escapeAttr(value)}"${ui.moduleFilters.software === value ? ' selected' : ''}>${escapeHtml(value)}</option>`).join('')}</select></div>
      <div class="field"><label for="lesson-filter-level">רמה</label><select id="lesson-filter-level" class="select" data-filter="level"><option value="">כל הרמות</option>${['בסיסי', 'בינוני', 'מתקדם'].map((value) => `<option value="${value}"${ui.moduleFilters.level === value ? ' selected' : ''}>${value}</option>`).join('')}</select></div>
      <div class="field"><label for="lesson-filter-status">מצב צפייה</label><select id="lesson-filter-status" class="select" data-filter="status"><option value="">כל המצבים</option>${Object.entries(STATUS).map(([key, label]) => `<option value="${key}"${ui.moduleFilters.status === key ? ' selected' : ''}>${label}</option>`).join('')}</select></div>
      <div class="field"><label for="lesson-filter-type">סוג שיעור</label><select id="lesson-filter-type" class="select" data-filter="type"><option value="">ליבה והעשרה</option><option value="ליבה"${ui.moduleFilters.type === 'ליבה' ? ' selected' : ''}>ליבה</option><option value="העשרה"${ui.moduleFilters.type === 'העשרה' ? ' selected' : ''}>העשרה</option></select></div>
    </div>`;
  }

  function lessonMatchesFilters(lesson) {
    const filters = ui.moduleFilters;
    if (filters.domain && lesson.category !== filters.domain) return false;
    if (filters.module && String(lesson.moduleId) !== filters.module) return false;
    if (filters.software && lesson.software !== filters.software) return false;
    if (filters.level && lesson.level !== filters.level) return false;
    if (filters.status && getLessonStatus(lesson.number) !== filters.status) return false;
    if (filters.type && lesson.type !== filters.type) return false;
    if (filters.query) {
      const haystack = normalize([lesson.title, lesson.topic, lesson.software, lesson.concepts.join(' '), (lesson.ps?.menus||[]).join(' '), lesson.learning.principle, lesson.learning.professionalUse, lesson.learning.analysis, lesson.videos.map((video) => `${video.title} ${video.channel}`).join(' ')].join(' '));
      if (!haystack.includes(normalize(filters.query))) return false;
    }
    return true;
  }

  function lessonRow(lesson) {
    const status = getLessonStatus(lesson.number);
    const key = bookmarkKey('lesson', lesson.number);
    const bookmarked = isBookmarked('lesson', lesson.number);
    return `<div class="lesson-row">
      <span class="lesson-row-number">${lessonLabel(lesson.number)}</span>
      <a class="lesson-row-copy" href="${routeHref('lesson', lesson.number)}"><p class="lesson-row-title">${escapeHtml(lesson.title)}</p><p class="lesson-row-description">${escapeHtml(lesson.learning.principle)}</p></a>
      <span class="lesson-row-meta">${lesson.ps&&!lesson.videos.length?'מדריך כתוב · תרגול ובדיקת הבנה':lesson.videos.length+' '+(lesson.videos.length===1?'סרטון':'סרטונים')+' · '+escapeHtml(lesson.duration)}</span>
      <span class="lesson-row-meta level">${escapeHtml(lesson.level)}</span>${statusPill(status)}
      <button class="bookmark-button${bookmarked ? ' is-active' : ''}" type="button" data-action="bookmark" data-bookmark-type="lesson" data-lesson-id="${lesson.number}" data-bookmark-key="${key}" aria-pressed="${bookmarked}" aria-label="${bookmarked ? 'הסר שיעור מהשמורים' : 'שמור שיעור'}" title="${bookmarked ? 'הסר מהשמורים' : 'שמור שיעור'}">${icon('bookmark')}</button>
    </div>`;
  }

  function modulesPage() {
    const lessons = DATA.lessons.filter(lessonMatchesFilters);
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">${escapeHtml(DATA.course.label)} · ${DATA.lessons.length} שיעורים · ${DATA.modules.length} מודולים</p><h1>כל השיעורים</h1><p class="lead">חיפוש וסינון לפי תחום, תוכנה, רמה, מצב צפייה וסוג שיעור.</p></div></div>
      ${filtersTemplate()}<div class="section-heading"><h2>${lessons.length} תוצאות</h2><button class="button ghost small-button" type="button" data-action="clear-lesson-filters">נקה מסננים</button></div>
      ${lessons.length ? `<section class="lesson-list">${lessons.map(lessonRow).join('')}</section>` : emptyState('לא נמצאו שיעורים', 'נסה לשנות את החיפוש או לנקות מסנן אחד או יותר.', 'search')}
    </div></main>`;
  }

  function modulePage(moduleId) {
    const module = modulesById.get(moduleId);
    if (!module) return notFoundPage('המודול לא נמצא');
    const progress = moduleProgress(module);
    const lessons = module.lessonIds.map((number) => lessonsByNumber.get(number)).filter(Boolean);
    return `<main id="main-content" class="main-panel"><div class="page">
      <section class="module-hero">
        <div><p class="eyebrow">מודול ${module.number} · ${escapeHtml(module.category)}</p><h1>${escapeHtml(module.title)}</h1><ul class="goal-list">${module.goals.map((goal) => `<li>${escapeHtml(goal)}</li>`).join('')}</ul></div>
        <aside class="module-summary" aria-label="פרטי המודול">
          <div class="detail-line"><span>שיעורים</span><strong>${module.lessonCount}</strong></div><div class="detail-line"><span>${DATA.course.authored&&!DATA.course.videoBased?'אופי הלמידה':'זמן צפייה'}</span><strong>${escapeHtml(module.duration)}</strong></div>
          <div class="detail-line"><span>רמה</span><strong>${escapeHtml(module.level)}</strong></div><div class="detail-line"><span>התקדמות</span><strong>${progress.completed}/${progress.total}</strong></div>
          ${progressBar(progress.percent, true)}<span class="small muted">${formatPercent(progress.percent)} הושלמו. כל השיעורים זמינים בכל עת.</span>
        </aside>
      </section>
      <div class="section-heading"><h2>שיעורי המודול</h2><span class="muted small">לפי סדר הקורס</span></div><section class="lesson-list">${lessons.map(lessonRow).join('')}</section>
      ${module.exerciseLessonId ? `<div class="panel module-exercise-link"><h2>תרגול המודול</h2><p>${escapeHtml(module.exerciseTitle || '')}</p><a class="button" href="${routeHref('lesson', module.exerciseLessonId, {section:'practice'})}">להנחיות ולמעקב התרגול ${icon('chevronLeft')}</a></div>` : ''}
    </div></main>`;
  }

  function selectedVideoForLesson(lesson, route) {
    const requested = route.query.get('video');
    if (requested && lesson.videos.some((video) => video.id === requested)) ui.selectedVideoByLesson[lesson.number] = requested;
    const visited = state.progress.lastVisitedByCourse[lesson.courseId || DATA.course.id];
    const selectedId = ui.selectedVideoByLesson[lesson.number]
      || (visited?.lessonId === lesson.number ? visited.videoId : null)
      || lesson.videos[0]?.id;
    return lesson.videos.find((video) => video.id === selectedId) || lesson.videos[0] || null;
  }

  function videoStatus(lesson, video) {
    return getVideoProgress(lesson.number, video.id).status || 'not_started';
  }

  function bookmarkButton(type, lessonId, extra, label) {
    const active = isBookmarked(type, lessonId, extra);
    const key = bookmarkKey(type, lessonId, extra);
    return `<button class="icon-button${active ? ' is-active' : ''}" type="button" data-action="bookmark" data-bookmark-type="${type}" data-lesson-id="${lessonId}" data-bookmark-extra="${escapeAttr(extra)}" data-bookmark-key="${key}" aria-pressed="${active}" aria-label="${active ? `הסר ${label} מהשמורים` : `שמור ${label}`}" title="${active ? 'הסר מהשמורים' : `שמור ${label}`}">${icon('bookmark')}</button>`;
  }

  function watchUrl(video, seconds) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}${seconds > 0 ? `&t=${Math.floor(seconds)}s` : ''}`;
  }

  function seekControl(video, seconds, label) {
    return CLAUDE
      ? `<a class="segment-button" href="${escapeAttr(watchUrl(video, seconds))}" target="_blank" rel="noopener noreferrer" data-watch="${escapeAttr(video.id)}">${label}</a>`
      : `<button class="segment-button" type="button" data-action="seek" data-time="${seconds}">${label}</button>`;
  }

  function watchCard(lesson, video, forced = null) {
    const progress = getVideoProgress(lesson.number, video.id);
    const start = forced ?? (!progress.ended && progress.lastTime > 5 ? progress.lastTime : video.segments?.[0]?.start || 0);
    return `<div class="watch-card">
      <p class="watch-meta"><bdi dir="ltr">${escapeHtml(video.channel)}</bdi> · <bdi dir="ltr">${escapeHtml(video.fullDuration)}</bdi> · ${escapeHtml(video.language)}</p>
      <h2 class="watch-title" dir="ltr">${escapeHtml(video.title)}</h2>
      <div class="watch-actions"><a class="button primary watch-open" href="${escapeAttr(watchUrl(video, start))}" target="_blank" rel="noopener noreferrer" data-watch="${escapeAttr(video.id)}">${icon('play')} ${start > 5 ? `המשך ב־YouTube מ־<bdi dir="ltr">${timestamp(start)}</bdi>` : 'צפייה ב־YouTube'}</a>
        <button class="button" type="button" data-action="watch-done">${icon('check')} ${progress.ended ? 'נצפה עד הסוף' : 'צפיתי עד הסוף'}</button>${bookmarkButton('video', lesson.number, video.id, 'סרטון')}</div>
      <form class="watch-position" data-watch-position><label for="watch-position">עצרתי בדקה</label><input id="watch-position" class="input" dir="ltr" inputmode="text" autocomplete="off" placeholder="12:30" value="${progress.lastTime > 5 && !progress.ended ? timestamp(progress.lastTime) : ''}"><button class="button" type="submit">שמור מיקום</button></form>
    </div>`;
  }

  function parseClock(text) {
    const parts = String(text).trim().split(':');
    if (!parts.length || parts.length > 3 || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
    const numbers = parts.map(Number);
    if (numbers.length === 1) return numbers[0] * 60;
    if (numbers.slice(1).some((value) => value > 59)) return null;
    return numbers.reduce((total, value) => total * 60 + value, 0);
  }

  function noteWatching(lesson, video) {
    const entry = { lessonId: lesson.number, videoId: video.id, updatedAt: new Date().toISOString() };
    state.progress.lastWatched = entry;
    state.progress.lastWatchedByCourse[lesson.courseId] = entry;
    if (getLessonStatus(lesson.number) === 'not_started') setLessonStatus(lesson.number, 'in_progress');
  }

  function savePosition(lesson, video, seconds, ended = false) {
    const progress = getVideoProgress(lesson.number, video.id);
    const at = ended ? video.fullDurationSeconds || progress.lastTime : Math.min(seconds, video.fullDurationSeconds || seconds);
    noteWatching(lesson, video);
    setVideoProgress(lesson.number, video.id, { status: ended ? 'completed' : 'in_progress', ended, lastTime: at, furthestTime: Math.max(at, Number(progress.furthestTime) || 0) });
    refreshWatchCard(lesson, video);
    toast(ended ? 'הסרטון סומן כנצפה. סטטוס השיעור נשאר לבחירתך.' : `המיקום נשמר: ${timestamp(at)}`, 'success');
  }

  function refreshWatchCard(lesson, video, forced = null) {
    const wrap = document.getElementById('player-wrap');
    if (wrap) wrap.innerHTML = watchCard(lesson, video, forced);
  }

  function playerPlaceholder(lesson, video) {
    if (CLAUDE && video?.id) return watchCard(lesson, video);
    if (!video?.id) return `<div class="player-message"><div><h2>קישור חסר</h2><p>לא נמצא מזהה YouTube תקין לסרטון זה.</p></div></div>`;
    const progress = getVideoProgress(lesson.number, video.id);
    const resume = progress.lastTime > 5 ? `מ־${timestamp(progress.lastTime)}` : '';
    return `<div class="player-placeholder">
      ${video.thumbnail ? `<img class="youtube-thumbnail" src="${escapeAttr(video.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <div class="player-placeholder-content"><button class="play-button" type="button" data-action="load-player" aria-label="טען את נגן YouTube ${resume}">${icon('play')}</button>
        <div class="player-placeholder-copy"><strong>${escapeHtml(video.title)}</strong><span>${escapeHtml(video.channel)} · ${escapeHtml(video.selectedDuration || video.fullDuration)} ${resume}</span></div>
      </div>
    </div>`;
  }

  function playlistTemplate(lesson, selectedVideo) {
    if (lesson.videos.length <= 1) return '';
    return `<section class="playlist" aria-label="סרטוני השיעור">${lesson.videos.map((video, index) => {
      const status = videoStatus(lesson, video);
      return `<button class="playlist-item${video.id === selectedVideo?.id ? ' is-active' : ''}" type="button" data-action="select-video" data-video-id="${escapeAttr(video.id)}">
        <span class="playlist-index">${pad(index + 1)}</span><span class="playlist-copy"><span class="playlist-title">${escapeHtml(video.title)}</span><span class="playlist-meta">${escapeHtml(video.channel)} · ${escapeHtml(video.selectedDuration)}</span></span>
        ${statusPill(status)}${isBookmarked('video', lesson.number, video.id) ? icon('bookmark') : ''}
      </button>`;
    }).join('')}</section>`;
  }

  function sectionHeader(id, title, lessonNumber) {
    return `<div class="content-section-header"><h2>${escapeHtml(title)}</h2>${bookmarkButton('section', lessonNumber, id, 'נושא')}</div>`;
  }

  function lessonPage(lessonId, route) {
    const lesson = lessonsByNumber.get(lessonId);
    if (!lesson) return notFoundPage('השיעור לא נמצא');
    const module = modulesById.get(lesson.moduleId);
    const selectedVideo = selectedVideoForLesson(lesson, route);
    const status = getLessonStatus(lesson.number);
    const previous = adjacentLesson(lesson, -1);
    const next = adjacentLesson(lesson, 1);
    const lessonBookmarked = isBookmarked('lesson', lesson.number);
    const lessonKey = bookmarkKey('lesson', lesson.number);
    const firstSegment = selectedVideo?.segments?.[0];
    const startTime = Math.floor(getVideoProgress(lesson.number, selectedVideo?.id).lastTime || firstSegment?.start || 0);
    const directUrl = selectedVideo?.url ? `${selectedVideo.url}&t=${startTime}` : '';

    if (!state.progress.lastVisited || state.progress.lastVisited.lessonId !== lesson.number || (state.progress.lastVisited.videoId||null) !== (selectedVideo?.id||null)) {
      rememberLesson(lesson, selectedVideo?.id);
      persist();
    }

    return `<main id="main-content" class="main-panel"><article class="lesson-page">
      <header class="lesson-header">
        <div><p class="eyebrow">${escapeHtml(DATA.course.label)} · שיעור ${lessonLabel(lesson.number)} · מודול ${module.number}</p><h1>${escapeHtml(lesson.title)}</h1>
          <div class="lesson-meta"><span class="meta-chip">${escapeHtml(module.title)}</span><span class="meta-chip">${escapeHtml(lesson.level)}</span><span class="meta-chip">${icon('clock')} ${escapeHtml(lesson.duration)}</span>${lesson.ps&&!lesson.videos.length?'<span class="meta-chip">מדריך כתוב והמחשות</span>':`<span class="meta-chip">${lesson.videos.length} ${lesson.videos.length === 1 ? 'סרטון' : 'סרטונים'}</span>`}<span class="badge${lesson.type === 'העשרה' ? ' enrichment' : ''}">${escapeHtml(lesson.type)}</span>${statusPill(status, 'lesson-status-display')}</div>
        </div>
        <div class="lesson-header-actions"><button class="button${status === 'completed' ? '' : ' primary'}" type="button" data-action="toggle-complete" data-lesson-id="${lesson.number}">${icon('check')} ${status === 'completed' ? 'סמן בתהליך' : 'סמן כהושלם'}</button>
          <button class="icon-button${lessonBookmarked ? ' is-active' : ''}" type="button" data-action="bookmark" data-bookmark-type="lesson" data-lesson-id="${lesson.number}" data-bookmark-key="${lessonKey}" aria-pressed="${lessonBookmarked}" aria-label="${lessonBookmarked ? 'הסר מהשמורים' : 'שמור שיעור'}" title="${lessonBookmarked ? 'הסר מהשמורים' : 'שמור שיעור'}">${icon('bookmark')}</button>
          ${true ? `<button class="icon-button${state.reviews[lesson.number] ? ' is-active' : ''}" type="button" data-action="toggle-review" data-lesson-id="${lesson.number}" aria-label="לצפייה חוזרת" aria-pressed="${Boolean(state.reviews[lesson.number])}" title="לצפייה חוזרת">${icon('eye')}</button>` : ''}
        </div>
      </header>
      ${lesson.ps?photoshop.intro(lesson):''}
      <section class="video-stage" aria-label="נגן YouTube"><div class="player-wrap${CLAUDE ? ' is-watch' : ''}" id="player-wrap">${playerPlaceholder(lesson, selectedVideo)}</div>
        ${CLAUDE && selectedVideo ? '' : `<div class="video-info-bar"><div><p class="video-info-title">${selectedVideo ? escapeHtml(selectedVideo.title) : 'אין סרטון זמין'}</p><span class="video-info-meta">${selectedVideo ? `${escapeHtml(selectedVideo.channel)} · ${escapeHtml(selectedVideo.fullDuration)} · ${escapeHtml(selectedVideo.publishedAt)}` : ''}</span></div>
          <div class="video-info-actions">${selectedVideo ? bookmarkButton('video', lesson.number, selectedVideo.id, 'סרטון') : ''}${directUrl ? `<a class="button small-button" href="${escapeAttr(directUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')} פתיחה ב־YouTube</a>` : ''}</div>
        </div>`}
      </section>
      ${selectedVideo?.segments?.length ? `<div class="segment-strip" aria-label="מקטעים מומלצים">${selectedVideo.segments.map((segment) => `${seekControl(selectedVideo, segment.start, `${icon('play')} ${escapeHtml(segment.label)}`)}`).join('')}</div>` : ''}
      <div id="lesson-checkpoints">${features.checkpoints(lesson,selectedVideo)}</div>
      ${playlistTemplate(lesson, selectedVideo)}
      <div class="lesson-content">
        ${lesson.ps?photoshop.content(lesson):`        <section id="learn" class="content-section">${sectionHeader('learn', 'מה לומדים בשיעור', lesson.number)}<div class="learning-layers">
          <div class="learning-layer"><span>הבנת העיקרון</span><p>${escapeHtml(lesson.learning.principle)}</p></div><div class="learning-layer"><span>השימוש המקצועי</span><p>${escapeHtml(lesson.learning.professionalUse)}</p></div><div class="learning-layer"><span>ניתוח מקצועי</span><p>${escapeHtml(lesson.learning.analysis)}</p></div>
        </div></section>
`}
        <section id="concepts" class="content-section">${sectionHeader('concepts', 'מושגים מקצועיים', lesson.number)}${lesson.conceptDefinitions?.length ? `<dl class="concept-definitions">${lesson.conceptDefinitions.map((concept) => `<div><dt><bdi dir="ltr">${escapeHtml(concept.term)}</bdi></dt><dd>${concept.definition?escapeHtml(concept.definition):'<a href="#/glossary?q='+encodeURIComponent(concept.term)+'">הקשרים ומקורות למושג</a>'}</dd></div>`).join('')}</dl>` : `<div class="concept-cloud">${lesson.concepts.map((concept) => `<a class="concept-tag" href="#/glossary?q=${encodeURIComponent(concept)}">${escapeHtml(concept)}</a>`).join('')}</div>`}</section>
        <section id="importance" class="content-section">${sectionHeader('importance', 'חשיבות מקצועית והקשר', lesson.number)}<p>${escapeHtml(lesson.importance)}</p>${lesson.additionalInfo ? `<p class="muted">${escapeHtml(lesson.additionalInfo)}</p>` : ''}<p class="small muted"><strong>ידע מוקדם מומלץ:</strong> ${escapeHtml(lesson.prerequisitesText)}</p></section>
        <section id="summary" class="content-section">${sectionHeader('summary', 'נקודות מפתח', lesson.number)}<ul class="key-list">${lesson.summary.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></section>
        <details id="sources" class="content-section source-disclosure"><summary>פרטי המקורות, האימות והמידע המשלים</summary><div class="source-details">${lesson.videos.map((video, index) => `<article class="source-card">
          <h3>${index + 1}. <bdi dir="ltr">${escapeHtml(video.title)}</bdi></h3><p>${escapeHtml(video.channel)} · ${escapeHtml(video.language)} · ${escapeHtml(video.publishedAt)} · ${escapeHtml(video.level)}</p>
          <p><strong>תוכן:</strong> ${escapeHtml(video.content)}</p><p><strong>סיבת הבחירה:</strong> ${escapeHtml(video.reason)}</p><p><strong>צפייה:</strong> ${escapeHtml(video.recommendedParts || 'הסרטון המלא')} · ${escapeHtml(video.selectedDuration)} מתוך ${escapeHtml(video.fullDuration)}</p>${video.currencyNote ? `<p><strong>עדכניות:</strong> ${escapeHtml(video.currencyNote)}</p>` : ''}${video.verificationDetail ? `<p class="small muted">${escapeHtml(video.verificationDetail)}</p>` : ''}
        </article>`).join('')}</div>${lesson.references?.length ? `<div class="lesson-references"><h3>מידע משלים ומקורות רשמיים</h3>${lesson.references.map((reference) => `<p>${safeExternalLink(reference.url, reference.title || reference.item || 'מקור רשמי')}${reference.summary || reference.notes ? ` · ${escapeHtml(reference.summary || reference.notes)}` : ''}</p>`).join('')}</div>` : ''}</details>
        ${exerciseTemplate(lesson)}
        ${lesson.relatedLessons?.length ? `<section class="content-section"><h2>השלמה ממסלול אחר</h2><div class="related-links">${lesson.relatedLessons.map((number) => lessonsByNumber.get(number)).filter(Boolean).map((related) => `<a class="button" href="${routeHref('lesson', related.number)}">${escapeHtml(related.title)} ${icon('chevronLeft')}</a>`).join('')}</div></section>` : ''}
        <section id="next" class="content-section">${sectionHeader('next', 'המשך הלימוד', lesson.number)}<p>${escapeHtml(lesson.connectionNext)}</p></section>
      </div>
      <nav class="lesson-footer-nav" aria-label="מעבר בין שיעורים">
        ${previous ? `<a class="lesson-jump previous" href="${routeHref('lesson', previous.number)}">${icon('chevronRight')}<span class="lesson-jump-copy"><span class="lesson-jump-label">שיעור קודם</span><span class="lesson-jump-title">${escapeHtml(previous.title)}</span></span></a>` : '<span></span>'}
        <a class="button module-return" href="${routeHref('module', module.id)}">חזרה למודול</a>
        ${next ? `<a class="lesson-jump next" href="${routeHref('lesson', next.number)}"><span class="lesson-jump-copy"><span class="lesson-jump-label">שיעור הבא</span><span class="lesson-jump-title">${escapeHtml(next.title)}</span></span>${icon('chevronLeft')}</a>` : '<span></span>'}
      </nav>
    </article></main>`;
  }

  function exerciseTemplate(lesson) {
    if (!lesson.exercises?.length) return '';
    return `<section id="practice" class="content-section practice-section"><h2>תרגול מעשי</h2><p class="small muted">סימון התרגול עצמאי מסימון הצפייה בשיעור. אפשר לחזור ולעדכן בכל זמן.</p>${lesson.exercises.map((exercise) => `<article class="exercise-card" data-exercise="${escapeAttr(exercise.id)}"><div class="exercise-heading"><h3>${escapeHtml(exercise.title)}</h3><button class="button${state.exercises[exercise.id]?.completed ? '' : ' primary'}" type="button" data-action="toggle-exercise" data-exercise-id="${escapeAttr(exercise.id)}" aria-pressed="${Boolean(state.exercises[exercise.id]?.completed)}">${icon('check')} ${state.exercises[exercise.id]?.completed ? 'בוצע · בטל סימון' : 'סמן תרגול כבוצע'}</button></div><p><strong>מטרה:</strong> ${escapeHtml(exercise.goal)}</p><h4>אופן הביצוע</h4><ol>${(exercise.steps || []).map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol><p><strong>ציוד:</strong> ${(exercise.equipment || []).map(escapeHtml).join(' · ')}</p><p><strong>תוצר:</strong> ${escapeHtml(exercise.deliverable)}</p><h4>הערכה עצמית</h4><ul class="key-list">${(exercise.criteria || []).map((criterion) => `<li>${escapeHtml(criterion)}</li>`).join('')}</ul>${features.exerciseTracking(exercise)}</article>`).join('')}</section>`;
  }

  function toolsPanel(lesson) {
    const tabs = [['toc', 'list', 'תוכן'], ['videos', 'video', 'סרטונים'], ['notes', 'note', 'הערות'], ['details', 'info', 'פרטים']];
    return `<aside class="tools-panel${ui.toolsOpen ? ' is-open' : ''}" aria-label="כלי השיעור"><div class="tools-inner">
      <div class="tools-header"><h2>כלי השיעור</h2><button class="icon-button" type="button" data-action="close-tools" aria-label="סגירת כלי השיעור">${icon('close')}</button></div>
      <div class="tools-tabs" role="tablist" aria-label="כלי למידה">${tabs.map(([id, iconName, label]) => `<button class="tools-tab${ui.toolsTab === id ? ' is-active' : ''}" type="button" role="tab" data-action="tools-tab" data-tab="${id}" aria-selected="${ui.toolsTab === id}" title="${label}">${icon(iconName, label)}</button>`).join('')}</div>
      <div id="tools-content">${toolsContent(lesson)}</div>
    </div></aside>`;
  }

  function toolsContent(lesson) {
    if(ui.toolsTab==='videos'&&lesson.ps&&!lesson.videos.length)return '<div class="tool-section">'+lesson.references.map(ref=>'<p>'+safeExternalLink(ref.url,ref.title)+'</p>').join('')+'</div>';
    if (ui.toolsTab === 'videos') return `<div class="tool-section">${lesson.videos.map((video, index) => `<button class="tool-video" type="button" data-action="select-video" data-video-id="${escapeAttr(video.id)}"><span class="playlist-index">${pad(index + 1)}</span><span class="tool-video-copy"><span class="tool-video-title">${escapeHtml(video.title)}</span><span class="tool-video-meta">${escapeHtml(video.channel)} · ${escapeHtml(video.selectedDuration)}</span></span></button>`).join('')}</div>`;
    if (ui.toolsTab === 'notes') {
      const note = state.notes[String(lesson.number)] || { text: '', videoId: lesson.videos[0]?.id || null };
      return `<div class="tool-section">
        <div class="note-toolbar"><button class="button small-button" type="button" data-action="insert-timestamp">${icon('clock')} הוסף חותמת זמן</button>${features?`<button class="button ghost small-button" data-action="feature-note-history">גרסאות</button>`:''}${note.text ? `<button class="button ghost small-button" type="button" data-action="delete-note" data-lesson-id="${lesson.number}">${icon('trash')} מחק</button>` : ''}</div>
        <label class="field"><span class="small muted">הערה אישית לשיעור</span><textarea id="lesson-note" class="textarea" data-note-lesson="${lesson.number}" placeholder="כתוב הערה בעברית או באנגלית. השמירה אוטומטית.">${escapeHtml(note.text)}</textarea></label>
        <div id="note-save-state" class="save-state" role="status">${note.updatedAt ? features.cloudLabel() : 'טרם נשמרה הערה'}</div>
        <p class="small muted">חותמת זמן נשמרת עם מזהה הסרטון. לחיצה עליה בעמוד ההערות תחזיר לנקודה המתאימה בנגן.</p>
      </div>`;
    }
    if (ui.toolsTab === 'details') {
      const module = modulesById.get(lesson.moduleId);
      return `<div class="tool-section">
        <div class="detail-line"><span>מודול</span><strong>${module.number}</strong></div><div class="detail-line"><span>רמה</span><strong>${escapeHtml(lesson.level)}</strong></div><div class="detail-line"><span>משך</span><strong>${escapeHtml(lesson.duration)}</strong></div><div class="detail-line"><span>סוג</span><strong>${escapeHtml(lesson.type)}</strong></div><div class="detail-line"><span>תוכנה</span><strong>${escapeHtml(lesson.software)}</strong></div>
        <label class="field"><span class="small muted">מצב השיעור</span><select class="select" data-change="lesson-status" data-lesson-id="${lesson.number}">${Object.entries(STATUS).map(([key, label]) => `<option value="${key}"${getLessonStatus(lesson.number) === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="verification-note">${escapeHtml(DATA.course.verificationDisclaimer)}</div>
      </div>`;
    }
    const toc = [['learn', 'מה לומדים'], ...(lesson.ps?[['ps-demo','הדגמה שלב אחר שלב'],['ps-visual','המחשה'],['ps-quiz','בדיקת הבנה'],['ps-images','לפני ואחרי']]:[]), ['concepts', 'מושגים מקצועיים'], ['importance', 'חשיבות והקשר'], ['summary', 'נקודות מפתח'], ['sources', 'מקורות השיעור'], ...(lesson.exercises?.length ? [['practice', 'תרגול מעשי']] : []), ['next', 'המשך הלימוד']];
    return `<nav class="tool-section" aria-label="תוכן עניינים פנימי">${toc.map(([id, label]) => `<a class="toc-link" href="#${id}" data-action="scroll-section" data-section="${id}">${icon('chevronLeft')}<span>${label}</span></a>`).join('')}</nav>`;
  }

  function emptyState(title, body, iconName = 'info') {
    return `<div class="empty-state"><div>${icon(iconName)}<h2>${escapeHtml(title)}</h2><p>${escapeHtml(body)}</p></div></div>`;
  }

  function notFoundPage(message) {
    return `<main id="main-content" class="main-panel"><div class="page narrow">${emptyState(message, 'הקישור אינו מתאים לתוכן הקורס הנוכחי.', 'info')}<p><a class="button" href="#/dashboard">חזרה לדשבורד</a></p></div></main>`;
  }

  function videoMatches(video) {
    const filters = ui.videoFilters;
    if (filters.module && !video.lessonIds.some((number) => String(lessonsByNumber.get(number)?.moduleId) === filters.module)) return false;
    if (filters.domain && !video.lessonIds.some((number) => lessonsByNumber.get(number)?.category === filters.domain)) return false;
    if (filters.query) {
      const lessonsText = video.lessonIds.map((number) => lessonsByNumber.get(number)?.title || '').join(' ');
      if (!normalize(`${video.title} ${video.channel} ${video.content} ${lessonsText}`).includes(normalize(filters.query))) return false;
    }
    return true;
  }

  function videosPage() {
    let videos = DATA.videos.filter(videoMatches);
    if (ui.videoFilters.sort === 'title') videos = [...videos].sort((a, b) => a.title.localeCompare(b.title, 'en'));
    if (ui.videoFilters.sort === 'channel') videos = [...videos].sort((a, b) => a.channel.localeCompare(b.channel, 'en'));
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">${DATA.course.uniqueVideoCount} מקורות ייחודיים</p><h1>ספריית הסרטונים</h1><p class="lead">כל Video ID מופיע פעם אחת, עם קישורים לכל השיעורים שבהם הוא משמש.</p></div></div>
      <div class="filter-bar">
        <div class="field"><label for="video-query">חיפוש</label><input id="video-query" class="input" data-video-filter="query" value="${escapeAttr(ui.videoFilters.query)}" placeholder="כותרת, ערוץ או שיעור"></div>
        <div class="field"><label for="video-module">מודול</label><select id="video-module" class="select" data-video-filter="module"><option value="">כל המודולים</option>${DATA.modules.map((module) => `<option value="${module.id}"${String(module.id) === ui.videoFilters.module ? ' selected' : ''}>${module.number}. ${escapeHtml(module.title)}</option>`).join('')}</select></div>
        <div class="field"><label for="video-domain">תחום</label><select id="video-domain" class="select" data-video-filter="domain"><option value="">כל התחומים</option>${[...new Set(DATA.lessons.map((lesson) => lesson.category))].map((category) => `<option value="${escapeAttr(category)}"${ui.videoFilters.domain === category ? ' selected' : ''}>${escapeHtml(category)}</option>`).join('')}</select></div>
        <div class="field"><label for="video-sort">מיון</label><select id="video-sort" class="select" data-video-filter="sort"><option value="course"${ui.videoFilters.sort === 'course' ? ' selected' : ''}>סדר הקורס</option><option value="title"${ui.videoFilters.sort === 'title' ? ' selected' : ''}>כותרת</option><option value="channel"${ui.videoFilters.sort === 'channel' ? ' selected' : ''}>ערוץ</option></select></div>
      </div>
      <div class="section-heading"><h2>${videos.length} סרטונים</h2><button class="button ghost small-button" type="button" data-action="clear-video-filters">נקה מסננים</button></div>
      ${videos.length ? `<section class="video-grid">${videos.map((video) => {
        const firstLesson = lessonsByNumber.get(video.lessonIds[0]);
        return `<article class="video-card"><a class="video-thumb" href="${routeHref('lesson', firstLesson.number, { video: video.id })}" aria-label="פתח את הסרטון בתוך שיעור ${firstLesson.number}">${CLAUDE ? `<span class="thumb-channel" dir="ltr">${escapeHtml(video.channel)}</span>` : video.thumbnail ? `<img class="youtube-thumbnail" src="${escapeAttr(video.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="video-duration">${escapeHtml(video.fullDuration)}</span></a>
          <div class="video-card-body"><h2 class="video-card-title"><bdi dir="ltr">${escapeHtml(video.title)}</bdi></h2><div class="video-card-meta"><span>${escapeHtml(video.channel)}</span><span>${escapeHtml(video.publishedAt)}</span></div>
            <div class="video-usage">${video.lessonIds.map((number) => `<a class="lesson-chip" href="${routeHref('lesson', number, { video: video.id })}">שיעור ${lessonLabel(number)}</a>`).join('')}<a class="lesson-chip" href="${escapeAttr(video.url)}" target="_blank" rel="noopener noreferrer">${icon('external')} YouTube</a></div>
          </div></article>`;
      }).join('')}</section>` : emptyState('לא נמצאו סרטונים', 'שנה את החיפוש או נקה את המסננים.', 'video')}
    </div></main>`;
  }

  function describeBookmark(item) {
    const lesson = lessonsByNumber.get(item.lessonId);
    if (!lesson) return null;
    if (item.type === 'lesson') return { title: lesson.title, meta: `${coursesById.get(lesson.courseId).course.label} · שיעור ${lessonLabel(lesson.number)} · ${modulesById.get(lesson.moduleId)?.title || ''}`, href: routeHref('lesson', lesson.number) };
    if (item.type === 'video') {
      const video = lesson.videos.find((entry) => entry.id === item.extra);
      return video ? { title: video.title, meta: `סרטון · ${video.channel} · שיעור ${lessonLabel(lesson.number)}`, href: routeHref('lesson', lesson.number, { video: video.id }) } : null;
    }
    if (item.type === 'section') {
      const labels = { learn: 'מה לומדים בשיעור', concepts: 'מושגים מקצועיים', importance: 'חשיבות מקצועית והקשר', summary: 'נקודות מפתח', sources: 'מקורות השיעור', practice: 'תרגול מעשי', next: 'המשך הלימוד' };
      return { title: labels[item.extra] || 'נושא שמור', meta: `נושא · שיעור ${lessonLabel(lesson.number)}: ${lesson.title}`, href: routeHref('lesson', lesson.number, { section: item.extra }) };
    }
    return null;
  }

  function savedPage() {
    const items = state.bookmarks.map((item) => ({ item, info: describeBookmark(item) })).filter((entry) => entry.info);
    const reviews = [...lessonsByNumber.values()].filter((lesson) => state.reviews[lesson.number]);
    return `<main id="main-content" class="main-panel"><div class="page narrow">
      <div class="page-heading"><div><p class="eyebrow">${items.length} פריטים</p><h1>שמורים</h1><p class="lead">שיעורים, סרטונים ונושאים שסומנו לחזרה מהירה.</p></div></div>
      ${items.length ? `<section class="saved-list">${items.map(({ item, info }) => `<article class="saved-item"><div><h3><a href="${info.href}">${escapeHtml(info.title)}</a></h3><p>${escapeHtml(info.meta)}</p></div><button class="icon-button" type="button" data-action="remove-bookmark" data-bookmark-key="${escapeAttr(item.key)}" aria-label="הסר מהשמורים">${icon('trash')}</button></article>`).join('')}</section>` : emptyState('אין פריטים שמורים', 'אפשר לשמור שיעור, סרטון או נושא מתוך מסך השיעור.', 'bookmark')}
      ${reviews.length ? `<div class="section-heading"><h2>לצפייה חוזרת</h2><span class="small muted">${reviews.length} שיעורים</span></div><section class="saved-list">${reviews.map((lesson) => `<article class="saved-item"><div><h3><a href="${routeHref('lesson', lesson.number)}">${escapeHtml(lesson.title)}</a></h3><p>${escapeHtml(coursesById.get(lesson.courseId).course.label)}</p></div><button class="icon-button" type="button" data-action="toggle-review" data-lesson-id="${lesson.number}" aria-label="הסר מצפייה חוזרת">${icon('close')}</button></article>`).join('')}</section>` : ''}
    </div></main>`;
  }


  function noteTextHtml(text,lessonNumber,videoId) {
    return parseTimeTokens(text,videoId).map(part=>part.text!==undefined?escapeHtml(part.text):`<button class="note-timestamp" type="button" data-action="open-note-time" data-lesson-id="${lessonNumber}" data-video-id="${escapeAttr(part.videoId||'')}" data-time="${part.seconds}">${timestamp(part.seconds)}</button>`).join('');
  }


  function notesPage() {
    const notes = Object.entries(state.notes)
      .map(([number, note]) => ({ lesson: lessonsByNumber.get(Number(number)), note }))
      .filter((entry) => entry.lesson && entry.note?.text?.trim())
      .sort((a, b) => new Date(b.note.updatedAt || 0) - new Date(a.note.updatedAt || 0));
    return `<main id="main-content" class="main-panel"><div class="page narrow">
      <div class="page-heading"><div><p class="eyebrow">${notes.length} שיעורים עם הערות</p><h1>כל ההערות</h1><p class="lead">הערות מכל המסלולים, עם חותמות זמן וגרסאות. מצב השמירה המקומית מופיע בסרגל העליון.</p></div>${notes.length ? `<button class="button" type="button" data-action="export-notes">${icon('download')} ייצוא הערות</button>` : ''}</div>
      ${notes.length ? `<section class="notes-list">${notes.map(({ lesson, note }) => `<article class="note-item"><div><p class="small muted">${escapeHtml(coursesById.get(lesson.courseId).course.label)}</p><h3><a href="${routeHref('lesson', lesson.number)}">שיעור ${lessonLabel(lesson.number)}: ${escapeHtml(lesson.title)}</a></h3><p>${noteTextHtml(note.text, lesson.number, note.videoId)}</p><p class="small muted">עודכן ${new Date(note.updatedAt).toLocaleString('he-IL')}</p></div><button class="icon-button" type="button" data-action="delete-note" data-lesson-id="${lesson.number}" aria-label="מחק הערה">${icon('trash')}</button></article>`).join('')}</section>` : emptyState('עדיין אין הערות', 'אפשר לכתוב הערה אישית בחלונית כלי השיעור. היא תישמר אוטומטית.', 'note')}
    </div></main>`;
  }

  function schedulePage() {
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">מסלול מומלץ בלבד</p><h1>תוכנית צפייה ל־26 שבועות</h1><p class="lead">אין מועדי הגשה, איחורים או נעילת שיעורים. שתי התצוגות משתמשות באותם נתוני התקדמות.</p></div></div>
      <div class="schedule-toolbar"><div class="segmented" role="group" aria-label="תצוגת לוח"><button class="segmented-button${ui.scheduleView === 'weeks' ? ' is-active' : ''}" type="button" data-action="schedule-view" data-view="weeks">לפי שבועות</button><button class="segmented-button${ui.scheduleView === 'modules' ? ' is-active' : ''}" type="button" data-action="schedule-view" data-view="modules">לפי מודולים</button></div></div>
      ${ui.scheduleView === 'weeks' ? weeksView() : `<section class="module-grid">${DATA.modules.map(moduleCard).join('')}</section>`}
    </div></main>`;
  }

  function weeksView() {
    return `<section class="week-list">${DATA.schedule.map((week) => {
      const completed = week.lessonIds.filter((number) => getLessonStatus(number) === 'completed').length;
      const percent = week.lessonIds.length ? completed / week.lessonIds.length * 100 : 0;
      return `<article class="week-row"><span class="week-number">${pad(week.number)}</span><div class="week-copy"><h2>${escapeHtml(week.title)}</h2><p>${escapeHtml(week.knowledge)}</p><div class="week-lessons">${week.lessonIds.map((number) => `<a class="lesson-chip" href="${routeHref('lesson', number)}">${pad(number)} · ${escapeHtml(lessonsByNumber.get(number)?.title || '')}</a>`).join('')}</div></div><div class="week-progress"><span class="small muted">${completed}/${week.lessonIds.length} שיעורים · ${escapeHtml(week.duration)} · ${week.videoCount} סרטונים</span>${progressBar(percent)}</div></article>`;
    }).join('')}</section>`;
  }

  function progressPage() {
    const progress = courseProgress();
    const domains = [...new Set(DATA.lessons.map((lesson) => lesson.category))].map((name) => {
      const lessons = DATA.lessons.filter((lesson) => lesson.category === name);
      const completed = lessons.filter((lesson) => getLessonStatus(lesson.number) === 'completed').length;
      return { name, completed, total: lessons.length, percent: lessons.length ? completed / lessons.length * 100 : 0 };
    });
    const notStartedModules = DATA.modules.filter((module) => moduleProgress(module).started === 0);
    return `<main id="main-content" class="main-panel"><div class="page">
      <div class="page-heading"><div><p class="eyebrow">${escapeHtml(DATA.course.label)}</p><h1>התקדמות אישית</h1><p class="lead">השלמת למידה ותרגול מסומנות בנפרד. זמן צפייה בפועל נמדד רק בעת ניגון בתוך האתר.</p></div></div>
      ${exerciseProgress().total ? `<div class="panel exercise-progress-panel"><div class="detail-line"><strong>תרגול מעשי</strong><span>${exerciseProgress().completed}/${exerciseProgress().total} בוצעו</span></div>${progressBar(exerciseProgress().completed / exerciseProgress().total * 100, true)}<p class="small muted">הצפייה אינה מסמנת תרגיל כבוצע. אפשר להשלים כל רכיב בקצב שלך.</p></div>` : ''}
      <section class="stats-grid"><div class="stat"><span class="stat-label">השלמה</span><strong class="stat-value">${formatPercent(progress.percent)}</strong><span class="stat-note">${progress.completed} מתוך ${DATA.lessons.length}</span></div><div class="stat"><span class="stat-label">בתהליך</span><strong class="stat-value">${progress.inProgress}</strong><span class="stat-note">${progress.remaining} טרם הושלמו</span></div>${DATA.course.authored?photoshop.stats(DATA,true):`<div class="stat"><span class="stat-label">זמן שיעורים שהושלמו</span><strong class="stat-value">${formatDuration(progress.completedSeconds, true)}</strong><span class="stat-note">לפי משך הסרטונים שנבחרו</span></div><div class="stat"><span class="stat-label">צפייה שנמדדה באתר</span><strong class="stat-value">${formatDuration(progress.actualWatchSeconds, true)}</strong><span class="stat-note">מדידה משוערת בתוך הנגן בלבד</span></div>`}</section>
      <section class="progress-layout" style="margin-top:18px"><div class="panel"><h2>התקדמות לפי מודול</h2><div class="module-progress-list">${DATA.modules.map((module) => {
        const value = moduleProgress(module);
        return `<div class="module-progress-item"><div class="module-progress-head"><span>${module.number}</span><strong>${escapeHtml(module.title)}</strong><span>${value.completed}/${value.total}</span></div>${progressBar(value.percent)}</div>`;
      }).join('')}</div></div>
      <div><div class="panel"><h2>תחומי הלימוד</h2><div class="domain-bars">${domains.map((domain) => `<div class="domain-bar"><div class="domain-bar-head"><strong>${escapeHtml(domain.name)}</strong><span>${domain.completed}/${domain.total} · ${formatPercent(domain.percent)}</span></div>${progressBar(domain.percent, true)}</div>`).join('')}</div></div>
      <div class="panel" style="margin-top:12px"><h2>נושאים שטרם התחילו</h2>${notStartedModules.length ? `<ul class="key-list">${notStartedModules.map((module) => `<li><a href="${routeHref('module', module.id)}">${escapeHtml(module.title)}</a></li>`).join('')}</ul>` : '<p class="muted">כל המודולים כבר כוללים לפחות שיעור אחד שהתחיל.</p>'}</div></div></section>
    </div></main>`;
  }

  function settingsPage() {
    const pending = ui.pendingImport;
    let snapshots = [];
    try { snapshots = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]'); } catch (_) {}
    const hasPreUpgrade = Boolean(localStorage.getItem(PRE_UPGRADE_KEY));
    return `<main id="main-content" class="main-panel"><div class="page narrow">
      <div class="page-heading"><div><p class="eyebrow">${CLAUDE?`האתר הפרטי שלך ב־Claude`:GITHUB?`שמירה, סנכרון וגיבוי`:`גרסת קוד פתוח · שמירה מקומית`}</p><h1>הגדרות וגיבוי</h1><p class="lead">${GITHUB&&!storage.options.cloud.info()?`כרגע המידע נשמר בדפדפן הזה בלבד. חיבור חד־פעמי מוסיף שמירה אונליין וסנכרון בין המכשירים.`:SYNCED?`המידע נשמר במכשיר ומסונכרן לענן. גיבוי נוסף נוצר בכל יום שבו האתר נפתח, ואפשר גם לייצא קובץ.`:`הנתונים שלך נשמרים בדפדפן הזה בלבד. האתר אינו מחובר לחשבון או לנתוני למידה של אדם אחר. מומלץ לייצא גיבוי נפרד.`}</p></div></div>
      <section class="settings-grid">${features.cloudSettings()}
        ${SYNCED?`<article class="settings-card" style="grid-column:1/-1"><h2>מעבר מהאתר הקודם</h2><p>יש התקדמות חדשה באתר הקודם? מייצאים שם גיבוי, מייבאים אותו למעלה ובוחרים „מיזוג עם הקיים”. פריטים שונים יישמרו לבדיקה ולא יידרסו.</p></article>`:`<article class="settings-card" style="grid-column:1/-1"><h2>קוד פתוח ושיתוף</h2><p>כל חמשת המסלולים זמינים ללא חשבון. לכל דפדפן התקדמות עצמאית. בקוד זה לא כלולים נתוני למידה אישיים, והרשאות האתר המקורי אינן משתנות.</p><p class="small muted">מחיקת נתוני הדפדפן או שימוש בגלישה פרטית עלולים למחוק מידע מקומי. ייצוא JSON שומר עותק נפרד; אין כאן סנכרון ענן.</p></article>`}
        <article class="settings-card"><h2>מצב תצוגה</h2><p>בחר מצב כהה, בהיר או התאמה אוטומטית להגדרת המערכת.</p><div class="segmented" role="group" aria-label="מצב תצוגה">${[['dark', 'כהה'], ['light', 'בהיר'], ['system', 'מערכת']].map(([value, label]) => `<button class="segmented-button${state.settings.theme === value ? ' is-active' : ''}" type="button" data-action="set-theme" data-theme="${value}">${label}</button>`).join('')}</div></article>
        <article class="settings-card"><h2>גיבוי ושחזור</h2><p>גיבוי JSON כולל את כל המסלולים, צפייה, תרגול, הערות, סימניות והעדפות. גיבויים מהגרסה המקורית נתמכים.</p><div class="settings-actions"><button class="button" type="button" data-action="export-backup">${icon('download')} ייצוא גיבוי</button><button class="button" type="button" data-action="choose-import">${icon('upload')} יבוא גיבוי</button><input id="backup-file" type="file" accept="application/json,.json" hidden></div>
          ${pending ? `<div class="import-preview"><strong>הגיבוי נקרא בהצלחה</strong><p>${pending.summary.lessons} סטטוסים · ${pending.summary.notes} הערות · ${pending.summary.bookmarks} סימניות.</p><div class="settings-actions"><button class="button" type="button" data-action="apply-import" data-mode="merge">מיזוג עם הקיים</button><button class="button danger" type="button" data-action="apply-import" data-mode="replace">החלפת כל הנתונים</button><button class="button ghost" type="button" data-action="cancel-import">ביטול</button></div></div>` : ''}
        </article>
        <article class="settings-card" style="grid-column:1/-1"><h2>נקודות שחזור לפני שינוי</h2><p>לפני ייבוא, שחזור או איפוס נשמר צילום מצב מקומי. שלוש נקודות השחזור האחרונות נשמרות בדפדפן זה.</p><div class="settings-actions"><button class="button" type="button" data-action="create-snapshot">${icon('check')} יצירת נקודת שחזור</button>${hasPreUpgrade ? `<button class="button" type="button" data-action="export-pre-upgrade">${icon('download')} הורדת הגיבוי שלפני השדרוג</button>` : ''}</div>${snapshots.length ? `<div class="snapshot-list">${snapshots.map((snapshot) => `<div class="snapshot-row"><span>${escapeHtml(snapshot.reason)} · ${escapeHtml(new Date(snapshot.createdAt).toLocaleString('he-IL'))}</span><button class="button small-button" type="button" data-action="restore-snapshot" data-snapshot-id="${escapeAttr(snapshot.id)}">שחזור</button></div>`).join('')}</div>` : '<p class="small muted">עדיין אין נקודות שחזור ידניות.</p>'}</article>
        <article class="settings-card"><h2>קיצורי מקשים</h2><ul class="shortcut-list"><li><span>פתיחת חיפוש</span><kbd>⌘/Ctrl K</kbd></li><li><span>שיעור הבא</span><kbd>Alt ←</kbd></li><li><span>שיעור קודם</span><kbd>Alt →</kbd></li><li><span>פתיחה או צמצום ניווט</span><kbd>Alt N</kbd></li><li><span>שמירת השיעור הנוכחי</span><kbd>Alt B</kbd></li><li><span>רשימת קיצורים</span><kbd>?</kbd></li></ul></article>
        <article class="settings-card"><h2>איפוס נתוני הלמידה</h2><p>${SYNCED?`האיפוס משפיע על כל המכשירים. יישמר גיבוי לפני הפעולה. תוכני הקורס אינם משתנים.`:`האיפוס משפיע רק על נתוני גרסת השיתוף בדפדפן הזה. יישמר גיבוי לפני הפעולה. תוכני הקורס אינם משתנים.`}</p><div class="settings-actions"><button class="button danger" type="button" data-action="reset-state">${icon('trash')} איפוס נתונים</button></div></article>
        <article class="settings-card" style="grid-column:1/-1"><h2>תוכן ואימות מקורות</h2>${COURSES.map((data) => `<details class="verification-details"><summary>${escapeHtml(data.course.title)} · ${escapeHtml(data.course.sourceVerifiedAt)}</summary><p>${escapeHtml(data.course.verificationDisclaimer)}</p><p>${escapeHtml(data.course.learningMode)}</p></details>`).join('')}</article>
      </section>
    </div></main>`;
  }

  function mainPage(route) {
    if (['course', 'sources'].includes(route.page) && !coursesById.has(route.id)) return notFoundPage('המסלול לא נמצא');
    switch (route.page) {
      case 'dashboard': return homePage();
      case 'course': return dashboardPage();
      case 'sources': return sourcesPage();
      case 'modules': return modulesPage();
      case 'module': return modulePage(route.id);
      case 'lesson': return lessonPage(route.id, route);
      case 'videos': return videosPage();
      case 'saved': return savedPage();
      case 'notes': return notesPage();
      case 'schedule': return schedulePage();
      case 'progress': return progressPage();
      case 'settings': return settingsPage();
      case 'practice': return features.practicePage();
      case 'studio': return features.studioPage();
      case 'glossary': return features.glossaryPage(ui.glossaryQuery??route.query.get('q')??'');
      case 'conflicts': return features.conflictsPage();
      case 'plan': return SYNCED ? plan.page() : notFoundPage('העמוד לא נמצא');
      case 'photoshop-reference': return photoshop.referencePage();
      default: return notFoundPage('העמוד לא נמצא');
    }
  }

  function pageTitle(page) {
    return ({ dashboard: 'דשבורד', modules: 'כל השיעורים', module: 'מודול', videos: 'ספריית הסרטונים', saved: 'שמורים', notes: 'הערות', schedule: 'מסלול 26 שבועות', progress: 'התקדמות', settings: 'הגדרות',practice:'תרגול ויישום',studio:'מחברת הצלם',glossary:'מושגים וטכניקות',conflicts:'יישוב גרסאות',plan:'תוכנית חופשה' })[page] || 'הקורס';
  }

  function render(options={}) {
    const active=document.activeElement;
    const preserve=options.preserveFocus || ui.lastRoute===location.hash;
    const focus=preserve && active?.id ? {id:active.id,start:active.selectionStart,end:active.selectionEnd}:null;
    const scroll=preserve?document.querySelector('.main-panel')?.scrollTop||0:0;
    ui.lastRoute=location.hash;
    flushPlayerProgress();
    destroyPlayer();
    const route = parseRoute();
    const owner = route.page === 'photoshop-reference' ? 'photoshop' : route.page === 'schedule' ? 'video' : route.page === 'lesson' ? lessonsByNumber.get(route.id)?.courseId : route.page === 'module' ? modulesById.get(route.id)?.courseId : (route.page === 'course' || route.page === 'sources') ? route.id : route.query.get('course');
    const nextData = coursesById.get(owner) || coursesById.get(state.settings.activeCourse) || COURSES[0];
    if (DATA.course.id !== nextData.course.id) {
      ui.moduleFilters = { query: '', domain: '', module: '', software: '', level: '', status: '', type: '' };
      ui.videoFilters = { query: '', module: '', domain: '', sort: 'course' };
    }
    DATA = nextData;
    if (state.settings.activeCourse !== DATA.course.id) {
      state.settings.activeCourse = DATA.course.id;
    }
    const lesson = route.page === 'lesson' ? lessonsByNumber.get(route.id) : null;
    if(route.query.get('notes')==='1'){ui.toolsTab='notes';ui.toolsOpen=true;state.settings.toolsCollapsed=false;}
    const workspaceClasses = ['workspace', route.page==='plan'&&!ui.planNav?'plan-view':'', lesson ? '' : 'no-tools', state.settings.navCollapsed ? 'nav-collapsed' : '', state.settings.toolsCollapsed?'tools-collapsed':'',lesson&&state.settings.focusMode?'focus-mode':'', ['dashboard','settings','notes','saved','studio','glossary','practice','conflicts','plan','photoshop-reference'].includes(route.page)?'global-view':''].filter(Boolean).join(' ');
    ui.navOpen = false;
    app.innerHTML = `<div class="app-shell">${topbar(route)}<div class="${workspaceClasses}">${sidebar(route)}${mainPage(route)}${lesson ? toolsPanel(lesson) : ''}</div></div>`;
    if(focus){const el=document.getElementById(focus.id);el?.focus({preventScroll:true});try{if(focus.start!=null)el.setSelectionRange(focus.start,focus.end);}catch(_){}}
    document.title = lesson ? `${lessonLabel(lesson.number)}. ${lesson.title} | Photography Academy` : `${route.page === 'course' ? DATA.course.title : pageTitle(route.page)} | Photography Academy`;
    requestAnimationFrame(() => {
      if(preserve){const panel=document.querySelector('.main-panel');if(panel)panel.scrollTop=scroll;}

      updateSaveStatus();
      const section = route.query.get('section');
      if (section) document.getElementById(section)?.scrollIntoView({ block: 'start' });
      const seconds = Number(route.query.get('t'));
      if (lesson && route.query.has('t') && Number.isFinite(seconds) && seconds >= 0) {
        const selected = selectedVideoForLesson(lesson, route);
        if (selected) {
          if (!CLAUDE) setVideoProgress(lesson.number, selected.id, { lastTime: seconds });
          loadPlayer(lesson, selected, seconds, false);
        }
      }
      if (storageWarning) {
        toast(storageWarning, 'warning');
        storageWarning = '';
      }
    });
  }

  function updateProgressChrome() {
    const progress = courseProgress();
    document.querySelector('.top-progress .progress-fill')?.style.setProperty('--progress', `${progress.percent}%`);
    const copy = document.querySelector('.top-progress-copy');
    if (copy) copy.textContent = formatPercent(progress.percent);
    const nav = document.querySelector('.side-nav');
    if (nav) {
      const scrollTop = nav.scrollTop;
      nav.outerHTML = sidebar(parseRoute());
      const updatedNav = document.querySelector('.side-nav');
      if (updatedNav) updatedNav.scrollTop = scrollTop;
    }
    const lesson = currentLesson();
    if (lesson) {
      const status = getLessonStatus(lesson.number);
      document.querySelectorAll('.lesson-status-display').forEach((node) => {
        node.className = `status-pill ${status} lesson-status-display`;
        node.textContent = STATUS[status];
      });
      const button = document.querySelector('[data-action="toggle-complete"]');
      if (button) {
        button.classList.toggle('primary', status !== 'completed');
        button.innerHTML = `${icon('check')} ${status === 'completed' ? 'סמן בתהליך' : 'סמן כהושלם'}`;
      }
      const select = document.querySelector('[data-change="lesson-status"]');
      if (select) select.value = status;
    }
  }

  function renderToolsContent() {
    const lesson = currentLesson();
    const target = document.getElementById('tools-content');
    if (lesson && target) target.innerHTML = toolsContent(lesson);
    document.querySelectorAll('.tools-tab').forEach((button) => {
      const active = button.dataset.tab === ui.toolsTab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function loadYoutubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (youtubeApiPromise) return youtubeApiPromise;
    youtubeApiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previous === 'function') previous();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('YouTube API failed'));
      document.head.appendChild(script);
      setTimeout(() => {
        if (!window.YT?.Player) reject(new Error('YouTube API timeout'));
      }, 12000);
    });
    return youtubeApiPromise;
  }

  function showPlayerMessage(title, message, url = '') {
    const wrap = document.getElementById('player-wrap');
    if (!wrap) return;
    wrap.innerHTML = `<div class="player-message"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p>${url ? `<a class="button" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${icon('external')} פתיחה ב־YouTube</a>` : ''}</div></div>`;
  }

  async function loadPlayer(lesson, video, forcedStart = null, autoplay = false) {
    if (CLAUDE) { refreshWatchCard(lesson, video, forcedStart); return; }
    if (!navigator.onLine) {
      showPlayerMessage('אין חיבור לאינטרנט', 'תוכן השיעור זמין, אך נגן YouTube דורש חיבור פעיל.', video.url);
      return;
    }
    if (!video?.id) {
      showPlayerMessage('קישור חסר', 'לא נמצא מזהה YouTube תקין לסרטון.', video?.url || '');
      return;
    }
    destroyPlayer();
    const wrap = document.getElementById('player-wrap');
    if (!wrap) return;
    wrap.innerHTML = '<div id="youtube-player"></div>';
    const saved = getVideoProgress(lesson.number, video.id);
    const firstSegment = video.segments?.[0]?.start || 0;
    const start = forcedStart != null ? forcedStart : (saved.lastTime > 2 ? saved.lastTime : firstSegment);
    ui.selectedVideoByLesson[lesson.number] = video.id;
    rememberLesson(lesson, video.id);
    if (getLessonStatus(lesson.number) === 'not_started') setLessonStatus(lesson.number, 'in_progress');
    setVideoProgress(lesson.number, video.id, { status: saved.ended ? 'completed' : 'in_progress', lastTime: start });
    try {
      await loadYoutubeApi();
      const vars = { rel: 0, playsinline: 1, modestbranding: 1, autoplay: autoplay ? 1 : 0, start: Math.floor(start) };
      if (/^https?:$/.test(location.protocol)) vars.origin = location.origin;
      playerContext = { lessonNumber: lesson.number, videoId: video.id, lastPersistedTime: start, lastWallTime: performance.now(), playing: false, started: false };
      player = new window.YT.Player('youtube-player', {
        videoId: video.id,
        playerVars: vars,
        events: {
          onReady: () => {
            if (forcedStart != null && player?.seekTo) player.seekTo(forcedStart, true);
          },
          onStateChange: onPlayerState,
          onError: (event) => {
            const blocked = [100, 101, 150].includes(event.data);
            showPlayerMessage(blocked ? 'הסרטון אינו זמין להטמעה' : 'הנגן לא הצליח לטעון את הסרטון', blocked ? 'YouTube אינו מאפשר לנגן את הסרטון בתוך האתר. אפשר לפתוח אותו בעמוד המקורי.' : 'ייתכן שהסרטון הוסר, הוגבל או שחיבור הרשת אינו זמין.', video.url);
          },
        },
      });
      startPlayerTick();
    } catch (error) {
      showPlayerMessage('נגן YouTube לא נטען', 'אפשר לפתוח את הסרטון ישירות ב־YouTube ולסמן את הסטטוס ידנית.', video.url);
    }
  }

  function onPlayerState(event) {
    if (!playerContext || !window.YT) return;
    if (event.data === window.YT.PlayerState.PLAYING) {
      playerContext.playing = true;
      playerContext.started = true;
      playerContext.lastWallTime = performance.now();
      const entry={lessonId:playerContext.lessonNumber,videoId:playerContext.videoId,updatedAt:new Date().toISOString()};
      state.progress.lastWatched=entry;
      const course=lessonsByNumber.get(playerContext.lessonNumber)?.courseId;
      state.progress.lastWatchedByCourse[course]=entry;
      persist();
    } else {
      playerContext.playing = false;
      flushPlayerProgress();
    }
    if (event.data === window.YT.PlayerState.ENDED) {
      setVideoProgress(playerContext.lessonNumber, playerContext.videoId, {
        status: 'completed',
        ended: true,
        lastTime: player?.getDuration?.() || getVideoProgress(playerContext.lessonNumber, playerContext.videoId).lastTime,
      });
      toast('הסרטון הסתיים. סטטוס השיעור נשאר לבחירתך.', 'success');
    }
  }

  function startPlayerTick() {
    clearInterval(playerTick);
    playerTick = setInterval(() => {
      if (!player || !playerContext || !playerContext.playing) return;
      let current;
      try { current = player.getCurrentTime(); } catch (_) { return; }
      const now = performance.now();
      const elapsed = Math.max(0, Math.min(3, (now - playerContext.lastWallTime) / 1000));
      playerContext.lastWallTime = now;
      const progress = getVideoProgress(playerContext.lessonNumber, playerContext.videoId);
      state.progress.videos[videoKey(playerContext.lessonNumber, playerContext.videoId)] = {
        ...progress,
        status: 'in_progress',
        lastTime: current,
        furthestTime:Math.max(current,Number(progress.furthestTime)||0),
        watchSeconds: (Number(progress.watchSeconds) || 0) + elapsed,
        updatedAt: new Date().toISOString(),
      };
      if (Math.abs(current - playerContext.lastPersistedTime) >= 5) {
        playerContext.lastPersistedTime = current;
        persist();
      }
    }, 1000);
  }

  function flushPlayerProgress() {
    // A loaded player that never played reports 0; keep the saved position.
    if (!player || !playerContext || !playerContext.started) return;
    try {
      const current = player.getCurrentTime?.();
      if (Number.isFinite(current)) {
        const progress = getVideoProgress(playerContext.lessonNumber, playerContext.videoId);
        state.progress.videos[videoKey(playerContext.lessonNumber, playerContext.videoId)] = { ...progress, lastTime: current, updatedAt: new Date().toISOString() };
        persist();
      }
    } catch (_) {}
  }

  function destroyPlayer() {
    clearInterval(playerTick);
    playerTick = null;
    if (player?.destroy) {
      try { player.destroy(); } catch (_) {}
    }
    player = null;
    playerContext = null;
  }

  function seekPlayer(seconds) {
    const lesson = currentLesson();
    if (!lesson) return;
    const video = selectedVideoForLesson(lesson, parseRoute());
    if (!video) return;
    if (CLAUDE) { loadPlayer(lesson, video, seconds); return; }
    if (player?.seekTo) {
      player.seekTo(seconds, true);
      setVideoProgress(lesson.number, video.id, { lastTime: seconds, status: 'in_progress' });
      return;
    }
    setVideoProgress(lesson.number, video.id, { lastTime: seconds, status: 'in_progress' });
    loadPlayer(lesson, video, seconds, false);
  }

  function selectVideo(videoId) {
    const lesson = currentLesson();
    if (!lesson || !lesson.videos.some((video) => video.id === videoId)) return;
    flushPlayerProgress();
    destroyPlayer();
    ui.selectedVideoByLesson[lesson.number] = videoId;
    rememberLesson(lesson, videoId);
    persist();
    const route = parseRoute();
    route.query.set('video', videoId);
    location.hash = routeHref('lesson', lesson.number, Object.fromEntries(route.query.entries())).slice(1);
  }

  const searchIndex = [
    ...allModules.map((module) => ({ type: 'module', title: module.title, meta: `${coursesById.get(module.courseId).course.label} · מודול ${module.number}`, text: normalize(`${module.title} ${module.goals.join(' ')} ${module.category}`), href: routeHref('module', module.id), icon: 'modules' })),
    ...allLessons.map((lesson) => ({ type: 'lesson', title: `${lessonLabel(lesson.number)}. ${lesson.title}`, meta: `${coursesById.get(lesson.courseId).course.label} · ${modulesById.get(lesson.moduleId)?.title || ''}`, text: normalize([lesson.title, lesson.topic, lesson.software, lesson.concepts.join(' '), (lesson.ps?.menus||[]).join(' '), (lesson.ps?.shortcuts||[]).map(s=>s.keys+' '+s.action).join(' '), (lesson.conceptDefinitions||[]).map(x=>x.definition).join(' '), Object.values(lesson.learning).join(' '), lesson.importance, lesson.summary.join(' '), lesson.videos.map((video) => `${video.title} ${video.channel}`).join(' ')].join(' ')), href: routeHref('lesson', lesson.number), icon: 'play' })),
    ...allVideos.map((video) => ({ type: 'video', title: video.title, meta: `${video.channel} · שיעור ${lessonLabel(video.lessonIds[0])}`, text: normalize(`${video.title} ${video.channel} ${video.content}`), href: routeHref('lesson', video.lessonIds[0], { video: video.id }), icon: 'video' })),
  ];

  function searchResults(query) {
    const normalized = normalize(query);
    if (!normalized) return [];
    const tokens = normalized.split(' ').filter(Boolean);
    const notes=Object.entries(state.notes).filter(([,note])=>note.text?.trim()).map(([number,note])=>({type:'note',title:'הערה: '+(lessonsByNumber.get(Number(number))?.title||number),meta:'הערה אישית',text:normalize(note.text),href:routeHref('lesson',Number(number),{notes:'1'}),icon:'note'}));
    return [...searchIndex,...notes].map((item) => {
      let score = 0;
      const title = normalize(item.title);
      if (title === normalized) score += 100;
      if (title.startsWith(normalized)) score += 50;
      if (title.includes(normalized)) score += 28;
      tokens.forEach((token) => {
        if (title.includes(token)) score += 10;
        else if (item.text.includes(token)) score += 3;
      });
      return { ...item, score };
    }).filter((item) => item.score > 0 && tokens.every((token) => item.text.includes(token) || normalize(item.title).includes(token))).sort((a, b) => b.score - a.score).slice(0, 36);
  }

  function searchResultsHtml() {
    const results = searchResults(ui.searchQuery);
    if (!ui.searchQuery.trim()) return `<div class="empty-state"><div>${icon('search')}<h2>חיפוש בקורס</h2><p>אפשר לחפש בעברית או באנגלית לפי שיעור, מושג, סרטון, ערוץ או תוכנת Adobe.</p></div></div>`;
    if (!results.length) return emptyState('לא נמצאו תוצאות', 'נסה מונח רחב יותר או איות אחר.', 'search');
    return results.map((result, index) => `<a class="search-result${index === 0 ? ' is-selected' : ''}" href="${result.href}" data-search-result><span class="search-result-icon">${icon(result.icon)}</span><span><span class="search-result-title">${escapeHtml(result.title)}</span><span class="search-result-meta">${escapeHtml(result.meta)}</span></span>${icon('chevronLeft')}</a>`).join('');
  }

  function openSearch() {
    ui.searchOpen = true;
    modalRoot.innerHTML = `<div class="search-overlay" data-action="close-search-backdrop"><section class="search-dialog" role="dialog" aria-modal="true" aria-label="חיפוש בקורס"><div class="search-input-wrap">${icon('search')}<input id="global-search-input" type="search" autocomplete="off" value="${escapeAttr(ui.searchQuery)}" aria-label="חיפוש בכל המסלולים ובהערות" placeholder="חיפוש בשיעורים, במושגים ובהערות"><button class="icon-button" type="button" data-action="close-search" aria-label="סגירת חיפוש">${icon('close')}</button></div><div id="global-search-results" class="search-results">${searchResultsHtml()}</div><div class="search-footer"><span><kbd>Enter</kbd> לפתיחה</span><span><kbd>Esc</kbd> לסגירה</span><span>עברית ואנגלית נתמכות</span></div></section></div>`;
    requestAnimationFrame(() => {
      const input = document.getElementById('global-search-input');
      input?.focus();
      input?.select();
    });
  }

  function closeModal() {
    ui.searchOpen = false;
    ui.confirmAction = null;
    modalRoot.innerHTML = '';
    app.inert=false;
  }

  function showShortcuts() {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="shortcut-title"><header class="modal-header"><h2 id="shortcut-title">קיצורי מקשים</h2><button class="icon-button" type="button" data-action="close-modal" aria-label="סגירה">${icon('close')}</button></header><div class="modal-body"><ul class="shortcut-list"><li><span>פתיחת חיפוש</span><kbd>⌘/Ctrl K</kbd></li><li><span>שיעור הבא</span><kbd>Alt ←</kbd></li><li><span>שיעור קודם</span><kbd>Alt →</kbd></li><li><span>פתיחה או צמצום ניווט</span><kbd>Alt N</kbd></li><li><span>שמירת השיעור</span><kbd>Alt B</kbd></li><li><span>רשימת קיצורים</span><kbd>?</kbd></li></ul><p class="small muted" style="margin-top:16px">הקיצורים אינם מופעלים בזמן כתיבה בשדה טקסט או בהערות.</p></div></section></div>`;
  }

  function confirmDialog(title, body, confirmLabel, run, danger = false) {
    ui.confirmAction = run;
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><header class="modal-header"><h2 id="confirm-title">${escapeHtml(title)}</h2><button class="icon-button" type="button" data-action="close-modal" aria-label="סגירה">${icon('close')}</button></header><div class="modal-body"><p>${escapeHtml(body)}</p></div><footer class="modal-footer"><button class="button${danger ? ' danger' : ' primary'}" type="button" data-action="confirm">${escapeHtml(confirmLabel)}</button><button class="button" type="button" data-action="close-modal">ביטול</button></footer></section></div>`;
  }


  function saveNote(lessonNumber,text) {
    const lesson=lessonsByNumber.get(lessonNumber);
    if(!lesson)return Promise.resolve(false);
    const existing=state.notes[lessonNumber];
    const selected=existing?.videoId || ui.selectedVideoByLesson[lessonNumber] || lesson.videos[0]?.id || null;
    if(!text.trim())delete state.notes[lessonNumber];
    else state.notes[lessonNumber]={...existing,text,videoId:selected,updatedAt:new Date().toISOString()};
    return persist().then(ok=>{updateSaveStatus();return ok;});
  }


  function deleteNote(lessonNumber) {
    const existing = state.notes[String(lessonNumber)];
    if (!existing) return;
    confirmDialog('מחיקת הערה', SYNCED ? 'הערת השיעור תוסר מכל המכשירים. לאחר המחיקה תוצע אפשרות ביטול.' : 'הערת השיעור תוסר מהעותק המקומי הזה. לאחר המחיקה תוצע אפשרות ביטול.', 'מחק הערה', () => {
      delete state.notes[String(lessonNumber)];
      persist();
      closeModal();
      if (parseRoute().page === 'notes') render();
      else renderToolsContent();
      toast('ההערה נמחקה.', '', { label: 'ביטול', run: () => {
        state.notes[String(lessonNumber)] = existing;
        persist();
        if (parseRoute().page === 'notes') render();
        else renderToolsContent();
      } });
    }, true);
  }

  const downloads = CLAUDE ? Promise.resolve(window.claude?.use?.('downloads')).catch(() => null) : null;
  async function saveFile(filename, content) {
    try {
      const api = await downloads;
      if (!api) throw { code: 'unavailable' };
      await api.save({ filename, data: content });
      toast('הקובץ נשמר.', 'success');
    } catch (error) {
      toast(error?.code === 'declined' ? 'השמירה בוטלה.' : error?.code === 'rate_limited' ? 'כבר פתוחה בקשת שמירה. נסה שוב בעוד רגע.' : 'לא ניתן לשמור קובץ בתצוגה הזאת. פתח את האתר בדפדפן ונסה שוב.', 'warning');
    }
  }

  function downloadFile(filename, content, type = 'application/json') {
    if (CLAUDE) { saveFile(filename, content); return; }
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportBackup() {
    const payload = { backupSchemaVersion: STATE_VERSION, app: 'video-academy-he', courseVersion: DATA.courseVersion, exportedAt: new Date().toISOString(), data: state };
    downloadFile(`video-academy-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
    if (!CLAUDE) toast('קובץ הגיבוי נוצר.', 'success');
  }

  function sanitizeImport(raw) {
    const root = raw?.data && raw?.backupSchemaVersion ? raw.data : raw;
    if (!root || typeof root !== 'object') throw new Error('קובץ הגיבוי אינו מכיל מבנה נתונים תקין.');
    const schemaVersion = Number(root.schemaVersion || raw.backupSchemaVersion);
    if (![1, 2, STATE_VERSION].includes(schemaVersion)) throw new Error(`גרסת מבנה הנתונים ${schemaVersion || 'חסרה'} אינה נתמכת.`);
    if (!root.progress || typeof root.progress !== 'object' || Array.isArray(root.progress)) throw new Error('חסרים נתוני התקדמות תקינים.');
    const clean = defaultState();
    Object.entries(root.progress?.lessons || {}).forEach(([key, value]) => {
      const number = Number(key);
      if (lessonsByNumber.has(number) && STATUS[value?.status]) clean.progress.lessons[key] = { status: value.status, ...(value.catalogVersion===PS_VIDEO_VERSION?{catalogVersion:PS_VIDEO_VERSION}:{}), updatedAt: String(value.updatedAt || '') };
    });
    Object.entries(root.progress?.videos || {}).forEach(([key, value]) => {
      const [numberText, videoId] = String(key).split(':');
      const video = lessonsByNumber.get(Number(numberText))?.videos.find((item) => item.id === videoId);
      if (!video || !value || typeof value !== 'object') return;
      const finite = (number, max) => Number.isFinite(Number(number)) ? Math.max(0, Math.min(max, Number(number))) : 0;
      clean.progress.videos[key] = { status: STATUS[value.status] ? value.status : 'not_started', lastTime: finite(value.lastTime, video.fullDurationSeconds || 86400), watchSeconds: finite(value.watchSeconds, 31536000), ended: Boolean(value.ended), updatedAt: String(value.updatedAt || ''), ...(value.furthestTime != null ? { furthestTime: finite(value.furthestTime, video.fullDurationSeconds || 86400) } : {}) };
    });
    if (lessonsByNumber.has(Number(root.progress?.lastVisited?.lessonId))) clean.progress.lastVisited = { lessonId: Number(root.progress.lastVisited.lessonId), videoId: typeof root.progress.lastVisited.videoId === 'string' ? root.progress.lastVisited.videoId : null, updatedAt: String(root.progress.lastVisited.updatedAt || '') };
    COURSES.forEach((data) => {
      const entry = root.progress?.lastVisitedByCourse?.[data.course.id];
      if (entry && lessonsByNumber.get(Number(entry.lessonId))?.courseId===data.course.id) clean.progress.lastVisitedByCourse[data.course.id] = { lessonId: Number(entry.lessonId), videoId: typeof entry.videoId === 'string' ? entry.videoId : null, updatedAt: String(entry.updatedAt || '') };
    });
    if (clean.progress.lastVisited) {
      const owner = lessonsByNumber.get(clean.progress.lastVisited.lessonId).courseId;
      if (!clean.progress.lastVisitedByCourse[owner]) clean.progress.lastVisitedByCourse[owner] = clean.progress.lastVisited;
    }
    Object.entries(root.notes || {}).forEach(([key, value]) => {
      const number = Number(key);
      if (lessonsByNumber.has(number) && typeof value?.text === 'string') clean.notes[key] = { text: value.text.slice(0, 500000), videoId: typeof value.videoId === 'string' ? value.videoId : null, updatedAt: String(value.updatedAt || '') };
    });
    const seen = new Set();
    (Array.isArray(root.bookmarks) ? root.bookmarks : []).forEach((item) => {
      const lessonId = Number(item?.lessonId);
      if (!lessonsByNumber.has(lessonId) || !['lesson', 'video', 'section'].includes(item?.type)) return;
      const extra = typeof item.extra === 'string' ? item.extra.slice(0, 200) : '';
      const key = bookmarkKey(item.type, lessonId, extra);
      if (seen.has(key)) return;
      seen.add(key);
      clean.bookmarks.push({ key, type: item.type, lessonId, extra, createdAt: String(item.createdAt || '') });
    });
    if (['dark', 'light', 'system'].includes(root.settings?.theme)) clean.settings.theme = root.settings.theme;
    clean.settings.navCollapsed = Boolean(root.settings?.navCollapsed);
    clean.settings.toolsCollapsed = Boolean(root.settings?.toolsCollapsed);
    clean.settings.focusMode=Boolean(root.settings?.focusMode);
    clean.settings.practiceCourse=['documentary','lighting','tips','photoshop'].includes(root.settings?.practiceCourse)?root.settings.practiceCourse:'';
    if (coursesById.has(root.settings?.activeCourse)) clean.settings.activeCourse = root.settings.activeCourse;
    const validExercises = new Set([...allLessons,...legacyLessons].flatMap((lesson) => (lesson.exercises || []).map((exercise) => exercise.id)));
    Object.entries(root.exercises || {}).forEach(([id, value]) => {
      if (validExercises.has(id) && value && typeof value === 'object') clean.exercises[id] = { completed:Boolean(value.completed),started:Boolean(value.started),steps:Object.fromEntries(Object.entries(value.steps||{}).filter(([k,v])=>/^\d+$/.test(k)&&typeof v==='boolean')),version:String(value.version||'').slice(0,2000),reflection:String(value.reflection||'').slice(0,100000),artifactUrl:String(value.artifactUrl||'').slice(0,2000),updatedAt:String(value.updatedAt||'') };
    });
    Object.entries(root.reviews || {}).forEach(([id, value]) => {
      if (lessonsByNumber.has(Number(id)) && value === true) clean.reviews[id] = true;
    });
    clean.workbench={};clean.conflicts={};
    for(const [key,value] of Object.entries(root.workbench||{}))if(!['__proto__','constructor','prototype'].includes(key)&&value&&typeof value==='object'&&JSON.stringify(value).length<1000000)clean.workbench[key]=clone(value);
    for(const [key,value] of Object.entries(root.conflicts||{}))if(!['__proto__','constructor','prototype'].includes(key)&&value&&typeof value.key==='string')clean.conflicts[key]=clone(value);
    clean.progress.lastWatched=root.progress.lastWatched&&lessonsByNumber.has(Number(root.progress.lastWatched.lessonId))?clone(root.progress.lastWatched):null;
    clean.progress.lastWatchedByCourse={};
    for(const [course,entry] of Object.entries(root.progress.lastWatchedByCourse||{}))if(coursesById.has(course)&&lessonsByNumber.get(Number(entry?.lessonId))?.courseId===course)clean.progress.lastWatchedByCourse[course]=clone(entry);
    clean.updatedAt = new Date().toISOString();
    return { data: clean, summary: { lessons: Object.keys(clean.progress.lessons).length, notes: Object.keys(clean.notes).length, bookmarks: clean.bookmarks.length } };
  }


  function mergeImported(imported) {
    const result=mergeBackup(state,imported);
    state=result.state;
    for(const conflict of result.conflicts)state.conflicts[crypto.randomUUID()]={...conflict,createdAt:new Date().toISOString()};
    return result.conflicts.length;
  }


  function exportNotes() {
    const entries = Object.entries(state.notes).map(([number, note]) => ({ lesson: lessonsByNumber.get(Number(number)), note })).filter((entry) => entry.lesson && entry.note.text.trim()).sort((a, b) => a.lesson.number - b.lesson.number);
    const markdown = ['# הערות אישיות — Photography Academy', '', `יוצא בתאריך ${new Date().toLocaleString('he-IL')}.`, '', ...entries.flatMap(({ lesson, note }) => [`## ${coursesById.get(lesson.courseId).course.label} · שיעור ${lessonLabel(lesson.number)}: ${lesson.title}`, '', note.text.replace(/\[\[time:(\d+)\]\]/g, (_, seconds) => `[${timestamp(Number(seconds))}]`), ''])].join('\n');
    downloadFile(`video-academy-notes-${new Date().toISOString().slice(0, 10)}.md`, markdown, 'text/markdown;charset=utf-8');
  }

  function handleAction(button, event) {
    const action = button.dataset.action;
    if (!action) return;
    if(action.startsWith('ps-')){photoshop.handle(action,button,event).catch(error=>toast(error.message,'warning'));return;}
    if(action.startsWith('plan-')){plan.handle(action,button,event).catch(error=>toast(error.message,'warning'));return;}
    if(action.startsWith('feature-')) {features.handle(action,button,event).catch(error=>toast(error.message,'warning'));return;}
    if(action==='toggle-focus'){state.settings.focusMode=!state.settings.focusMode;persist();document.querySelector('.workspace')?.classList.toggle('focus-mode',state.settings.focusMode);return;}
    if (action === 'open-search') return openSearch();
    if (action === 'close-search' || action === 'close-modal') return closeModal();
    if (action === 'close-search-backdrop' && event.target === button) return closeModal();
    if (action === 'close-modal-backdrop' && event.target === button) return closeModal();
    if (action === 'toggle-nav') {
      if(innerWidth>900&&parseRoute().page==='plan'){ui.planNav=!ui.planNav;document.querySelector('.workspace')?.classList.toggle('plan-view',!ui.planNav);return;}
      if(state.settings.focusMode){state.settings.focusMode=false;persist();document.querySelector('.workspace')?.classList.remove('focus-mode');}
      if (innerWidth <= 900) {
        ui.navOpen = !ui.navOpen;
        document.querySelector('.side-nav')?.classList.toggle('is-open', ui.navOpen);
      } else {
        state.settings.navCollapsed = !state.settings.navCollapsed;
        persist();
        document.querySelector('.workspace')?.classList.toggle('nav-collapsed', state.settings.navCollapsed);
      }
      return;
    }
    if (action === 'toggle-tools') {
      if(state.settings.focusMode){state.settings.focusMode=false;persist();document.querySelector('.workspace')?.classList.remove('focus-mode');}
      if(innerWidth>1599){state.settings.toolsCollapsed=!state.settings.toolsCollapsed;persist();document.querySelector('.workspace')?.classList.toggle('tools-collapsed',state.settings.toolsCollapsed);}
      else {ui.toolsOpen=!ui.toolsOpen;document.querySelector('.tools-panel')?.classList.toggle('is-open',ui.toolsOpen);}
      return;
    }
    if (action === 'close-tools') {
      ui.toolsOpen = false;
      state.settings.toolsCollapsed=true;persist();
      document.querySelector('.workspace')?.classList.add('tools-collapsed');
      document.querySelector('.tools-panel')?.classList.remove('is-open');
      return;
    }
    if (action === 'toggle-theme') {
      state.settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      persist();
      applyTheme();
      button.innerHTML = icon(state.settings.theme === 'dark' ? 'sun' : 'moon');
      return;
    }
    if (action === 'set-theme') {
      state.settings.theme = button.dataset.theme;
      persist();
      applyTheme();
      document.querySelectorAll('[data-action="set-theme"]').forEach((item) => item.classList.toggle('is-active', item.dataset.theme === state.settings.theme));
      return;
    }
    if (action === 'show-shortcuts') return showShortcuts();
    if (action === 'tools-tab') {
      ui.toolsTab = button.dataset.tab;
      renderToolsContent();
      return;
    }
    if (action === 'watch-done') {
      const lesson = currentLesson();
      const video = lesson && selectedVideoForLesson(lesson, parseRoute());
      if (video) savePosition(lesson, video, 0, true);
      return;
    }
    if (action === 'load-player') {
      const lesson = currentLesson();
      if (!lesson) return;
      const video = selectedVideoForLesson(lesson, parseRoute());
      if (video) loadPlayer(lesson, video);
      return;
    }
    if (action === 'select-video') return selectVideo(button.dataset.videoId);
    if (action === 'seek') return seekPlayer(Number(button.dataset.time) || 0);
    if (action === 'scroll-section') {
      event.preventDefault();
      const section=document.getElementById(button.dataset.section);if(section?.tagName==='DETAILS')section.open=true;section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (action === 'toggle-complete') {
      const number = Number(button.dataset.lessonId);
      setLessonStatus(number, getLessonStatus(number) === 'completed' ? 'in_progress' : 'completed');
      return;
    }
    if (action === 'toggle-exercise') {
      const id = button.dataset.exerciseId;
      if (!allLessons.some((lesson) => lesson.exercises?.some((exercise) => exercise.id === id))) return;
      const completed = !state.exercises[id]?.completed;
      state.exercises[id] = { ...(state.exercises[id]||{}),completed,started:true,updatedAt:new Date().toISOString() };
      persist();
      button.setAttribute('aria-pressed', String(completed));
      button.classList.toggle('primary', !completed);
      button.innerHTML = `${icon('check')} ${completed ? 'בוצע · בטל סימון' : 'סמן תרגול כבוצע'}`;
      return;
    }
    if (action === 'toggle-review') {
      const number = Number(button.dataset.lessonId);
      if (!lessonsByNumber.has(number)) return;
      if (state.reviews[number]) delete state.reviews[number];
      else state.reviews[number] = true;
      persist();
      button.classList.toggle('is-active', Boolean(state.reviews[number]));
      button.setAttribute('aria-pressed', String(Boolean(state.reviews[number])));
      if (parseRoute().page === 'saved') render();
      return;
    }
    if (action === 'bookmark') {
      toggleBookmark(button.dataset.bookmarkType, Number(button.dataset.lessonId), button.dataset.bookmarkExtra || '');
      return;
    }
    if (action === 'remove-bookmark') {
      state.bookmarks = state.bookmarks.filter((item) => item.key !== button.dataset.bookmarkKey);
      persist();
      render();
      return;
    }
    if (action === 'insert-timestamp') {
      const textarea = document.getElementById('lesson-note');
      const lesson = currentLesson();
      if (!textarea || !lesson) return;
      let seconds = 0;
      try { seconds = player?.getCurrentTime?.() || 0; } catch (_) {}
      const video=selectedVideoForLesson(lesson,parseRoute());
      if(!video?.id)return;
      if(!player||!playerContext?.started)seconds=getVideoProgress(lesson.number,video.id).lastTime||0;
      const token = `[[time:${video.id}:${Math.floor(seconds)}]]`;
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      textarea.setRangeText(token, start, end, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.focus();
      return;
    }
    if (action === 'delete-note') return deleteNote(Number(button.dataset.lessonId));
    if (action === 'open-note-time') {
      location.hash = routeHref('lesson', Number(button.dataset.lessonId), { video: button.dataset.videoId, t: button.dataset.time }).slice(1);
      return;
    }
    if (action === 'export-notes') return exportNotes();
    if (action === 'schedule-view') {
      ui.scheduleView = button.dataset.view;
      render();
      return;
    }
    if (action === 'clear-lesson-filters') {
      Object.keys(ui.moduleFilters).forEach((key) => { ui.moduleFilters[key] = ''; });
      render();
      return;
    }
    if (action === 'clear-video-filters') {
      ui.videoFilters = { query: '', module: '', domain: '', sort: 'course' };
      render();
      return;
    }
    if (action === 'export-backup') return exportBackup();
    if (action === 'create-snapshot') {
      if (safetySnapshot('גיבוי ידני')) {
        render();
        toast('נקודת שחזור מקומית נשמרה.', 'success');
      }
      return;
    }
    if (action === 'export-pre-upgrade') {
      const raw = localStorage.getItem(PRE_UPGRADE_KEY);
      if (raw) downloadFile('video-academy-before-upgrade.json', raw);
      return;
    }
    if (action === 'restore-snapshot') {
      let snapshot;
      try { snapshot = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]').find((item) => item.id === button.dataset.snapshotId); } catch (_) {}
      if (!snapshot) return toast('נקודת השחזור אינה זמינה.', 'warning');
      confirmDialog('שחזור נתוני הלמידה', 'הנתונים יוחלפו בנקודת השחזור שנבחרה. לפני ההחלפה תישמר נקודת שחזור של המצב הנוכחי.', 'שחזר', async () => {
        try {
          const restored = sanitizeImport(snapshot.data).data;
          if (!safetySnapshot('לפני שחזור')) return;
          state = restored;
          const ok=await persist();
          applyTheme();closeModal();render();
          toast(ok?'נקודת השחזור נשמרה במכשיר.':'השחזור לא נשמר. יש לייצא את המצב לפני סגירה.',ok?'success':'warning');
        } catch (error) { toast(error.message, 'warning'); }
      }, true);
      return;
    }
    if (action === 'choose-import') {
      document.getElementById('backup-file')?.click();
      return;
    }
    if (action === 'cancel-import') {
      ui.pendingImport = null;
      render();
      return;
    }
    if (action === 'apply-import') {
      if (!ui.pendingImport) return;
      const apply = async () => {
        if (!safetySnapshot('לפני ייבוא גיבוי')) return;
        if (button.dataset.mode === 'replace') state = clone(ui.pendingImport.data);
        else mergeImported(ui.pendingImport.data);
        ui.pendingImport = null;
        const ok=await persist();
        applyTheme();closeModal();render();
        if(ok)toast(Object.keys(state.conflicts).length?'הגיבוי מוזג. גרסאות שונות נשמרו לבדיקה בהגדרות.':'נתוני הגיבוי נשמרו במכשיר.','success');
        else toast('הגיבוי נקרא, אך השמירה נכשלה. יש לייצא את המצב הנוכחי.','warning');
      };
      if (button.dataset.mode === 'replace') confirmDialog('החלפת כל הנתונים', 'פעולה זו תחליף את ההתקדמות, ההערות והסימניות הקיימות בנתוני הגיבוי.', 'החלף נתונים', apply, true);
      else apply();
      return;
    }
    if (action === 'reset-state') {
      confirmDialog('איפוס נתוני הלמידה', SYNCED ? 'הפעולה תסונכרן לכל המכשירים. יישמר גיבוי לפני האיפוס. מומלץ לייצא גם קובץ גיבוי.' : 'הפעולה תאפס רק את נתוני גרסת השיתוף בדפדפן הזה. יישמר גיבוי לפני האיפוס. מומלץ לייצא גם קובץ גיבוי.', 'אפס נתונים', async () => {
        if (!safetySnapshot('לפני איפוס')) return;
        state = defaultState();
        const ok=await persist();
        applyTheme();closeModal();render();
        toast(ok?'נתוני הלמידה אופסו.':'האיפוס לא נשמר במכשיר.','warning');
      }, true);
      return;
    }
    if (action === 'confirm') {
      const run = ui.confirmAction;
      ui.confirmAction = null;
      if (typeof run === 'function') run();
    }
  }

  document.addEventListener('click', (event) => {
    const actionNode = event.target.closest('[data-action]');
    if (actionNode) handleAction(actionNode, event);
    const link = event.target.closest('a[href^="#/"]');
    if (link) {
      ui.searchOpen = false;
      modalRoot.innerHTML = '';
    }
  });

  document.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement && event.target.classList.contains('youtube-thumbnail')) {
      event.target.hidden = true;
    }
  }, true);

  document.addEventListener('input', (event) => {
    const target = event.target;
    if(plan.input(target)||photoshop.input(target))return;
    if(features.input(target))return;
    if(target.dataset.featureQuery==='glossary'){ui.glossaryQuery=target.value;clearTimeout(ui.glossaryTimer);ui.glossaryTimer=setTimeout(()=>render({preserveFocus:true}),200);return;}
    if (target.id === 'global-search-input') {
      ui.searchQuery = target.value;
      const results = document.getElementById('global-search-results');
      if (results) results.innerHTML = searchResultsHtml();
      return;
    }
    if (target.matches('[data-note-lesson]')) {
      clearTimeout(noteSaveTimer);
      const status = document.getElementById('note-save-state');
      if (status) status.textContent = 'שומר…';
      saveNote(Number(target.dataset.noteLesson),target.value);

      return;
    }
    if (target.dataset.filter === 'query') {
      ui.moduleFilters.query = target.value;
      clearTimeout(target._filterTimer);
      target._filterTimer = setTimeout(()=>render({preserveFocus:true}),240);
      return;
    }
    if (target.dataset.videoFilter === 'query') {
      ui.videoFilters.query = target.value;
      clearTimeout(target._filterTimer);
      target._filterTimer = setTimeout(()=>render({preserveFocus:true}),240);
    }
  });

  document.addEventListener('change', async (event) => {
    const target = event.target;
    if(plan.change(target)||photoshop.change(target))return;
    if(features.change(target))return;
    if (target.dataset.change === 'course') {
      if (coursesById.has(target.value)) location.hash = routeHref('course', target.value).slice(1);
      return;
    }
    if (target.dataset.filter && target.dataset.filter !== 'query') {
      ui.moduleFilters[target.dataset.filter] = target.value;
      render();
      return;
    }
    if (target.dataset.videoFilter && target.dataset.videoFilter !== 'query') {
      ui.videoFilters[target.dataset.videoFilter] = target.value;
      render();
      return;
    }
    if (target.dataset.change === 'lesson-status') {
      setLessonStatus(Number(target.dataset.lessonId), target.value);
      return;
    }
    if (target.id === 'backup-file' && target.files?.[0]) {
      try {
        if (target.files[0].size > 10 * 1024 * 1024) throw new Error('קובץ הגיבוי גדול מ־10MB.');
        const text = await target.files[0].text();
        ui.pendingImport = sanitizeImport(JSON.parse(text));
        render();
      } catch (error) {
        toast(error.message || 'קובץ הגיבוי אינו תקין.', 'warning');
      }
      target.value = '';
    }
  });

  document.addEventListener('keydown', (event) => {
    const typing = event.target.matches('input, textarea, select, [contenteditable="true"]');
    const dialog=modalRoot.querySelector('[role="dialog"]');
    if(dialog && event.key==='Tab'){
      const nodes=[...dialog.querySelectorAll('a[href],button,input,textarea,select,[tabindex="0"]')].filter(el=>!el.disabled && !el.hidden);
      const first=nodes[0],last=nodes.at(-1);
      if(event.shiftKey && (document.activeElement===first||!dialog.contains(document.activeElement))){event.preventDefault();last?.focus();}
      else if(!event.shiftKey && (document.activeElement===last||!dialog.contains(document.activeElement))){event.preventDefault();first?.focus();}
    }
    if(event.target.matches('[role="tab"]')&&['ArrowRight','ArrowLeft'].includes(event.key)){
      const tabs=[...event.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')],i=tabs.indexOf(event.target),next=tabs[(i+(event.key==='ArrowLeft'?1:tabs.length-1))%tabs.length];
      event.preventDefault();next.focus();next.click();return;
    }
    if (ui.searchOpen && event.key === 'Enter' && !event.shiftKey) {
      const first = document.querySelector('[data-search-result]');
      if (first) {
        event.preventDefault();
        first.click();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (modalRoot.innerHTML) return closeModal();
      ui.toolsOpen = false;
      ui.navOpen = false;
      document.querySelector('.tools-panel')?.classList.remove('is-open');
      document.querySelector('.side-nav')?.classList.remove('is-open');
      return;
    }
    if (typing || dialog) return;
    if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyK'||event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      openSearch();
      return;
    }
    const lesson = currentLesson();
    if (event.altKey && event.key === 'ArrowLeft' && lesson && adjacentLesson(lesson, 1)) {
      event.preventDefault();
      location.hash = routeHref('lesson', adjacentLesson(lesson, 1).number).slice(1);
      return;
    }
    if (event.altKey && event.key === 'ArrowRight' && lesson && adjacentLesson(lesson, -1)) {
      event.preventDefault();
      location.hash = routeHref('lesson', adjacentLesson(lesson, -1).number).slice(1);
      return;
    }
    if (event.altKey && (event.code === 'KeyN'||event.key.toLowerCase() === 'n')) {
      event.preventDefault();
      document.querySelector('[data-action="toggle-nav"]')?.click();
      return;
    }
    if (event.altKey && (event.code === 'KeyB'||event.key.toLowerCase() === 'b') && lesson) {
      event.preventDefault();
      toggleBookmark('lesson', lesson.number);
      return;
    }
    if (event.key === '?') {
      event.preventDefault();
      showShortcuts();
    }
  });

  window.addEventListener('hashchange',()=>{ui.glossaryQuery=undefined;render();});
  window.addEventListener('beforeunload', flushPlayerProgress);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPlayerProgress();
  });
  window.addEventListener('online', () => {
    offlineBanner.hidden = true;
    toast('החיבור לאינטרנט חזר.', 'success');
  });
  window.addEventListener('offline', () => {
    offlineBanner.hidden = false;
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (state.settings.theme === 'system') applyTheme();
  });


  const features=createLearningUI({
    getState:()=>state,lessons:allLessons,legacyLessons,courses:COURSES,courseName:id=>coursesById.get(id)?.course.label||'',
    enhancements:window.LEARNING_ENHANCEMENTS||{},seekControl,github:GITHUB?storage.options.cloud:null,storage,persist,icon,timestamp,
    modalRoot,confirm:confirmDialog,closeModal,render,toast,download:downloadFile,
    currentLesson,currentVideo:()=>{const lesson=currentLesson();return lesson?selectedVideoForLesson(lesson,parseRoute()):null;},
    currentTime:()=>{try{return player?.getCurrentTime?.()||getVideoProgress(currentLesson()?.number,ui.selectedVideoByLesson[currentLesson()?.number]).lastTime||0;}catch{return 0;}},
    refreshCheckpoints:()=>{const lesson=currentLesson(),target=document.getElementById('lesson-checkpoints');if(lesson&&target)target.innerHTML=features.checkpoints(lesson,selectedVideoForLesson(lesson,parseRoute()));}
  });
  const photoshop=createPhotoshopUI({getState:()=>state,lessons:allLessons,legacyLessons,currentLesson,storage,persist,icon,modalRoot,confirm:confirmDialog,closeModal,render,toast,exerciseTracking:exercise=>features.exerciseTracking(exercise)});
  const plan=createPlanUI({getState:()=>state,lesson:number=>lessonsByNumber.get(number),lessonStatus:getLessonStatus,persist,icon,modalRoot,closeModal,render,toast});
  function updateSaveStatus() {
    if(!features)return;
    const label=features.cloudLabel();
    const count=Object.keys(state.conflicts||{}).length;const conflictBadge=document.querySelector('[data-conflict-badge]');if(conflictBadge){conflictBadge.hidden=!count;conflictBadge.querySelector('span').textContent=count+' גרסאות לבדיקה';}
    document.querySelectorAll('[data-sync-label],.sync-status').forEach(el=>el.textContent=label);
    const note=document.getElementById('note-save-state');if(note)note.textContent=label;
    document.querySelectorAll('.save-state,.sync-badge').forEach(el=>el.classList.toggle('save-error',storage.status.local==='failed'));
  }
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-watch]');
    const lesson = link && currentLesson();
    const video = lesson?.videos.find((item) => item.id === link.dataset.watch);
    if (!video) return;
    noteWatching(lesson, video);
    if (!getVideoProgress(lesson.number, video.id).ended) setVideoProgress(lesson.number, video.id, { status: 'in_progress' });
  });
  document.addEventListener('submit', (event) => {
    if (!event.target.matches?.('[data-watch-position]')) return;
    event.preventDefault();
    const lesson = currentLesson();
    const video = lesson && selectedVideoForLesson(lesson, parseRoute());
    const seconds = parseClock(event.target.querySelector('input').value);
    if (!video) return;
    if (seconds === null) { toast('יש לכתוב זמן בצורה 12:30 או 1:05:20.', 'warning'); return; }
    savePosition(lesson, video, seconds);
  });
  storage.addEventListener('status',updateSaveStatus);
  storage.addEventListener('change',event=>{
    state=event.detail.state;applyTheme();updateSaveStatus();updateProgressChrome();
    const route=parseRoute();
    if(!document.activeElement?.matches('input,textarea,select') && route.page!=='lesson' && !modalRoot.innerHTML)render({preserveFocus:true});
    else if(route.page==='lesson'){
      const note=document.getElementById('lesson-note'),current=state.notes[currentLesson()?.number]?.text||'';
      if(note&&document.activeElement!==note)note.value=current;
      document.querySelectorAll('[data-note-lesson]').forEach(el=>{if(document.activeElement!==el)el.value=state.notes[el.dataset.noteLesson]?.text||'';});
    }
  });
  let modalReturnFocus=null;
  new MutationObserver(()=>{
    const dialog=modalRoot.querySelector('[role="dialog"]');
    if(dialog){
      if(!app.inert)modalReturnFocus=document.activeElement;
      app.inert=true;
      if(!dialog.contains(document.activeElement))dialog.querySelector('input,textarea,button,a[href]')?.focus();
    }else {app.inert=false;if(modalReturnFocus?.isConnected)modalReturnFocus.focus({preventScroll:true});modalReturnFocus=null;}
  }).observe(modalRoot,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){flushPlayerProgress();storage.sync();}});
  window.addEventListener('pagehide',()=>{flushPlayerProgress();});
  if(!CLAUDE && !window.__ACADEMY_STANDALONE__ && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',document.baseURI)).catch(()=>toast('שמירת מעטפת האתר לעבודה מנותקת לא הושלמה.','warning'));
  offlineBanner.hidden = navigator.onLine;
  applyTheme();
  render();

})().catch(error=>{
  const app=document.getElementById('app');
  app.innerHTML='<main class="page"><h1>האתר לא השלים את הטעינה</h1><p>הנתונים הקיימים לא נמחקו. נסה לרענן בחיבור פעיל, או שמור עותק לפני ניסיון נוסף.</p><button id="emergency-backup" class="button">הורדת נתונים קיימים</button><p id="startup-error"></p></main>';
  document.getElementById('startup-error').textContent=error.message;
  document.getElementById('emergency-backup').onclick=()=>{
    const data={};for(const key of Object.keys(localStorage))if(key.startsWith('sharedPhotoAcademy:v2:'))data[key]=localStorage.getItem(key);
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.download='academy-recovery.json';link.click();
  };
});
