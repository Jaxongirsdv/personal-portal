/**
 * Разделы личного портала — его главное меню.
 *
 * Раздел попадает сюда, только когда он уже работает: пустой экран
 * «скоро будет» в меню только мешает.
 *
 * Главный экран портала — «Учительская», раздел английского: без адреса
 * и по неизвестному адресу открывается её обзор. Внутреннее имя раздела
 * осталось english — на нём держатся адреса, сохранённый прогресс и число
 * карточек в меню. Настройки к разделам не относятся и стоят в меню отдельно.
 *
 * Разделы с этого компьютера (например, ИИ-офис) добавляются в меню
 * после встроенных — только там, где они работают. Раздел с parent
 * в меню не попадает: он вкладка своего хозяина. См. extensions.js.
 *
 * Всё, что не принадлежит порталу, считается английским. Так старые
 * адреса и закладки английского открывают ровно то, что открывали раньше.
 */
import { extensionSection, extensionSections } from './extensions.js';

export const APPS = [{ id: 'english', icon: '🎓', svg: 'teacher', label: 'Учительская' }];

export const SETTINGS = { id: 'settings', icon: '⚙️', svg: 'settings', label: 'Настройки' };

/** Экраны портала. Остальные адреса принадлежат английскому. */
export const PORTAL_ROUTES = ['settings'];

/** Пункты главного меню: встроенные разделы и разделы с этого компьютера, кроме вкладок. */
export function menuApps() {
  const own = extensionSections().filter((section) => !section.parent);
  return [...APPS, ...own.map(({ id, icon, label }) => ({ id, icon, label }))];
}

/** Раздел меню, к которому относится экран: вкладка — к своему хозяину. */
export function appForRoute(routeName) {
  if (PORTAL_ROUTES.includes(routeName)) return routeName;
  const section = extensionSection(routeName);
  return section ? section.parent || section.id : 'english';
}

export function appById(id) {
  return [...menuApps(), SETTINGS].find((app) => app.id === id) || APPS[0];
}

/**
 * Куда ведёт пункт меню. Английский открывается в той программе,
 * в которой человек занимался последним.
 */
export function appHome(appId, activeProgram = 'foundation') {
  const { id } = appById(appId);
  if (id === 'english') return activeProgram === 'exam' ? 'exam' : 'dashboard';
  return id;
}
