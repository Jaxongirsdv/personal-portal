/**
 * Мои фразы — выражения, которые ученик сохранил у учителей «Учительской».
 *
 * Один словарь: текст фразы лежит в прогрессе портала (state.phrases), а её
 * интервалы — в общих карточках SRS под префиксом p:: (см. srs.js). Поэтому
 * фраза повторяется в «Практике» вместе со словами и через gist приходит
 * на телефон, где учителей нет.
 *
 * Источник запоминается текстом (имя учителя, тема занятия): на телефоне
 * нет данных «Учительской», а подпись «Эмма · Past Simple» нужна и там.
 */

import { loadState, update, toISODate } from './storage.js';
import { phraseCardId } from './srs.js';

export const PHRASE_LIMITS = { en: 120, ru: 200, from: 40, topic: 80 };

const clean = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/**
 * Ключ фразы. Регистр, лишние пробелы, вид апострофа и знак в конце не делают
 * фразу другой. Сам ключ — хеш (cyrb53): так в ключи объектов не попадает
 * произвольный текст, и одна и та же фраза на любом устройстве получает один ключ.
 */
export function phraseKey(en) {
  const text = String(en).trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").replace(/[.!?…]+$/u, '').toLowerCase();
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function getPhrase(key) {
  return loadState().phrases?.[key] || null;
}

export function hasPhrase(en) {
  return !!getPhrase(phraseKey(clean(en, PHRASE_LIMITS.en)));
}

/** Подпись источника: «Эмма · Past Simple». */
export function phraseSource(phrase) {
  return [phrase?.from, phrase?.topic].filter(Boolean).join(' · ') || 'Учительская';
}

/**
 * Сохраняет фразу в общий словарь. Уже сохранённую не трогает: её прогресс
 * и первый источник остаются. Возвращает { key, added }.
 */
export function addPhrase({ en, ru, from = '', lesson = null, topic = '' }) {
  const phrase = {
    en: clean(en, PHRASE_LIMITS.en),
    ru: clean(ru, PHRASE_LIMITS.ru),
    from: clean(from, PHRASE_LIMITS.from),
    lesson: Number.isInteger(lesson) ? lesson : null,
    topic: clean(topic, PHRASE_LIMITS.topic),
  };
  if (!phrase.en || !phrase.ru) throw new Error('Во фразе нет текста или перевода.');
  const key = phraseKey(phrase.en);
  if (getPhrase(key)) return { key, added: false };
  update((s) => {
    s.phrases[key] = { ...phrase, addedAt: new Date().toISOString() };
  });
  return { key, added: true };
}

/** Фразы вместе с карточками — для словаря и «Учительской»; новые сверху. */
export function listPhrases() {
  const state = loadState();
  return Object.entries(state.phrases || {})
    .map(([key, phrase]) => ({ key, ...phrase, card: state.cards[phraseCardId(key)] || null }))
    .sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')) || a.en.localeCompare(b.en));
}

const DAY = 86400000;
const validTime = (value) => Number.isSafeInteger(value) && value > 0 && value < 8640000000000000;

/**
 * Ступени прежнего «Моего словаря» Учительской: повтор через 1, 6 и 23 дня,
 * после третьей фраза считалась освоенной. В SM-2 это те же интервалы.
 */
const STAGES = [
  { reps: 0, interval: 0 },
  { reps: 1, interval: 1 },
  { reps: 2, interval: 6 },
  { reps: 3, interval: 23 },
];

/**
 * Переносит карточки прежнего «Моего словаря» (база Учительской на компьютере)
 * в общий словарь. Добавляет только то, чего ещё нет, поэтому вызывать можно
 * при каждом открытии: фразы из восстановленной копии дневника тоже доедут.
 * Сама база не меняется и остаётся копией. Возвращает, сколько фраз добавлено.
 *
 * cards — строки базы { phrase, meaning, lesson, stage, due, added };
 * topicOf(lesson) — название занятия для подписи источника.
 */
export function importClassroomCards(cards, topicOf = () => '') {
  if (!Array.isArray(cards)) return 0;
  const known = loadState().phrases || {};
  const fresh = cards.filter((c) => c && clean(c.phrase, PHRASE_LIMITS.en) && clean(c.meaning, PHRASE_LIMITS.ru)
    && !known[phraseKey(clean(c.phrase, PHRASE_LIMITS.en))]);
  if (!fresh.length) return 0;
  let added = 0;
  update((s) => {
    for (const c of fresh) {
      const en = clean(c.phrase, PHRASE_LIMITS.en);
      const key = phraseKey(en);
      if (s.phrases[key]) continue; // одна фраза дважды в самой базе
      const lesson = Number.isInteger(c.lesson) ? c.lesson : null;
      s.phrases[key] = {
        en,
        ru: clean(c.meaning, PHRASE_LIMITS.ru),
        from: '',
        lesson,
        topic: clean(lesson === null ? '' : String(topicOf(lesson) || ''), PHRASE_LIMITS.topic),
        addedAt: new Date(validTime(c.added) ? c.added : Date.now()).toISOString(),
      };
      const id = phraseCardId(key);
      if (!s.cards[id]) {
        const stage = STAGES[Math.min(3, Math.max(0, Number.isInteger(c.stage) ? c.stage : 0))];
        // Освоенная фраза в старом словаре больше не повторялась: следующий раз — через 23 дня
        const due = validTime(c.due) ? c.due + (stage.reps === 3 ? stage.interval * DAY : 0) : Date.now();
        s.cards[id] = {
          ease: 2.5, interval: stage.interval, reps: stage.reps, lapses: 0,
          lastLapseAt: null, lastReviewAt: null, due: toISODate(new Date(due)),
        };
      }
      added += 1;
    }
  });
  return added;
}
