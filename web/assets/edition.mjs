// The build replaces __EDITION__ with 'claude' (private, synced) or 'share' (clean copy, this browser only).
const built='__EDITION__';
export const EDITION=built==='share'?'share':'claude';
export const PUBLIC_EDITION=EDITION==='share';
const prefix=PUBLIC_EDITION?'sharedPhotoAcademy:v2:':'photoAcademyClaude:v1:';
const database=PUBLIC_EDITION?'shared-photography-academy-v2':'photography-academy-claude-v1';
export const STORAGE=Object.freeze({
  prefix,state:prefix+'state',snapshots:prefix+'snapshots',preUpgrade:prefix+'before-upgrade',
  theme:prefix+'theme',device:prefix+'device',database,channel:database
});
