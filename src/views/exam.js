import { loadState } from '../core/storage.js';
import { b2Sprint, B2_EXAM_DATE } from '../core/b2-sprint.js';
import { B2_SKILLS, diagnosticReport } from '../core/b2-diagnostic.js';
import { skillTrainingSummary } from '../core/b2-training.js';
import { b2DailyFocus, examProfile, examReadiness, skillName } from '../core/b2-readiness.js';
import { B2_OBJECTIVE_PARTS } from '../data/b2-multilevel.js';
import { B2_WRITING_PARTS } from '../data/b2-writing.js';
import { foundationSupportFor } from '../core/program-bridge.js';
import { esc, progressBar } from '../core/ui.js';
import { CURRICULUM, allLessons } from '../data/curriculum.js';

const SKILL_META = {
  Reading: { icon: 'R', text: '5 частей, 35 заданий, 60 минут.', route: 'b2-reading' },
  Listening: { icon: 'L', text: '6 частей, 35 заданий, два прослушивания.', route: 'b2-listening' },
  Writing: { icon: 'W', text: 'Два email и текст для онлайн-издания.', route: 'b2-writing' },
  Speaking: { icon: 'S', text: 'Запись ответа, аргументы, пример и вывод.', route: 'b2-speaking' },
};

function context() {
  const state = loadState();
  const sprint = b2Sprint();
  const mock = state.b2Mock || {};
  const completed = mock.completed || {};
  const scores = mock.scores || {};
  const done = B2_SKILLS.filter((skill) => completed[skill]).length;
  const report = done === B2_SKILLS.length ? diagnosticReport(scores) : null;
  const readiness = examReadiness(state);
  const profile = examProfile(state);
  const dailyFocus = b2DailyFocus(state);
  const examDate = new Date(`${B2_EXAM_DATE}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return { state, sprint, completed, scores, done, report, readiness, profile, dailyFocus, examDate };
}

/**
 * Шапка программы. До экзамена справа обратный отсчёт; после даты экзамена
 * прочерк «цикл завершён» ничего не говорил — вместо него показываем,
 * сколько навыков уже держат уровень B2.
 */
function hero({ sprint, examDate, profile }, title, text) {
  const side = sprint.examPassed
    ? `<strong>${profile.confirmed}<small>/${profile.total}</small></strong><span>навыков на B2</span>`
    : `<strong>${sprint.daysLeft}</strong><span>дней до ${esc(examDate)}</span>`;
  return `<header class="exam-hero"><div><div class="dashboard-kicker">ЭКЗАМЕН · ФИНАЛ КУРСА</div><h1>${esc(title)}</h1><p>${esc(text)}</p></div><div class="exam-countdown">${side}</div></header>`;
}

/** Отчёт по навыкам: уровень каждого навыка отдельно, без общего среднего. */
function skillReport(profile) {
  const verdict = profile.passed
    ? 'B2 подтверждён по всем навыкам'
    : profile.measured ? 'B2 пока не подтверждён' : 'Пока нет результатов';
  const note = !profile.measured
    ? 'Пройди хотя бы одну часть любого навыка — здесь появится его уровень.'
    : profile.passed
      ? 'Каждый навык прошёл все части и набрал не меньше 70%.'
      : `${profile.strongest ? `Сильная сторона — ${profile.strongest.name.toLowerCase()}. ` : ''}Следующий шаг — ${profile.weakest.name.toLowerCase()}.`;
  return `<section class="skill-report card">
    <div class="skill-report__head">
      <div><div class="dashboard-kicker">РЕЗУЛЬТАТ ПРОВЕРКИ · CEFR</div><h2>${verdict}</h2><p>${esc(note)}</p></div>
      ${profile.passed ? '' : `<button class="btn btn-primary" data-nav="${esc(profile.weakest.route)}">Тренировать: ${esc(profile.weakest.name)}</button>`}
    </div>
    <div class="skill-report__rows">${profile.skills.map((item) => `<button class="skill-report__row" data-nav="${esc(item.route)}">
      <span class="skill-report__name">${esc(item.name)}</span>
      <span class="skill-report__bar">${progressBar(item.level ? item.score : 0, item.level === 'B2')}</span>
      <span class="skill-report__meta">${item.completed}/${item.total} частей${item.level ? ` · ${item.score}%` : ''}</span>
      <strong class="skill-report__level skill-report__level--${item.level === 'B2' ? 'ok' : item.level ? 'low' : 'none'}">${item.level ? esc(item.level) : '—'}</strong>
    </button>`).join('')}</div>
    <p class="faint skill-report__disclaimer">Внутренняя оценка сайта по тренировочным заданиям, не официальный сертификат. Письмо и говорение оцениваются самопроверкой.</p>
  </section>`;
}

function baseBridge() {
  return `<section class="exam-base-bridge mt-6"><div><div class="dashboard-kicker">НУЖНО УКРЕПИТЬ ЯЗЫК?</div><h2>Вернуться к курсу</h2><p>Уроки, словарь и обычная практика тренируют язык, но не засчитываются как экзаменационные задания.</p></div><button class="btn" data-nav="roadmap">К курсу</button></section>`;
}

function focusedBaseBridge(skill) {
  const support = foundationSupportFor(skill);
  if (!support) return '';
  return `<section class="exam-base-bridge exam-base-bridge--focused"><div><div class="dashboard-kicker">ТОЧЕЧНАЯ ПОДДЕРЖКА ИЗ КУРСА</div><h2>${esc(support.title)}</h2><p>${esc(support.text)} Обычная тренировка не изменит результат экзамена — после неё вернись к экзаменационной части.</p></div><button class="btn" data-nav="${esc(support.route)}">Открыть тренировку</button></section>`;
}

function diagnosticCard({ done, report }) {
  return `<section class="exam-diagnostic card"><div><div class="dashboard-kicker">ДИАГНОСТИКА</div><h2>${report ? esc(report.readiness.title) : 'Определи стартовый уровень навыков'}</h2><p class="faint">${report ? `Результат ${report.overall}%. Главный фокус: ${esc(report.weakest)}.` : `${done} из 4 частей завершено. Это короткая проверка перед основными тренировками.`}</p></div><div class="exam-diagnostic__progress"><strong>${report ? `${report.overall}%` : `${done}/4`}</strong>${progressBar(report ? report.overall : done * 25, !!report && report.overall >= 70)}</div><button class="btn btn-primary" data-nav="b2-mock">${done ? 'Продолжить' : 'Начать диагностику'}</button></section>`;
}

function fullMockCard(readiness) {
  const completed = Object.values(readiness.skills).reduce((sum, item) => sum + item.completed, 0);
  return `<section class="exam-full-mock card"><div><div class="dashboard-kicker">ПОЛНАЯ РЕПЕТИЦИЯ</div><h2>Письменный блок и Speaking</h2><p class="faint">Чтение, аудирование и письмо идут под лимитом 2:45. Говорение записывается отдельно.</p></div><div class="exam-diagnostic__progress"><strong>${completed}/14</strong>${progressBar((completed / 14) * 100, readiness.ready)}</div><button class="btn" data-nav="b2-full-mock">Открыть пробник</button></section>`;
}

function skillCard(state, completed, scores, skill) {
  const item = SKILL_META[skill];
  const parts = B2_OBJECTIVE_PARTS[skill] || (skill === 'Writing' ? B2_WRITING_PARTS : null);
  const training = parts ? skillTrainingSummary(state, skill, parts) : null;
  const speaking = state.b2Training?.Speaking?.recording;
  const score = training?.completed
    ? `${training.percent}%`
    : skill === 'Speaking' && speaking
      ? `${speaking.lastScore ?? speaking.score ?? 0}%`
      : completed[skill]
        ? `${scores[skill] ?? 0}%`
        : '→';
  const detail = training?.completed ? `${training.completed}/${training.total} частей` : skill === 'Speaking' && speaking ? 'запись сохранена' : '';
  return `<button class="exam-skill" data-nav="${item.route}"><span>${item.icon}</span><div><h3>${skillName(skill)}</h3><p>${item.text}</p>${detail ? `<small>${detail}</small>` : ''}</div><strong>${score}</strong></button>`;
}

/** Экзамен — финал курса: задания открываются после проверки уровня B2. */
export function isExamOpen(state = loadState()) {
  const last = CURRICULUM[CURRICULUM.length - 1];
  return !!state.milestones?.[last.id]?.passed;
}

/** Экран вместо заданий, пока экзамен закрыт: что в нём будет и сколько осталось. */
export function renderExamLocked() {
  const state = loadState();
  const lessons = allLessons();
  const done = lessons.filter((lesson) => state.lessons[lesson.id]).length;
  const last = CURRICULUM[CURRICULUM.length - 1];
  return `<header class="exam-hero"><div><div class="dashboard-kicker">ЭКЗАМЕН · ФИНАЛ КУРСА</div><h1>Экзамен откроется после ${esc(last.code)}</h1><p>Сначала пройди уроки курса и проверку уровня ${esc(last.code)}. Здесь можно заранее посмотреть, из чего состоит экзамен.</p></div></header>
    <section class="card exam-locked mt-4">
      <div class="row-between mb-4"><span class="dim">Пройдено уроков курса</span><strong>${done} из ${lessons.length}</strong></div>
      ${progressBar((done / Math.max(1, lessons.length)) * 100)}
      <p class="faint mt-4">Осталось: ${lessons.length - done} уроков и проверка уровня ${esc(last.code)}.</p>
    </section>
    <h2 class="mt-6">Что будет на экзамене</h2>
    <div class="exam-locked__skills">${B2_SKILLS.map((skill) => `<div class="exam-skill exam-skill--preview"><span>${SKILL_META[skill].icon}</span><div><h3>${skillName(skill)}</h3><p>${SKILL_META[skill].text}</p></div></div>`).join('')}</div>
    <p class="faint mt-4">Плюс короткая диагностика, полный пробник и отчёт о готовности по каждому навыку.</p>
    <button class="btn btn-primary mt-4" data-nav="roadmap">Продолжить курс →</button>`;
}

export function renderExam() {
  const data = context();
  const { sprint, readiness, dailyFocus, examDate } = data;
  const next = readiness.focus;
  return `${hero(data, 'Экзамен сегодня', 'Финальный блок курса: экзаменационный формат, время и четыре навыка. Уроки сюда не засчитываются.')}
    <section class="exam-today exam-today--adaptive"><div class="exam-today__date">СЕГОДНЯ · ${esc(skillName(dailyFocus.skill))}</div><div><span>${dailyFocus.kind === 'repair' ? 'СНАЧАЛА ИСПРАВЬ ПРОБЕЛ' : dailyFocus.kind === 'coverage' ? 'ЗАКРОЙ ФОРМАТ' : 'УКРЕПИ РЕЗУЛЬТАТ'}</span><h2>${esc(dailyFocus.title)}</h2><p>${esc(dailyFocus.text)}</p></div><button class="btn btn-primary" data-nav="${esc(dailyFocus.route)}">${esc(dailyFocus.action)}</button></section>
    ${next.route === dailyFocus.route ? '' : `<section class="exam-focus card"><div><div class="dashboard-kicker">АДАПТИВНЫЙ СЛЕДУЮЩИЙ ШАГ</div><h2>${readiness.ready ? `Укрепить: ${esc(skillName(next.skill))}` : `Продолжить: ${esc(skillName(next.skill))}`}</h2><p class="faint">${readiness.ready ? `Сейчас это самый слабый навык: ${next.score}%.` : `Завершено ${next.completed} из ${next.total} обязательных частей.`}</p></div><button class="btn" data-nav="${next.route}">Начать тренировку</button></section>`}
    <div class="exam-home-links mt-4"><button class="card" data-nav="exam-skills"><span>01</span><strong>Навыки</strong><small>Чтение, аудирование, письмо, говорение</small></button><button class="card" data-nav="exam-mocks"><span>02</span><strong>Пробники</strong><small>Диагностика и полная репетиция</small></button><button class="card" data-nav="exam-readiness"><span>03</span><strong>Готовность</strong><small>Результат и слабейший навык</small></button></div>
    ${baseBridge()}`;
}

export function renderExamSkills() {
  const data = context();
  const { state, completed, scores } = data;
  return `${hero(data, 'Экзаменационные навыки', 'Тренируй каждый навык в полном формате. Только эти результаты формируют карту готовности.')}
    <div class="dashboard-section-head"><div><div class="dashboard-kicker">ЧЕТЫРЕ НАВЫКА</div><h2>Тренировать по отдельности</h2></div><span>последняя попытка</span></div>
    <div class="exam-skills">${B2_SKILLS.map((skill) => skillCard(state, completed, scores, skill)).join('')}</div>
    <section class="exam-mode-note mt-6"><strong>Здесь учитываются только экзаменационные тренировки.</strong><span>Обычное чтение, письмо и аудирование из уроков курса не закрывают эти части.</span></section>
    ${baseBridge()}`;
}

export function renderExamMocks() {
  const data = context();
  return `${hero(data, 'Пробники B2', 'Диагностика определяет стартовый фокус. Полная репетиция проверяет темп и устойчивость под временем.')}${diagnosticCard(data)}${fullMockCard(data.readiness)}<p class="faint mt-4">Диагностика короче полного формата. Для оценки готовности используй полную репетицию.</p>`;
}

function weakAttempts(state) {
  const items = [];
  for (const skill of B2_SKILLS) {
    const parts = B2_OBJECTIVE_PARTS[skill] || (skill === 'Writing' ? B2_WRITING_PARTS : [{ id: 'recording', title: 'Запись ответа' }]);
    const stored = state.b2Training?.[skill] || {};
    for (const part of parts) {
      const result = stored[part.id];
      if (!result) continue;
      const score = result.lastScore ?? result.score ?? 0;
      if (score < 70) items.push({ skill, title: part.title || 'Запись ответа', score, route: SKILL_META[skill].route, at: result.at });
    }
  }
  return items.sort((a, b) => a.score - b.score || (b.at || '').localeCompare(a.at || ''));
}

export function renderExamErrors() {
  const data = context();
  const { state } = data;
  const weak = weakAttempts(state);
  const weakest = weak[0];
  return `${hero(data, 'Экзаменационные ошибки', 'Здесь собраны только слабые части экзаменационных тренировок. Ошибки словаря и уроков — в «Сегодня», в подробном разборе.')}
    ${weak.length ? `<div class="exam-error-list">${weak.map((item) => `<article class="card"><div><span>${esc(skillName(item.skill))}</span><h2>${esc(item.title)}</h2><p>Последний результат ниже порога 70%.</p></div><strong>${item.score}%</strong><button class="btn btn-primary" data-nav="${item.route}">Повторить часть</button></article>`).join('')}</div>${focusedBaseBridge(weakest.skill)}` : `<section class="empty card"><div class="empty-icon">✓</div><h2>Слабые части пока не найдены</h2><p>Пройди диагностику или одну из экзаменационных тренировок — результаты ниже 70% появятся здесь.</p><button class="btn btn-primary mt-4" data-nav="exam-mocks">Открыть пробники</button></section>`}`;
}

export function renderExamReadiness() {
  const data = context();
  return `${hero(data, 'Готовность к B2', 'Уровень по каждому навыку отдельно: B2 подтверждается, только если его держат все четыре.')}
    ${skillReport(data.profile)}`;
}
