/**
 * Слияние прогресса с двух устройств.
 *
 * Занимаясь и на ноутбуке, и на телефоне, получаешь две разошедшиеся
 * истории. Простая перезапись «кто синхронизировался последним» стёрла бы
 * часть занятий, поэтому состояния сливаются по полям.
 *
 * Общий принцип: НИКОГДА не завышать прогресс. Там, где честное значение
 * восстановить нельзя (счётчики попыток), берём максимум, а не сумму —
 * сумма удвоила бы общую часть истории. Лучше слегка недосчитать, чем
 * нарисовать занятия, которых не было.
 */

import { isWordCard, mergeReviewLogs } from './srs.js';
import { LESSON_COMPLETE_PERCENT, LESSON_MASTERY_PERCENT, lessonScore } from './lesson-progress.js';
import { TEACHER_LESSON_KEY, isTeacherLessonRecord } from './teacher-progress.js';

/** Слово выучено при интервале 21 день — та же граница, что в srs.js. */
const MASTERED_DAYS = 21;
const LEVEL_ORDER = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
const PHRASE_KEY = /^[0-9a-z]{1,16}$/;

/**
 * Какая из двух карточек «дальше» в изучении.
 * Прогресс по слову почти монотонен, поэтому берём более продвинутую.
 */
function furtherCard(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.reps !== b.reps) return a.reps > b.reps ? a : b;
  if (a.interval !== b.interval) return a.interval > b.interval ? a : b;
  // При равном прогрессе оставляем ту, что назначена на более поздний срок:
  // она отражает более свежее повторение
  return a.due >= b.due ? a : b;
}

function mergeCards(local = {}, remote = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const sources = [local[id], remote[id]].filter(Boolean);
    const card = furtherCard(local[id], remote[id]);
    const hasReviewField = sources.some(
      (source) => Object.hasOwn(source, 'lastReviewAt'),
    );
    const latestReview = sources
      .filter((source) => source.lastReviewAt)
      .sort((a, b) => a.lastReviewAt.localeCompare(b.lastReviewAt))
      .at(-1);

    if (latestReview) {
      // Ошибка активна только до следующей попытки. В отличие от прогресса,
      // здесь побеждает самая свежая попытка, даже если она была успешной.
      out[id] = {
        ...card,
        lastLapseAt: latestReview.lastLapseAt || null,
        lastReviewAt: latestReview.lastReviewAt,
      };
      continue;
    }

    if (hasReviewField) {
      out[id] = { ...card, lastLapseAt: null, lastReviewAt: null };
      continue;
    }

    const hasLapseField = sources.some(
      (source) => source && Object.hasOwn(source, 'lastLapseAt'),
    );
    const lastLapseAt = sources
      .map((source) => source.lastLapseAt)
      .filter(Boolean)
      .sort()
      .at(-1) || null;
    out[id] = card && hasLapseField ? { ...card, lastLapseAt } : card;
  }
  return out;
}

/**
 * Мои фразы: объединение по ключу. Фраза с одним ключом — одна и та же
 * фраза, а её прогресс живёт в карточках; при расхождении остаётся
 * сохранённая раньше, с первым источником.
 */
function mergePhrases(local = {}, remote = {}) {
  const out = {};
  for (const [key, phrase] of [...Object.entries(remote), ...Object.entries(local)]) {
    // Ключ фразы — хеш из букв и цифр (core/phrases.js); другое пришло не от сайта
    if (!PHRASE_KEY.test(key) || !phrase || typeof phrase !== 'object') continue;
    const kept = out[key];
    const earlier = phrase.addedAt && (!kept?.addedAt || phrase.addedAt <= kept.addedAt);
    if (!kept || earlier) out[key] = phrase;
  }
  return out;
}

/**
 * Занятия с учителями: пройденное занятие не может стать непройденным.
 * Если оно записано на обоих устройствах, остаётся более раннее завершение.
 */
function mergeTeacherLessons(local = {}, remote = {}) {
  const out = {};
  for (const [key, record] of [...Object.entries(remote), ...Object.entries(local)]) {
    if (!TEACHER_LESSON_KEY.test(key) || !isTeacherLessonRecord(record)) continue;
    const kept = out[key];
    if (!kept || record.at <= kept.at) out[key] = record;
  }
  return out;
}

function earliest(...values) {
  return values.filter(Boolean).sort()[0] || null;
}

function latestLessonSource(a, b) {
  const aAt = a.lastAttemptAt || a.attemptedAt || a.completedAt || '';
  const bAt = b.lastAttemptAt || b.attemptedAt || b.completedAt || '';
  return bAt > aAt ? b : a;
}

/** Сохраняем лучший результат, первую попытку и самую свежую попытку. */
function mergeLessons(local = {}, remote = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const a = local[id];
    const b = remote[id];
    if (!a || !b) {
      out[id] = a || b;
      continue;
    }
    const score = Math.max(lessonScore(a), lessonScore(b));
    const newest = latestLessonSource(a, b);
    const attemptedAt = earliest(a.attemptedAt || a.completedAt, b.attemptedAt || b.completedAt);
    const completedAt = score >= LESSON_COMPLETE_PERCENT
      ? earliest(
        lessonScore(a) >= LESSON_COMPLETE_PERCENT ? a.completedAt || a.attemptedAt : null,
        lessonScore(b) >= LESSON_COMPLETE_PERCENT ? b.completedAt || b.attemptedAt : null,
      )
      : null;
    const masteredAt = score >= LESSON_MASTERY_PERCENT
      ? earliest(
        lessonScore(a) >= LESSON_MASTERY_PERCENT ? a.masteredAt || a.completedAt || a.attemptedAt : null,
        lessonScore(b) >= LESSON_MASTERY_PERCENT ? b.masteredAt || b.completedAt || b.attemptedAt : null,
      )
      : null;
    const hasMasteryFields = [a, b].some((entry) => entry.attemptedAt || entry.masteredAt || entry.lastAttemptAt);
    out[id] = hasMasteryFields
      ? {
        attemptedAt,
        completedAt,
        masteredAt,
        lastAttemptAt: [a.lastAttemptAt, b.lastAttemptAt].filter(Boolean).sort().at(-1) || attemptedAt,
        attempts: Math.max(a.attempts || 1, b.attempts || 1),
        score,
        lastScore: newest.lastScore ?? lessonScore(newest),
      }
      : { completedAt: earliest(a.completedAt, b.completedAt), score };
  }
  return out;
}

/** Отчёты проверки уровня: объединяем по id, оставляем последние 20 — как при сохранении. */
function mergeLevelChecks(local = [], remote = []) {
  const byId = new Map();
  for (const record of [...(Array.isArray(local) ? local : []), ...(Array.isArray(remote) ? remote : [])]) {
    if (record?.id && !byId.has(record.id)) byId.set(record.id, record);
  }
  return [...byId.values()].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
}

function mergeMilestones(local = {}, remote = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const a = local[id];
    const b = remote[id];
    if (!a || !b) {
      out[id] = a || b;
      continue;
    }
    const completed = [a.completedAt, b.completedAt].filter(Boolean).sort()[0] || null;
    const latestA = a.lastAttemptAt || a.completedAt || '';
    const latestB = b.lastAttemptAt || b.completedAt || '';
    const newest = latestB > latestA ? b : a;
    const sectionNames = new Set([
      ...Object.keys(a.bestSections || {}),
      ...Object.keys(b.bestSections || {}),
    ]);
    const bestSections = Object.fromEntries([...sectionNames].map((name) => [
      name,
      Math.max(a.bestSections?.[name] || 0, b.bestSections?.[name] || 0),
    ]));
    out[id] = {
      attempts: Math.max(a.attempts || 0, b.attempts || 0),
      bestScore: Math.max(a.bestScore || 0, b.bestScore || 0),
      ...(a.lastScore !== undefined || b.lastScore !== undefined
        ? {
          lastScore: newest.lastScore ?? newest.bestScore ?? 0,
          sections: { ...(newest.sections || {}) },
          bestSections,
          lastAttemptAt: [a.lastAttemptAt, b.lastAttemptAt].filter(Boolean).sort().at(-1) || null,
          formatVersion: Math.max(a.formatVersion || 1, b.formatVersion || 1),
          questionCount: newest.questionCount || 0,
        }
        : {}),
      passed: !!(a.passed || b.passed),
      completedAt: completed,
    };
  }
  return out;
}

/** История по дням: за один день на одном устройстве — максимум, а не сумма. */
function mergeHistory(local = {}, remote = {}) {
  const out = {};
  for (const day of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    out[day] = Math.max(local[day] || 0, remote[day] || 0);
  }
  return out;
}

function mergeCounters(local = {}, remote = {}, fields) {
  const out = {};
  for (const f of fields) out[f] = Math.max(local[f] || 0, remote[f] || 0);
  return out;
}

function mergePronunciation(local = {}, remote = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    out[id] = mergeCounters(local[id], remote[id], ['attempts', 'exact', 'close']);
  }
  return out;
}

function mergeResults(local = {}, remote = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const a = local[id];
    const b = remote[id];
    if (!a || !b) {
      out[id] = a || b;
      continue;
    }
    out[id] = {
      score: Math.max(a.score || 0, b.score || 0),
      at: [a.at, b.at].filter(Boolean).sort().at(-1) || null,
    };
  }
  return out;
}

function mergeB2Training(local = {}, remote = {}) {
  const out = { Reading: {}, Listening: {}, Writing: {}, Speaking: {} };
  for (const skill of Object.keys(out)) {
    const aSkill = local[skill] || {};
    const bSkill = remote[skill] || {};
    for (const id of new Set([...Object.keys(aSkill), ...Object.keys(bSkill)])) {
      const a = aSkill[id];
      const b = bSkill[id];
      if (!a || !b) {
        out[skill][id] = a || b;
        continue;
      }
      const newest = (b.at || '') > (a.at || '') ? b : a;
      out[skill][id] = {
        score: Math.max(a.score || 0, b.score || 0),
        lastScore: newest.lastScore ?? newest.score ?? 0,
        at: newest.at || null,
      };
    }
  }
  return out;
}

function mergeDialogue(local = {}, remote = {}) {
  return {
    turns: Math.max(local.turns || 0, remote.turns || 0),
    offlineCompleted: Math.max(local.offlineCompleted || 0, remote.offlineCompleted || 0),
    completedScenarios: [...new Set([
      ...(local.completedScenarios || []),
      ...(remote.completedScenarios || []),
    ])],
  };
}

function mergeB2Mock(local = {}, remote = {}) {
  const historyById = new Map();
  for (const item of [...(local.history || []), ...(remote.history || [])]) {
    const previous = historyById.get(item.id);
    if (!previous || (item.at || '') >= (previous.at || '')) historyById.set(item.id, item);
  }
  const history = [...historyById.values()].sort((a, b) => (a.at || '').localeCompare(b.at || '')).slice(-12);
  const localStarted = local.currentStartedAt || '';
  const remoteStarted = remote.currentStartedAt || '';
  if (localStarted !== remoteStarted && (localStarted || remoteStarted)) {
    const current = remoteStarted > localStarted ? remote : local;
    return {
      completed: { ...(current.completed || {}) },
      scores: { ...(current.scores || {}) },
      history,
      currentStartedAt: current.currentStartedAt || null,
      currentSavedAt: current.currentSavedAt || null,
    };
  }
  const completed = {};
  const scores = {};
  for (const part of new Set([
    ...Object.keys(local.completed || {}),
    ...Object.keys(remote.completed || {}),
  ])) completed[part] = !!(local.completed?.[part] || remote.completed?.[part]);
  for (const part of new Set([
    ...Object.keys(local.scores || {}),
    ...Object.keys(remote.scores || {}),
  ])) scores[part] = Math.max(local.scores?.[part] || 0, remote.scores?.[part] || 0);
  return {
    completed,
    scores,
    history,
    currentStartedAt: localStarted || remoteStarted || null,
    currentSavedAt: [local.currentSavedAt, remote.currentSavedAt].filter(Boolean).sort().at(-1) || null,
  };
}

function shiftDate(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Пересчитывает стрик по объединённой истории.
 *
 * Складывать стрики двух устройств бессмысленно: занятие в один
 * и тот же день на ноутбуке и на телефоне — это один день, а не два.
 * История после слияния знает все дни занятий, так что стрик
 * восстанавливается из неё точно.
 */
export function recomputeStreak(history, today) {
  const days = Object.keys(history).filter((d) => history[d] > 0);
  if (!days.length) return { streak: 0, lastStudyDate: null };

  const last = days.sort().at(-1);
  // Стрик жив, только если последнее занятие было сегодня или вчера
  if (last !== today && last !== shiftDate(today, -1)) {
    return { streak: 0, lastStudyDate: last };
  }

  let streak = 0;
  let cursor = last;
  while (history[cursor] > 0) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return { streak, lastStudyDate: last };
}

/**
 * Сливает два состояния сайта.
 *
 * `local` имеет приоритет в настройках: скорость речи, цель на день
 * и ключ API — свойства конкретного устройства, а не общего прогресса.
 */
export function mergeState(local, remote, today) {
  if (!remote) return local;

  const history = mergeHistory(local.history, remote.history);
  const { streak, lastStudyDate } = recomputeStreak(history, today);

  return {
    ...local,
    onboardingDone: !!(local.onboardingDone || remote.onboardingDone),
    createdAt:
      local.createdAt && remote.createdAt
        ? local.createdAt <= remote.createdAt
          ? local.createdAt
          : remote.createdAt
        : local.createdAt || remote.createdAt,
    // XP берём максимумом: сложение удвоило бы очки за общую часть истории
    xp: Math.max(local.xp || 0, remote.xp || 0),
    level: LEVEL_ORDER[Math.max(LEVEL_ORDER.indexOf(local.level), LEVEL_ORDER.indexOf(remote.level), 0)],
    streak,
    lastStudyDate,
    history,
    lessons: mergeLessons(local.lessons, remote.lessons),
    milestones: mergeMilestones(local.milestones, remote.milestones),
    cards: mergeCards(local.cards, remote.cards),
    // Журналы складываются, а не выбираются: на каждом устройстве — свои повторения
    reviewLog: mergeReviewLogs(local.reviewLog, remote.reviewLog),
    phrases: mergePhrases(local.phrases, remote.phrases),
    teacherLessons: mergeTeacherLessons(local.teacherLessons, remote.teacherLessons),
    pronunciation: mergePronunciation(local.pronunciation, remote.pronunciation),
    listening: mergeCounters(local.listening, remote.listening, ['attempts', 'perfect']),
    writing: mergeCounters(local.writing, remote.writing, ['checked', 'errorsFound']),
    reading: mergeResults(local.reading, remote.reading),
    lessonPractice: mergeResults(local.lessonPractice, remote.lessonPractice),
    audioTexts: mergeResults(local.audioTexts, remote.audioTexts),
    dialogue: mergeDialogue(local.dialogue, remote.dialogue),
    b2Practice: mergeCounters(local.b2Practice, remote.b2Practice, ['speakingDone']),
    b2Training: mergeB2Training(local.b2Training, remote.b2Training),
    b2Mock: mergeB2Mock(local.b2Mock, remote.b2Mock),
    levelChecks: mergeLevelChecks(local.levelChecks, remote.levelChecks),
    b2FullMock: (remote.b2FullMock?.startedAt || '') > (local.b2FullMock?.startedAt || '') ? remote.b2FullMock : local.b2FullMock,
    // Настройки не синхронизируем — они про устройство, а не про прогресс
    settings: local.settings,
  };
}


/**
 * Сколько слов выучено в состоянии — для показа результата слияния.
 * Фразы грамматики и сохранённые фразы лежат в тех же карточках, но здесь
 * речь о словах, и смешивать их значило бы завышать число на экране слияния.
 */
export function masteredCount(state) {
  return Object.entries(state.cards || {}).filter(
    ([id, c]) => isWordCard(id) && c.interval >= MASTERED_DAYS,
  ).length;
}
