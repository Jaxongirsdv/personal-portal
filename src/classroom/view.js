import { esc } from '../core/ui.js';
import { BOOKS, LESSONS, TEACHERS, getLesson, opening } from './course.js';

function portraits(active) {
  return Object.entries(TEACHERS).filter(([id]) => id !== 'curator').map(([id,t]) => `
    <button type="button" class="cl-person" data-teacher="${id}" aria-pressed="${id===active}">
      <span class="cl-portrait pic-${id}" aria-hidden="true"></span>
      <span><b>${t.name}</b><small>${t.subject}</small></span>
    </button>`).join('');
}

function sayButtons(id) {
  return `<div class="cl-actions cl-play"><button data-play="${esc(id)}">Прослушать</button><button data-slow="${esc(id)}">Медленнее</button><button data-action="stop">Стоп</button></div>`;
}

function transcript(state, lesson, t, supportsAudio) {
  const initial = opening(state.teacher,lesson);
  const messages = [`<article class="cl-bubble"><b>${t.name}</b><p>${esc(initial.reply)}</p>${supportsAudio && initial.spoken ? sayButtons('opening') : ''}</article>`];
  const saved = new Set(state.cards.map(c=>c.phrase.toLowerCase()));
  for (const turn of state.turns) {
    messages.push(`<article class="cl-bubble cl-own"><b>Ты${turn.mode==='voice'?' · голос':''}</b><p>${esc(turn.input)}</p></article>`);
    if (turn.status==='pending') {
      messages.push(`<p class="cl-wait" role="status">${t.name} готовит ответ…</p>`);
    } else if (turn.status==='failed') {
      messages.push(`<div class="cl-error" role="alert"><p>${esc(turn.error)}</p><button data-retry="${esc(turn.id)}">Повторить эту реплику</button></div>`);
    } else {
      const canSave = turn.phrase && turn.meaning;
      messages.push(`<article class="cl-bubble"><b>${t.name}</b><p>${esc(turn.reply)}</p>
        ${supportsAudio && turn.spoken ? sayButtons(turn.id) : ''}
        ${canSave ? `<button class="cl-link" data-save="${esc(turn.id)}" ${saved.has(turn.phrase.toLowerCase())?'disabled':''}>${saved.has(turn.phrase.toLowerCase())?'В словаре':'На повторение'} · ${esc(turn.phrase)}</button>` : ''}
      </article>`);
    }
  }
  return messages.join('');
}

function bookView(state, lesson, ui) {
  const key = ui.book;
  const book = BOOKS[key], ref = lesson[key], info = state.books[key];
  const link = `/api/classroom/books/${key}#page=${ref.page+book.offset}`;
  return `<section class="cl-panel cl-books" aria-label="Книги урока">
    <h2>Книги урока</h2>
    <div class="cl-book-options">${Object.entries(BOOKS).map(([id,b]) => `<button data-book="${id}" aria-pressed="${key===id}">${esc(b.title)}</button>`).join('')}</div>
    <div class="cl-ref"><strong>${esc(ref.label)}</strong><p>${book.edition} · с. ${ref.page}–${ref.page+1}</p></div>
    ${info.available ? `<div class="cl-actions"><button data-action="reader" aria-expanded="${ui.reader}">${ui.reader?'Закрыть страницу':'Читать здесь'}</button><a href="${link}" target="_blank" rel="noopener">Открыть PDF ↗</a></div>` : '<p>Файл этой книги пока недоступен на компьютере.</p>'}
    ${ui.reader && info.available ? `<iframe class="cl-reader" src="${link}" title="${esc(book.title)}, страница ${ref.page}"></iframe>` : ''}
    ${state.lesson <= state.current ? `<details data-details="bookmark"><summary>${state.bookmarks[key]?'Закладка · '+esc(state.bookmarks[key]):'Закладка на упражнение'}</summary>
      <form class="cl-mark" data-bookmark-form><label>Где продолжить<input name="label" maxlength="140" placeholder="Например, упр. 2b" value="${esc(ui.bookmarkDraft)}"></label><button>Сохранить</button></form></details>` : ''}
    <a class="cl-external" href="https://englishhub.oup.com/" target="_blank" rel="noopener noreferrer">Оригинальные записи Oxford ↗</a>
  </section>`;
}

function diaryView(state, ui) {
  const due = state.cards.filter(c=>c.stage<3 && c.due<=Date.now());
  const first = due[0];
  return `<section class="cl-panel"><h2>Повторение</h2>
    ${first ? `<strong lang="en">${esc(first.phrase)}</strong><div class="cl-actions">
      ${ui.reveal===first.id ? `<p>${esc(first.meaning)}</p><button data-review="yes" data-card="${first.id}">Вспомнил</button><button data-review="no" data-card="${first.id}">Повторить завтра</button>` : `<button data-reveal="${first.id}">Проверить себя</button>`}</div>` : state.cards.length ? '<p>На сегодня всё. Дата следующего повторения указана в словаре.</p>' : '<p>Нажми «На повторение» под ответом учителя, чтобы вспомнить фразу завтра.</p>'}
    ${state.cards.length ? `<details data-details="words"><summary>Мой словарь · ${state.cards.length}</summary><ul>${state.cards.map(c=>`<li><b>${esc(c.phrase)}</b> — ${esc(c.meaning)} <small>${c.stage>=3?'освоено':new Date(c.due).toLocaleDateString('ru-RU')}</small></li>`).join('')}</ul></details>` : ''}
  </section>
  <section class="cl-panel"><h2>Дневник</h2>
    ${state.journal.length?`<ul>${state.journal.slice(0,4).map(n=>`<li><small>Урок ${n.lesson} · ${esc(TEACHERS[n.teacher]?.name)}</small><br>${esc(n.note)}</li>`).join('')}</ul>`:'<p>Здесь появятся результаты твоих ответов.</p>'}
    <details data-details="backup"><summary>Резервная копия</summary>
      <div class="cl-actions"><a href="/api/classroom/backup" download>Скачать дневник</a><label class="cl-upload">Добавить из копии<input type="file" data-import accept=".json,application/json"></label></div>
    </details>
  </section>`;
}

export function renderClassroom(state, ui) {
  const lesson = getLesson(state.lesson), t = TEACHERS[state.teacher];
  const pending = ui.sending || state.turns.some(turn=>turn.status==='pending');
  const unlocked = lesson.id <= state.current;
  const canFinish = !state.finished && state.current===lesson.id && state.canComplete && !pending;
  const help = state.engine === 'mock' ? 'Тестовый режим офиса' : !state.engine ? 'Подключи Claude в разделе «ИИ-офис».' : '';
  return `<header class="cl-hero"><div><small>Английский</small><h1>Учительская</h1></div>
    <button data-action="curator" aria-pressed="${state.teacher==='curator'}">Мой план · Куратор</button></header>
    <div class="cl-roster" aria-label="Преподаватели">${portraits(state.teacher)}</div>
    <div class="cl-grid"><div class="cl-main">
      <section class="cl-panel cl-lesson"><div class="cl-label">Урок ${lesson.id} из ${LESSONS.length}${state.completed.includes(lesson.id)?' · пройден':''}</div>
        <h2>${esc(lesson.title)}</h2><p>${esc(lesson.goal)}</p>
        <div class="cl-actions">${lesson.id!==state.current?'<button data-action="continue">Продолжить текущий урок</button>':''}
        ${canFinish?'<button data-action="complete">Завершить урок</button>':''}</div>
      </section>
      <section class="cl-panel cl-chat"><header><h2>${esc(t.name)} <small>· ${esc(t.subject)}</small></h2><small>Claude Sonnet 5.5</small></header>
        ${help?`<p class="cl-error">${help}</p>`:''}
        <div class="cl-chat-log" aria-label="Переписка с преподавателем">${transcript(state,lesson,t,ui.audio)}</div>
        ${ui.notice?`<p class="cl-notice" role="status">${esc(ui.notice)}</p>`:''}
        ${ui.connectionLost?'<button data-action="reload">Обновить переписку</button>':''}
        ${unlocked ? `<form class="cl-compose" data-compose>
          <label for="cl-message">Твоя реплика${ui.draftMode==='voice'?' · расшифровку можно исправить':''}</label>
          <textarea id="cl-message" data-input rows="2" maxlength="4000" placeholder="Ответь или задай вопрос…">${esc(ui.draft)}</textarea>
          <div class="cl-actions"><button class="cl-primary" type="submit" ${pending?'disabled':''}>${pending?'Учитель отвечает…':'Отправить'}</button>
            ${ui.mic?`<button type="button" data-action="mic" aria-pressed="${ui.listening}">${ui.listening?'Остановить запись':'Говорить'}</button><select aria-label="Язык микрофона" data-mic-lang><option value="en-US" ${ui.micLang==='en-US'?'selected':''}>English</option><option value="ru-RU" ${ui.micLang==='ru-RU'?'selected':''}>Русский</option></select>` : '<small>Для микрофона открой в Chrome или Edge.</small>'}
          </div>
        </form>` : '<p>Это обзор будущего урока. Чат откроется, когда ты дойдёшь до этой темы.</p>'}
      </section>
    </div><aside class="cl-side">
      <section class="cl-panel"><h2>Мой курс</h2><label class="cl-field">Пройдено ${state.completed.length} из ${LESSONS.length}
        <select data-lesson aria-label="Выбрать урок">${LESSONS.map(l=>`<option value="${l.id}" ${l.id===lesson.id?'selected':''}>${l.id}. ${esc(l.title)}${state.completed.includes(l.id)?' ✓':''}</option>`).join('')}</select></label>
        ${state.finished?'<p>Курс пройден. Выбери тему для повторения или обсуди следующий план с куратором.</p>':''}
      </section>
      ${bookView(state,lesson,ui)}${diaryView(state,ui)}
    </aside></div>`;
}
