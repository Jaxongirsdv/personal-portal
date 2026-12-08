/**
 * Сводка прогресса английского для «Преподавателя английского» в ИИ-офисе.
 *
 * Текст уходит модели только по галочке в разделе офиса, поэтому в нём
 * только учёба: программа, уровень, слова, слабые места. Ни настроек,
 * ни ключей, ни заметок. И он короткий: преподавателю нужна картина,
 * а не всё хранилище.
 */

import { loadState } from './storage.js';
import { VOCAB_BY_ID } from '../data/vocab.js';
import { isWordCard, parseCardId } from './srs.js';
import {
  activity,
  grammarProgress,
  insights,
  levelProgress,
  reviewDebt,
  vocabSummary,
  weakLessons,
} from './analytics.js';
import { nextCurriculumStep } from './curriculum-progress.js';
import { examReadiness } from './b2-readiness.js';
import { listTeacherLessons } from './teacher-progress.js';

/** Предел текста: сводка идёт в задание модели вместе с задачей. */
export const SUMMARY_LIMIT = 4000;

const word = (id) => VOCAB_BY_ID[id];
const wordLine = (w) => `${w.en} — ${w.ru}`;

/** Слова, которые забываются чаще всего: обе стороны карточки вместе. */
export function hardWords(state, limit = 10) {
  const lapses = new Map();
  for (const [id, card] of Object.entries(state.cards || {})) {
    if (!isWordCard(id) || !(card?.lapses > 0)) continue;
    const { wordId } = parseCardId(id);
    if (!word(wordId)) continue;
    lapses.set(wordId, (lapses.get(wordId) || 0) + card.lapses);
  }
  return [...lapses]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id, n]) => ({ ...word(id), lapses: n }));
}

/** Слова, которые чаще всего не получается произнести точно. */
export function hardToPronounce(state, limit = 8) {
  return Object.entries(state.pronunciation || {})
    .filter(([id, s]) => word(id) && s?.attempts >= 2 && (s.exact || 0) / s.attempts < 0.5)
    .sort((a, b) => (a[1].exact || 0) / a[1].attempts - (b[1].exact || 0) / b[1].attempts || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id, s]) => ({ ...word(id), attempts: s.attempts, exact: s.exact || 0 }));
}

function hasExamProgress(state) {
  return Object.values(state.b2Training || {}).some((skill) => Object.keys(skill || {}).length > 0);
}

/**
 * Текст сводки. Пустых разделов нет: строка появляется, только когда
 * за ней есть данные, иначе модель додумала бы ноль как «плохо».
 */
export function englishSummary(state = loadState(), today = new Date()) {
  const lines = [];
  const exam = state.settings?.activeProgram === 'exam';
  lines.push(`Программа: ${exam ? 'подготовка к экзамену B2' : 'курс от A1 до финального экзамена'}. Уровень по урокам: ${state.level || 'A0'}.`);

  const levels = levelProgress(state).filter((l) => l.done > 0);
  if (levels.length) {
    lines.push(`Пройдено уроков: ${levels.map((l) => `${l.code} — ${l.done} из ${l.total}`).join(', ')}.`);
  } else {
    lines.push('Уроков пока не пройдено: ученик только начинает.');
  }
  const next = nextCurriculumStep(state);
  if (next?.type === 'lesson') lines.push(`Следующий урок: «${next.lesson.title}» (${next.level.code}).`);
  else if (next?.type === 'practice') lines.push(`Следующий шаг: практика по уроку «${next.lesson.title}».`);
  else if (next?.type === 'milestone') lines.push(`Следующий шаг: контрольная уровня ${next.level.code}.`);
  else if (next?.type === 'exam') lines.push('Следующий шаг: финальный блок курса — экзамен.');

  const days = activity(state, 14, today);
  const studied = days.filter((d) => d.count > 0);
  if (studied.length || state.streak) {
    lines.push(
      `Занятия: серия ${state.streak || 0} дн.; за 14 дней занимался ${studied.length} дн., ` +
        `повторений ${studied.reduce((sum, d) => sum + d.count, 0)}.`,
    );
  }

  const vocab = vocabSummary(state);
  const debt = reviewDebt(state);
  if (vocab.unlocked) {
    lines.push(
      `Словарь: открыто уроками — ${vocab.unlocked}, в изучении — ${vocab.learning}, выучено — ${vocab.mastered}` +
        (debt.waiting ? `, ещё не начаты в карточках — ${debt.waiting}` : '') +
        '.',
    );
  }
  const grammar = grammarProgress(state);
  if (grammar.total) lines.push(`Грамматика: из ${grammar.total} фраз пройденных уроков в повторении ${grammar.started}, выучено ${grammar.mastered}.`);

  const hard = hardWords(state);
  if (hard.length) lines.push(`Трудные слова (сколько раз забывал): ${hard.map((w) => `${wordLine(w)} (${w.lapses})`).join('; ')}.`);

  const weak = weakLessons(state).slice(0, 5);
  if (weak.length) lines.push(`Слабо пройденные уроки: ${weak.map((l) => `«${l.title}» (${l.level}, ${l.score}%)`).join('; ')}.`);

  const sounds = hardToPronounce(state);
  if (sounds.length) {
    lines.push(`Трудно произнести (точных попыток из всех): ${sounds.map((w) => `${w.en} (${w.exact} из ${w.attempts})`).join('; ')}.`);
  }

  const teachers = listTeacherLessons(state);
  if (teachers.length) {
    lines.push(`Занятия с учителями: пройдено ${teachers.length}, последние — ${teachers.slice(0, 3).map((t) => `«${t.title || `занятие ${t.lesson}`}»`).join(', ')}.`);
  }

  const practice = [];
  if (state.writing?.checked) practice.push(`письменных работ проверено ${state.writing.checked}, ошибок найдено ${state.writing.errorsFound || 0}`);
  if (state.dialogue?.turns || state.dialogue?.completedScenarios?.length) {
    practice.push(`в разговорах реплик ${state.dialogue.turns || 0}, сцен пройдено ${state.dialogue.completedScenarios?.length || 0}`);
  }
  if (state.listening?.attempts) practice.push(`диктантов ${state.listening.attempts}, без ошибок ${state.listening.perfect || 0}`);
  if (practice.length) lines.push(`Практика: ${practice.join('; ')}.`);

  if (exam || hasExamProgress(state)) {
    const r = examReadiness(state);
    const skills = Object.entries(r.skills).map(([name, s]) => `${name} ${s.score}% (частей ${s.completed} из ${s.total})`);
    lines.push(`Тренировка B2: ${skills.join('; ')}. Слабее всего: ${r.focus.skill}.`);
  }

  const problems = insights(state, today).filter((i) => i.level === 'warn');
  if (problems.length) lines.push(`Узкие места по оценке приложения: ${problems.map((i) => i.title.toLowerCase()).join('; ')}.`);

  const text = lines.map((l) => `- ${l}`).join('\n');
  return text.length > SUMMARY_LIMIT ? `${text.slice(0, SUMMARY_LIMIT - 1)}…` : text;
}
