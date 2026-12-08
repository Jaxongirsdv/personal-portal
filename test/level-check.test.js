/**
 * Проверка уровня: банк заданий, оценка по навыкам, пересдача, хранение.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { LEVEL_CHECKS, LEVEL_CHECK_SKILLS, LEVEL_CHECK_COOLDOWN_DAYS } from '../src/data/level-check.js';
import { CURRICULUM } from '../src/data/curriculum.js';
import { TEXTS } from '../src/data/reading.js';
import {
  buildLevelCheck,
  levelCheckAvailability,
  levelCheckRecord,
  nextVariant,
  recommendedLevel,
  saveLevelCheck,
  scoreLevelCheck,
} from '../src/core/level-check.js';
import { mergeState } from '../src/core/merge.js';

const seq = () => {
  let n = 0;
  return () => ((n += 0.37) % 1);
};

test('банк: у каждого вопроса ответ есть среди вариантов, и варианты не повторяются', () => {
  for (const check of LEVEL_CHECKS) {
    for (const variant of check.variants) {
      for (const skill of LEVEL_CHECK_SKILLS) {
        assert.ok(variant[skill].length >= 2, `${variant.id} ${skill}: минимум два текста`);
        for (const item of variant[skill]) {
          assert.ok(item.descriptor, `${item.id}: нужен дескриптор CEFR`);
          assert.ok(skill === 'Reading' ? item.text : item.script, `${item.id}: нет материала`);
          for (const q of item.questions) {
            assert.ok(q.options.includes(q.answer), `${item.id}: «${q.q}»`);
            assert.equal(new Set(q.options).size, q.options.length, `${item.id}: повтор варианта`);
          }
        }
      }
    }
  }
});

test('банк: тексты проверки не встречаются в уроках и в разделе чтения', () => {
  const courseText = JSON.stringify(CURRICULUM) + JSON.stringify(TEXTS);
  for (const check of LEVEL_CHECKS) {
    for (const variant of check.variants) {
      for (const skill of LEVEL_CHECK_SKILLS) {
        for (const item of variant[skill]) {
          const sample = (item.text || item.script).slice(0, 60);
          assert.ok(!courseText.includes(sample), `${item.id} совпадает с материалом курса`);
        }
      }
    }
  }
});

test('попытка: сначала чтение, потом аудирование, варианты перемешаны без потерь', () => {
  const variant = LEVEL_CHECKS[0].variants[0];
  const attempt = buildLevelCheck('B1', variant, seq());
  const skills = attempt.questions.map((q) => q.skill);
  assert.equal(skills.lastIndexOf('Reading') < skills.indexOf('Listening'), true);
  for (const q of attempt.questions) assert.ok(q.options.includes(q.answer));
});

test('оценка: уровень подтверждён, только если каждый навык набрал порог', () => {
  const attempt = buildLevelCheck('B2', LEVEL_CHECKS[1].variants[0], seq());
  const allRight = attempt.questions.map((q) => q.answer);
  assert.equal(scoreLevelCheck(attempt, allRight).passed, true);

  // Чтение идеально, аудирование — всё мимо: среднее 50%, но главное — навык не подтверждён
  const mixed = attempt.questions.map((q) => (q.skill === 'Reading' ? q.answer : q.options.find((o) => o !== q.answer)));
  const result = scoreLevelCheck(attempt, mixed);
  assert.equal(result.skills.Reading.passed, true);
  assert.equal(result.skills.Listening.passed, false);
  assert.equal(result.passed, false);
  assert.equal(result.confirmed, 1);
});

test('пересдача: не раньше срока и на следующем варианте', () => {
  const state = { levelChecks: [] };
  const attempt = buildLevelCheck('B1', nextVariant(state, 'B1'), seq());
  const record = levelCheckRecord(attempt, scoreLevelCheck(attempt, []), { at: '2026-12-01T10:00:00.000Z' });
  saveLevelCheck(state, record);

  assert.equal(levelCheckAvailability(state, 'B1', new Date('2026-12-05')).canStart, false);
  const after = new Date(Date.parse(record.at) + LEVEL_CHECK_COOLDOWN_DAYS * 86400000);
  assert.equal(levelCheckAvailability(state, 'B1', after).canStart, true);
  assert.equal(levelCheckAvailability(state, 'B2', new Date('2026-12-05')).canStart, true, 'другой уровень не заблокирован');
});

test('рекомендуемый уровень: B1 по умолчанию, B2 после сданного B1', () => {
  assert.equal(recommendedLevel({}), 'B1');
  assert.equal(recommendedLevel({ levelChecks: [{ id: 'x', level: 'B1', at: '2026-12-01', passed: true, skills: {} }] }), 'B2');
});

test('отчёты проверки уровня объединяются между устройствами без дублей', () => {
  const a = { id: 'B1-1', level: 'B1', at: '2026-12-01T10:00:00Z', passed: false, skills: {} };
  const b = { id: 'B2-1', level: 'B2', at: '2026-12-03T10:00:00Z', passed: true, skills: {} };
  const base = { lessons: {}, cards: {}, history: {}, settings: {} };
  const merged = mergeState({ ...base, levelChecks: [a] }, { ...base, levelChecks: [a, b] });
  assert.deepEqual(merged.levelChecks.map((item) => item.id), ['B2-1', 'B1-1']);
});
