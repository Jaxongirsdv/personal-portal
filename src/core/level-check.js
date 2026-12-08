/**
 * Проверка уровня: отдельный экзамен, а не итог уроков.
 *
 * Правила (см. план проверки уровня):
 *  - задания только из своего банка (data/level-check.js), их нет в уроках;
 *  - без подсказок; запись в аудировании — не больше двух прослушиваний;
 *  - уровень по каждому навыку отдельно, без общего среднего:
 *    уровень подтверждён, только если каждый навык набрал порог;
 *  - пересдача того же уровня — не раньше чем через LEVEL_CHECK_COOLDOWN_DAYS,
 *    и уже на следующем варианте заданий.
 *
 * Это внутренняя оценка портала, а не официальный сертификат.
 */
import {
  LEVEL_CHECK_COOLDOWN_DAYS,
  LEVEL_CHECK_PASS,
  LEVEL_CHECK_SKILLS,
  LEVEL_CHECK_VERSION,
  findLevelCheck,
} from '../data/level-check.js';

const DAY = 86400000;
/** Сколько последних отчётов хранить: история нужна, бесконечный архив — нет. */
export const LEVEL_CHECK_HISTORY = 20;

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function levelCheckHistory(state, code = null) {
  const list = Array.isArray(state?.levelChecks) ? state.levelChecks : [];
  return list.filter((item) => !code || item.level === code).sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Последний отчёт по уровню или null. */
export function lastLevelCheck(state, code) {
  return levelCheckHistory(state, code)[0] || null;
}

/** Можно ли сейчас начать проверку уровня, и если нет — с какого дня. */
export function levelCheckAvailability(state, code, now = new Date()) {
  const last = lastLevelCheck(state, code);
  if (!last) return { canStart: true, nextAt: null };
  const nextAt = new Date(Date.parse(last.at) + LEVEL_CHECK_COOLDOWN_DAYS * DAY);
  return { canStart: now >= nextAt, nextAt: nextAt.toISOString() };
}

/** Следующий вариант по кругу: при пересдаче задания другие. */
export function nextVariant(state, code) {
  const check = findLevelCheck(code);
  if (!check) return null;
  const used = levelCheckHistory(state, code).map((item) => item.variant);
  return check.variants.find((variant) => !used.includes(variant.id))
    || check.variants[used.length % check.variants.length];
}

/**
 * Какой уровень предложить первым. Не угадываем по XP: смотрим, где человек
 * реально в курсе. Сдал B1 — предлагаем B2; работает в программе B2 — тоже B2.
 */
export function recommendedLevel(state) {
  if (lastLevelCheck(state, 'B1')?.passed) return 'B2';
  const b2Started = Object.values(state?.b2Training || {}).some((skill) => Object.keys(skill || {}).length);
  if (b2Started || state?.milestones?.b1?.passed) return 'B2';
  return 'B1';
}

/**
 * Собирает попытку: сначала все тексты чтения, потом все записи аудирования.
 * Варианты ответов перемешаны, порядок текстов — как в банке.
 */
export function buildLevelCheck(code, variant, random = Math.random) {
  const check = findLevelCheck(code);
  if (!check || !variant) throw new Error(`Unknown level check ${code}`);
  const questions = [];
  for (const skill of LEVEL_CHECK_SKILLS) {
    for (const item of variant[skill]) {
      item.questions.forEach((question, index) => {
        questions.push({
          id: `${item.id}:${index}`,
          skill,
          sourceId: item.id,
          prompt: question.q,
          answer: question.answer,
          options: shuffled(question.options, random),
        });
      });
    }
  }
  return { level: code, variant: variant.id, questions };
}

/** Текст или запись, к которой относится вопрос. */
export function levelCheckSource(code, variantId, sourceId) {
  const variant = findLevelCheck(code)?.variants.find((item) => item.id === variantId);
  if (!variant) return null;
  for (const skill of LEVEL_CHECK_SKILLS) {
    const found = variant[skill].find((item) => item.id === sourceId);
    if (found) return { ...found, skill };
  }
  return null;
}

/** Итог по навыкам. answers[i] — выбранный вариант (строка) или null. */
export function scoreLevelCheck(attempt, answers) {
  const skills = {};
  for (const skill of LEVEL_CHECK_SKILLS) {
    const indexes = attempt.questions.map((q, i) => (q.skill === skill ? i : -1)).filter((i) => i >= 0);
    const correct = indexes.filter((i) => answers[i] === attempt.questions[i].answer).length;
    const total = indexes.length;
    const percent = total ? Math.round((correct / total) * 100) : 0;
    skills[skill] = { correct, total, percent, passed: percent >= LEVEL_CHECK_PASS };
  }
  const values = Object.values(skills);
  return {
    skills,
    passed: values.every((item) => item.passed),
    confirmed: values.filter((item) => item.passed).length,
  };
}

/** Отчёт для хранения: дата, версия теста, вариант, баллы по навыкам. */
export function levelCheckRecord(attempt, result, { startedAt, at = new Date().toISOString() } = {}) {
  return {
    id: `${attempt.level}-${at}`,
    level: attempt.level,
    variant: attempt.variant,
    version: LEVEL_CHECK_VERSION,
    startedAt: startedAt || at,
    at,
    passed: result.passed,
    skills: Object.fromEntries(Object.entries(result.skills).map(([skill, item]) => [skill, { correct: item.correct, total: item.total }])),
  };
}

/** Добавляет отчёт в состояние, сохраняя только последние записи. */
export function saveLevelCheck(state, record) {
  const list = [...levelCheckHistory(state).filter((item) => item.id !== record.id), record]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, LEVEL_CHECK_HISTORY);
  state.levelChecks = list;
  return list;
}

/** Процент навыка из сохранённого отчёта. */
export function recordPercent(record, skill) {
  const item = record?.skills?.[skill];
  return item?.total ? Math.round((item.correct / item.total) * 100) : 0;
}
