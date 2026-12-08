import './styles.css';

import { loadState, completeOnboarding, hasSaveError, onSave, update } from './core/storage.js';
import { speak, speakSlow } from './core/speech.js';
import { allVocabIds } from './data/vocab.js';
import { getText, plainText } from './data/reading.js';
import { dueCardIds, duePhraseKeys } from './core/srs.js';
import { initAutoSync, syncStatus, isEnabled as autoSyncEnabled } from './core/autosync.js';

import { setFilter, setQuery, setVocabControl, setVocabPage, toggleVocabFilters } from './views/vocab.js';
import { esc, plural } from './core/ui.js';
import { icon } from './core/icons.js';
import {
  NAV,
  isBuiltInRoute,
  primarySection,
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
import { APPS, appById, appForRoute, appHome } from './core/apps.js';
import { renderEnglishTabs, renderMainMenu, renderSectionTabs } from './core/shell.js';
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
import * as LevelCheck from './views/level-check.js';
import * as LessonPractice from './views/lesson-practice.js';
import { setProgressTab } from './views/progress.js';
import { toggleMockPart, startB2Mock, exitB2Mock, startMockPart, answerMock, nextMockQuestion, finishMockPractice, startMockSpeakingTimer, syncMockText, mockWritingStatus, toggleMockCriterion, finalizeMockAttempt, startNewMockAttempt } from './views/b2-mock.js';
import { setReviewOpen } from './views/dashboard.js';
import { isExamOpen } from './views/exam.js';
const FOCUS_ROUTES = new Set(['lesson', 'practice', 'milestone', 'level-check']);
// toggle не всплывает, поэтому ловим на погружении
document.addEventListener('toggle', (event) => { if (event.target.id === 'progress-review') setReviewOpen(event.target.open); }, true);
import { isLessonUnlocked } from './core/curriculum-progress.js';

const app = document.getElementById('app');

/**
 * Маршрут из адреса. Без адреса и по неизвестному адресу портал открывает
 * английский — в той программе, в которой человек занимался последним.
 */
function routeFromLocation() {
  return routeFromHash(window.location.hash, appHome('english', loadState().settings.activeProgram));
}

let route = routeFromLocation();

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
  if (name !== 'level-check') LevelCheck.exitLevelCheck();
  if (name !== 'practice') LessonPractice.exitPractice();

  if (name === 'lesson' && param) Lesson.startLesson(param);
  if (name === 'practice' && param) LessonPractice.startPractice(param);
  if (name === 'review') Review.openReview();
  if (name === 'pronounce') Pronounce.startPronounce();
  if (name === 'listening') Listening.startListening();
  if (name === 'writing') Writing.startWriting();
  if (name === 'dialogue') Dialogue.startDialogue(param);
  if (name === 'reading') Reading.startReading(param);
  if (name === 'b2-reading') B2Objective.startB2Objective('Reading');
  if (name === 'b2-listening') B2Objective.startB2Objective('Listening');
  if (name === 'b2-writing') B2Writing.startB2Writing();
  if (name === 'b2-full-mock') B2FullMock.startFullMockClock(render);
  if (name === 'b2-speaking') B2Speaking.startB2Speaking();
  if (name === 'b2-mock') startB2Mock();
  if (name === 'milestone' && param) Milestone.startMilestone(param);
  if (name === 'level-check') {
    LevelCheck.openLevelCheck();
    if (param) LevelCheck.selectLevelCheck(param);
  }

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
/** Синхронизация — один значок; подробности во всплывающей подсказке. */
function syncBadge() {
  const { state, at, error } = syncStatus();
  const mark = (cls, sign, text) => `<span class="sync-mark sync-mark--${cls}" title="${esc(text)}" role="img" aria-label="${esc(text)}">${sign}</span>`;
  if (state === 'syncing') return mark('busy', '↻', 'Синхронизация…');
  // Текст ошибки приходит из сети и обязан экранироваться
  if (state === 'error') return mark('error', '⚠', `Не синхронизировано${error ? `: ${error}` : ''}`);
  if (state === 'ok' && at) {
    const mins = Math.round((Date.now() - at) / 60000);
    return mark('ok', '✓', `Синхронизировано ${mins < 1 ? 'только что' : `${mins} мин назад`}`);
  }
  return mark('idle', '↕', 'Автосинхронизация включена');
}

/**
 * Счётчики в шапке: серия дней и карточки к повторению.
 * XP убраны: очки ничего не говорят о памяти, а очередь повторения — говорит.
 */
const dueCount = () => dueCardIds(allVocabIds()).length + duePhraseKeys().length;

function topbarStats(due = dueCount()) {
  const state = loadState();
  const reviewLabel = due ? `${plural(due, 'карточка', 'карточки', 'карточек')} к повторению` : 'Повторять нечего';
  return `<span class="topbar-stat" title="Дней подряд" aria-label="Дней подряд: ${state.streak}">🔥 ${state.streak}</span>
    <button class="topbar-stat topbar-stat--due${due ? '' : ' topbar-stat--empty'}" data-nav="review" title="${reviewLabel}" aria-label="${reviewLabel}">${icon('practice')}<span>${due}</span></button>
    ${autoSyncEnabled() ? syncBadge() : ''}`;
}

/**
 * Прячет шапку при прокрутке вниз и показывает при прокрутке вверх.
 * Класс ставится всегда, а действует только на телефоне (см. styles.css).
 */
let lastScrollY = 0;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  if (Math.abs(y - lastScrollY) < 8) return;
  document.documentElement.classList.toggle('header-hidden', y > lastScrollY && y > 80);
  lastScrollY = y;
}, { passive: true });

function render() {
  const state = loadState();
  const theme = state.settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme === 'dark' ? '#101c1b' : '#f4f0e8',
  );
  const activeApp = appForRoute(route.name);
  // Вкладка браузера называет раздел («Сегодня», «Курс», «Словарь»), а не приложение целиком
  const section = activeApp === 'english' ? NAV.find((item) => item.id === primarySection(route.name)) : null;
  document.title = `${(section || appById(activeApp)).label} — Путь к B2`;
  // Режим фокуса: на уроке, практике, проверке и в задании экзамена нижняя панель на телефоне спрятана
  const examTask = route.name.startsWith('b2-') && isExamOpen();
  document.documentElement.classList.toggle('focus-mode', FOCUS_ROUTES.has(route.name) || examTask);
  // Значок «Практики»: слова и фразы с занятий, которые пора повторить
  const due = dueCount();
  const activeProgram = programForRoute(route.name, state.settings.activeProgram);
  const english = activeApp === 'english';
  // В режиме фокуса нижней панели нет: экранам без своего «← Выйти» даём кнопку возврата
  const focusExit = (FOCUS_ROUTES.has(route.name) && route.name !== 'lesson') || examTask
    ? `<button class="btn btn-ghost focus-exit" data-nav="${examTask ? 'exam' : 'roadmap'}">← ${examTask ? 'К экзамену' : 'К курсу'}</button>`
    : '';
  const pageTop = `${focusExit}${english ? renderSectionTabs(route.name) : ''}${
    hasSaveError() ? `<div class="storage-warning" role="alert">
      <span>⚠ Прогресс английского пока не сохраняется в браузере.</span>
      <button data-nav="settings">Открыть настройки</button>
    </div>` : ''}`;

  app.innerHTML = `
    <div class="app">
      <header class="topbar">
        <div class="topbar__inner">
          <button class="logo" data-nav="dashboard" aria-label="Путь к B2 — на главную">Путь <span>к B2</span></button>
          ${english ? renderEnglishTabs({ routeName: route.name, activeProgram }) : ''}
          ${renderMainMenu({ activeApp, activeProgram, due })}
          <div class="topbar-stats">${topbarStats(due)}</div>
        </div>
      </header>
      <main class="main">
        ${pageTop ? `<div class="page-top">${pageTop}</div>` : ''}
        ${renderRoute(route)}
      </main>
    </div>
  `;

  // Карточка воспроизведения без ввода не работает, поэтому поле забирает
  // фокус само — иначе на каждом слове пришлось бы сначала целиться в него.
  document.querySelector('[data-prod-input]')?.focus();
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

/** Разделы с этого компьютера оживляют свой экран сами. */
function mountExtensions() {
  const root = app.querySelector('[data-ext-root]');
  if (root) safely(() => extensionSection(root.dataset.extRoot)?.mount?.(root, route.param));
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

  // Раскрытие юнита в дорожной карте
  const toggle = target('[data-toggle-unit]');
  if (toggle) {
    const body = document.querySelector(`[data-unit-body="${toggle.dataset.toggleUnit}"]`);
    if (body) body.hidden = !body.hidden;
    toggle.setAttribute('aria-expanded', String(!!body && !body.hidden));
    return;
  }
  if (target('[data-vocab-filters]')) {
    toggleVocabFilters();
    render();
    return;
  }
  // «Все темы уровня»: показать или снова спрятать темы, кроме текущей и следующей
  const unitsAll = target('[data-units-all]');
  if (unitsAll) {
    const show = unitsAll.getAttribute('aria-expanded') !== 'true';
    document.querySelectorAll(`[data-unit-extra="${unitsAll.dataset.unitsAll}"]`).forEach((el) => { el.hidden = !show; });
    unitsAll.setAttribute('aria-expanded', String(show));
    unitsAll.textContent = show ? 'Скрыть лишние темы' : `Все темы уровня · ${unitsAll.dataset.count || ''}`.trim();
    return;
  }

  // Урок
  const lpPick = target('[data-lp-pick]');
  if (lpPick) {
    if (LessonPractice.pick(lpPick.dataset.lpPick)) render();
    return;
  }
  if (target('[data-lp-play]')) {
    LessonPractice.play();
    return;
  }
  if (target('[data-lp-say]')) {
    LessonPractice.say(render);
    return;
  }
  const lpSelf = target('[data-lp-self]');
  if (lpSelf) {
    if (LessonPractice.selfCheck(lpSelf.dataset.lpSelf === '1')) render();
    return;
  }
  if (target('[data-lp-check]')) {
    if (LessonPractice.checkTyped(document.getElementById('lp-input')?.value)) render();
    return;
  }
  if (target('[data-lp-next]')) {
    if (LessonPractice.next()) {
      render();
      window.scrollTo(0, 0);
    }
    return;
  }
  if (target('[data-lp-retry]')) {
    if (LessonPractice.retry()) render();
    return;
  }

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
  const levelJump = target('[data-roadmap-jump]');
  if (levelJump) {
    document.getElementById(`level-${levelJump.dataset.roadmapJump}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const lcLevel = target('[data-lc-level]');
  if (lcLevel) {
    if (LevelCheck.selectLevelCheck(lcLevel.dataset.lcLevel)) render();
    return;
  }
  if (target('[data-lc-start]')) {
    if (LevelCheck.startLevelCheck()) render();
    return;
  }
  const lcPick = target('[data-lc-pick]');
  if (lcPick) {
    if (LevelCheck.pickLevelCheckAnswer(lcPick.dataset.lcPick)) render();
    return;
  }
  if (target('[data-lc-play]')) {
    if (LevelCheck.playLevelCheckAudio()) render();
    return;
  }
  if (target('[data-lc-next]')) {
    if (LevelCheck.nextLevelCheckQuestion()) {
      render();
      window.scrollTo(0, 0);
    }
    return;
  }
  if (target('[data-lc-back]')) {
    LevelCheck.openLevelCheck();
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
  const scrollTo = target('[data-scroll-to]');
  if (scrollTo) {
    const el = document.getElementById(scrollTo.dataset.scrollTo);
    if (el?.tagName === 'DETAILS') { el.open = true; setReviewOpen(true); }
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const file = e.target.closest('[data-import-file]');
  if (file && file.files?.[0]) {
    doImport(file.files[0], (ok) => {
      if (ok) render();
    });
  }
});

app.addEventListener('input', (e) => {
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

window.addEventListener('hashchange', () => {
  applyRoute(routeTarget(routeFromLocation()));
});

/**
 * Что портал даёт разделам с этого компьютера. Только это: свою разметку
 * раздел строит сам, а в данные портала попадает через эти функции.
 */
const portalApi = Object.freeze({
  // Вкладкой раздел встаёт только во встроенный раздел: учителя — в «Учительскую»
  registerSection: (section) => registerSection(section, { reserved: isBuiltInRoute, parents: APPS.map((item) => item.id) }),
  // Модель без ключа для письма и разговора: отвечает сервер этого компьютера
  registerAiProvider: (provider) => registerAiProvider(provider),
  // Короткая сводка учёбы для преподавателя в ИИ-офисе. Офис отправляет её, только если отметить галочку
  englishSummary: () => englishSummary(),
  navigate: (target) => navigate(String(target)),
  routeHash: (target) => routeHash(String(target)),
  esc,
});

function start() {
  route = routeFromLocation();
  applyRoute(routeTarget(route));

  /**
   * Автосинхронизация: полная перерисовка только когда слияние принесло
   * чужие изменения, иначе обновляем один значок — иначе ре-рендер посреди
   * урока сбивал бы ввод.
   */
  initAutoSync((mergedSomething) => {
    if (mergedSomething) {
      render();
      return;
    }
    const footer = document.querySelector('.topbar-stats');
    if (footer) footer.innerHTML = topbarStats();
  });

  // Очки и серия в верхней панели — сразу после сохранения прогресса: Учительская
  // засчитывает занятия без перерисовки страницы, и счётчик не должен отставать
  onSave(() => {
    const footer = document.querySelector('.topbar-stats');
    if (footer) footer.innerHTML = topbarStats();
  });
}

// ИИ-офис подключается до первой отрисовки: иначе закладка на его раздел
// открывала бы английский. Его код — отдельный кусок сборки: на GitHub Pages
// и на телефоне он даже не загружается.
loadExtensions({
  hostname: window.location.hostname,
  load: () => import('./office/index.js'),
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
