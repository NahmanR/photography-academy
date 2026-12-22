#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'web/assets/course-data.js');
const context = { window: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync(dataPath, 'utf8'), context, { filename: dataPath });
const data = context.window.COURSE_DATA;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(data.schemaVersion === 1, 'Unexpected course schema version');
assert(data.modules.length === 12, 'Expected 12 modules');
assert(data.lessons.length === 87, 'Expected 87 lessons');
assert(data.videos.length === 129, 'Expected 129 unique videos');
assert(data.schedule.length === 26, 'Expected 26 weeks');
assert(data.lessons.filter((lesson) => lesson.type === 'ליבה').length === 82, 'Expected 82 core lessons');
assert(data.lessons.filter((lesson) => lesson.type === 'העשרה').length === 5, 'Expected 5 enrichment lessons');

const lessonNumbers = data.lessons.map((lesson) => lesson.number);
assert(JSON.stringify(lessonNumbers) === JSON.stringify(Array.from({ length: 87 }, (_, index) => index + 1)), 'Lesson order is not 1–87');
assert(new Set(data.modules.map((module) => module.id)).size === 12, 'Duplicate module IDs');
assert(new Set(data.lessons.map((lesson) => lesson.id)).size === 87, 'Duplicate lesson IDs');

const videoIds = data.videos.map((video) => video.id);
assert(videoIds.every(Boolean), 'A video is missing a YouTube ID');
assert(new Set(videoIds).size === 129, 'Duplicate YouTube IDs in video library');
assert(data.videos.every((video) => /^https:\/\/www\.youtube\.com\/watch\?v=/.test(video.url)), 'A video URL is not a direct YouTube watch URL');

for (const module of data.modules) {
  assert(module.lessonCount === module.lessonIds.length, `Module ${module.id} lesson count mismatch`);
  assert(module.lessonIds.every((number) => lessonNumbers.includes(number)), `Module ${module.id} references a missing lesson`);
}

for (const lesson of data.lessons) {
  assert(lesson.title && lesson.topic && lesson.level && lesson.duration, `Lesson ${lesson.number} lacks required metadata`);
  assert(lesson.learning.principle && lesson.learning.professionalUse && lesson.learning.analysis, `Lesson ${lesson.number} lacks a learning layer`);
  assert(lesson.importance && lesson.summary.length >= 3, `Lesson ${lesson.number} lacks professional context or summary`);
  assert(lesson.videos.length >= 1, `Lesson ${lesson.number} has no videos`);
  assert(lesson.videos.every((video) => video.id && video.title && video.channel && video.url), `Lesson ${lesson.number} has incomplete video metadata`);
}

const scheduleLessons = data.schedule.flatMap((week) => week.lessonIds).sort((a, b) => a - b);
assert(JSON.stringify(scheduleLessons) === JSON.stringify(lessonNumbers), 'The 26-week schedule does not cover every lesson exactly once');
assert(data.lessons.reduce((sum, lesson) => sum + lesson.durationSeconds, 0) === 110680, 'Lesson durations do not total 30:44:40');
assert(data.modules.reduce((sum, module) => sum + module.durationSeconds, 0) === 110680, 'Module durations do not total 30:44:40');
assert(data.schedule.reduce((sum, week) => sum + week.durationSeconds, 0) === 110680, 'Week durations do not total 30:44:40');

for (const relative of ['dist/claude/index.html', 'web/assets/styles.css', 'web/assets/app.js']) {
  const full = path.join(root, relative);
  assert(fs.existsSync(full) && fs.statSync(full).size > 0, `Missing ${relative}`);
}

const html = fs.readFileSync(path.join(root, 'dist/claude/index.html'), 'utf8');
assert(html.includes('dir="rtl"'), 'HTML is missing RTL direction');
assert(html.includes('COURSE_DATA') && html.includes('__academyModules'), 'HTML is missing application code');

console.log(JSON.stringify({
  ok: true,
  modules: data.modules.length,
  lessons: data.lessons.length,
  core: data.lessons.filter((lesson) => lesson.type === 'ליבה').length,
  enrichment: data.lessons.filter((lesson) => lesson.type === 'העשרה').length,
  videos: data.videos.length,
  weeks: data.schedule.length,
  durationSeconds: data.lessons.reduce((sum, lesson) => sum + lesson.durationSeconds, 0),
}, null, 2));
