import { tasksForLevel, LEVELS } from '../data/writing-tasks.js';
import { loadState, update, addXp, touchStudyDay } from '../core/storage.js';
import { canAsk, reviewWriting, describeError, providerInfo, activeProvider } from '../core/ai.js';
import { esc, shuffle, plural, speakBtn } from '../core/ui.js';

/**
 * Письменная практика с разбором.
 *
 * Разбору нужна модель: ключ API в настройках или, на этом компьютере,
 * ИИ-офис. Поэтому раздел необязателен: без модели остаётся тренировка
 * по чек-листу, и остальному порталу это не мешает.
 */
let s = null;

const KIND_LABELS = {
  grammar: 'грамматика',
  vocabulary: 'лексика',
  'word-order': 'порядок слов',
  article: 'артикль',
  preposition: 'предлог',
  spelling: 'орфография',
  style: 'стиль',
};

export function startWriting() {
  const state = loadState();
  const level = state.settings.writingLevel || 'A1';
  s = {
    level,
    task: shuffle(tasksForLevel(level))[0] || null,
    text: '',
    status: 'idle', // idle | checking | done | error
    result: null,
    error: null,
  };
}


export function exitWriting() {
  s = null;
}

export function setLevel(level) {
  if (!s) return false;
  s.level = level;
  s.task = shuffle(tasksForLevel(level))[0] || null;
  s.text = '';
  s.status = 'idle';
  s.result = null;
  s.error = null;
  update((st) => {
    st.settings.writingLevel = level;
  });
  return true;
}

export function nextTask() {
  if (!s) return false;
  const pool = tasksForLevel(s.level).filter((t) => t.prompt !== s.task?.prompt);
  s.task = shuffle(pool.length ? pool : tasksForLevel(s.level))[0] || null;
  s.text = '';
  s.status = 'idle';
  s.result = null;
  s.error = null;
  return true;
}

export function syncText(value) {
  if (s) s.text = value;
}

/**
 * Обновляет счётчик слов и доступность кнопки без перерисовки экрана.
 * Полный ре-рендер на каждом нажатии сбрасывал бы курсор в середину
 * текста — писать было бы невозможно.
 */
export function refreshCounter() {
  if (!s || !s.task) return;
  const words = s.text.trim().split(/\s+/).filter(Boolean).length;

  const counter = document.querySelector('[data-writing-counter]');
  if (counter) counter.textContent = `${words} / ${wordTarget(s.task)} слов`;

  const check = document.querySelector('[data-writing-check]');
  if (check) check.disabled = words < s.task.minWords || s.status === 'checking';

  const hint = document.querySelector('[data-writing-hint]');
  if (hint) {
    const left = s.task.minWords - words;
    hint.textContent =
      left > 0
        ? `Нужно ещё ${plural(left, 'слово', 'слова', 'слов')}.`
        : s.task.maxWords && words > s.task.maxWords
          ? `Сократи на ${plural(words - s.task.maxWords, 'слово', 'слова', 'слов')}, чтобы уложиться в экзаменационный объём.`
          : '';
  }
}

function renderResult() {
  const { corrected, errors, comment, level } = s.result;

  return `
    <div class="card mt-4">
      <div class="row-between mb-4">
        <h3 style="margin:0">Разбор Анны</h3>
        <span class="level-code">${esc(level)}</span>
      </div>

      <div class="faint">Исправленный вариант</div>
      <div style="font-size:16px;line-height:1.7;margin:6px 0 16px">
        ${esc(corrected)} ${speakBtn(corrected)}
      </div>

      ${
        errors.length
          ? `<div class="faint mb-4">${plural(errors.length, 'ошибка', 'ошибки', 'ошибок')}</div>
             ${errors
               .map(
                 (e) => `
              <div class="word-card" style="align-items:flex-start;flex-direction:column;gap:6px">
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <span style="color:var(--red);text-decoration:line-through">${esc(e.original)}</span>
                  <span class="dim">→</span>
                  <span style="color:var(--green)">${esc(e.fixed)}</span>
                  <span class="word-status learning">${esc(KIND_LABELS[e.kind] || e.kind)}</span>
                </div>
                <div class="faint">${esc(e.explanation)}</div>
              </div>`,
               )
               .join('')}`
          : `<div class="feedback ok"><strong>Ошибок не найдено 🎉</strong></div>`
      }

      <div class="callout tip mt-4">
        <span class="callout-label">Комментарий</span>
        ${esc(comment)}
      </div>
    </div>

    <div class="row mt-4">
      <button class="btn btn-primary btn-lg" data-writing-next>Следующее задание →</button>
      <button class="btn" data-writing-retry>Переписать</button>
    </div>
  `;
}

function wordTarget(task) {
  return task.maxWords ? `${task.minWords}-${task.maxWords}` : String(task.minWords);
}

function renderB2Toolkit(task) {
  if (!task.format) return '';
  return `
    <div class="b2-writing-toolkit mb-4">
      <div class="b2-writing-toolkit__meta">
        <span>CEFR B2</span><span>${esc(task.format)}</span><span>${task.minutes} мин</span><span>${wordTarget(task)} слов</span>
      </div>
      <strong>Проверь перед отправкой</strong>
      <ul>${task.checklist.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
    </div>`;
}

export function renderWriting() {
  if (!s) startWriting();
  if (!s.task) return '<div class="empty">Для этого уровня заданий пока нет</div>';

  const words = s.text.trim().split(/\s+/).filter(Boolean).length;
  const enough = words >= s.task.minWords;
  const busy = s.status === 'checking';
  const canCheck = canAsk();

  return `
    <div class="row-between mb-4">
      <button class="btn btn-ghost" data-nav="dashboard">← Выйти</button>
      <span class="faint" data-writing-counter>${words} / ${wordTarget(s.task)} слов</span>
    </div>

    <h1>Письмо</h1>
    ${!canCheck ? `<div class="callout tip mb-4"><span class="callout-label">Режим тренировки</span>Пиши и проверяй себя по чек-листу. Для AI-разбора подключи ключ в <button class="text-link" data-nav="settings">настройках</button>.</div>` : ''}

    <div class="row mb-4" style="gap:6px;flex-wrap:wrap">
      ${LEVELS.map(
        (l) => `<button class="chip"
            style="${s.level === l ? 'border-color:var(--accent);color:var(--accent)' : ''}"
            data-writing-level="${l}">${l}</button>`,
      ).join('')}
    </div>

    <div class="card mb-4">
      <div class="ex-prompt" style="margin-bottom:8px">${esc(s.task.prompt)}</div>
      <div class="faint">Подсказка: ${esc(s.task.hint)} · минимум ${s.task.minWords} слов</div>
    </div>

    ${s.level === 'B2' ? renderB2Toolkit(s.task) : ''}

    <textarea class="text-input" data-writing-input rows="8"
      style="resize:vertical;line-height:1.7;font-size:15px"
      placeholder="Пиши по-английски…" ${busy || s.status === 'done' ? 'disabled' : ''}>${esc(s.text)}</textarea>

    <div class="row mt-4">
      ${
        s.status === 'done'
          ? ''
          : `${canCheck ? `<button class="btn btn-primary btn-lg" data-writing-check
              ${busy || !enough ? 'disabled' : ''}>
              ${busy ? 'Проверяю…' : 'Проверить'}
            </button>` : ''}
            <button class="btn btn-ghost" data-writing-next ${busy ? 'disabled' : ''}>Другое задание</button>
            ${canCheck ? `<span class="faint">Проверяет Анна · ${esc(providerInfo(activeProvider()).label)}</span>` : ''}`
      }
    </div>

    ${
      s.status === 'done'
        ? ''
        : `<div class="faint mt-4" data-writing-hint>${
            !enough
              ? `Нужно ещё ${plural(s.task.minWords - words, 'слово', 'слова', 'слов')}.`
              : s.task.maxWords && words > s.task.maxWords
                ? `Сократи на ${plural(words - s.task.maxWords, 'слово', 'слова', 'слов')}, чтобы уложиться в экзаменационный объём.`
                : ''
          }</div>`
    }

    ${s.status === 'error' ? `<div class="feedback no mt-4"><strong>${esc(s.error)}</strong></div>` : ''}
    ${s.status === 'done' ? renderResult() : ''}
  `;
}

/* ---------- Действия ---------- */

export async function handleCheck(rerender) {
  if (!s || s.status === 'checking') return;
  const input = document.querySelector('[data-writing-input]');
  if (input) s.text = input.value;

  s.status = 'checking';
  s.error = null;
  rerender();

  try {
    s.result = await reviewWriting({
      task: s.task.prompt,
      text: s.text,
      level: s.level,
    });
    s.status = 'done';

    update((st) => {
      st.writing = st.writing || { checked: 0, errorsFound: 0 };
      st.writing.checked += 1;
      st.writing.errorsFound += s.result.errors.length;
    });
    addXp(15);
    touchStudyDay();
  } catch (err) {
    s.error = describeError(err);
    s.status = 'error';
  }
  rerender();
}

export function handleRetry() {
  if (!s) return false;
  s.status = 'idle';
  s.result = null;
  s.error = null;
  return true;
}
