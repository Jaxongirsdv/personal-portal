/**
 * «Сегодня» — общий экран портала.
 *
 * Здесь не дублируются разделы целиком: от каждого берётся главное на
 * сегодня и одна кнопка, которая ведёт дальше. Новый раздел портала
 * добавляет сюда свою карточку.
 */
import { loadState, todayCount } from '../core/storage.js';
import { allVocabIds } from '../data/vocab.js';
import { dueCardIds } from '../core/srs.js';
import { dailyPlan } from '../core/daily-plan.js';
import { b2DailyFocus } from '../core/b2-readiness.js';
import { TASK_STATUSES, allNotes, noteTitle, openTasks } from '../core/notes.js';
import { formatUpdated } from './notes.js';
import { esc, plural } from '../core/ui.js';
import { extensionSections } from '../core/extensions.js';

export function greeting(hour) {
  if (hour < 5) return 'Доброй ночи';
  if (hour < 12) return 'Доброе утро';
  if (hour < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function cardHead(icon, kicker, title) {
  return `<div class="home-card__head">
      <span class="home-card__icon" aria-hidden="true">${icon}</span>
      <div><div class="dashboard-kicker">${kicker}</div><h2>${title}</h2></div>
    </div>`;
}

function englishCard(state) {
  if (state.onboardingDone !== true) {
    return `<section class="home-card home-card--english card">
        ${cardHead('🎓', 'АНГЛИЙСКИЙ', 'Начни с первого шага')}
        <p class="faint">Короткие уроки, повторения и практика каждый день.</p>
        <div class="home-card__actions"><button class="btn btn-primary" data-nav="dashboard">Открыть английский</button></div>
      </section>`;
  }

  const exam = state.settings.activeProgram === 'exam';
  // Главный шаг дня — тот же, что первым стоит в плане самой программы
  const step = exam ? b2DailyFocus(state) : dailyPlan(state)[0];
  const due = dueCardIds(allVocabIds()).length;
  const goal = state.settings.dailyGoal;
  const done = todayCount();

  return `<section class="home-card home-card--english card">
      ${cardHead('🎓', `АНГЛИЙСКИЙ · ${exam ? 'ЭКЗАМЕН B2' : 'БАЗА'}`, esc(step.title))}
      <p class="faint">${esc(step.text)}</p>
      <ul class="home-facts">
        <li>🔥 ${plural(state.streak, 'день', 'дня', 'дней')} подряд</li>
        <li>🔁 ${done} из ${goal} повторений сегодня</li>
        ${due && step.kind !== 'review' ? `<li>📌 ${plural(due, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения</li>` : ''}
      </ul>
      <div class="home-card__actions">
        <button class="btn btn-primary" data-nav="${esc(step.route)}">${esc(step.action)}</button>
        <button class="btn btn-ghost" data-nav="${exam ? 'exam' : 'dashboard'}">Весь план</button>
      </div>
    </section>`;
}

function noteRow(note, detail) {
  return `<li><button class="home-list__item" data-nav="notes:${note.id}">
      <span>${esc(noteTitle(note))}</span><small>${detail}</small>
    </button></li>`;
}

/**
 * Карточка заметок. still — без анимации появления: после быстрой заметки
 * обновляется только она, и мигать ей на каждый Enter незачем.
 */
export function renderNotesCard({ still = false } = {}) {
  const notes = allNotes();
  const tasks = openTasks(notes).slice(0, 3);
  const shown = new Set(tasks.map((note) => note.id));
  const recent = notes.filter((note) => !shown.has(note.id)).slice(0, 3);

  return `<section class="home-card home-card--notes card${still ? ' card--still' : ''}">
      ${cardHead('🧠', 'ЗАМЕТКИ', notes.length ? plural(notes.length, 'заметка', 'заметки', 'заметок') : 'Пока пусто')}
      <form class="quick-note" data-quick-note>
        <input class="text-input" name="text" placeholder="Быстрая заметка" aria-label="Быстрая заметка" autocomplete="off" required />
        <button class="btn" type="submit">Записать</button>
      </form>
      ${tasks.length ? `<h3 class="home-card__subhead">Открытые задачи</h3>
        <ul class="home-list">${tasks.map((note) => noteRow(note, TASK_STATUSES[note.status].toLowerCase())).join('')}</ul>` : ''}
      ${recent.length ? `<h3 class="home-card__subhead">Недавние</h3>
        <ul class="home-list">${recent.map((note) => noteRow(note, formatUpdated(note.updated))).join('')}</ul>` : ''}
      ${notes.length ? '' : '<p class="faint">Записи из «Второго мозга» переносятся в разделе «Заметки»: там есть «Импорт».</p>'}
      <div class="home-card__actions"><button class="btn btn-ghost" data-nav="notes">Все заметки</button></div>
    </section>`;
}

/** Карточки разделов с этого компьютера: каждая оживает сама после отрисовки. */
function extensionCards() {
  return extensionSections().filter((section) => section.homeCard).map((section) => {
    let html = '';
    try {
      html = section.homeCard() ?? '';
    } catch (err) {
      console.error(`Карточка раздела «${section.id}» не отрисовалась:`, err);
    }
    return html ? `<div class="home-ext" data-ext-card="${section.id}">${html}</div>` : '';
  }).join('');
}

export function renderHome(now = new Date()) {
  const state = loadState();
  const date = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return `
    <header class="home-head">
      <div class="dashboard-kicker">${esc(date.toUpperCase())}</div>
      <h1>${greeting(now.getHours())}</h1>
      <p class="subtitle">Главное из всех разделов на одном экране.</p>
    </header>
    <div class="home-grid">
      ${englishCard(state)}
      ${renderNotesCard()}
      ${extensionCards()}
    </div>`;
}
