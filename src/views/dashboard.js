import { loadState, todayCount } from '../core/storage.js';
import { allVocabIds } from '../data/vocab.js';
import { dueCardIds, stats } from '../core/srs.js';
import { CURRICULUM, allLessons } from '../data/curriculum.js';
import { nextCurriculumStep } from '../core/curriculum-progress.js';
import { insights, vocabSummary } from '../core/analytics.js';
import { dailyPlan } from '../core/daily-plan.js';
import { extensionSection } from '../core/extensions.js';
import { esc, progressBar, plural } from '../core/ui.js';
import { renderProgressDetails } from './progress.js';
// new URL вместо import: так картинку понимает и Vite при сборке, и Node в тестах
const ollieAvatar = new URL('../assets/ollie-avatar.svg', import.meta.url).href;

export function renderDashboard() {
  const state = loadState();
  const ids = allVocabIds();
  const s = stats(ids);
  const due = dueCardIds(ids).length;
  const mistakes = Object.values(state.cards || {}).filter((card) => card.lastLapseAt).length;
  const lessons = allLessons();
  const done = lessons.filter((l) => state.lessons[l.id]).length;
  const next = nextCurriculumStep(state);
  const goal = state.settings.dailyGoal;
  const doneToday = todayCount();
  const goalPct = Math.min(100, (doneToday / goal) * 100);
  const [topInsight] = insights(state);
  const plan = dailyPlan(state);
  const words = vocabSummary(state);
  const [first, ...rest] = plan;
  const classroomLink = extensionSection('classroom') ? '<button class="btn" data-nav="classroom">Продолжить с учителями</button>' : '';

  if (state.onboardingDone !== true) {
    return `
      <section class="onboarding card">
        <div class="onboarding__hero">
          <div>
            <div class="onboarding__eyebrow">ENGLISH PORTAL · ТВОЙ ЛИЧНЫЙ ТРЕНЕР</div>
            <h1>Английский без перегруза</h1>
            <p class="subtitle">Короткие уроки, умные повторения и практика каждый день. Начнём с первого шага и постепенно дойдём до уверенного общения.</p>
          </div>
          <div class="onboarding__mascot">
            <div class="onboarding__speech" lang="en">Hi, I'm Ollie!</div>
            <img src="${ollieAvatar}" alt="Олли — дружелюбный совёнок-наставник" />
          </div>
        </div>
        <div class="onboarding__steps">
          <div><strong>01</strong><span>Изучай уроки по уровням</span></div>
          <div><strong>02</strong><span>Закрепляй слова повторениями</span></div>
          <div><strong>03</strong><span>Тренируй слух, речь и письмо</span></div>
        </div>
        <button class="btn btn-primary btn-lg" data-onboarding-start>Начать обучение <span aria-hidden="true">→</span></button>
        ${classroomLink}
      </section>`;
  }

  return `
    <section class="next-step" aria-label="Следующий шаг">
      <div class="next-step__body">
        <div class="dashboard-kicker">СЛЕДУЮЩИЙ ШАГ · ${esc(first.label)}</div>
        <h1>${esc(first.title)}</h1>
        <p>${esc(first.text)}</p>
        <button class="btn btn-lg next-step__action" data-nav="${esc(first.route)}">${esc(first.action)} <span aria-hidden="true">→</span></button>
      </div>
      <div class="next-step__side">
        <img src="${ollieAvatar}" alt="Олли, совёнок-наставник" />
        <div class="next-step__meta">
          <span><strong>${state.streak}</strong> ${plural(state.streak, 'день', 'дня', 'дней').replace(/^\d+\s/, '')} подряд</span>
          <span><strong>${doneToday}/${goal}</strong> повторений сегодня</span>
        </div>
      </div>
    </section>
    ${classroomLink}

    ${rest.length ? `<section class="daily-plan mb-4" aria-label="Дальше сегодня">
      <div class="dashboard-section-head"><div><div class="dashboard-kicker">ДАЛЬШЕ СЕГОДНЯ</div><h2>Ещё ${rest.length === 1 ? 'один шаг' : 'два шага'}</h2></div></div>
      <div class="daily-plan__list">${rest.map((item, index) => `<article class="daily-plan__item daily-plan__item--${esc(item.kind)}"><span class="daily-plan__number">0${index + 2}</span><div><div class="dashboard-kicker">${esc(item.label)}</div><h3>${esc(item.title)}</h3><p>${esc(item.text)}</p></div><button class="btn" data-nav="${esc(item.route)}">${esc(item.action)}</button></article>`).join('')}</div>
    </section>` : ''}

    <section class="goal-strip${doneToday >= goal ? ' goal-strip--done' : ''}" aria-label="Дневная цель">
      <div class="goal-strip__text"><strong>${doneToday >= goal ? 'Дневная цель выполнена' : `Дневная цель: ${doneToday} из ${goal} повторений`}</strong><span>${doneToday >= goal ? 'Отличный ритм. Завтра продолжим.' : 'Короткие сессии тоже считаются.'}</span></div>
      <div class="goal-strip__bar">${progressBar(goalPct, doneToday >= goal)}</div>
      <strong class="goal-strip__pct">${Math.round(goalPct)}%</strong>
    </section>

    <div class="skill-cards mb-4">
      <button class="skill-card" data-nav="roadmap">
        <span class="skill-card__label">Курс</span>
        <strong>${done}<small> из ${lessons.length} уроков</small></strong>
        <span class="skill-card__hint">${next?.level ? `Сейчас: ${esc(next.level.code)} · ${esc(next.level.title)}` : 'Курс пройден'}</span>
        ${progressBar((done / Math.max(1, lessons.length)) * 100)}
      </button>
      <button class="skill-card" data-nav="vocab">
        <span class="skill-card__label">Слова</span>
        <strong>${words.mastered}<small> выучено</small></strong>
        <span class="skill-card__hint">${words.learning} изучаешь · ${words.unlocked} открыто уроками</span>
        ${progressBar((words.mastered / Math.max(1, words.unlocked)) * 100)}
      </button>
      <button class="skill-card${due ? ' skill-card--due' : ''}" data-nav="${due ? 'review' : 'review-quick'}">
        <span class="skill-card__label">Повторение</span>
        <strong>${due}<small> ${plural(due, 'карточка', 'карточки', 'карточек').replace(/^\d+\s/, '')} ждут</small></strong>
        <span class="skill-card__hint">${mistakes ? `${mistakes} сложных — повтори отдельно` : due ? 'Начни с них — так пройденное не забудется' : 'Очередь чистая'}</span>
        ${progressBar(due ? 0 : 100, !due)}
      </button>
    </div>

    <section class="card dashboard-course">
      <div class="row-between mb-4"><span class="dim">Программа курса</span><strong>${Math.round((done / Math.max(1, lessons.length)) * 100)}%</strong></div>
      ${progressBar((done / Math.max(1, lessons.length)) * 100)}
      <div class="dashboard-levels mt-6">${CURRICULUM.map((lvl) => {
        const total = lvl.units.reduce((count, unit) => count + unit.lessons.length, 0);
        const completed = lvl.units.reduce((count, unit) => count + unit.lessons.filter((lesson) => state.lessons[lesson.id]).length, 0);
        const passed = !!state.milestones?.[lvl.id]?.passed;
        return `<div class="dashboard-level${passed ? ' dashboard-level--done' : completed ? ' dashboard-level--active' : ''}"><span>${esc(lvl.code)}</span><small>${completed}/${total}</small></div>`;
      }).join('')}</div>
      ${topInsight && topInsight.level !== 'ok' ? `<div class="dashboard-insight mt-6"><div><strong>${esc(topInsight.title)}</strong><p>${esc(topInsight.text)}</p></div><button class="btn btn-ghost" data-scroll-to="progress-review">Разобрать</button></div>` : ''}
    </section>

    <section id="progress-review" class="dashboard-review mt-6" aria-label="Разбор прогресса">
      <h2>Разбор</h2>
      <p class="subtitle">Не сколько сделано, а что держится в памяти и куда двигаться дальше.</p>
      ${renderProgressDetails(state)}
    </section>`;
}
