// The build replaces __EDITION__: 'claude' (private Claude page, synced), 'github' (GitHub Pages, embedded player,
// synced through a private repository) or 'share' (clean copy, this browser only).
const built='__EDITION__';
export const EDITION=['share','github'].includes(built)?built:'claude';
export const PUBLIC_EDITION=EDITION==='share';
// Keys must never change: they hold what people already saved.
const prefix={share:'sharedPhotoAcademy:v2:',claude:'photoAcademyClaude:v1:',github:'photoAcademyGithub:v1:'}[EDITION];
const database={share:'shared-photography-academy-v2',claude:'photography-academy-claude-v1',github:'photography-academy-github-v1'}[EDITION];
export const STORAGE=Object.freeze({
  prefix,state:prefix+'state',snapshots:prefix+'snapshots',preUpgrade:prefix+'before-upgrade',
  theme:prefix+'theme',device:prefix+'device',github:prefix+'github-access',database,channel:database
});
