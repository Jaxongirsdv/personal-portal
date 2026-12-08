import test from 'node:test';
import assert from 'node:assert/strict';

import { CURRICULUM } from '../src/data/curriculum.js';
import {
  isLessonUnlocked,
  isLevelUnlocked,
  isMilestoneUnlocked,
  lessonsForLevel,
  levelStatus,
  nextCurriculumStep,
} from '../src/core/curriculum-progress.js';

function state(overrides = {}) {
  return { lessons: {}, milestones: {}, ...overrides };
}

test('в начале открыт только первый урок A0', () => {
  const first = lessonsForLevel(CURRICULUM[0]);
  assert.equal(isLessonUnlocked(state(), first[0].id), true);
  assert.equal(isLessonUnlocked(state(), first[1].id), false);
  assert.equal(isLevelUnlocked(state(), CURRICULUM[1]), false);
});

test('завершённый урок открывает ровно следующий — после практики', () => {
  // Первый урок (алфавит) без слов: практики не требует
  const all = lessonsForLevel(CURRICULUM[0]);
  const base = { [all[0].id]: { score: 90 } };
  assert.equal(isLessonUnlocked(state({ lessons: base }), all[1].id), true, 'урок без слов открывает следующий сразу');
  const lessons = all.slice(1);
  const done = { ...base, [lessons[0].id]: { score: 90 } };
  const mastered = state({ lessons: done });
  assert.equal(isLessonUnlocked(mastered, lessons[1].id), false, 'без практики урока следующий закрыт');
  assert.equal(nextCurriculumStep(mastered).type, 'practice');
  assert.equal(nextCurriculumStep(mastered).route, `practice:${lessons[0].id}`);
  const lowPractice = state({ lessons: done, lessonPractice: { [lessons[0].id]: { score: 60 } } });
  assert.equal(isLessonUnlocked(lowPractice, lessons[1].id), false, 'практика ниже 70% не засчитана');
  const progress = state({ lessons: done, lessonPractice: { [lessons[0].id]: { score: 80 } } });
  assert.equal(isLessonUnlocked(progress, lessons[1].id), true);
  assert.equal(isLessonUnlocked(progress, lessons[2].id), false);
  assert.equal(nextCurriculumStep(progress).lesson.id, lessons[1].id);
});

test('результат ниже 80% оставляет следующий урок закрытым', () => {
  const lessons = lessonsForLevel(CURRICULUM[0]);
  const progress = state({ lessons: { [lessons[0].id]: { score: 79 } } });
  assert.equal(isLessonUnlocked(progress, lessons[0].id), true, 'слабая попытка остаётся доступной');
  assert.equal(isLessonUnlocked(progress, lessons[1].id), false, 'новый материал пока не открывается');
  assert.equal(nextCurriculumStep(progress).lesson.id, lessons[0].id, 'маршрут возвращает к закреплению');
});

test('milestone открывается после всех уроков уровня', () => {
  const level = CURRICULUM[0];
  const completed = Object.fromEntries(lessonsForLevel(level).map((lesson) => [lesson.id, { score: 80 }]));
  const last = lessonsForLevel(level).at(-1).id;
  assert.equal(isMilestoneUnlocked(state({ lessons: completed }), level.id), false, 'сначала практика последнего урока');
  const progress = state({ lessons: completed, lessonPractice: { [last]: { score: 100 } } });
  assert.equal(isMilestoneUnlocked(progress, level.id), true);
  assert.deepEqual(nextCurriculumStep(progress).type, 'milestone');
});

test('успешный milestone открывает следующий уровень', () => {
  const firstLevel = CURRICULUM[0];
  const secondLevel = CURRICULUM[1];
  const completed = Object.fromEntries(lessonsForLevel(firstLevel).map((lesson) => [lesson.id, { score: 80 }]));
  const progress = state({ lessons: completed, milestones: { [firstLevel.id]: { passed: true, bestScore: 80 } } });
  assert.equal(isLevelUnlocked(progress, secondLevel), true);
  assert.equal(nextCurriculumStep(progress).lesson.id, lessonsForLevel(secondLevel)[0].id);
});

test('старый прогресс на уровне не блокируется новой системой', () => {
  const level = CURRICULUM[2];
  const first = lessonsForLevel(level)[0];
  const progress = state({ lessons: { [first.id]: { score: 75 } } });
  assert.equal(isLevelUnlocked(progress, level), true);
});

test('пройденный ранее milestone не отправляет назад из-за старых слабых оценок', () => {
  const firstLevel = CURRICULUM[0];
  const secondLevel = CURRICULUM[1];
  const oldLesson = lessonsForLevel(firstLevel)[0];
  const progress = state({
    lessons: { [oldLesson.id]: { completedAt: '2026-08-01T00:00:00Z', score: 75 } },
    milestones: { [firstLevel.id]: { passed: true, bestScore: 80 } },
  });

  assert.equal(isLessonUnlocked(progress, lessonsForLevel(firstLevel)[1].id), true);
  assert.equal(nextCurriculumStep(progress).lesson.id, lessonsForLevel(secondLevel)[0].id);
});

test('статус уровня на карте курса: ты здесь, ждёт проверка, сдан, закрыт', () => {
  const [a0, a1] = CURRICULUM;
  assert.equal(levelStatus(state(), a0), 'current');
  assert.equal(levelStatus(state(), a1), 'locked');

  const completed = Object.fromEntries(lessonsForLevel(a0).map((lesson) => [lesson.id, { score: 80 }]));
  assert.equal(levelStatus(state({ lessons: completed }), a0), 'exam');

  const passed = state({ lessons: completed, milestones: { [a0.id]: { passed: true, bestScore: 80 } } });
  assert.equal(levelStatus(passed, a0), 'passed');
  assert.equal(levelStatus(passed, a1), 'current');
});

test('начатый уровень, где сейчас нет следующего шага, — «начат», а не «ты здесь»', () => {
  const a2 = CURRICULUM[2];
  const progress = state({ lessons: { [lessonsForLevel(a2)[0].id]: { score: 90 } } });
  assert.equal(levelStatus(progress, CURRICULUM[0]), 'current');
  assert.equal(levelStatus(progress, a2), 'started');
});

test('курс начинается с открытого A1 и заканчивается экзаменом B2', () => {
  const fresh = { lessons: {}, milestones: {} };
  assert.equal(CURRICULUM[0].code, 'A1');
  assert.equal(CURRICULUM.at(-1).code, 'B2');
  assert.equal(isLevelUnlocked(fresh, CURRICULUM[0]), true);
  assert.equal(nextCurriculumStep(fresh).level.code, 'A1');

  const milestones = Object.fromEntries(CURRICULUM.map((level) => [level.id, { passed: true, bestScore: 90 }]));
  const step = nextCurriculumStep({ lessons: {}, milestones });
  assert.equal(step.type, 'exam');
  assert.equal(step.route, 'exam');
});

test('уроки A0 стоят в начале A1, уроки C1 — в конце B2', async () => {
  const { ALL_LEVELS } = await import('../src/data/curriculum.js');
  const ids = (code, list) => lessonsForLevel(list.find((l) => l.code === code)).map((l) => l.id);
  const a1 = ids('A1', CURRICULUM);
  const b2 = ids('B2', CURRICULUM);
  assert.deepEqual(a1.slice(0, ids('A0', ALL_LEVELS).length), ids('A0', ALL_LEVELS));
  assert.deepEqual(b2.slice(-ids('C1', ALL_LEVELS).length), ids('C1', ALL_LEVELS));
  assert.equal(a1.length, 20);
  assert.equal(b2.length, 20);
});
