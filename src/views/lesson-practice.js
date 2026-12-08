import { loadState, update, addXp, touchStudyDay } from '../core/storage.js';
import { findLesson } from '../data/curriculum.js';
import { speak } from '../core/speech.js';
import { isSupported as canListen, listen, describeError, cancel } from '../core/recognition.js';
import { scoreAttempt, VERDICT } from '../core/compare.js';
import {
  buildPractice,
  checkWriting,
  practiceScore,
  PRACTICE_PASS,
  PRACTICE_STAGES,
  STAGE_LABEL,
  isPracticeDone,
} from '../core/lesson-practice.js';
import { nextCurriculumStep } from '../core/curriculum-progress.js';
import { esc, progressBar } from '../core/ui.js';

/**
 * Экран «Практика урока»: карточки → произношение → аудирование → письмо.
 * Ответ проверяется сразу, а итог сохраняется в конце: лучший результат
 * не понижается, как и в чтении.
 */
let s = null;

export function startPractice(lessonId) {
  if (s?.lesson?.id === lessonId) return;
  const lesson = findLesson(lessonId);
  s = lesson ? fresh(lesson) : { lesson: null };
}

function fresh(lesson) {
  return { lesson, tasks: buildPractice(lesson), i: 0, results: [], answered: false, picked: null, typed: '', status: 'idle', heard: '', error: '', saved: null };
}

export function exitPractice() {
  cancel();
  s = null;
}

const task = () => s.tasks[s.i];

function finish() {
  const score = practiceScore(s.tasks, s.results);
  const id = s.lesson.id;
  update((st) => {
    const before = st.lessonPractice?.[id];
    st.lessonPractice = { ...(st.lessonPractice || {}), [id]: { score: Math.max(score, before?.score ?? 0), at: new Date().toISOString() } };
  });
  addXp(s.results.filter(Boolean).length * 2);
  touchStudyDay();
  s.saved = score;
}

function answer(ok) {
  s.results[s.i] = ok;
  s.answered = true;
}

export function pick(value) {
  if (!s?.tasks || s.answered) return false;
  s.picked = value;
  answer(value === task().answer);
  return true;
}

export function checkTyped(value) {
  if (!s?.tasks || s.answered || task().stage !== 'writing') return false;
  s.typed = String(value || '');
  if (!s.typed.trim()) return false;
  answer(checkWriting(task().answer, s.typed));
  return true;
}

export function play() {
  const t = s?.tasks && task();
  if (t) speak(t.audio || t.prompt);
}

/** Произношение: распознаём речь; без распознавания засчитываем честное «сказал вслух». */
export async function say(rerender) {
  if (!s?.tasks || s.answered || task().stage !== 'pronounce') return;
  s.status = 'listening';
  s.error = '';
  rerender();
  try {
    const result = scoreAttempt(task().answer, await listen({ lang: 'en-US' }));
    s.heard = result.heard;
    if (result.verdict !== VERDICT.WRONG) answer(true);
    else s.error = `Услышано: «${result.heard || '—'}». Попробуй ещё раз.`;
  } catch (err) {
    s.error = describeError(err?.code || err?.message);
  }
  s.status = 'idle';
  rerender();
}

export function selfCheck(ok) {
  if (!s?.tasks || s.answered || task().stage !== 'pronounce') return false;
  answer(!!ok);
  return true;
}

export function next() {
  if (!s?.tasks || !s.answered) return false;
  s.i += 1;
  s.answered = false;
  s.picked = null;
  s.typed = '';
  s.heard = '';
  s.error = '';
  if (s.i >= s.tasks.length) finish();
  return true;
}

export function retry() {
  if (!s?.lesson) return false;
  s = fresh(s.lesson);
  return true;
}

function stageStrip() {
  const current = task()?.stage;
  return `<div class="lp-stages">${PRACTICE_STAGES.map((stage) => {
    const idx = s.tasks.findIndex((t) => t.stage === stage);
    const done = idx >= 0 && s.tasks.findLastIndex((t) => t.stage === stage) < s.i;
    return `<span class="lp-stage${stage === current ? ' lp-stage--active' : ''}${done ? ' lp-stage--done' : ''}">${done ? '✓ ' : ''}${STAGE_LABEL[stage]}</span>`;
  }).join('')}</div>`;
}

function feedback(t) {
  if (!s.answered) return '';
  const ok = s.results[s.i];
  const right = t.stage === 'cards' ? `${esc(t.prompt)} — ${esc(t.answer)}` : esc(t.answer);
  return `<div class="lp-feedback ${ok ? 'lp-feedback--ok' : 'lp-feedback--bad'}">
      <strong>${ok ? 'Верно' : 'Неверно'}</strong>${ok && t.stage !== 'writing' ? '' : `<span>Правильно: ${right}</span>`}
    </div>
    <button class="btn btn-primary btn-lg" data-lp-next>${s.i + 1 >= s.tasks.length ? 'Завершить' : 'Дальше'} →</button>`;
}

function options(t) {
  return `<div class="lp-options">${t.options.map((option) => {
    const cls = s.answered ? (option === t.answer ? ' lp-option--right' : option === s.picked ? ' lp-option--wrong' : '') : '';
    return `<button class="lp-option${cls}" data-lp-pick="${esc(option)}"${s.answered ? ' disabled' : ''}>${esc(option)}</button>`;
  }).join('')}</div>`;
}

function body(t) {
  if (t.stage === 'cards') {
    return `<p class="lp-label">Выбери перевод</p>
      <div class="lp-prompt">${esc(t.prompt)} <button class="btn btn-ghost" data-lp-play aria-label="Послушать">🔊</button></div>
      ${options(t)}`;
  }
  if (t.stage === 'listening') {
    return `<p class="lp-label">Послушай и выбери услышанную фразу</p>
      <button class="btn btn-lg lp-play" data-lp-play>🔊 Послушать</button>
      ${options(t)}`;
  }
  if (t.stage === 'pronounce') {
    const mic = canListen();
    return `<p class="lp-label">Скажи слово вслух</p>
      <div class="lp-prompt">${esc(t.prompt)} <button class="btn btn-ghost" data-lp-play aria-label="Послушать">🔊</button></div>
      <p class="faint">${esc(t.ru)}</p>
      ${s.answered ? '' : mic
        ? `<div class="lp-actions"><button class="btn btn-primary btn-lg" data-lp-say${s.status === 'listening' ? ' disabled' : ''}>${s.status === 'listening' ? 'Слушаю…' : '🎤 Сказать'}</button>
            <button class="btn btn-ghost" data-lp-self="0">Пропустить</button></div>`
        : `<p class="faint">Распознавание речи в этом браузере недоступно: послушай, повтори вслух и отметь честно.</p>
           <div class="lp-actions"><button class="btn btn-primary" data-lp-self="1">Сказал вслух</button><button class="btn btn-ghost" data-lp-self="0">Не получилось</button></div>`}
      ${s.error ? `<p class="lp-error">${esc(s.error)}</p>` : ''}`;
  }
  return `<p class="lp-label">Напиши по-английски</p>
    <div class="lp-prompt lp-prompt--ru">${esc(t.prompt)}</div>
    <p class="faint">Подсказка: ${esc(t.hint)}</p>
    <textarea id="lp-input" class="lp-input" rows="2" ${s.answered ? 'disabled' : ''} placeholder="Type here…">${esc(s.typed)}</textarea>
    ${s.answered ? '' : '<button class="btn btn-primary btn-lg" data-lp-check>Проверить</button>'}`;
}

function result() {
  const passed = s.saved >= PRACTICE_PASS;
  const done = isPracticeDone(loadState(), s.lesson.id);
  const next = nextCurriculumStep(loadState());
  return `<div class="card lp-result">
      <span class="eyebrow">Практика урока</span>
      <h1>${s.saved}%</h1>
      <p>${passed ? 'Практика сдана — следующий урок открыт.' : `Нужно ${PRACTICE_PASS}%. ${done ? 'Лучший результат уже засчитан.' : 'Пройди ещё раз — задания перемешаются.'}`}</p>
      <div class="lp-actions">
        ${done && next ? `<button class="btn btn-primary btn-lg" data-nav="${esc(next.route)}">Дальше по курсу →</button>` : ''}
        ${!done ? '<button class="btn btn-primary btn-lg" data-lp-retry>Пройти ещё раз</button>' : '<button class="btn btn-ghost" data-lp-retry>Ещё раз</button>'}
        <button class="btn btn-ghost" data-nav="roadmap">К курсу</button>
      </div>
    </div>`;
}

export function renderLessonPractice() {
  if (!s?.lesson) return '<div class="card"><h1>Урок не найден</h1><button class="btn" data-nav="roadmap">К курсу</button></div>';
  const head = `<div class="lp-head">
      <button class="btn btn-ghost" data-nav="roadmap">← Курс</button>
      <div><span class="eyebrow">Практика урока</span><h2>${esc(s.lesson.title)}</h2></div>
    </div>`;
  if (s.saved !== null) return head + result();
  const t = task();
  return `${head}
    ${stageStrip()}
    ${progressBar((s.i / s.tasks.length) * 100)}
    <div class="card lp-card">
      <div class="faint">Задание ${s.i + 1} из ${s.tasks.length} · ${STAGE_LABEL[t.stage]}</div>
      ${body(t)}
      ${feedback(t)}
    </div>`;
}
