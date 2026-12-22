// Consolidation is a read model, not a destructive migration of personal records.
export const PS_VIDEO_VERSION='photoshop-video-2';
export function mergedLessonStatus(lesson,state) {
  const current=state.progress?.lessons?.[lesson.number];
  if(!lesson.legacyNumbers?.length||current?.catalogVersion===PS_VIDEO_VERSION)return current?.status||'not_started';
  const statuses=lesson.legacyNumbers.map(n=>state.progress?.lessons?.[n]?.status||'not_started');
  if(statuses.every(s=>s==='completed'))return 'completed';
  return statuses.some(s=>s!=='not_started')?'in_progress':'not_started';
}
export function canonicalLessonNumber(number,aliases={}) {
  return Number(aliases[number]||number);
}
export function legacyHasData(legacy,state) {
  return !!(state.notes?.[legacy.number]?.text||state.reviews?.[legacy.number]||state.progress?.lessons?.[legacy.number]||
    state.workbench?.['ps-quiz-'+legacy.number]||state.workbench?.['ps-image-'+legacy.number+'-before']||state.workbench?.['ps-image-'+legacy.number+'-after']||
    (legacy.exercises||[]).some(e=>state.exercises?.[e.id]));
}
