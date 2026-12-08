import { VOCAB, getWord } from '../data/vocab.js';
import { findLesson } from '../data/curriculum.js';
import { translationChoices } from './choices.js';
import { similarity } from './compare.js';

/**
 * Практика урока — обязательный шаг после урока.
 *
 * Раньше карточки, произношение, аудирование и письмо жили отдельным
 * разделом, и туда можно было не заходить вовсе: урок «пройден», а слова
 * так и не сказаны вслух и не написаны. Теперь каждый урок заканчивается
 * короткой практикой по его же материалу, и следующий урок открывается
 * только после неё.
 */
export const PRACTICE_PASS = 70;
export const PRACTICE_STAGES = ['cards', 'pronounce', 'listening', 'writing'];
export const STAGE_LABEL = {
  cards: 'Карточки',
  pronounce: 'Произношение',
  listening: 'Аудирование',
  writing: 'Письмо',
};
const MAX_WORDS = 6;
const WRITING_ITEMS = 3;
export const WRITING_SIMILARITY = 0.8;

const shuffle = (list, random) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Урок без слов (например, алфавит) практики не требует: строить её не из чего. */
export function needsPractice(lessonId) {
  return (findLesson(lessonId)?.vocab || []).some((id) => getWord(id));
}

export function isPracticeDone(state, lessonId) {
  if (!needsPractice(lessonId)) return true;
  return (state.lessonPractice?.[lessonId]?.score ?? -1) >= PRACTICE_PASS;
}

/** Задания практики строятся из слов урока и их примеров. */
export function buildPractice(lesson, random = Math.random) {
  const words = (lesson.vocab || []).map(getWord).filter(Boolean).slice(0, MAX_WORDS);
  const withExample = words.filter((w) => w.example && w.exampleRu);
  const sentences = withExample.map((w) => w.example);
  const otherExamples = VOCAB.filter((w) => w.example && !words.includes(w)).map((w) => w.example);

  const cards = words.map((word) => ({
    stage: 'cards',
    prompt: word.en,
    answer: word.ru,
    options: translationChoices(word, VOCAB, 4),
  }));
  const pronounce = words.slice(0, 4).map((word) => ({ stage: 'pronounce', prompt: word.en, ru: word.ru, answer: word.en }));
  const listening = withExample.slice(0, 4).map((word) => {
    const decoys = shuffle([...sentences, ...otherExamples].filter((s) => s !== word.example), random).slice(0, 3);
    return { stage: 'listening', audio: word.example, answer: word.example, options: shuffle([word.example, ...decoys], random) };
  });
  const writing = shuffle(withExample, random).slice(0, WRITING_ITEMS).map((word) => ({
    stage: 'writing',
    prompt: word.exampleRu,
    hint: word.en,
    answer: word.example,
  }));
  return [...cards, ...pronounce, ...listening, ...writing];
}

const clean = (text) => String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Письмо засчитывается и с мелкой опечаткой: цель — построить фразу, а не орфография. */
export function checkWriting(expected, typed) {
  const want = clean(expected);
  const got = clean(typed);
  if (similarity(want, got) >= WRITING_SIMILARITY) return true;
  // Синонимичная форма с лишним словом (I have got a car вместо I have a car):
  // все слова образца стоят по порядку, а лишних — не больше двух
  const words = got.split(' ');
  const need = want.split(' ');
  if (!need.length || words.length > need.length + 2) return false;
  let at = 0;
  for (const word of words) if (word === need[at]) at += 1;
  return at === need.length;
}

/** Процент верных ответов. Произношение засчитывается любой попыткой. */
export function practiceScore(tasks, results) {
  if (!tasks.length) return 100;
  const right = tasks.filter((_, i) => results[i]).length;
  return Math.round((right / tasks.length) * 100);
}
