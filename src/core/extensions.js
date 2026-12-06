/**
 * Разделы с этого компьютера.
 *
 * Некоторым разделам нужен сервер на самом компьютере: ИИ-офису, например,
 * чтобы запускать агентов. Такой сервер может открывать весь портал и рядом
 * с ним отдавать файл extensions.js со своими разделами.
 *
 * Портал ищет этот файл, только когда открыт с этого компьютера (localhost).
 * На GitHub Pages и на телефоне таких разделов нет, и в меню они не
 * появляются: пустых разделов портал не показывает.
 *
 * Модуль ничего не импортирует, поэтому им могут пользоваться и меню,
 * и маршруты, не замыкаясь друг на друга.
 */

const ID = /^[a-z][a-z0-9-]{1,23}$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOAD_TIMEOUT = 3000;

const sections = new Map();

/** Открыт ли портал с этого компьютера. */
export function isLocalHost(hostname) {
  return LOCAL_HOSTS.has(String(hostname || '').toLowerCase());
}

/**
 * Подключает раздел. reserved(id) отвечает, занято ли имя встроенным экраном:
 * встроенные разделы раздел с компьютера подменить не может.
 *
 * Что описывает раздел:
 * - id, icon, label — пункт меню и адрес #/<id>;
 * - render(param) — разметка экрана строкой;
 * - mount(root, param) — оживить экран после отрисовки, root — его контейнер;
 * - unmount() — портал уходит с раздела;
 * - homeCard() — карточка на «Сегодня», mountHomeCard(el) — оживить её.
 */
export function registerSection(section, { reserved = () => false } = {}) {
  const id = String(section?.id ?? '');
  if (!ID.test(id) || reserved(id) || sections.has(id)) {
    throw new Error(`Раздел «${id}» не подключить: имя недопустимо или уже занято`);
  }
  if (typeof section.render !== 'function') {
    throw new Error(`Раздел «${id}» не подключить: у него нет render()`);
  }
  const optional = (name) => (typeof section[name] === 'function' ? section[name] : null);
  sections.set(id, Object.freeze({
    id,
    icon: String(section.icon || '🧩'),
    label: String(section.label || id),
    render: section.render,
    mount: optional('mount'),
    unmount: optional('unmount'),
    homeCard: optional('homeCard'),
    mountHomeCard: optional('mountHomeCard'),
  }));
}

export function extensionSections() {
  return [...sections.values()];
}

export function extensionSection(id) {
  return sections.get(id) || null;
}

/** Только для тестов: начать с пустого списка. */
export function resetExtensions() {
  sections.clear();
}

/**
 * Загружает разделы с этого компьютера и отвечает, подключились ли они.
 *
 * Файла нет — обычный случай: так открыт портал на GitHub Pages
 * или при разработке. Поэтому отсутствие файла молча оставляет портал
 * обычным. Сломанный раздел тоже не должен ронять портал: ошибка
 * уходит в консоль, остальное работает.
 */
export async function loadExtensions({ hostname, url, api, load = (href) => import(/* @vite-ignore */ href), timeout = LOAD_TIMEOUT }) {
  if (!isLocalHost(hostname)) return false;

  let timer;
  const expire = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeout); });
  try {
    let module;
    try {
      // Завис сервер — портал всё равно открывается, просто без его разделов
      module = await Promise.race([load(url), expire]);
    } catch {
      return false;
    }
    if (typeof module?.default !== 'function') return false;
    try {
      await module.default(api);
      return true;
    } catch (err) {
      console.error('Раздел с этого компьютера не подключился:', err);
      return false;
    }
  } finally {
    clearTimeout(timer);
  }
}
