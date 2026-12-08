/**
 * Общий каркас портала: главное меню и меню «Учительской» (английского).
 *
 * Разметка собирается здесь, а не в main.js, чтобы её можно было проверить
 * тестами без браузера.
 *
 * Уровней навигации не больше трёх, и каждый живёт в своём месте:
 *   1. разделы портала — верхняя панель;
 *   2. экраны «Учительской» — вкладки над содержимым, рядом выбор программы
 *      (на телефоне эти вкладки — нижняя панель);
 *   3. режимы внутри «Курса» и «Практики» — маленькие вкладки под ними.
 */
import { SETTINGS, appHome, menuApps } from './apps.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

/** Встроенный пункт — SVG из общего набора; раздел с компьютера — свой значок, экранированный. */
const itemIcon = (item) => (item.svg ? icon(item.svg) : esc(item.icon));
import { navigationForProgram, primarySection, sectionTabs } from './navigation.js';

const badge = (count) => (count ? `<span class="badge">${count}</span>` : '');

// aria-label: на телефоне подпись пункта скрыта, и без него кнопка осталась бы безымянной
function menuItem(item, target, active, extra = '') {
  return `<button class="nav-item${active ? ' active' : ''}${extra}" data-nav="${target}" aria-label="${esc(item.label)}"${active ? ' aria-current="page"' : ''}>`;
}

/**
 * Главное меню. У английского — число карточек к повторению: оно зовёт
 * заниматься, даже когда открыт другой раздел.
 */
export function renderMainMenu({ activeApp, activeProgram, due = 0 }) {
  // Подписи разделов с компьютера приходят с локального сервера — экранируем и их
  // Один раздел — переключать нечего: кнопка только занимала бы место
  const apps = menuApps();
  const sections = apps.length < 2 ? '' : apps.map((app) => `${menuItem(app, appHome(app.id, activeProgram), app.id === activeApp)}
      <span aria-hidden="true">${itemIcon(app)}</span><span>${esc(app.label)}</span>${app.id === 'english' ? badge(due) : ''}
    </button>`).join('');
  const settings = `${menuItem(SETTINGS, SETTINGS.id, activeApp === SETTINGS.id, ' nav-item--settings')}
      <span aria-hidden="true">${itemIcon(SETTINGS)}</span><span>${SETTINGS.label}</span>
    </button>`;
  return `<nav class="main-menu" aria-label="Разделы портала">${sections}${settings}</nav>`;
}

/** Режимы внутри «Курса» и «Практики». */
export function renderSectionTabs(routeName) {
  const tabs = sectionTabs(routeName);
  if (!tabs.length) return '';
  return `<nav class="section-tabs" aria-label="Режим">
    ${tabs.map((tab) => `<button class="section-tab${routeName === tab.id ? ' active' : ''}" data-nav="${tab.id}">${tab.label}</button>`).join('')}
  </nav>`;
}

/** Меню «Учительской». Экзамен — финальный блок курса, не отдельная программа. */
/** Разделы английского одной полоской — в шапке на компьютере, нижняя панель на телефоне. */
export function renderEnglishTabs({ routeName, activeProgram, due = 0 }) {
  const activeSection = primarySection(routeName);
  // Вкладки с компьютера подписывает локальный сервер — экранируем, как в главном меню
  const tabs = navigationForProgram(activeProgram).map((item) => {
    const active = item.id === activeSection;
    return `<button class="subnav__tab${active ? ' active' : ''}" data-nav="${esc(item.id)}"${active ? ' aria-current="page"' : ''}>
      <span aria-hidden="true">${itemIcon(item)}</span><span>${esc(item.label)}</span>${item.id === 'dashboard' ? badge(due) : ''}
    </button>`;
  }).join('');

  return `<nav class="subnav" aria-label="Учительская">
      <div class="subnav__tabs">${tabs}</div>
    </nav>`;
}

export function renderEnglishNav(options) {
  return `${renderEnglishTabs(options)}
    ${renderSectionTabs(options.routeName)}`;
}
