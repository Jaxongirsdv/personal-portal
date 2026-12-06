import './styles.css';

import { loadState, completeOnboarding, hasSaveError, update } from './core/storage.js';
import { speak, speakSlow } from './core/speech.js';
import { allVocabIds } from './data/vocab.js';
import { getText, plainText } from './data/reading.js';
import { dueCardIds } from './core/srs.js';
import { initAutoSync, syncStatus, isEnabled as autoSyncEnabled } from './core/autosync.js';

import { setFilter, setQuery, setVocabControl, setVocabPage } from './views/vocab.js';
import { esc } from './core/ui.js';
import {
  isBuiltInRoute,
  parseRoute,
  programForRoute,
  routeFromHash,
  routeHash,
  routeTarget,
} from './core/navigation.js';
import { renderRoute } from './core/render-route.js';
import { extensionSection, loadExtensions, registerSection } from './core/extensions.js';
import { registerAiProvider } from './core/ai.js';
import { englishSummary } from './core/english-summary.js';
import { appById, appForRoute } from './core/apps.js';
import { renderEnglishNav, renderMainMenu } from './core/shell.js';
import { createNote, deleteNote, findNoteByTitle, getNote, noteTitle, updateNote } from './core/notes.js';
import * as Notes from './views/notes.js';
import { renderNotesCard } from './views/home.js';
import {
  handleSettingChange,
  doExport,
  doReset,
  doImport,
  handleSaveKey,
  handleForgetKey,
  handleProviderChange,
  handleSaveSync,
  handleSync,
  handleForgetSync,
} from './views/settings.js';
import * as Lesson from './views/lesson.js';
import * as Review from './views/review.js';
import * as Pronounce from './views/pronounce.js';
import * as Listening from './views/listening.js';
import * as Writing from './views/writing.js';
import * as Dialogue from './views/dialogue.js';
import * as Reading from './views/reading.js';
import * as B2Speaking from './views/b2-speaking.js';
import * as B2Objective from './views/b2-objective.js';
import * as B2Writing from './views/b2-writing.js';
import * as B2FullMock from './views/b2-full-mock.js';
import * as Milestone from './views/milestone.js';
import { setProgressTab } from './views/progress.js';
import { toggleMockPart, startB2Mock, exitB2Mock, startMockPart, answerMock, nextMockQuestion, finishMockPractice, startMockSpeakingTimer, syncMockText, mockWritingStatus, toggleMockCriterion, finalizeMockAttempt, startNewMockAttempt } from './views/b2-mock.js';
import { isLessonUnlocked } from './core/curriculum-progress.js';

const app = document.getElementById('app');

// Без адреса портал открывается общим экраном «Сегодня»
let route = routeFromHash(window.location.hash);

function applyRoute(target) {
  let { name, param } = parseRoute(target);

  if (name === 'lesson' && (!param || !isLessonUnlocked(loadState(), param))) {
    name = 'roadmap';
    param = null;
  }

  // Уходя с раздела с этого компьютера, даём ему закрыть живые соединения
  if (name !== route.name) {
    safely(() => extensionSection(route.name)?.unmount?.());
  }

  // Программу английского переключают только его собственные экраны:
  // настройки и другие разделы портала оставляют её какой была
  const program = loadState().settings.activeProgram;
  const nextProgram = programForRoute(name, program);
  if (nextProgram !== program) {
    update((state) => { state.settings.activeProgram = nextProgram; });
  }

  if (name === 'review' && param === 'mistakes') {
    Review.startMistakeReview();
    route = { name: 'review', param: null };
    render();
    window.scrollTo(0, 0);
    return;
  }

  if (name === 'review' && param === 'quick') {
    Review.startQuickReview();
    route = { name: 'review', param: null };
    render();
    window.scrollTo(0, 0);
    return;
  }

  // Уходя с экранов с внутренним состоянием — сбрасываем его.
  if (name !== 'lesson') Lesson.exitLesson();
  if (name !== 'review') Review.exitReview();
  if (name !== 'pronounce') Pronounce.exitPronounce();
  if (name !== 'listening') Listening.exitListening();
  if (name !== 'writing') Writing.exitWriting();
  if (name !== 'dialogue') Dialogue.exitDialogue();
  if (name !== 'reading') Reading.exitReading();
  if (name !== 'b2-reading') B2Objective.exitB2Objective('Reading');
  if (name !== 'b2-listening') B2Objective.exitB2Objective('Listening');
  if (name !== 'b2-writing') B2Writing.exitB2Writing();
  if (name !== 'b2-full-mock') B2FullMock.exitFullMock();
  if (name !== 'b2-speaking') B2Speaking.exitB2Speaking();
  if (name !== 'b2-mock') exitB2Mock();
  if (name !== 'milestone') Milestone.exitMilestone();
  // Правка заметки заканчивается, как только уходим с неё
  if (name !== 'notes' || param !== Notes.editingNoteId()) Notes.stopEditing();

  if (name === 'lesson' && param) Lesson.startLesson(param);
  if (name === 'review') Review.openReview();
  if (name === 'pronounce') Pronounce.startPronounce();
  if (name === 'listening') Listening.startListening();
  if (name === 'writing') Writing.startWriting();
  if (name === 'dialogue') Dialogue.startDialogue();
  if (name === 'reading') Reading.startReading();
  if (name === 'b2-reading') B2Objective.startB2Objective('Reading');
  if (name === 'b2-listening') B2Objective.startB2Objective('Listening');
  if (name === 'b2-writing') B2Writing.startB2Writing();
  if (name === 'b2-full-mock') B2FullMock.startFullMockClock(render);
  if (name === 'b2-speaking') B2Speaking.startB2Speaking();
  if (name === 'b2-mock') startB2Mock();
  if (name === 'milestone' && param) Milestone.startMilestone(param);

  route = { name, param };
  render();
  window.scrollTo(0, 0);
}

function navigate(target) {
  const normalized = target === 'review-mistakes'
    ? 'review:mistakes'
    : target === 'review-quick'
      ? 'review:quick'
      : target;
  const hash = routeHash(normalized);
  if (window.location.hash === hash) {
    applyRoute(normalized);
    return;
  }
  window.location.hash = hash;
}

/** Короткая строка о состоянии синхронизации — чтобы она не была невидимой. */
function syncBadge() {
  const { state, at, error } = syncStatus();
  if (state === 'syncing') return '<span class="faint">↻ синхронизация…</span>';
  // Текст ошибки приходит из сети и обязан экранироваться: без этого
  // содержимое чужого ответа попадало бы в атрибут как разметка
  if (state === 'error') {
    return `<span style="color:var(--amber)" title="${esc(error || '')}">⚠ не синхронизировано</span>`;
  }
  if (state === 'ok' && at) {
    const mins = Math.round((Date.now() - at) / 60000);
    return `<span class="faint">✓ ${mins < 1 ? 'только что' : `${mins} мин назад`}</span>`;
  }
  return '<span class="faint">↕ автосинхронизация</span>';
}

/** Низ боковой панели: ритм занятий и состояние синхронизации. */
function sidebarFooter() {
  const state = loadState();
  return `🔥 ${state.streak} дн. подряд<br />⭐ ${state.xp} XP${autoSyncEnabled() ? `<br />${syncBadge()}` : ''}`;
}

function render() {
  const state = loadState();
  const theme = state.settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme === 'dark' ? '#101c1b' : '#f4f0e8',
  );
  const activeApp = appForRoute(route.name);
  document.title = `${appById(activeApp).label} — Личный портал`;
  const due = dueCardIds(allVocabIds()).length;
  const activeProgram = programForRoute(route.name, state.settings.activeProgram);
  const pageTop = `${activeApp === 'english' ? renderEnglishNav({ routeName: route.name, activeProgram, due }) : ''}${
    hasSaveError() ? `<div class="storage-warning" role="alert">
      <span>⚠ Прогресс английского пока не сохраняется в браузере.</span>
      <button data-nav="settings">Открыть настройки</button>
    </div>` : ''}`;

  app.innerHTML = `
    <div class="app">
      <aside class="sidebar">
        <div class="logo">Личный <span>портал</span></div>
        ${renderMainMenu({ activeApp, activeProgram, due })}
        <div class="sidebar-footer">${sidebarFooter()}</div>
      </aside>
      <main class="main">
        ${pageTop ? `<div class="page-top">${pageTop}</div>` : ''}
        ${renderRoute(route)}
      </main>
    </div>
  `;

  // Карточка воспроизведения без ввода не работает, поэтому поле забирает
  // фокус само — иначе на каждом слове пришлось бы сначала целиться в него.
  document.querySelector('[data-prod-input]')?.focus();
  // Новая заметка: курсор в заголовке, текст «Новая заметка» выделен под замену
  const autofocus = document.querySelector('[data-autofocus]');
  if (autofocus) {
    autofocus.focus();
    autofocus.select();
  }
  // Граф рисуется на готовом холсте: ему нужен настоящий размер
  const graph = document.querySelector('[data-notes-graph]');
  if (graph) Notes.drawNotesGraph(graph);
  mountExtensions();
}

/** Ошибка раздела с этого компьютера не должна ломать остальной портал. */
function safely(action) {
  try {
    action();
  } catch (err) {
    console.error('Ошибка в разделе с этого компьютера:', err);
  }
}

/** Разделы с этого компьютера оживляют свой экран и свою карточку на «Сегодня» сами. */
function mountExtensions() {
  const root = app.querySelector('[data-ext-root]');
  if (root) safely(() => extensionSection(root.dataset.extRoot)?.mount?.(root, route.param));
  app.querySelectorAll('[data-ext-card]').forEach((card) => {
    safely(() => extensionSection(card.dataset.extCard)?.mountHomeCard?.(card));
  });
}

/** После правки заметки обновляем список и сводку, не трогая поля ввода. */
function refreshNotesChrome() {
  const list = document.querySelector('[data-notes-list]');
  if (list) list.innerHTML = Notes.renderNoteList(document.querySelector('.notes-pane [data-note-id]')?.dataset.noteId);
  const stats = document.querySelector('[data-notes-stats]');
  if (stats) stats.textContent = Notes.statsLine();
  const saved = document.querySelector('[data-note-saved]');
  if (saved) saved.textContent = Notes.saveStatusText();
}

/** Открыть заметку на правку — новую или по ссылке [[…]] на несуществующую. */
function editNote(note, options) {
  Notes.startEditing(note.id, options);
  navigate(`notes:${note.id}`);
}

/* ---------- Делегированные обработчики ---------- */

app.addEventListener('click', (e) => {
  const target = (sel) => e.target.closest(sel);

  const settingsSummary = target('.settings-advanced > summary');
  if (settingsSummary) {
    e.preventDefault();
    const details = settingsSummary.closest('.settings-advanced');
    if (details) details.open = !details.open;
    return;
  }

  if (target('[data-onboarding-start]')) {
    completeOnboarding();
    render();
    return;
  }

  if (target('[data-review-mistakes]')) {
    Review.startMistakeReview();
    render();
    return;
  }

  // Озвучка — работает на любом экране
  const sp = target('[data-speak]');
  if (sp) {
    speak(sp.dataset.speak);
    return;
  }
  const spSlow = target('[data-speak-slow]');
  if (spSlow) {
    speakSlow(spSlow.dataset.speakSlow);
    return;
  }

  // Навигация
  const nav = target('[data-nav]');
  if (nav) {
    navigate(nav.dataset.nav);
    return;
  }

  // Заметки
  if (target('[data-note-new]')) {
    editNote(createNote(), { fresh: true });
    return;
  }
  const noteLink = target('[data-note-link]');
  if (noteLink) {
    // Ссылка на заметку, которой ещё нет, создаёт её — так связи и пишутся
    const title = noteLink.dataset.noteLink;
    const existing = findNoteByTitle(title);
    if (existing) navigate(`notes:${existing.id}`);
    else editNote(createNote({ title }));
    return;
  }
  const openNoteId = target('[data-note-id]')?.dataset.noteId;
  if (target('[data-note-edit]')) {
    const note = getNote(openNoteId);
    if (note) editNote(note);
    return;
  }
  if (target('[data-note-done]')) {
    Notes.stopEditing();
    render();
    return;
  }
  const noteStatus = target('[data-note-status]');
  if (noteStatus && openNoteId) {
    if (updateNote(openNoteId, { status: noteStatus.dataset.noteStatus })) render();
    return;
  }
  if (target('[data-note-delete]') && openNoteId) {
    const note = getNote(openNoteId);
    if (note && confirm(`Удалить заметку «${noteTitle(note)}»? Вернуть её будет нельзя.`)) {
      deleteNote(note.id);
      Notes.stopEditing();
      navigate('notes');
    }
    return;
  }
  const notesFilter = target('[data-notes-filter]');
  if (notesFilter) {
    Notes.setNotesFilter(notesFilter.dataset.notesFilter);
    render();
    return;
  }
  if (target('[data-notes-export]')) {
    Notes.downloadNotes();
    return;
  }
  if (target('[data-notes-import]')) {
    document.querySelector('[data-notes-import-file]')?.click();
    return;
  }
  const graph = target('[data-notes-graph]');
  if (graph) {
    const note = Notes.noteAtGraphPoint(graph, e.clientX, e.clientY);
    if (note) navigate(`notes:${note.id}`);
    return;
  }

  // Раскрытие юнита в дорожной карте
  const toggle = target('[data-toggle-unit]');
  if (toggle) {
    const body = document.querySelector(`[data-unit-body="${toggle.dataset.toggleUnit}"]`);
    if (body) body.hidden = !body.hidden;
    return;
  }

  // Урок
  const la = target('[data-lesson-action]');
  if (la) {
    // Значение поля читает главный модуль: сам урок с DOM не работает,
    // и его логику поэтому можно проверить тестами
    const typedInput = document.querySelector('[data-typed]');
    if (typedInput) Lesson.syncTyped(typedInput.value);
    const result = Lesson.handleLessonAction(la.dataset.lessonAction);
    if (typeof result === 'string') navigate(result);
    else if (result) render();
    return;
  }
  const ans = target('[data-answer]');
  if (ans) {
    if (Lesson.handleAnswerClick(ans.dataset.answer)) render();
    return;
  }
  const choose = target('[data-choose]');
  if (choose) {
    if (Lesson.handleChoose(choose.dataset.choose)) render();
    return;
  }
  const unchoose = target('[data-unchoose]');
  if (unchoose) {
    if (Lesson.handleUnchoose(unchoose.dataset.unchoose)) render();
    return;
  }

  // Повторение
  const pick = target('[data-pick]');
  if (pick) {
    if (Review.handlePick(pick.dataset.pick)) render();
    return;
  }
  const bankPick = target('[data-bank-pick]');
  if (bankPick) {
    if (Review.handleBankPick(bankPick.dataset.bankPick)) render();
    return;
  }
  const bankUndo = target('[data-bank-undo]');
  if (bankUndo) {
    if (Review.handleBankUndo(bankUndo.dataset.bankUndo)) render();
    return;
  }
  if (target('[data-prod-check]')) {
    const input = document.querySelector('[data-prod-input]');
    if (input) Review.syncTyped(input.value);
    if (Review.handleCheck()) render();
    return;
  }
  if (target('[data-prod-giveup]')) {
    if (Review.handleGiveUp()) render();
    return;
  }
  if (target('[data-prod-speak]')) {
    Review.handleSpeak(render); // асинхронно: перерисовывает сам
    return;
  }
  const prodMode = target('[data-prod-mode]');
  if (prodMode) {
    if (Review.setAnswerMode(prodMode.dataset.prodMode)) render();
    return;
  }
  const grade = target('[data-grade]');
  if (grade) {
    if (Review.handleGrade(grade.dataset.grade)) render();
    return;
  }

  const program = target('[data-program]');
  if (program) {
    const value = program.dataset.program === 'exam' ? 'exam' : 'foundation';
    update((state) => { state.settings.activeProgram = value; });
    navigate(value === 'exam' ? 'exam' : 'dashboard');
    return;
  }

  const mockPart = target('[data-b2-mock-complete]');
  if (mockPart) {
    if (toggleMockPart(mockPart.dataset.b2MockComplete)) render();
    return;
  }
  const levelToggle = target('[data-toggle-level]');
  if (levelToggle) {
    const body = document.querySelector(`[data-level-body="${levelToggle.dataset.toggleLevel}"]`);
    if (body) {
      body.hidden = !body.hidden;
      levelToggle.textContent = body.hidden ? 'Показать' : 'Скрыть';
      levelToggle.setAttribute('aria-expanded', String(!body.hidden));
    }
    return;
  }

  const reviewSession = target('[data-review-session]');
  if (reviewSession) {
    if (Review.startReviewSession(reviewSession.dataset.reviewSession)) render();
    return;
  }

  if (target('[data-review-home]')) {
    Review.openReview();
    render();
    return;
  }

  const milestoneAnswer = target('[data-milestone-answer]');
  if (milestoneAnswer) {
    if (Milestone.answerMilestone(milestoneAnswer.dataset.milestoneAnswer)) render();
    return;
  }
  if (target('[data-milestone-check]')) {
    if (Milestone.checkMilestoneInput()) render();
    return;
  }
  if (target('[data-milestone-listen]')) {
    if (Milestone.playMilestoneListening(false)) render();
    return;
  }
  if (target('[data-milestone-listen-slow]')) {
    if (Milestone.playMilestoneListening(true)) render();
    return;
  }
  if (target('[data-milestone-next]')) {
    if (Milestone.nextMilestoneQuestion()) render();
    return;
  }
  const milestoneRetry = target('[data-milestone-retry]');
  if (milestoneRetry) {
    if (Milestone.startMilestone(milestoneRetry.dataset.milestoneRetry)) render();
    return;
  }
  const mockStart = target('[data-b2-mock-start]');
  if (mockStart) { if (startMockPart(mockStart.dataset.b2MockStart)) render(); return; }
  const mockAnswer = target('[data-b2-mock-answer]');
  if (mockAnswer) { if (answerMock(mockAnswer.dataset.b2MockAnswer)) render(); return; }
  if (target('[data-b2-mock-next]')) { if (nextMockQuestion()) render(); return; }
  if (target('[data-b2-mock-listen]')) { const text = getText('b2-ice'); if (text) speak(plainText(text)); return; }
  if (target('[data-b2-mock-speaking-start]')) {
    startMockSpeakingTimer(render);
    render();
    return;
  }
  const mockCriterion = target('[data-b2-mock-criterion]');
  if (mockCriterion) { if (toggleMockCriterion(mockCriterion.dataset.b2MockCriterion)) render(); return; }
  if (target('[data-b2-mock-finish]')) { if (finishMockPractice()) render(); return; }
  if (target('[data-b2-mock-save]')) { if (finalizeMockAttempt()) render(); return; }
  if (target('[data-b2-mock-new]')) { if (startNewMockAttempt()) render(); return; }
  if (target('[data-b2-mock-back]')) { exitB2Mock(); render(); return; }

  const objectiveStart = target('[data-b2-objective-start]');
  if (objectiveStart) {
    const skill = route.name === 'b2-reading' ? 'Reading' : 'Listening';
    if (B2Objective.startB2ObjectivePart(skill, objectiveStart.dataset.b2ObjectiveStart, render)) render();
    return;
  }
  if (target('[data-b2-objective-listen]')) {
    B2Objective.playB2ObjectiveAudio();
    return;
  }
  const objectiveAnswer = target('[data-b2-objective-answer]');
  if (objectiveAnswer) {
    if (B2Objective.answerB2Objective(objectiveAnswer.dataset.b2ObjectiveAnswer)) render();
    return;
  }
  if (target('[data-b2-objective-submit]')) {
    const input = document.querySelector('[data-b2-objective-input]');
    if (input && B2Objective.answerB2Objective(input.value)) render();
    return;
  }
  if (target('[data-b2-objective-next]')) {
    if (B2Objective.nextB2ObjectiveQuestion()) render();
    return;
  }
  if (target('[data-b2-objective-back]')) {
    if (B2Objective.backB2Objective()) render();
    return;
  }
  if (target('[data-b2-objective-retry]')) {
    if (B2Objective.retryB2ObjectivePart(render)) render();
    return;
  }

  const writingPart = target('[data-b2-writing-part]');
  if (writingPart) { if (B2Writing.selectB2WritingPart(writingPart.dataset.b2WritingPart)) render(); return; }
  if (target('[data-b2-writing-start]')) { if (B2Writing.startB2WritingTimer()) render(); return; }
  const writingCriterion = target('[data-b2-writing-criterion]');
  if (writingCriterion) { if (B2Writing.toggleB2WritingCriterion(writingCriterion.dataset.b2WritingCriterion)) render(); return; }
  if (target('[data-b2-writing-finish]')) { if (B2Writing.finishB2Writing()) render(); return; }
  if (target('[data-b2-writing-retry]')) { if (B2Writing.retryB2Writing()) render(); return; }

  if (target('[data-b2-full-start]')) {
    if (B2FullMock.startFullMock()) {
      B2FullMock.startFullMockClock(render);
      render();
    }
    return;
  }
  if (target('[data-b2-full-finish]')) { if (B2FullMock.finishFullMock()) render(); return; }
  if (target('[data-b2-full-reset]')) { if (B2FullMock.resetFullMock()) render(); return; }

  if (target('[data-b2-speaking-start]')) {
    B2Speaking.startRecording(render);
    return;
  }
  if (target('[data-b2-speaking-complete]')) {
    B2Speaking.stopRecording(render);
    return;
  }
  const speakingCriterion = target('[data-b2-speaking-criterion]');
  if (speakingCriterion) {
    if (B2Speaking.toggleSpeakingCriterion(speakingCriterion.dataset.b2SpeakingCriterion)) render();
    return;
  }
  if (target('[data-b2-speaking-save]')) {
    if (B2Speaking.completeAttempt()) render();
    return;
  }
  if (target('[data-b2-speaking-next]')) {
    if (B2Speaking.nextPrompt()) render();
    return;
  }

  // Произношение
  if (target('[data-pron-listen]')) {
    Pronounce.handleListen(render); // асинхронно: перерисовывает сам
    return;
  }
  const pronMode = target('[data-pron-mode]');
  if (pronMode) {
    if (Pronounce.setMode(pronMode.dataset.pronMode)) render();
    return;
  }
  if (target('[data-pron-retry]')) {
    if (Pronounce.handleRetry()) render();
    return;
  }
  if (target('[data-pron-next]')) {
    if (Pronounce.handleNext()) render();
    return;
  }

  // Аудирование
  // Перерисовываем: счётчик прослушиваний и доступность кнопок зависят
  // от того, слушал ли человек, — без этого экран остаётся врать
  if (target('[data-listen-play]') || target('[data-listen-replay]')) {
    if (Listening.playCurrent(false)) render();
    return;
  }
  if (target('[data-listen-slow]')) {
    if (Listening.playCurrent(true)) render();
    return;
  }
  if (target('[data-listen-check]')) {
    const input = document.querySelector('[data-listen-input]');
    if (input) Listening.syncTyped(input.value);
    if (Listening.handleCheck()) render();
    return;
  }
  if (target('[data-listen-next]')) {
    if (Listening.handleNext()) render();
    return;
  }
  const listenMode = target('[data-listen-mode]');
  if (listenMode) {
    if (Listening.setMode(listenMode.dataset.listenMode)) render();
    return;
  }
  const audioText = target('[data-audio-text]');
  if (audioText) {
    if (Listening.openAudioText(audioText.dataset.audioText)) render();
    return;
  }
  if (target('[data-listen-textback]')) {
    if (Listening.backToTextList()) render();
    return;
  }
  if (target('[data-audio-play]')) {
    if (Listening.playAudioText(false)) render();
    return;
  }
  if (target('[data-audio-slow]')) {
    if (Listening.playAudioText(true)) render();
    return;
  }
  if (target('[data-audio-quiz]')) {
    if (Listening.startAudioQuestions()) render();
    return;
  }
  const audioAnswer = target('[data-audio-answer]');
  if (audioAnswer) {
    if (Listening.answerAudioQuestion(audioAnswer.dataset.audioAnswer)) render();
    return;
  }
  if (target('[data-audio-next]')) {
    if (Listening.nextAudioQuestion()) render();
    return;
  }

  // Письмо
  if (target('[data-writing-check]')) {
    Writing.handleCheck(render); // асинхронно: перерисовывает сам
    return;
  }
  const wLevel = target('[data-writing-level]');
  if (wLevel) {
    if (Writing.setLevel(wLevel.dataset.writingLevel)) render();
    return;
  }
  if (target('[data-writing-next]')) {
    if (Writing.nextTask()) render();
    return;
  }
  if (target('[data-writing-retry]')) {
    if (Writing.handleRetry()) render();
    return;
  }

  // Чтение
  const textCard = target('[data-text]');
  if (textCard) {
    if (Reading.openText(textCard.dataset.text)) render();
    return;
  }
  if (target('[data-reading-back]')) {
    if (Reading.backToList()) render();
    return;
  }
  if (target('[data-reading-quiz]')) {
    if (Reading.startQuestions()) render();
    return;
  }
  if (target('[data-reading-speak]')) {
    Reading.speakText();
    return;
  }
  const readingAnswer = target('[data-reading-answer]');
  if (readingAnswer) {
    if (Reading.answerQuestion(readingAnswer.dataset.readingAnswer)) render();
    return;
  }
  if (target('[data-reading-next]')) {
    if (Reading.nextQuestion()) render();
    return;
  }

  // Разговор
  const scene = target('[data-scene]');
  if (scene) {
    if (Dialogue.chooseScenario(scene.dataset.scene)) render();
    return;
  }
  if (target('[data-scene-exit]')) {
    if (Dialogue.leaveScenario()) render();
    return;
  }
  if (target('[data-chat-send]')) {
    const input = document.querySelector('[data-chat-input]');
    if (input) Dialogue.syncTyped(input.value);
    Dialogue.handleSend(render); // асинхронно: перерисовывает сам
    return;
  }
  if (target('[data-chat-hint]')) {
    if (Dialogue.toggleHint()) render();
    return;
  }
  const translate = target('[data-translate]');
  if (translate) {
    if (Dialogue.toggleTranslation(translate.dataset.translate)) render();
    return;
  }

  // Словарь
  const filter = target('[data-filter]');
  if (filter) {
    setFilter(filter.dataset.filter);
    render();
    return;
  }
  const offlineChoice = target('[data-offline-choice]');
  if (offlineChoice) {
    if (Dialogue.handleOfflineChoice(offlineChoice.dataset.offlineChoice)) render();
    return;
  }
  const readingFilter = target('[data-reading-filter]');
  if (readingFilter) {
    const [name, value] = readingFilter.dataset.readingFilter.split(':');
    if (Reading.setReadingFilter(name, value)) render();
    return;
  }
  const vocabPage = target('[data-vocab-page]');
  if (vocabPage) {
    if (setVocabPage(vocabPage.dataset.vocabPage)) render();
    window.scrollTo(0, 0);
    return;
  }
  const progressTab = target('[data-progress-tab]');
  if (progressTab) {
    if (setProgressTab(progressTab.dataset.progressTab)) render();
    return;
  }

  // Выбор провайдера проверки письма
  const aiProvider = target('[data-ai-provider]');
  if (aiProvider) {
    if (handleProviderChange(aiProvider.dataset.aiProvider)) render();
    return;
  }

  // Настройки
  const action = target('[data-action]');
  if (action) {
    if (action.dataset.action === 'export') doExport();
    if (action.dataset.action === 'import') document.querySelector('[data-import-file]')?.click();
    if (action.dataset.action === 'reset' && doReset()) render();
    if (action.dataset.action === 'save-key' && handleSaveKey()) render();
    if (action.dataset.action === 'forget-key' && handleForgetKey()) render();
    if (action.dataset.action === 'save-sync' && handleSaveSync()) render();
    if (action.dataset.action === 'sync') handleSync();
    if (action.dataset.action === 'forget-sync' && handleForgetSync()) render();
    return;
  }
});

app.addEventListener('change', (e) => {
  const readingFilter = e.target.closest('[data-reading-filter-select]');
  if (readingFilter) {
    Reading.setReadingFilter(readingFilter.dataset.readingFilterSelect, readingFilter.value);
    render();
    return;
  }

  const vocabControl = e.target.closest('[data-vocab-control]');
  if (vocabControl) {
    setVocabControl(vocabControl.dataset.vocabControl, vocabControl.value);
    render();
    return;
  }

  const setting = e.target.closest('[data-setting]');
  if (setting) {
    const key = setting.dataset.setting;
    const value = setting.type === 'checkbox' ? setting.checked : setting.value;
    handleSettingChange(key, value);
    render();
    return;
  }

  const notesFile = e.target.closest('[data-notes-import-file]');
  if (notesFile) {
    const picked = notesFile.files?.[0];
    notesFile.value = '';
    if (picked) Notes.importNotesFile(picked).then((ok) => ok && render());
    return;
  }

  // Поле статуса есть только у задач — смена типа перестраивает форму
  if (e.target.closest('[data-note-field="type"]')) {
    render();
    return;
  }

  const file = e.target.closest('[data-import-file]');
  if (file && file.files?.[0]) {
    doImport(file.files[0], (ok) => {
      if (ok) render();
    });
  }
});

app.addEventListener('input', (e) => {
  // Поиск и правка заметок обновляют страницу точечно: ре-рендер сбросил бы курсор
  const notesSearch = e.target.closest('[data-notes-search]');
  if (notesSearch) {
    Notes.setNotesQuery(notesSearch.value);
    refreshNotesChrome();
    return;
  }
  const noteField = e.target.closest('[data-note-field]');
  if (noteField) {
    const id = noteField.closest('[data-note-id]')?.dataset.noteId;
    if (updateNote(id, { [noteField.dataset.noteField]: noteField.value })) refreshNotesChrome();
    return;
  }

  // Поиск в словаре — без полного ре-рендера, чтобы не терять фокус
  const search = e.target.closest('[data-vocab-search]');
  if (search) {
    setQuery(search.value);
    const pos = search.selectionStart;
    render();
    const fresh = document.querySelector('[data-vocab-search]');
    if (fresh) {
      fresh.focus();
      fresh.setSelectionRange(pos, pos);
    }
    return;
  }

  const typed = e.target.closest('[data-typed]');
  if (typed) Lesson.syncTyped(typed.value);

  const milestoneInput = e.target.closest('[data-milestone-input]');
  if (milestoneInput) Milestone.syncMilestoneInput(milestoneInput.value);

  const dictation = e.target.closest('[data-listen-input]');
  if (dictation) Listening.syncTyped(dictation.value);

  const prod = e.target.closest('[data-prod-input]');
  if (prod) Review.syncTyped(prod.value);

  const chat = e.target.closest('[data-chat-input]');
  if (chat) Dialogue.syncTyped(chat.value);

  const mockWriting = e.target.closest('[data-b2-mock-writing]');
  if (mockWriting && syncMockText(mockWriting.value)) {
    const status = mockWritingStatus();
    const count = document.querySelector('[data-b2-mock-word-count]');
    const message = document.querySelector('[data-b2-mock-word-status]');
    if (count) {
      count.textContent = `${status.words} / ${status.minWords}-${status.maxWords} слов`;
      count.classList.toggle('mastered', status.inRange);
    }
    if (message) message.textContent = status.text;
  }

  const b2Writing = e.target.closest('[data-b2-writing-input]');
  if (b2Writing) {
    B2Writing.syncB2Writing(b2Writing.dataset.b2WritingInput, b2Writing.value);
    B2Writing.refreshB2WritingCounters();
  }

  // Счётчик слов обновляем точечно, чтобы не терять курсор в тексте
  const essay = e.target.closest('[data-writing-input]');
  if (essay) {
    Writing.syncText(essay.value);
    Writing.refreshCounter();
  }
});

// Enter в поле перевода = «Проверить»
app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const typed = e.target.closest('[data-typed]');
  if (typed) {
    Lesson.syncTyped(typed.value);
    if (Lesson.handleLessonAction('check')) render();
    return;
  }

  // Enter в диктанте: сначала проверка, потом переход к следующей фразе
  const dictation = e.target.closest('[data-listen-input]');
  if (dictation) {
    Listening.syncTyped(dictation.value);
    if (Listening.handleCheck()) render();
    return;
  }

  const prod = e.target.closest('[data-prod-input]');
  if (prod) {
    Review.syncTyped(prod.value);
    if (Review.handleCheck()) render();
    return;
  }

  const milestoneInput = e.target.closest('[data-milestone-input]');
  if (milestoneInput) {
    e.preventDefault();
    Milestone.syncMilestoneInput(milestoneInput.value);
    if (Milestone.checkMilestoneInput()) render();
    return;
  }

  const objective = e.target.closest('[data-b2-objective-input]');
  if (objective) {
    e.preventDefault();
    if (B2Objective.answerB2Objective(objective.value)) render();
    return;
  }

  const chat = e.target.closest('[data-chat-input]');
  if (chat) {
    Dialogue.syncTyped(chat.value);
    Dialogue.handleSend(render);
  }
});

// Быстрая заметка на экране «Сегодня»: записал — и поле снова готово к следующей
app.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-quick-note]');
  if (!form) return;
  e.preventDefault();
  const title = form.querySelector('input')?.value.trim();
  if (!title) return;
  createNote({ title });
  // Обновляем одну карточку: перерисовка всей страницы мигала бы на каждый Enter
  form.closest('.home-card--notes').outerHTML = renderNotesCard({ still: true });
  document.querySelector('[data-quick-note] input')?.focus();
});

window.addEventListener('hashchange', () => {
  applyRoute(routeTarget(routeFromHash(window.location.hash)));
});

window.addEventListener('resize', () => {
  const graph = document.querySelector('[data-notes-graph]');
  if (graph) Notes.drawNotesGraph(graph);
});

/**
 * Что портал даёт разделам с этого компьютера. Только это: свою разметку
 * раздел строит сам, а в данные портала попадает через эти функции.
 */
const portalApi = Object.freeze({
  registerSection: (section) => registerSection(section, { reserved: isBuiltInRoute }),
  // Модель без ключа для письма и разговора: отвечает сервер этого компьютера
  registerAiProvider: (provider) => registerAiProvider(provider),
  // Короткая сводка учёбы для преподавателя в ИИ-офисе. Офис отправляет её, только если отметить галочку
  englishSummary: () => englishSummary(),
  navigate: (target) => navigate(String(target)),
  routeHash: (target) => routeHash(String(target)),
  createNote: (fields) => ({ ...createNote(fields) }),
  getNote: (id) => {
    const note = getNote(id);
    return note ? { ...note, tags: [...note.tags] } : null;
  },
  esc,
});

function start() {
  route = routeFromHash(window.location.hash);
  applyRoute(routeTarget(route));

  /**
   * Автосинхронизация: полная перерисовка только когда слияние принесло
   * чужие изменения, иначе обновляем один значок — иначе ре-рендер посреди
   * урока сбивал бы ввод.
   */
  initAutoSync((mergedSomething) => {
    if (mergedSomething) {
      renderKeepingNoteFocus();
      return;
    }
    const footer = document.querySelector('.sidebar-footer');
    if (footer) footer.innerHTML = sidebarFooter();
  });
}

/**
 * Перерисовка, после которой курсор остаётся там же в поле заметки:
 * с другого устройства могли приехать заметки, пока эту редактируют.
 */
function renderKeepingNoteFocus() {
  const field = document.activeElement?.closest?.('[data-note-field]');
  const name = field?.dataset.noteField;
  const selFrom = field?.selectionStart;
  const selTo = field?.selectionEnd;
  render();
  if (!name) return;
  const fresh = document.querySelector(`[data-note-field="${name}"]`);
  if (!fresh) return;
  fresh.focus();
  if (typeof selFrom === 'number') fresh.setSelectionRange(selFrom, selTo);
}

// Разделы с этого компьютера подключаются до первой отрисовки: иначе
// закладка на такой раздел открывала бы «Сегодня». На GitHub Pages
// и на телефоне загрузка даже не начинается.
loadExtensions({
  hostname: window.location.hostname,
  url: new URL('extensions.js', document.baseURI).href,
  api: portalApi,
}).finally(start);

/**
 * Service worker подключаем только в собранной версии: в режиме разработки
 * он кэшировал бы модули и мешал горячей перезагрузке.
 */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // BASE_URL учитывает подпапку, из которой отдаётся сайт
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swUrl).catch((err) => {
      console.warn('Не удалось зарегистрировать service worker:', err);
    });
  });
}
