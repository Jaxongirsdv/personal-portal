import { esc } from '../core/ui.js';
import { loadState, today } from '../core/storage.js';
import { hasPhrase, listPhrases, phraseSource } from '../core/phrases.js';
import { isLessonUnlocked } from '../core/curriculum-progress.js';
import { findLesson } from '../data/curriculum.js';
import { BOOKS, COURSE_LESSONS, TEACHERS, TOPICS, getLesson, opening, suggestedTopic } from './course.js';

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
  for (const turn of state.turns) {
    messages.push(`<article class="cl-bubble cl-own"><b>Ты${turn.mode==='voice'?' · голос':''}</b><p>${esc(turn.input)}</p></article>`);
    if (turn.status==='pending') {
      messages.push(`<p class="cl-wait" role="status">${t.name} готовит ответ…</p>`);
    } else if (turn.status==='failed') {
      messages.push(`<div class="cl-error" role="alert"><p>${esc(turn.error)}</p><button data-retry="${esc(turn.id)}">Повторить эту реплику</button></div>`);
    } else {
      const canSave = turn.phrase && turn.meaning, saved = canSave && hasPhrase(turn.phrase);
      messages.push(`<article class="cl-bubble"><b>${t.name}</b><p>${esc(turn.reply)}</p>
        ${supportsAudio && turn.spoken ? sayButtons(turn.id) : ''}
        ${canSave ? `<button class="cl-link" data-save="${esc(turn.id)}" ${saved?'disabled':''}>${saved?'В словаре':'На повторение'} · ${esc(turn.phrase)}</button>` : ''}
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
    <details data-details="bookmark"><summary>${state.bookmarks[key]?'Закладка · '+esc(state.bookmarks[key]):'Закладка на упражнение'}</summary>
      <form class="cl-mark" data-bookmark-form><label>Где продолжить<input name="label" maxlength="140" placeholder="Например, упр. 2b" value="${esc(ui.bookmarkDraft)}"></label><button>Сохранить</button></form></details>
    <a class="cl-external" href="https://englishhub.oup.com/" target="_blank" rel="noopener noreferrer">Оригинальные записи Oxford ↗</a>
  </section>`;
}

/**
 * Один словарь: фразы с занятий лежат в общем словаре портала и повторяются
 * в «Практике» вместе со словами — на компьютере и на телефоне.
 */
function wordsView() {
  const own = listPhrases(), t = today();
  const waiting = own.filter(p => !p.card || p.card.due <= t).length;
  return `<section class="cl-panel"><h2>Мой словарь</h2>
    ${own.length ? `<p>${waiting ? `Ждут повторения: <b>${waiting}</b> из ${own.length}.` : `Все ${own.length} на сегодня повторены.`} Фразы повторяются в «Практике» вместе со словами, в том числе на телефоне.</p>
      <div class="cl-actions"><button type="button" data-nav="review">Повторить в «Практике»</button></div>
      <details data-details="words"><summary>Фразы с занятий · ${own.length}</summary><ul>${own.map(p=>`<li><b lang="en">${esc(p.en)}</b> — ${esc(p.ru)} <small>${esc(phraseSource(p))} · ${!p.card?'новая':p.card.interval>=21?'освоено':new Date(p.card.due+'T00:00:00').toLocaleDateString('ru-RU')}</small></li>`).join('')}</ul></details>`
      : '<p>Нажми «На повторение» под ответом учителя: фраза попадёт в общий словарь и в «Практику».</p>'}
  </section>`;
}

function diaryView(state) {
  return `${wordsView()}
  <section class="cl-panel"><h2>Дневник</h2>
    ${state.journal.length?`<ul>${state.journal.slice(0,4).map(n=>`<li><small>Урок ${n.lesson} · ${esc(TEACHERS[n.teacher]?.name)}</small><br>${esc(n.note)}</li>`).join('')}</ul>`:'<p>Здесь появятся результаты твоих ответов.</p>'}
    <details data-details="backup"><summary>Резервная копия</summary>
      <div class="cl-actions"><a href="/api/classroom/backup" download>Скачать дневник</a><label class="cl-upload">Добавить из копии<input type="file" data-import accept=".json,application/json"></label></div>
    </details>
  </section>`;
}

/** Занятие к урокам курса ведёт обратно к ним; ещё закрытый урок курса показан замком. */
function courseLinks(lesson) {
  const own = lesson.course.map(findLesson).filter(Boolean);
  if (!own.length) return '';
  const progress = loadState();
  return `<p class="cl-course">Уроки курса: ${own.map(l => isLessonUnlocked(progress,l.id)
    ? `<button type="button" class="cl-link" data-nav="lesson:${esc(l.id)}">${esc(l.levelCode)} · ${esc(l.title)}</button>`
    : `<span class="cl-locked" title="Урок курса пока закрыт">${esc(l.levelCode)} · ${esc(l.title)} 🔒</span>`).join(' ')}</p>`;
}

function lessonOption(l, state, selected) {
  return `<option value="${l.id}" ${l.id===selected?'selected':''}>${l.id}. ${esc(l.title)}${state.completed.includes(l.id)?' ✓':''}</option>`;
}

/** Занятия к курсу и разговорные темы; следующую тему предлагает куратор. */
function plan(state, lesson) {
  const done = group => group.filter(l => state.completed.includes(l.id)).length;
  const topic = suggestedTopic(state.completed);
  return `<section class="cl-panel"><h2>Занятия и темы</h2>
    <label class="cl-field">К курсу пройдено ${done(COURSE_LESSONS)} из ${COURSE_LESSONS.length} · тем ${done(TOPICS)} из ${TOPICS.length}
      <select data-lesson aria-label="Выбрать занятие или тему">
        <optgroup label="Занятия к урокам курса">${COURSE_LESSONS.map(l => lessonOption(l,state,lesson.id)).join('')}</optgroup>
        <optgroup label="Разговорные темы">${TOPICS.map(l => lessonOption(l,state,lesson.id)).join('')}</optgroup>
      </select></label>
    ${topic ? `<div class="cl-suggest"><small>Куратор предлагает тему</small><strong>${esc(topic.title)}</strong>
      ${topic.id!==lesson.id || state.teacher!=='emma' ? `<button type="button" data-topic="${topic.id}">Обсудить с Эммой</button>` : ''}</div>`
      : '<p>Все разговорные темы пройдены. Выбери любую для повторения или обсуди следующий план с куратором.</p>'}
  </section>`;
}

export function renderClassroom(state, ui) {
  const lesson = getLesson(state.lesson), t = TEACHERS[state.teacher];
  const pending = ui.sending || state.turns.some(turn=>turn.status==='pending');
  // Занятия открыты все: к урокам курса их ведёт курс портала, темы выбираются свободно
  const canFinish = !state.completed.includes(lesson.id) && state.canComplete && !pending;
  const topic = !lesson.course.length, group = topic ? TOPICS : COURSE_LESSONS;
  const help = state.engine === 'mock' ? 'Тестовый режим офиса' : !state.engine ? 'Подключи Claude в разделе «ИИ-офис».' : '';
  return `<header class="cl-hero"><div><small>Учительская</small><h1>Учителя</h1></div>
    <button data-action="curator" aria-pressed="${state.teacher==='curator'}">Мой план · Куратор</button></header>
    <div class="cl-roster" aria-label="Преподаватели">${portraits(state.teacher)}</div>
    <div class="cl-grid"><div class="cl-main">
      <section class="cl-panel cl-lesson"><div class="cl-label">${topic?'Разговорная тема':'Занятие к курсу'} · ${group.indexOf(lesson)+1} из ${group.length}${state.completed.includes(lesson.id)?' · пройдено':''}</div>
        <h2>${esc(lesson.title)}</h2><p>${esc(lesson.goal)}</p>
        ${courseLinks(lesson)}
        <div class="cl-actions">${lesson.id!==state.current && !state.finished?'<button data-action="continue">К следующему занятию</button>':''}
        ${canFinish?'<button data-action="complete">Завершить занятие</button>':''}</div>
      </section>
      <section class="cl-panel cl-chat"><header><h2>${esc(t.name)} <small>· ${esc(t.subject)}</small></h2><small>Claude Sonnet 5.5</small></header>
        ${help?`<p class="cl-error">${help}</p>`:''}
        <div class="cl-chat-log" aria-label="Переписка с преподавателем">${transcript(state,lesson,t,ui.audio)}</div>
        ${ui.notice?`<p class="cl-notice" role="status">${esc(ui.notice)}</p>`:''}
        ${ui.connectionLost?'<button data-action="reload">Обновить переписку</button>':''}
        <form class="cl-compose" data-compose>
          <label for="cl-message">Твоя реплика${ui.draftMode==='voice'?' · расшифровку можно исправить':''}</label>
          <textarea id="cl-message" data-input rows="2" maxlength="4000" placeholder="Ответь или задай вопрос…">${esc(ui.draft)}</textarea>
          <div class="cl-actions"><button class="cl-primary" type="submit" ${pending?'disabled':''}>${pending?'Учитель отвечает…':'Отправить'}</button>
            ${ui.mic?`<button type="button" data-action="mic" aria-pressed="${ui.listening}">${ui.listening?'Остановить запись':'Говорить'}</button><select aria-label="Язык микрофона" data-mic-lang><option value="en-US" ${ui.micLang==='en-US'?'selected':''}>English</option><option value="ru-RU" ${ui.micLang==='ru-RU'?'selected':''}>Русский</option></select>` : '<small>Для микрофона открой в Chrome или Edge.</small>'}
          </div>
        </form>
      </section>
    </div><aside class="cl-side">
      ${plan(state,lesson)}
      ${bookView(state,lesson,ui)}${diaryView(state)}
    </aside></div>`;
}
