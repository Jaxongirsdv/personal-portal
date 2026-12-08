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

test('завершённый урок открывает ровно следующий', () => {
  const lessons = lessonsForLevel(CURRICULUM[0]);
  const progress = state({ lessons: { [lessons[0].id]: { score: 90 } } });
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
  const progress = state({ lessons: completed });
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
