/**
 * Один прогресс: занятия с учителями засчитываются в курс, XP и серию.
 *
 * Учителя работают только на компьютере, а прогресс — общий. Поэтому
 * пройденное занятие записывается в прогресс портала (state.teacherLessons)
 * вместе с уроками курса, к которым оно относится: синхронизация переносит
 * запись на телефон, и урок курса там тоже показывает, что занятие пройдено.
 */

import { loadState, toISODate, today, touchStudyDay, update } from './storage.js';

/** Очки: ответ учителя на настоящую попытку и завершённое занятие. */
export const TEACHER_XP = { turn: 5, lesson: 20 };
export const TEACHER_LIMITS = { title: 120, course: 8 };

/** Номер занятия Учительской: 1–99. */
export const TEACHER_LESSON_KEY = /^[1-9]\d?$/;
const COURSE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

function validMoment(value) {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

function cleanCourse(course) {
  return Array.isArray(course)
    ? [...new Set(course.filter((id) => typeof id === 'string' && COURSE_ID.test(id)))].slice(0, TEACHER_LIMITS.course)
    : [];
}

/** Запись о занятии в том виде, в каком она хранится и синхронизируется. */
export function teacherLessonRecord({ title = '', course = [], at }) {
  return {
    at,
    title: typeof title === 'string' ? title.trim().slice(0, TEACHER_LIMITS.title) : '',
    course: cleanCourse(course),
  };
}

/** Годится ли запись из прогресса или копии: дата и, если есть, название и уроки курса. */
export function isTeacherLessonRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !validMoment(record.at)) return false;
  if ('title' in record && (typeof record.title !== 'string' || record.title.length > TEACHER_LIMITS.title)) return false;
  if ('course' in record && (!Array.isArray(record.course) || record.course.length > TEACHER_LIMITS.course
    || record.course.some((id) => typeof id !== 'string' || !COURSE_ID.test(id)))) return false;
  return true;
}

/** Ответ учителя на настоящую попытку ученика: немного XP и день занятий. */
export function creditTeacherTurn() {
  update((s) => {
    s.xp += TEACHER_XP.turn;
    const t = today();
    s.history[t] = (s.history[t] || 0) + 1;
  });
  touchStudyDay();
}

/**
 * Занятие завершено: запись в прогрессе, XP и день занятий в дату завершения.
 * Повторная запись того же занятия ничего не добавляет. Возвращает, добавлено ли.
 */
export function recordTeacherLesson({ lesson, title, course, at = new Date().toISOString() }) {
  const key = String(lesson);
  if (!TEACHER_LESSON_KEY.test(key) || !validMoment(at)) return false;
  if (loadState().teacherLessons?.[key]) return false;
  const day = toISODate(new Date(at));
  update((s) => {
    s.teacherLessons = s.teacherLessons || {};
    s.teacherLessons[key] = teacherLessonRecord({ title, course, at });
    s.xp += TEACHER_XP.lesson;
    s.history[day] = (s.history[day] || 0) + 1;
  });
  if (day === today()) touchStudyDay();
  return true;
}

/**
 * Занятия, завершённые в Учительской раньше: { номер: время в мс }. Добавляются
 * только недостающие, поэтому вызов при каждом открытии ничего не удваивает.
 */
export function importTeacherLessons(completedAt, describe) {
  let added = 0;
  for (const [lesson, ms] of Object.entries(completedAt || {})) {
    const time = Number(ms);
    if (!Number.isFinite(time) || time <= 0) continue;
    const info = describe(Number(lesson)) || {};
    if (recordTeacherLesson({ lesson, title: info.title, course: info.course, at: new Date(time).toISOString() })) added++;
  }
  return added;
}

/** Пройденные занятия, новые сначала: [{ lesson, at, title, course }]. */
export function listTeacherLessons(state = loadState()) {
  return Object.entries(state.teacherLessons || {})
    .filter(([key, record]) => TEACHER_LESSON_KEY.test(key) && isTeacherLessonRecord(record))
    .map(([key, record]) => ({ lesson: Number(key), ...record }))
    .sort((a, b) => b.at.localeCompare(a.at) || a.lesson - b.lesson);
}

/** Пройденное занятие с учителем к уроку курса или null. */
export function teacherLessonFor(courseLessonId, state = loadState()) {
  return listTeacherLessons(state).find((record) => record.course?.includes(courseLessonId)) || null;
}
