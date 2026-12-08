// «Рабочий центр» внутри ИИ-офиса: вкладки «Задачи», «Материалы» и «Инструменты» и общий поиск.
//
// Раньше центр был отдельной страницей во фрейме. Теперь его экраны — часть офиса в оформлении
// портала, а данные прежние: сервер портала (server/center) отдаёт каталог, задачи, файлы
// материалов и страницы инструментов. Содержимое центра личное и лежит вне портала,
// поэтому без него этих вкладок нет.
//
// Экран строится через DOM и textContent, а не строкой разметки: названия и тексты приходят
// из личного содержимого и из задач и не должны становиться разметкой. Исключение — итог
// команды: это Markdown отчёта, и его показывает безопасный рендерер офиса (md.js экранирует
// всё, кроме своей разметки, а ссылки допускает только http и https).
//
// Карточки (проект, задача, резервная копия) и просмотр материала — окна <dialog> в body:
// портал перерисовывает свою страницу при каждом переходе, а открытое окно переживает это.

import { md } from './md.js';

const STATUSES = ['Открыта', 'В работе', 'Готово'];
const STATUS_CLASS = { 'Открыта': 'open', 'В работе': 'running', 'Готово': 'done' };
// Направления материалов: значок и цвет кружка. Неизвестное направление — серая папка
const AREAS = {
  'Производство': ['🏭', '#2f8f83'],
  'Английский': ['📘', '#e56f51'],
  'Лаборатория': ['🧪', '#4a7fb5'],
  'ИИ и автоматизация': ['🤖', '#c98228'],
  'Личное': ['🗂️', '#9a6a9a'],
};
const OTHER_AREA = ['📁', '#8d857a'];
const RESULTS_CHANNEL = 'work-center-results';

const plural = new Intl.PluralRules('ru');
const countLabel = (n, one, few, many) => `${n} ${({ one, few, many })[plural.select(n)] || many}`;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function button(label, cls, action) {
  const b = el('button', cls, label || undefined);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

function dateText(value, options) {
  const date = value ? new Date(`${value}T12:00:00`) : new Date();
  return Number.isNaN(date.valueOf()) ? '' : date.toLocaleDateString('ru-RU', options || { day: 'numeric', month: 'short' });
}

async function api(path, options) {
  let response;
  try {
    response = await fetch(path, { cache: 'no-store', ...options });
  } catch {
    throw new Error('Сервер не отвечает. Проверь, запущен ли портал («Открыть портал.cmd»).');
  }
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    const err = new Error(typeof details?.error === 'string' ? details.error : 'Не удалось выполнить действие.');
    err.status = response.status;
    throw err;
  }
  return response.json();
}

const jsonRequest = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Есть ли на этом компьютере содержимое центра. */
export async function centerAvailable() {
  try {
    return (await api('/api/center/status')).available === true;
  } catch {
    return false;
  }
}

/**
 * Экраны центра. portal — что даёт портал (routeHash); team — команда офиса: list() — её
 * поручения ({ id, task, status, createdAt, taskId }), assign(task) — дать поручение по задаче.
 * el — контейнер, который офис ставит на место вкладки. show(tab) рисует вкладку,
 * search(query, assignments) — результаты поиска, close() закрывает окна, когда офис уходит.
 *
 * Задача — главное: поручения команды видны в карточке своей задачи, и новое поручение
 * даётся из карточки (team.assign).
 */
export function createWork(portal, team = { list: () => [], assign: () => {} }) {
  const box = el('div', 'work');
  const state = { projects: [], tasks: [], legacy: new Map(), area: '', status: '', ready: false, loading: null, error: '' };
  const materials = new Map(); // id материала → материал
  const owners = new Map(); // id материала → проект каталога
  // Материалы с отметкой «можно отправлять в Claude»: только их текст можно приложить к поручению
  const cloud = new Set();
  let view = { tab: 'tasks', query: '', assignments: [] };

  const project = (id) => owners.get(id);
  const itemsOf = (p) => p.sections.flatMap((section) => section.materials);
  const belongsTo = (t, p) => project(t.project_id) === p || (t.materials || []).some((r) => project(r.material_id) === p);
  const refTitle = (r) => r.title || materials.get(r.material_id)?.title || r.material_id;
  const runsOf = (taskId) => team.list().filter((run) => run.taskId === taskId);
  // Инструмент — материал со своей страницей-приложением. Разделы портала (английский, сам офис) — не инструменты
  const isTool = (m) => !m.portal && (m.library || []).some((f) => f.kind === 'app');

  // ---------- Окна ----------

  const modal = el('dialog', 'work-dialog');
  modal.setAttribute('aria-labelledby', 'work-dialog-title');
  const modalBody = el('div', 'work-dialog__body');
  modal.append(modalBody);
  const viewer = el('dialog', 'work-dialog work-dialog--viewer');
  viewer.setAttribute('aria-labelledby', 'work-viewer-title');
  const viewerBody = el('div', 'work-dialog__body');
  viewer.append(viewerBody);
  const notice = el('div', 'work-notice');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  document.body.append(modal, viewer, notice);

  let dirty = false;
  let busy = false;
  let refreshOpenResults = null;
  let noticeTimer;

  function notify(message) {
    notice.textContent = message;
    notice.classList.add('shown');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.textContent = ''; notice.classList.remove('shown'); }, 4500);
  }

  /** Закрывает карточку. Несохранённые правки теряются только с согласия. */
  function closeDialog(force = false) {
    if (!modal.open) return true;
    if (busy && !force) return false;
    if (dirty && !force && !confirm('Закрыть карточку и потерять несохранённые изменения?')) return false;
    dirty = false;
    refreshOpenResults = null;
    modal.close();
    return true;
  }

  function dialog(title) {
    refreshOpenResults = null;
    dirty = false;
    busy = false;
    const head = el('div', 'work-dialog__head');
    const h = el('h2', '', title);
    h.id = 'work-dialog-title';
    const close = button('✕', 'icon-button', () => closeDialog());
    close.setAttribute('aria-label', 'Закрыть');
    head.append(h, close);
    modalBody.replaceChildren(head);
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    return modalBody;
  }

  modal.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
  viewer.addEventListener('close', () => viewerBody.replaceChildren());
  window.addEventListener('beforeunload', (e) => {
    if (dirty && modal.open) { e.preventDefault(); e.returnValue = ''; }
  });
  // Тренажёр сохранил результат в задачу — открытая карточка показывает его сразу
  window.addEventListener('focus', () => refreshOpenResults?.());
  if ('BroadcastChannel' in window) {
    const bus = new BroadcastChannel(RESULTS_CHANNEL);
    bus.onmessage = (event) => refreshOpenResults?.(event.data?.task);
  }

  // ---------- Данные ----------

  function load() {
    state.loading ??= (async () => {
      try {
        const [catalog, tasks] = await Promise.all([api('/api/center/catalog'), api('/api/center/tasks')]);
        const projects = catalog?.projects;
        if (!Array.isArray(projects) || !Array.isArray(tasks)) throw new Error('Сервер вернул неожиданные данные.');
        state.legacy = new Map(Object.entries(catalog.legacy || {}));
        cloud.clear();
        for (const id of Array.isArray(catalog.cloud) ? catalog.cloud : []) cloud.add(id);
        materials.clear();
        owners.clear();
        for (const p of projects) {
          for (const item of itemsOf(p)) {
            materials.set(item.id, item);
            owners.set(item.id, p);
          }
        }
        state.projects = projects;
        state.tasks = tasks;
        state.ready = true;
        state.error = '';
      } catch (err) {
        state.error = err.message;
      } finally {
        state.loading = null;
      }
      render();
    })();
    return state.loading;
  }

  /** Задачи могли измениться в другой вкладке или в тренажёре: тихо сверяемся с сервером. */
  async function refreshTasks() {
    if (!state.ready) return;
    try {
      const tasks = await api('/api/center/tasks');
      if (!Array.isArray(tasks) || JSON.stringify(tasks) === JSON.stringify(state.tasks)) return;
      state.tasks = tasks;
      render();
    } catch { /* список остаётся прежним, пока сервер недоступен */ }
  }

  // ---------- Общие куски экрана ----------

  function head(title, sub, actions = []) {
    const row = el('header', 'office-head');
    const text = el('div');
    text.append(el('h1', '', title));
    if (sub) text.append(el('p', 'subtitle', sub));
    row.append(text);
    if (actions.length) {
      const side = el('div', 'office-head__actions');
      side.append(...actions);
      row.append(side);
    }
    return row;
  }

  function sectionHead(title, count) {
    const h = el('h2', 'work-section-title', title);
    if (typeof count === 'number') h.append(el('span', 'work-count', count));
    return h;
  }

  function appendList(parent, title, count, child) {
    const section = el('section', 'work-block');
    section.append(sectionHead(title, count), child);
    parent.append(section);
  }

  function filters(items, active, pick, label) {
    const wrap = el('div', 'section-tabs work-filters');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', label);
    for (const [key, text] of items) {
      const b = button(text, `section-tab${key === active ? ' active' : ''}`, () => pick(key));
      b.setAttribute('aria-pressed', String(key === active));
      wrap.append(b);
    }
    return wrap;
  }

  function areaMark(area) {
    const [symbol, color] = AREAS[area] || OTHER_AREA;
    const mark = el('span', 'office-av', symbol);
    mark.style.setProperty('--c', color);
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }

  function listTasks(tasks, showNextStep = false) {
    if (!tasks.length) return el('p', 'office-empty', 'Задач пока нет.');
    const list = el('div', 'work-list');
    for (const t of tasks) {
      const row = button('', 'work-row', () => editTask(t));
      const body = el('span', 'work-row__main');
      body.append(el('strong', '', t.title));
      const runs = runsOf(t.id).length;
      const details = [project(t.project_id)?.title, t.due_date && `До ${dateText(t.due_date)}`,
        runs && `🤖 ${countLabel(runs, 'поручение', 'поручения', 'поручений')}`].filter(Boolean).join(' · ');
      if (details) body.append(el('small', '', details));
      if (showNextStep && t.next_step?.trim()) body.append(el('span', 'work-row__next', `Дальше — ${t.next_step.trim()}`));
      if ((t.results || []).some((r) => r.tool === 'team' && r.next?.state === 'proposed')) {
        body.append(el('span', 'work-row__proposal', '💡 Директор предложил следующий шаг — открой карточку'));
      }
      row.append(body, el('span', `office-badge ${STATUS_CLASS[t.status] || ''}`, t.status), el('span', 'work-row__arrow', '→'));
      list.append(row);
    }
    return list;
  }

  function projectCards(items, hits = new Map()) {
    if (!items.length) return el('p', 'office-empty', 'Проектов не найдено.');
    const wrap = el('div', 'work-cards');
    for (const p of items) {
      const hit = hits.get(p.id);
      const card = button('', 'work-card', () => showProject(p, hit?.id));
      const contents = itemsOf(p);
      const caption = contents.length === 1 ? contents[0].status : countLabel(contents.length, 'материал', 'материала', 'материалов');
      card.append(areaMark(p.area), el('strong', '', p.title), el('small', '', [p.area, caption].filter(Boolean).join(' · ')));
      if (hit && hit.title !== p.title) card.append(el('small', 'work-card__hit', `Найдено: ${hit.title}`));
      wrap.append(card);
    }
    return wrap;
  }

  function assignmentList(runs) {
    if (!runs.length) return el('p', 'office-empty', 'Поручений не найдено.');
    const list = el('div', 'work-list');
    for (const run of runs) {
      const link = el('a', 'work-row');
      link.href = portal.routeHash(`office:${run.id}`);
      // Из карточки задачи — к поручению: карточка закрывается (с вопросом, если есть правки)
      link.addEventListener('click', (e) => { if (!closeDialog()) e.preventDefault(); });
      const body = el('span', 'work-row__main');
      body.append(el('strong', '', String(run.task || '').slice(0, 160)));
      const at = new Date(run.createdAt);
      if (!Number.isNaN(at.valueOf())) body.append(el('small', '', at.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
      const label = { running: 'В работе', done: 'Готово', error: 'Ошибка' }[run.status] || run.status;
      link.append(body, el('span', `office-badge ${run.status === 'running' || run.status === 'done' || run.status === 'error' ? run.status : ''}`, label), el('span', 'work-row__arrow', '→'));
      list.append(link);
    }
    return list;
  }

  // ---------- Вкладки ----------

  function renderTasks() {
    const count = (status) => state.tasks.filter((t) => t.status === status).length;
    box.append(head('Задачи', 'Карточки работы: материалы, ход работы и результаты тренажёров.', [
      button('Резервная копия', 'btn btn-ghost', showBackup),
      button('+ Новая задача', 'btn btn-primary', () => editTask()),
    ]));
    box.append(filters(
      [['', `Все · ${state.tasks.length}`], ...STATUSES.map((s) => [s, `${s} · ${count(s)}`])],
      state.status,
      (x) => { state.status = x; render(); },
      'Статус задач',
    ));
    box.append(listTasks(state.tasks.filter((t) => !state.status || t.status === state.status), true));
  }

  function renderMaterials() {
    const counts = `${countLabel(state.projects.length, 'проект', 'проекта', 'проектов')} · ${countLabel(materials.size, 'исходная разработка', 'исходные разработки', 'исходных разработок')}`;
    box.append(head('Материалы', counts));
    const areas = [...new Set(state.projects.map((p) => p.area))].filter(Boolean);
    box.append(filters([['', 'Все'], ...areas.map((a) => [a, a])], state.area, (x) => { state.area = x; render(); }, 'Направление'));
    box.append(projectCards(state.projects.filter((p) => !state.area || p.area === state.area)));
  }

  function renderTools() {
    box.append(head('Инструменты', 'Тренажёры и приложения из материалов. Чтобы тренажёр сохранил результат в задачу, открой его из карточки задачи.'));
    const groups = new Map();
    for (const p of state.projects) {
      for (const m of itemsOf(p).filter(isTool)) {
        const area = m.area || p.area || 'Другое';
        if (!groups.has(area)) groups.set(area, []);
        groups.get(area).push({ m, p });
      }
    }
    if (!groups.size) {
      box.append(el('p', 'office-empty', 'Инструментов пока нет.'));
      return;
    }
    for (const [area, tools] of groups) {
      const wrap = el('div', 'work-cards');
      for (const { m, p } of tools) {
        const card = button('', 'work-card work-card--tool', () => openMaterial(m, null, 'app'));
        card.append(areaMark(area), el('strong', '', m.title), el('small', '', p.title === m.title ? m.status : `${p.title} · ${m.status}`));
        if (m.summary) card.append(el('span', 'work-card__text', m.summary));
        wrap.append(card);
      }
      appendList(box, area, tools.length, wrap);
    }
  }

  function renderSearch() {
    const q = view.query;
    const matches = (v) => String(v || '').toLocaleLowerCase('ru').includes(q);
    const tasks = state.tasks.filter((t) => [t.title, t.next_step, t.question, t.simulation, t.phrase, t.decision, t.status,
      project(t.project_id)?.title, ...(t.materials || []).flatMap((r) => [refTitle(r), r.version]),
      ...(t.results || []).map((r) => r.text)].some(matches));
    const hits = new Map();
    const projects = state.projects.filter((p) => {
      const hit = itemsOf(p).find((m) => [m.title, m.summary, ...(m.library || []).map((f) => f.title)].some(matches));
      if (hit) hits.set(p.id, hit);
      return hit || [p.title, p.area, p.summary].some(matches);
    });
    const runs = view.assignments.filter((run) => matches(run.task));
    box.append(head('Поиск', 'Задачи, материалы и поручения команды'));
    appendList(box, 'Задачи', tasks.length, listTasks(tasks));
    appendList(box, 'Материалы', projects.length, projectCards(projects, hits));
    appendList(box, 'Поручения команды', runs.length, assignmentList(runs));
  }

  function render() {
    box.replaceChildren();
    if (!state.ready) {
      if (state.error) {
        const fail = el('section', 'card card--still office-down');
        fail.append(el('h2', '', 'Рабочий центр не открылся'), el('p', '', state.error), button('Повторить', 'btn', () => { state.error = ''; render(); load(); }));
        box.append(fail);
      } else {
        box.append(el('p', 'office-empty', 'Загружаю задачи и материалы…'));
      }
      return;
    }
    if (view.tab === 'search') renderSearch();
    else if (view.tab === 'materials') renderMaterials();
    else if (view.tab === 'tools') renderTools();
    else renderTasks();
  }

  // ---------- Проект ----------

  function showProject(p, focusId) {
    const content = dialog(p.title);
    if (p.area) content.append(el('p', 'work-meta', p.area));
    if (p.summary) content.append(el('p', 'work-hint', p.summary));
    const actions = el('div', 'work-actions');
    actions.append(button('+ Создать задачу', 'btn btn-primary', () => editTask(null, p.id)));
    // Готовые карточки проекта — из настроек содержимого центра (center.json)
    for (const preset of p.presets || []) {
      actions.append(button(preset.label || preset.title, 'btn', () => {
        const refs = (preset.materials || []).map((material_id) => ({ material_id, version: '' }));
        editTask(null, p.id, { title: preset.title || '', next_step: preset.next_step || '', materials: refs });
      }));
    }
    content.append(actions);
    for (const section of p.sections) {
      const block = el('details', 'work-section');
      block.open = p.sections.length === 1 || (focusId ? section.materials.some((m) => m.id === focusId) : section === p.sections[0]);
      const summary = el('summary', '', section.title);
      summary.append(el('span', 'work-count', section.materials.length));
      block.append(summary);
      for (const m of section.materials) {
        const row = el('div', `work-material${m.id === focusId ? ' found' : ''}`);
        const text = el('div', 'work-material__text');
        text.append(el('strong', '', m.title));
        if (m.status) text.append(el('small', '', m.status));
        if (m.summary) text.append(el('p', '', m.summary));
        if (!m.portal) text.append(cloudToggle(m));
        row.append(text, button(m.portal ? 'Открыть раздел портала' : 'Открыть', 'btn', () => openMaterial(m)));
        block.append(row);
      }
      content.append(block);
    }
    const tasks = state.tasks.filter((t) => belongsTo(t, p));
    appendList(content, 'Задачи проекта', tasks.length, listTasks(tasks));
  }

  // ---------- Отметка «можно отправлять в Claude» ----------

  /**
   * Ставит или снимает отметку. Включение — осознанный шаг: текст материала уйдёт в облако
   * Anthropic, когда его приложат к поручению. Возвращает, стоит ли отметка теперь.
   */
  async function setCloud(m, allowed) {
    if (allowed && !confirm(`Разрешить отправлять текст материала «${m.title}» в Claude?\n\nОн уйдёт в облако Anthropic, только когда ты приложишь материал к поручению команде. Снять отметку можно в любой момент.`)) {
      return cloud.has(m.id);
    }
    const answer = await api('/api/center/cloud', jsonRequest('POST', { material: m.id, allowed }));
    cloud.clear();
    for (const id of answer.cloud || []) cloud.add(id);
    notify(allowed ? 'Материал можно прикладывать к поручениям' : 'Материал остаётся только на компьютере');
    return cloud.has(m.id);
  }

  function cloudToggle(m) {
    const label = el('label', 'work-cloud');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = cloud.has(m.id);
    label.append(box, el('span', '', 'можно отправлять в Claude'));
    label.title = 'Без отметки текст материала не уходит с компьютера, даже если приложить его к поручению.';
    box.addEventListener('change', async () => {
      box.disabled = true;
      try { box.checked = await setCloud(m, box.checked); }
      catch (err) { box.checked = cloud.has(m.id); notify(err.message); }
      finally { box.disabled = false; }
    });
    return label;
  }

  // ---------- Карточка задачи ----------

  function field(name, label, value, options = {}) {
    const shell = el('label', `work-field${options.wide ? ' wide' : ''}`);
    shell.append(el('span', '', label));
    let control;
    if (options.choices) {
      control = el('select', 'text-input');
      for (const [key, text] of options.choices) {
        const o = el('option', '', text);
        o.value = key;
        control.append(o);
      }
    } else if (options.multiline) {
      control = el('textarea', 'text-input');
      control.rows = 2;
    } else {
      control = el('input', 'text-input');
      control.type = options.type || 'text';
    }
    control.name = name;
    control.value = value || '';
    if (options.required) control.required = true;
    if (options.maxLength) control.maxLength = options.maxLength;
    if (options.placeholder) control.placeholder = options.placeholder;
    shell.append(control);
    return shell;
  }

  function materialEditor(form, initial, taskId) {
    const section = el('section', 'work-form-section');
    const links = el('div', 'work-links');
    const details = el('details', 'work-manage');
    const editors = el('div', 'work-ref-editors');
    const select = el('select', 'text-input');
    select.setAttribute('aria-label', 'Добавить материал из каталога');
    for (const group of state.projects) {
      const options = el('optgroup');
      options.label = group.title;
      for (const item of itemsOf(group)) {
        const option = el('option', '', item.title);
        option.value = item.id;
        options.append(option);
      }
      select.append(options);
    }
    let refs = initial.map((r) => ({ ...r }));
    let changed = false;
    const markChange = () => { changed = true; dirty = true; };

    function refreshLinks() {
      links.replaceChildren();
      for (const ref of refs) {
        const legacy = ref.url && state.legacy.get(ref.url);
        const item = materials.get(ref.material_id || legacy);
        const title = (legacy ? ref.title : item?.title) || refTitle(ref) || 'Свой материал';
        const label = item ? button(title, 'work-link', () => openMaterial(item, taskId)) : el('span', 'work-link work-link--plain', title);
        if (ref.version) label.append(el('small', '', ref.version));
        links.append(label);
      }
      if (!refs.length) links.append(el('p', 'work-hint', 'К задаче пока не прикреплены материалы.'));
    }

    const add = button('Прикрепить', 'btn', () => {
      if (!select.value) return;
      refs.push({ material_id: select.value, version: '' });
      markChange();
      redraw();
    });

    function redraw() {
      refreshLinks();
      editors.replaceChildren();
      for (const [index, ref] of refs.entries()) {
        const row = el('div', 'work-ref');
        const name = refTitle(ref) || 'Свой материал';
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', name);
        const header = el('div', 'work-ref__head');
        const title = el('strong', '', name);
        const remove = button('Убрать', 'btn btn-ghost', () => {
          refs.splice(index, 1);
          markChange();
          redraw();
        });
        remove.setAttribute('aria-label', `Убрать материал «${name}»`);
        header.append(title, remove);
        row.append(header);
        const parts = ref.material_id ? [] : [['title', 'Название материала', 240]];
        for (const [key, text, maxLength] of [...parts, ['version', 'Версия или дата', 150]]) {
          const wrapper = el('label', 'work-field');
          const input = el('input', 'text-input');
          input.type = 'text';
          input.required = key === 'title';
          input.maxLength = maxLength;
          input.value = ref[key] || '';
          input.addEventListener('invalid', () => { details.open = true; });
          input.addEventListener('input', () => {
            ref[key] = input.value;
            if (key === 'title') {
              const current = ref.title || 'Свой материал';
              row.setAttribute('aria-label', current);
              title.textContent = current;
              remove.setAttribute('aria-label', `Убрать материал «${current}»`);
            }
            markChange();
            refreshLinks();
          });
          wrapper.append(el('span', '', text), input);
          row.append(wrapper);
        }
        editors.append(row);
      }
      for (const option of select.options) option.disabled = refs.some((r) => r.material_id === option.value);
      select.selectedIndex = Array.from(select.options).findIndex((o) => !o.disabled);
      add.disabled = select.selectedIndex < 0;
    }

    const custom = button('Добавить название документа', 'text-link', () => {
      refs.push({ title: '', url: '', version: '' });
      markChange();
      redraw();
      editors.lastElementChild?.querySelector('input')?.focus();
    });
    const picker = el('div', 'work-ref-picker');
    picker.append(select, add);
    details.append(el('summary', '', 'Изменить материалы'), picker, custom, editors);
    section.append(el('h3', '', 'Связанные материалы'), links, details);
    if (!taskId) section.append(el('p', 'work-hint', 'Сохрани задачу, чтобы передавать в неё результаты из тренажёров.'));
    form.append(section);
    redraw();
    return {
      get: () => refs.map((r) => ({ ...r })),
      updateDefault(id) {
        if (changed) return;
        refs = id ? [{ material_id: id, version: '' }] : [];
        redraw();
      },
    };
  }

  /**
   * Итог в карточку: отчёт команды — результат задачи. Видно, к чему пришли, на чём это
   * основано (источники, приложенные материалы, файлы) и что дальше: шаг, который предложил
   * директор, ждёт решения — записать его в «Следующий шаг» или отказаться.
   */
  function teamResultView(record, date, decide) {
    const row = el('article', 'work-result work-result--team');
    row.append(el('strong', '', `🤖 Итог команды: ${record.title}`), el('small', '', date));
    const brief = el('div', 'work-result__brief office-md');
    brief.innerHTML = md(String(record.text || ''));
    row.append(brief);
    const basis = [
      record.sources && countLabel(record.sources, 'источник', 'источника', 'источников'),
      record.materials?.length && `материалы: ${record.materials.join(', ')}`,
    ].filter(Boolean);
    if (basis.length) row.append(el('p', 'work-hint', `Основано на: ${basis.join(' · ')}`));
    const links = el('div', 'work-result__links');
    const report = el('a', 'btn btn-ghost', 'Открыть отчёт');
    report.href = portal.routeHash(`office:${record.project}`);
    report.addEventListener('click', (e) => { if (!closeDialog()) e.preventDefault(); });
    links.append(report);
    for (const name of record.files || []) {
      const file = el('a', 'work-result__file', `📎 ${name}`);
      file.href = `/api/projects/${encodeURIComponent(record.project)}/files/${name.split('/').map(encodeURIComponent).join('/')}`;
      file.download = '';
      links.append(file);
    }
    row.append(links);
    const next = record.next;
    if (next) {
      const box = el('div', `work-next work-next--${next.state}`);
      const label = { proposed: 'Директор предлагает следующий шаг', accepted: '✓ Шаг записан в «Следующий шаг»', dismissed: 'Шаг не принят' }[next.state];
      box.append(el('strong', '', label), el('p', '', next.text));
      if (next.replaced) box.append(el('p', 'work-hint', `Прежний «Следующий шаг»: ${next.replaced}`));
      if (next.state === 'proposed' && decide) {
        const actions = el('div', 'work-actions');
        actions.append(
          button('Записать в карточку', 'btn btn-primary', () => decide(record, true)),
          button('Не нужно', 'btn btn-ghost', () => decide(record, false)),
        );
        box.append(actions);
      }
      row.append(box);
    }
    return row;
  }

  function resultHistory(entries, decide = null) {
    const section = el('section', 'work-form-section');
    function display(records) {
      section.replaceChildren();
      section.hidden = !records?.length;
      if (section.hidden) return;
      section.append(el('h3', '', 'Результаты'));
      for (const record of [...records].reverse()) {
        const date = new Date(record.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
        if (record.tool === 'team') { section.append(teamResultView(record, date, decide)); continue; }
        const row = el('article', 'work-result');
        row.append(el('strong', '', materials.get(record.tool)?.title || record.tool), el('small', '', date), el('p', '', record.text));
        section.append(row);
      }
    }
    display(entries);
    return { section, display };
  }

  /** Поручения команде по этой задаче: каждое открывается со своим отчётом и файлами. */
  function assignmentsSection(taskId) {
    const section = el('section', 'work-form-section');
    const runs = runsOf(taskId);
    section.append(el('h3', '', 'Поручения команде'));
    section.append(runs.length ? assignmentList(runs) : el('p', 'work-hint', 'Команда ещё не работала над этой задачей. Кнопка «Поручить команде» внизу передаст ей задачу.'));
    return section;
  }

  function editTask(existing = null, projectId = '', preset = null) {
    const t = existing || preset || {};
    const content = dialog(existing ? 'Карточка задачи' : 'Новая задача');
    const form = el('form', 'work-form');
    const main = el('div', 'work-fields');
    const choices = state.projects.map((p) => [p.id, p.title]);
    const originalId = existing ? t.project_id : projectId;
    const selectedProject = project(originalId)?.id || originalId || '';
    if (existing && selectedProject && !project(selectedProject)) choices.push([selectedProject, `Архивный проект · ${selectedProject}`]);
    choices.unshift(['', 'Без проекта']);
    main.append(
      field('title', 'Название', t.title, { required: true, wide: true, maxLength: 240, placeholder: 'Например, уточнить параметры перехода' }),
      field('project_id', 'Проект', selectedProject, { choices }),
      field('status', 'Статус', t.status || STATUSES[0], { choices: STATUSES.map((s) => [s, s]) }),
      field('due_date', 'Срок', t.due_date, { type: 'date' }),
    );
    form.append(main);
    const initial = t.materials ?? (originalId ? [{ material_id: originalId, version: '' }] : []);
    const linked = materialEditor(form, initial, existing?.id);
    if (!existing && !preset) form.elements.project_id.addEventListener('change', () => linked.updateDefault(form.elements.project_id.value));
    // Решение по шагу директора сохраняется сразу и меняет только «Следующий шаг»: остальные правки формы остаются
    const decide = existing ? async (record, accept) => {
      const field = form.elements.next_step;
      if (accept && field.value.trim() && field.value.trim() !== record.next.text
        && !confirm('Заменить «Следующий шаг» в карточке предложением директора?\n\nПрежний текст останется в итоге команды.')) return;
      try {
        const updated = await api(`/api/center/tasks/${encodeURIComponent(existing.id)}/next-step`, jsonRequest('POST', { result: record.id, accept }));
        t.updated_at = updated.updated_at;
        if (accept) field.value = updated.next_step;
        history.display(updated.results);
        const cached = state.tasks.find((row) => row.id === existing.id);
        if (cached) Object.assign(cached, { next_step: updated.next_step, updated_at: updated.updated_at, results: updated.results });
        render(); // список за окном: отметка «Директор предложил следующий шаг» уходит сразу
        notify(accept ? 'Следующий шаг записан в карточку' : 'Предложение директора отклонено');
      } catch (err) { notify(err.message); }
    } : null;
    const history = resultHistory(t.results, decide);
    form.append(history.section);
    if (existing) form.append(assignmentsSection(existing.id));
    if (existing) {
      let revision = 0;
      refreshOpenResults = async (id) => {
        if (!form.isConnected || !modal.open || (id && id !== existing.id)) return;
        const seq = ++revision;
        try {
          const tasks = await api('/api/center/tasks');
          const latest = tasks.find((row) => row.id === existing.id);
          if (form.isConnected && seq === revision && latest) {
            history.display(latest.results);
            const cached = state.tasks.find((row) => row.id === existing.id);
            if (cached) cached.results = latest.results;
          }
        } catch { /* карточка остаётся рабочей, пока сервер недоступен */ }
      };
    }
    const progress = el('section', 'work-form-section');
    const fields = el('div', 'work-fields');
    progress.append(el('h3', '', 'Ход работы'));
    fields.append(
      field('question', 'Открытый вопрос', t.question, { wide: true, multiline: true }),
      field('simulation', 'Опыт или результат проверки', t.simulation, { multiline: true }),
      field('phrase', 'Фраза для встречи', t.phrase, { multiline: true }),
      field('decision', 'Принятое решение', t.decision, { multiline: true, wide: true }),
      field('next_step', 'Следующий шаг', t.next_step, { multiline: true, wide: true }),
    );
    progress.append(fields);
    form.append(progress);
    const errors = el('div', 'office-err work-errors');
    errors.setAttribute('role', 'alert');
    const actions = el('div', 'work-actions work-actions--end');
    const save = el('button', 'btn btn-primary', 'Сохранить');
    save.type = 'submit';
    // Поручение команде — из карточки: правки сначала сохраняются, новая задача создаётся
    let afterSave = null;
    const assign = button('🤖 Поручить команде', 'btn', () => {
      if (busy) return;
      if (existing && !dirty) {
        if (closeDialog()) team.assign(existing);
        return;
      }
      afterSave = (saved) => team.assign(saved);
      form.requestSubmit();
    });
    actions.append(button('Закрыть', 'btn', () => closeDialog()), assign, save);
    form.append(errors, actions);
    content.append(form);
    form.addEventListener('input', () => { dirty = true; });
    form.addEventListener('change', () => { dirty = true; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy || !form.reportValidity()) return;
      const values = Object.fromEntries(new FormData(form));
      values.materials = linked.get();
      if (existing && values.project_id === selectedProject) values.project_id = originalId;
      values.title = values.title.trim();
      if (!values.title) {
        errors.textContent = 'Введи название задачи.';
        form.elements.title.focus();
        return;
      }
      if (existing) {
        values.id = t.id;
        values.updated_at = t.updated_at;
      }
      save.disabled = true;
      busy = true;
      form.inert = true;
      errors.replaceChildren();
      try {
        const path = existing ? `/api/center/tasks/${encodeURIComponent(t.id)}` : '/api/center/tasks';
        const saved = await api(path, jsonRequest(existing ? 'PUT' : 'POST', values));
        state.tasks = [saved, ...state.tasks.filter((item) => item.id !== saved.id)];
        closeDialog(true);
        render();
        const next = afterSave;
        afterSave = null;
        if (next) next(saved);
        else notify('Задача сохранена');
      } catch (err) {
        afterSave = null;
        if (err.status === 409) {
          errors.append(el('p', '', 'Эту задачу уже изменили в другой вкладке. Твой текст остаётся в форме. Скопируй нужные фрагменты перед загрузкой текущей версии.'));
          const reload = button('Загрузить текущую версию', 'btn btn-ghost', async () => {
            if (busy || !confirm('Заменить текст формы текущей сохранённой версией?')) return;
            busy = true;
            reload.disabled = true;
            try {
              const latest = await api('/api/center/tasks');
              const current = latest.find((item) => item.id === t.id);
              if (!current) throw new Error('Задача больше не найдена.');
              state.tasks = latest;
              render();
              editTask(current);
            } catch (failure) {
              errors.append(el('p', '', failure.message));
            } finally {
              busy = false;
              reload.disabled = false;
            }
          });
          errors.append(reload);
        } else {
          errors.textContent = err.message;
        }
        errors.scrollIntoView({ block: 'nearest' });
      } finally {
        busy = false;
        save.disabled = false;
        form.inert = false;
      }
    });
  }

  // ---------- Резервная копия ----------

  function showBackup() {
    if (!state.ready) return;
    const content = dialog('Резервная копия');
    content.append(el('p', 'work-hint', 'В копию входят задачи, результаты тренажёров и файлы, добавленные через «Импортировать файл». Можно восстановить и копию прежнего формата. При совпадении сохраняется текущая карточка.'));
    const actions = el('div', 'work-actions');
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    const download = el('a', 'btn btn-primary', 'Скачать копию');
    download.href = '/api/center/backup';
    download.download = 'working-center-backup.json';
    const upload = button('Восстановить из файла', 'btn', () => file.click());
    const error = el('p', 'office-err');
    error.setAttribute('role', 'alert');
    file.addEventListener('change', async () => {
      const chosen = file.files[0];
      if (!chosen || busy) return;
      busy = true;
      upload.disabled = true;
      error.textContent = '';
      try {
        let parsed;
        try { parsed = JSON.parse(await chosen.text()); } catch { throw new Error('Выбери корректный JSON-файл резервной копии.'); }
        const result = await api('/api/center/restore', jsonRequest('POST', parsed));
        state.tasks = await api('/api/center/tasks');
        render();
        content.append(el('p', 'work-hint', `Добавлено задач: ${result.added}. Совпадений пропущено: ${result.skipped}. Файлов добавлено: ${result.files_added || 0}.`));
      } catch (err) {
        error.textContent = err.message;
      } finally {
        file.value = '';
        busy = false;
        upload.disabled = false;
      }
    });
    actions.append(download, upload, file);
    content.append(actions, error);
  }

  // ---------- Материал ----------

  /** Адрес файла материала — только свой: страницы инструментов и импортированные файлы. */
  function local(path) {
    if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
    const u = new URL(path, location.origin);
    return u.origin === location.origin && (u.pathname.startsWith('/tools/') || u.pathname.startsWith('/api/library/')) ? u : null;
  }

  async function openMaterial(item, taskId, prefer) {
    // Материал стал разделом портала (английский, ИИ-офис) — открываем сам раздел
    if (item.portal) {
      if (!closeDialog()) return;
      viewer.close();
      location.hash = item.portal;
      return;
    }
    const top = el('header', 'work-viewer__head');
    const title = el('h2', '', item.title);
    title.id = 'work-viewer-title';
    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.hidden = true;
    const upload = button('Импортировать файл', 'btn', () => input.click());
    const back = button('Закрыть', 'btn btn-ghost', () => viewer.close());
    const controls = el('div', 'work-actions');
    controls.append(upload, back, input);
    top.append(title, controls);
    const menu = el('div', 'section-tabs work-viewer__tabs');
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'Файлы материала');
    const panel = el('section', 'work-viewer__panel');
    const status = el('p', 'faint work-viewer__status');
    status.setAttribute('role', 'status');
    viewerBody.replaceChildren(top, menu, status, panel);
    if (!viewer.open) viewer.showModal();
    viewer.scrollTop = 0;
    let files = [];
    let selected;
    let selection = 0;
    const alive = () => viewer.open && panel.isConnected;

    async function show(file) {
      selected = file;
      const seq = ++selection;
      panel.replaceChildren();
      for (const b of menu.children) {
        const on = b.dataset.path === file?.path;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      }
      if (!file) {
        panel.append(el('p', 'office-empty', item.needed || 'Импортируй оригинальный файл, чтобы работать с ним здесь.'));
        return;
      }
      const path = local(file.path);
      if (!path) return;
      const imported = path.pathname.startsWith('/api/library/');
      if (file.kind === 'app') {
        // Тренажёр узнаёт задачу из адреса и предлагает сохранить в неё результат
        if (taskId) path.searchParams.set('task', taskId);
        const frame = el('iframe', 'work-frame');
        frame.title = file.title;
        frame.src = path.href;
        panel.append(frame);
        return;
      }
      const actions = el('div', 'work-viewer__file');
      const download = el('a', 'btn', 'Скачать оригинал');
      download.href = path.href;
      download.download = file.name || file.title;
      actions.append(el('strong', '', file.title), download);
      panel.append(actions);
      if (file.kind === 'media') {
        if (imported) path.searchParams.set('preview', '1');
        const ext = (file.name || file.path).toLowerCase().split('.').pop();
        if (['mp3', 'wav'].includes(ext)) {
          const audio = el('audio');
          audio.controls = true;
          audio.src = path.href;
          panel.append(audio);
        } else if (ext === 'pdf') {
          const frame = el('iframe', 'work-frame');
          frame.title = file.title;
          frame.src = path.href;
          panel.append(frame);
        } else {
          const picture = el('img', 'work-picture');
          picture.alt = file.title;
          picture.src = path.href;
          panel.append(picture);
        }
      } else if (file.kind === 'document') {
        const reader = el('pre', 'work-reader', 'Загружаю документ…');
        panel.append(reader);
        try {
          let text;
          if (imported) {
            path.searchParams.set('preview', '1');
            text = (await api(path.href)).text;
          } else {
            const url = local(file.preview || file.path);
            if (!url) throw new Error();
            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok) throw new Error();
            text = await response.text();
          }
          if (alive() && selection === seq) reader.textContent = text;
        } catch {
          if (alive() && selection === seq) reader.textContent = 'Предпросмотр недоступен. Можно скачать оригинал.';
        }
      } else {
        panel.append(el('p', 'work-hint', file.note || 'Оригинальный файл хранится на этом компьютере.'));
      }
    }

    async function refresh(preferred) {
      let stored = [];
      try {
        stored = await api(`/api/library/${encodeURIComponent(item.id)}`);
      } catch (err) {
        if (alive()) status.textContent = err.message;
      }
      if (!alive()) return;
      files = [...(item.library || []), ...stored];
      menu.replaceChildren();
      menu.hidden = files.length < 2;
      for (const f of files) {
        const b = button(f.title, 'section-tab', () => show(f));
        b.dataset.path = f.path;
        menu.append(b);
      }
      const match = (preferred && files.find((f) => f.path === preferred || f.title === preferred)) ||
        (prefer && files.find((f) => f.kind === prefer));
      await show(match || files[0]);
    }

    if (item.needed) status.textContent = item.needed;
    input.addEventListener('change', async () => {
      const pending = Array.from(input.files);
      if (!pending.length) return;
      input.value = '';
      upload.disabled = true;
      let added = 0;
      let existing = 0;
      let last;
      try {
        for (const file of pending) {
          status.textContent = `Импортирую ${file.name}…`;
          const response = await api(`/api/library/${encodeURIComponent(item.id)}?name=${encodeURIComponent(file.name)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
          });
          if (response.added) added++;
          else existing++;
          last = response.path;
        }
        status.textContent = `Файлов добавлено: ${added}. Уже в центре: ${existing}.`;
      } catch (err) {
        status.textContent = err.message;
      } finally {
        upload.disabled = false;
        if (alive()) await refresh(last || selected?.path);
      }
    });
    await refresh();
  }

  return {
    el: box,
    load,
    show(tab) {
      view = { tab, query: '', assignments: [] };
      render();
      if (!state.ready && !state.loading && !state.error) load();
      else if (tab === 'tasks') refreshTasks();
    },
    search(query, assignments = []) {
      view = { tab: 'search', query, assignments };
      render();
    },
    /** Поручения команды изменились: счётчики в списке задач — заново. */
    redraw() {
      if (state.ready && view.tab !== 'search') render();
    },
    /** Тихо сверить задачи с сервером: поручение без карточки создало новую задачу. */
    refreshTasks,
    taskTitle: (id) => state.tasks.find((t) => t.id === id)?.title || '',
    /** Материалы каталога, связанные с задачей: [{ id, title, allowed }] — для поручения команде. */
    materialsFor(task) {
      const ids = [...new Set((task?.materials || []).map((r) => r.material_id).filter((id) => materials.has(id)))];
      return ids.map((id) => ({ id, title: materials.get(id).title, allowed: cloud.has(id) }));
    },
    /** Поставить отметку «можно отправлять в Claude» (с подтверждением). */
    allowCloud: (id) => (materials.has(id) ? setCloud(materials.get(id), true) : Promise.resolve(false)),
    /** Открыть карточку задачи (из поручения команды). */
    async openTask(id) {
      if (!state.ready) await load();
      const task = state.tasks.find((t) => t.id === id);
      if (task) editTask(task);
      else notify('Задача не найдена: возможно, она в другой копии офиса.');
    },
    /** Офис уходит со страницы: окна закрываются, кроме карточки с несохранёнными правками, если её решили оставить. */
    close() {
      viewer.close();
      closeDialog();
    },
  };
}
