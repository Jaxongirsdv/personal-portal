/**
 * Разделы личного портала — его главное меню.
 *
 * Раздел попадает сюда, только когда он уже работает: пустой экран
 * «скоро будет» в меню только мешает.
 *
 * «Сегодня» — общий экран, который собирает главное из всех разделов.
 * Настройки к разделам не относятся и стоят в меню отдельно.
 *
 * Разделы с этого компьютера (например, ИИ-офис) добавляются в меню
 * после встроенных — только там, где они работают. См. extensions.js.
 *
 * Всё, что не принадлежит порталу, считается английским. Так старые
 * адреса и закладки английского открывают ровно то, что открывали раньше.
 */
import { extensionSection, extensionSections } from './extensions.js';

export const APPS = [
  { id: 'home', icon: '☀️', label: 'Сегодня' },
  { id: 'english', icon: '🎓', label: 'Английский' },
  { id: 'notes', icon: '🧠', label: 'Заметки' },
];

export const SETTINGS = { id: 'settings', icon: '⚙️', label: 'Настройки' };

/** Экраны портала. Остальные адреса принадлежат английскому. */
export const PORTAL_ROUTES = ['home', 'notes', 'settings'];

/** Пункты главного меню: встроенные разделы и разделы с этого компьютера. */
export function menuApps() {
  return [...APPS, ...extensionSections().map(({ id, icon, label }) => ({ id, icon, label }))];
}

export function appForRoute(routeName) {
  if (PORTAL_ROUTES.includes(routeName)) return routeName;
  return extensionSection(routeName) ? routeName : 'english';
}

export function appById(id) {
  return [...menuApps(), SETTINGS].find((app) => app.id === id) || APPS[0];
}

/**
 * Куда ведёт пункт меню. Английский открывается в той программе,
 * в которой человек занимался последним.
 */
export function appHome(appId, activeProgram = 'foundation') {
  if (appId === 'english') return activeProgram === 'exam' ? 'exam' : 'dashboard';
  return appById(appId).id;
}
