import { CURRICULUM, allLessons, findLesson } from '../data/curriculum.js';
import { isLessonMastered, lessonScore, lessonStage } from './lesson-progress.js';
import { isPracticeDone } from './lesson-practice.js';

/** Урок закрыт полностью: освоен и практика по нему сдана. */
export function isLessonClosed(state, lessonId) {
  return isLessonMastered(state.lessons?.[lessonId]) && isPracticeDone(state, lessonId);
}

export const MILESTONE_PASS_PERCENT = 80;

export function lessonsForLevel(level) {
  return level.units.flatMap((unit) => unit.lessons);
}

export function levelProgress(state, level) {
  const lessons = lessonsForLevel(level);
  const attempted = lessons.filter((lesson) => state.lessons?.[lesson.id]);
  const completed = attempted.filter((lesson) => ['completed', 'mastered'].includes(lessonStage(state.lessons[lesson.id])));
  const mastered = attempted.filter((lesson) => isLessonMastered(state.lessons[lesson.id]));
  const scores = attempted.map((lesson) => lessonScore(state.lessons[lesson.id]));
  return {
    attempted: attempted.length,
    completed: completed.length,
    mastered: mastered.length,
    // Старое имя оставлено для экранов и внешнего прогресса: done теперь означает освоено.
    done: mastered.length,
    total: lessons.length,
    average: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0,
    complete: lessons.length > 0 && mastered.length === lessons.length,
  };
}

export function isLevelUnlocked(state, levelOrCode) {
  const index = typeof levelOrCode === 'string'
    ? CURRICULUM.findIndex((level) => level.code === levelOrCode || level.id === levelOrCode)
    : CURRICULUM.indexOf(levelOrCode);
  if (index <= 0) return index === 0;
  const level = CURRICULUM[index];
  const alreadyStarted = lessonsForLevel(level).some((lesson) => state.lessons?.[lesson.id]);
  return alreadyStarted || !!state.milestones?.[CURRICULUM[index - 1].id]?.passed;
}

export function isLessonUnlocked(state, lessonId) {
  if (state.lessons?.[lessonId]) return true;
  const lesson = findLesson(lessonId);
  if (!lesson) return false;
  const level = CURRICULUM.find((item) => item.id === lesson.levelId);
  if (!level || !isLevelUnlocked(state, level)) return false;
  if (state.milestones?.[level.id]?.passed) return true;
  const lessons = lessonsForLevel(level);
  const index = lessons.findIndex((item) => item.id === lessonId);
  return index === 0 || isLessonClosed(state, lessons[index - 1].id);
}

export function isMilestoneUnlocked(state, levelId) {
  const level = CURRICULUM.find((item) => item.id === levelId);
  return !!level
    && isLevelUnlocked(state, level)
    && (!!state.milestones?.[levelId]?.passed
      || (levelProgress(state, level).complete && isPracticeDone(state, lessonsForLevel(level).at(-1).id)));
}

export function nextCurriculumStep(state) {
  for (const level of CURRICULUM) {
    if (!isLevelUnlocked(state, level)) continue;
    if (state.milestones?.[level.id]?.passed) continue;
    const lessons = lessonsForLevel(level);
    const index = lessons.findIndex((item) => !isLessonMastered(state.lessons?.[item.id]));
    // Перед новым уроком — практика по предыдущему, если она не сдана
    const before = index === -1 ? lessons.at(-1) : lessons[index - 1];
    const lesson = index === -1 ? null : lessons[index];
    if (before && isLessonMastered(state.lessons?.[before.id]) && !isPracticeDone(state, before.id)
      && !(lesson && state.lessons?.[lesson.id])) {
      return { type: 'practice', level, lesson: findLesson(before.id), route: `practice:${before.id}` };
    }
    if (lesson) return { type: 'lesson', level, lesson: findLesson(lesson.id), route: `lesson:${lesson.id}` };
    if (!state.milestones?.[level.id]?.passed) {
      return { type: 'milestone', level, route: `milestone:${level.id}` };
    }
  }
  // Все проверки сданы — финальный блок курса: экзамен B2
  const last = CURRICULUM[CURRICULUM.length - 1];
  if (last && state.milestones?.[last.id]?.passed) return { type: 'exam', level: last, route: 'exam' };
  return null;
}

/**
 * Статус уровня для карты курса — одним словом, без противоречий:
 * passed — проверка уровня сдана; exam — уроки освоены, ждёт проверка;
 * current — сюда ведёт следующий шаг; started — уроки начаты, но шаг
 * сейчас в другом уровне; open — открыт, не начат; locked — закрыт.
 */
export function levelStatus(state, level) {
  if (state.milestones?.[level.id]?.passed) return 'passed';
  if (!isLevelUnlocked(state, level)) return 'locked';
  if (levelProgress(state, level).complete) return 'exam';
  if (nextCurriculumStep(state)?.level.id === level.id) return 'current';
  return lessonsForLevel(level).some((lesson) => state.lessons?.[lesson.id]) ? 'started' : 'open';
}

export const LEVEL_STATUS_LABEL = {
  passed: 'Проверка сдана',
  exam: 'Ждёт проверка',
  current: 'Ты здесь',
  started: 'Начат',
  open: 'Открыт',
  locked: 'Закрыт',
};

export function nextLevel(levelId) {
  const index = CURRICULUM.findIndex((level) => level.id === levelId);
  return index >= 0 ? CURRICULUM[index + 1] || null : null;
}
