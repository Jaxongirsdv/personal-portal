"use strict";

const $ = (id) => document.getElementById(id);
const state = { projects: [], tasks: [], legacy: new Map(), view: "projects", area: "", status: "", query: "", ready: false };

const materials = new Map();
const owners = new Map();
const plural = new Intl.PluralRules("ru");
function countLabel(n, one, few, many) {
  const word = {one, few, many}[plural.select(n)] || many;
  return n + " " + word;
}
const statuses = ["Открыта", "В работе", "Готово"];
const paths = {

  projects: ["M3 7V5h7l2 2h9v13H3z"],
  search: ["M15 15l5 5", "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0"],
  archive: ["M3 4h18v4H3z M5 8h14v12H5z M10 12h4"],
  arrow: ["M5 12h14 M13 6l6 6-6 6"], external: ["M7 17 18 6 M8 6h10v10"],
  plus: ["M12 5v14 M5 12h14"], x: ["M6 6l12 12 M18 6 6 18"],
  task: ["M6 4h12v16H6z M9 9h6 M9 13h6"], 
  factory: ["M3 20V10l6 3v-5l6 4V5h4l2 15z M7 16h1 M12 16h1 M17 16h1"],
  book: ["M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14"],
  lab: ["M9 3h6 M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3 M7 15h10"],
  ai: ["M7 7h10v10H7z M9 3v4 M15 3v4 M9 17v4 M15 17v4 M3 9h4 M3 15h4 M17 9h4 M17 15h4"],
  personal: ["M4 7h6l2 2h8v10H4z M6 4h6l2 2h4"],
  download: ["M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4"],
  upload: ["M12 16V4 M7 9l5-5 5 5 M4 16v4h16v-4"],
};
const areaIcons = {
  "Производство": ["factory", "green"], "Английский": ["book", "clay"], "Лаборатория": ["lab", "blue"],
  "ИИ и автоматизация": ["ai", "gold"], "Личное": ["personal", "mauve"],
};

function icon(name, className) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
  const attrs = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  if (className) svg.setAttribute("class", className);
  for (const d of paths[name] || []) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
function el(tag, cls, value) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = value;
  return node;
}
function button(label, cls, action, iconName) {
  const b = el("button", cls);
  b.type = "button";
  if (iconName) b.append(icon(iconName));
  b.append(document.createTextNode(label));
  b.addEventListener("click", action);
  return b;
}
const project = (id) => owners.get(id);
const itemsOf = (p) => p.sections.flatMap(section => section.materials);
const belongsTo = (t, p) => project(t.project_id) === p || (t.materials || []).some(r => project(r.material_id) === p);
const refTitle = (r) => r.title || materials.get(r.material_id)?.title || r.material_id;
function dateText(value, options) {
  const date = value ? new Date(value + "T12:00:00") : new Date();
  return Number.isNaN(date.valueOf()) ? "" : date.toLocaleDateString("ru-RU", options || { day: "numeric", month: "short" });
}
async function api(path, options) {
  let response;
  try { response = await fetch(path, options); }
  catch { throw new Error("Сервер не отвечает. Проверь, запущен ли портал (Открыть портал.cmd)."); }
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    const err = new Error(typeof details?.error === "string" ? details.error : "Не удалось выполнить действие.");
    err.status = response.status;
    throw err;
  }
  return response.json();
}
function jsonRequest(method, body) { return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }; }
let noticeTimer;
function notify(message) {
  $("notice").textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 4500);
}
function navigate(view) {
  state.view = view;
  history.replaceState(null, "", view === "projects" ? "#projects" : location.pathname + location.search);
  state.query = "";
  $("search").value = "";
  render();
  window.scrollTo(0, 0);
}
function pageHead(title, sub, create = false) {
  const row = el("div", "page-head"), text = el("div");
  text.append(el("h1", "", title));
  if (sub) text.append(el("p", "subtitle", sub));
  row.append(text);
  if (create) row.append(button("Новая задача", "primary", () => editTask(), "plus"));
  return row;
}
function sectionName(name, count) {
  const title = el("div", "title-count");
  title.append(el("h2", "", name));
  if (typeof count === "number") title.append(el("span", "count", count));
  return title;
}
function filters(items, active, callback) {
  const wrap = el("div", "filters");
  for (const [key, label] of items) {
    const b = button(label, "filter", () => callback(key));
    b.setAttribute("aria-pressed", String(key === active));
    wrap.append(b);
  }
  return wrap;
}
function listTasks(tasks, showNextStep = false) {
  if (!tasks.length) return el("div", "empty", "Задач пока нет.");
  const list = el("div", "task-list");
  tasks.forEach(t => {
    const row = button("", "task-row", () => editTask(t));
    const mark = el("span", "task-icon"); mark.append(icon("task"));
    const body = el("span", "row-main");
    const details = [project(t.project_id)?.title, t.due_date && "До " + dateText(t.due_date)].filter(Boolean).join(" · ");
    body.append(el("strong", "", t.title), el("small", "", details));
    if (showNextStep && t.next_step?.trim()) {
      body.append(el("span", "next-step", "Дальше — " + t.next_step.trim()));
    }
    row.append(mark, body, el("span", "pill " + (t.status === "Готово" ? "status-done" : t.status === "В работе" ? "status-progress" : "status-open"), t.status), icon("arrow", "row-arrow"));
    list.append(row);
  });
  return list;
}
function projectCards(items, hits = new Map()) {
  const wrap = el("div", "cards");
  if (!items.length) return el("div", "empty", "Проектов не найдено.");
  items.forEach(p => {
    const hit = hits.get(p.id);
    const card = button("", "card", () => showProject(p, hit?.id));
    const top = el("span", "card-top"), [symbol, color] = areaIcons[p.area] || ["projects","green"];
    const mark = el("span", "area-icon " + color);
    mark.append(icon(symbol)); top.append(mark, icon("arrow", "arrow"));
    const contents = itemsOf(p);
    const caption = contents.length === 1 ? contents[0].status : countLabel(contents.length, "материал", "материала", "материалов");
    card.append(top, el("strong", "", p.title), el("small", "", p.area + " · " + caption));
    if (hit && hit.title !== p.title) card.append(el("small", "matched-material", hit.title));
    wrap.append(card);
  });
  return wrap;
}
function render() {
  if (!state.ready) return;
  const main=$("main"), searching=state.query.length>0;
  const label=searching ? "Поиск" : "Проекты";
  $("crumb").textContent=label; document.title=label+" · Рабочий центр";
  document.querySelectorAll("[data-view]").forEach(b=>{if(!searching && b.dataset.view===state.view)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  main.replaceChildren();
  if (searching) {
    const matches=(v)=>String(v || "").toLocaleLowerCase("ru").includes(state.query);
    const tasks=state.tasks.filter(t=>[t.title,t.next_step,t.question,t.simulation,t.phrase,t.decision,t.status,project(t.project_id)?.title,
      ...t.materials.flatMap(r=>[refTitle(r),r.version]), ...t.results.map(r=>r.text)].some(matches));
    const hits=new Map();
    const projects=state.projects.filter(p=>{
      const hit=itemsOf(p).find(m=>[m.title,m.summary,...(m.library || []).map(s=>s.title)].some(matches));
      if(hit)hits.set(p.id,hit);
      return hit || [p.title,p.area,p.summary].some(matches);
    });
    main.append(pageHead("Поиск","Задачи, проекты и связанные материалы"));
    appendList(main,"Задачи",tasks.length,listTasks(tasks));appendList(main,"Проекты",projects.length,projectCards(projects,hits));
    return;
  }
  {
    const counts=countLabel(state.projects.length,"проект","проекта","проектов")+" · "+countLabel(materials.size,"исходная разработка","исходные разработки","исходных разработок");
    main.append(pageHead("Проекты",counts,true));
    const areaFilters=filters([["","Все"],...Array.from(new Set(state.projects.map(p=>p.area))).filter(Boolean).map(a=>[a,a])],state.area,(x)=>{state.area=x;render();});
    areaFilters.classList.add("area-picker");main.append(areaFilters,projectCards(state.projects.filter(p=>!state.area || p.area===state.area)));
  }
  const taskSection=el("section","section"), head=el("div","section-head");
  head.append(sectionName("Мои задачи",state.tasks.length),filters([["","Все"],...statuses.map(s=>[s,s])],state.status,x=>{state.status=x;render();}));
  taskSection.append(head,listTasks(state.tasks.filter(t=>!state.status || t.status===state.status),true));main.append(taskSection);

}
function appendList(parent,title,count,child){const section=el("section","section"),head=el("div","section-head");head.append(sectionName(title,count));section.append(head,child);parent.append(section);}

let dirty=false, busy=false;
function closeDialog(force=false){
  if(busy && !force)return;
  if(dirty && !force && !confirm("Закрыть карточку и потерять несохранённые изменения?"))return;
  dirty=false;$("modal").close();
}
function dialog(title){
  refreshOpenResults=null;
  dirty=false;busy=false;
  const content=$("modal-content"),head=el("div","dialog-head"),h=el("h2","",title);
  h.id="modal-title";
  const close=button("","icon-btn",()=>closeDialog(),"x");close.setAttribute("aria-label","Закрыть");
  head.append(h,close);content.replaceChildren(head);
  if(!$("modal").open)$("modal").showModal();
  $("modal").scrollTop=0;
  return content;
}
function showProject(p, focusId){
  const content=dialog(p.title);
  content.append(el("p","project-meta",p.area));
  if(p.summary)content.append(el("p","dialog-hint",p.summary));
  const actions=el("div","project-actions");
  actions.append(button("Создать задачу","primary",()=>editTask(null,p.id),"plus"));
  // Готовые карточки проекта — из настроек содержимого центра (center.json)
  for(const preset of p.presets || []){
    actions.append(button(preset.label || preset.title,"secondary",()=>{
      const refs=(preset.materials || []).map(material_id=>({material_id,version:""}));
      editTask(null,p.id,{title:preset.title || "",next_step:preset.next_step || "",materials:refs});
    }));
  }
  content.append(actions);
  for(const section of p.sections){
    const block=el("details","catalog-section");
    block.open = p.sections.length===1 || (focusId ? section.materials.some(m=>m.id===focusId) : section===p.sections[0]);
    const heading=el("summary","",section.title);heading.append(el("span","count",section.materials.length));
    block.append(heading);
    for(const m of section.materials){
      const row=el("div","catalog-material");
      row.append(el("strong","",m.title),el("small","",m.status),el("p","",m.summary));
      row.append(button(m.portal ? "Открыть раздел портала" : "Открыть в центре","secondary",()=>openMaterial(m),"arrow"));
      if(m.id===focusId)row.classList.add("found");
      block.append(row);
    }
    content.append(block);
  }
  const tasks=state.tasks.filter(t=>belongsTo(t,p));
  appendList(content,"Задачи проекта",tasks.length,listTasks(tasks));
}
function field(name,label,value,options={}){
  const shell=el("label","field"+(options.wide ? " wide" : ""));
  shell.append(el("span","",label));
  let control;
  if(options.choices){
    control=el("select");
    for(const item of options.choices){const o=el("option","",item[1]);o.value=item[0];control.append(o);}
  }else if(options.multiline){control=el("textarea");control.rows=2;}
  else{control=el("input");control.type=options.type || "text";}
  control.name=name;control.value=value || "";
  if(options.required)control.required=true;
  if(options.maxLength)control.maxLength=options.maxLength;
  if(options.placeholder)control.placeholder=options.placeholder;
  shell.append(control);
  return shell;
}
function materialEditor(form, initial, taskId) {
  const section = el("section", "form-section");
  const links = el("div", "tool-links linked-materials");
  const details = el("details", "manage-materials");
  const editors = el("div", "reference-editors");
  const select = el("select");
  select.setAttribute("aria-label", "Добавить материал из каталога");
  for (const group of state.projects) {
    const options = el("optgroup");
    options.label = group.title;
    for (const item of itemsOf(group)) {
      const option = el("option", "", item.title);
      option.value = item.id;
      options.append(option);
    }
    select.append(options);
  }
  let refs = initial.map(r => ({...r}));
  let changed = false;
  function markChange() { changed = true; dirty = true; }
  function refreshLinks() {
    links.replaceChildren();
    for (const ref of refs) {
      const legacy = ref.url && state.legacy.get(ref.url);
      const item = materials.get(ref.material_id || legacy);
      const title = (legacy ? ref.title : item?.title) || refTitle(ref) || "Свой материал";
      const label = item ? button(title,"tool-link",()=>openMaterial(item,taskId),"arrow") : el("span","material-label",title);
      if (ref.version) label.append(el("small", "ref-version", ref.version));
      links.append(label);
    }
    if (!refs.length) links.append(el("p", "dialog-hint", "К задаче пока не прикреплены материалы."));
  }
  function redraw() {
    refreshLinks();
    editors.replaceChildren();
    for (const [index, ref] of refs.entries()) {
      const row = el("div", "ref-editor");
      const name = refTitle(ref) || "Свой материал";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", name);
      const header = el("div", "ref-header");
      const remove = button("Убрать", "quiet-btn", () => {
        refs.splice(index, 1); markChange(); redraw();
      });
      remove.setAttribute("aria-label", "Убрать материал «" + name + "»");
      header.append(el("strong", "", name), remove);
      row.append(header);
      const parts = ref.material_id ? [] : [["title", "Название материала", 240]];
      for (const [key, label, maxLength] of [...parts, ["version", "Версия или дата", 150]]) {
        const wrapper = el("label", "field");
        const input = el("input");
        input.type = key === "url" ? "url" : "text";
        input.required = key === "title";
        input.addEventListener("invalid", () => { details.open = true; });
        input.maxLength = maxLength;
        input.value = ref[key] || "";
        input.addEventListener("input", () => {
          ref[key] = input.value;
          if (key === "title") {
            const title = ref.title || "Свой материал";
            row.setAttribute("aria-label", title);
            header.querySelector("strong").textContent = title;
            remove.setAttribute("aria-label", "Убрать материал «" + title + "»");
          }
          markChange();
          refreshLinks();
        });
        wrapper.append(el("span", "", label), input);
        row.append(wrapper);
      }
      editors.append(row);
    }
    for (const option of select.options) option.disabled = refs.some(r => r.material_id === option.value);
    select.selectedIndex = Array.from(select.options).findIndex(o => !o.disabled);
    add.disabled = select.selectedIndex < 0;
  }
  const add = button("Прикрепить", "secondary", () => {
    if (!select.value) return;
    refs.push({material_id: select.value, version: ""});
    markChange(); redraw();
  });
  const custom = button("Добавить название документа", "text-link", () => {
    refs.push({title:"", url:"", version:""});
    markChange(); redraw();
    editors.lastElementChild?.querySelector("input")?.focus();
  });
  const picker = el("div", "ref-picker");
  picker.append(select, add);
  details.append(el("summary", "", "Изменить материалы"), picker, custom, editors);
  section.append(el("h3", "", "Связанные материалы"), links, details);
  if (!taskId) section.append(el("p", "dialog-hint", "Сохрани задачу, чтобы передавать в неё результаты из тренажёров."));
  form.append(section);
  redraw();
  return {
    get: () => refs.map(r => ({...r})),
    updateDefault(id) {
      if (changed) return;
      refs = id ? [{material_id:id, version:""}] : [];
      redraw();
    },
  };
}

function resultHistory(entries) {
  const box = el("section", "form-section run-history");
  function display(records) {
    box.replaceChildren();
    box.hidden = !records?.length;
    if (box.hidden) return;
    box.append(el("h3", "", "Результаты инструментов"));
    for (const record of [...records].reverse()) {
      const row = el("article", "run-record");
      const date = new Date(record.at).toLocaleString("ru-RU", {dateStyle:"short", timeStyle:"short"});
      row.append(el("strong", "", materials.get(record.tool)?.title || record.tool),
        el("small", "", date), el("p", "", record.text));
      box.append(row);
    }
  }
  display(entries);
  return {box, display};
}
let refreshOpenResults = null;
window.addEventListener("focus", () => refreshOpenResults?.());
if ("BroadcastChannel" in window) {
  const bus = new BroadcastChannel("work-center-results");
  bus.onmessage = event => refreshOpenResults?.(event.data?.task);
}

function editTask(existing=null,projectId="",preset=null){
  const t=existing || preset || {},content=dialog(existing ? "Карточка задачи" : "Новая задача");
  const form=el("form");
  const main=el("div","fields");
  const choices=state.projects.map(p=>[p.id,p.title]);
  const originalId=existing ? t.project_id : projectId;
  const selectedProject=project(originalId)?.id || originalId || "";
  if(existing && selectedProject && !project(selectedProject))choices.push([selectedProject,"Архивный проект · "+selectedProject]);
  choices.unshift(["","Без проекта"]);
  main.append(
    field("title","Название",t.title,{required:true,wide:true,maxLength:240,placeholder:"Например, уточнить параметры перехода"}),
    field("project_id","Проект",selectedProject,{choices}),
    field("status","Статус",t.status || statuses[0],{choices:statuses.map(s=>[s,s])}),
    field("due_date","Срок",t.due_date,{type:"date"}),
  );
  form.append(main);
  const initial=t.materials ?? (originalId ? [{material_id:originalId,version:""}] : []);
  const linked=materialEditor(form,initial,existing?.id);
  if(!existing && !preset)form.elements.project_id.addEventListener("change",()=>linked.updateDefault(form.elements.project_id.value));
  const history=resultHistory(t.results);
  form.append(history.box);
  if (existing) {
    let revision = 0;
    refreshOpenResults = async (id) => {
      if (!form.isConnected || !$("modal").open || (id && id !== existing.id)) return;
      const seq = ++revision;
      try {
        const tasks = await api("/api/center/tasks");
        const latest = tasks.find(row => row.id === existing.id);
        if (form.isConnected && seq === revision && latest) {
          history.display(latest.results);
          const cached = state.tasks.find(row => row.id === existing.id);
          if (cached) cached.results = latest.results;
        }
      } catch { /* The existing form remains usable when the server is unavailable. */ }
    };
  }
  const results=el("section","form-section");
  results.append(el("h3","","Ход работы"));const fields=el("div","fields");
  fields.append(
    field("question","Открытый вопрос",t.question,{wide:true,multiline:true}),
    field("simulation","Опыт или результат проверки",t.simulation,{multiline:true}),
    field("phrase","Фраза для встречи",t.phrase,{multiline:true}),
    field("decision","Принятое решение",t.decision,{multiline:true,wide:true}),
    field("next_step","Следующий шаг",t.next_step,{multiline:true,wide:true}),
  );
  results.append(fields);form.append(results);
  const errors=el("div","error-msg");errors.setAttribute("role","alert");
  const actions=el("div","actions"),save=el("button","primary","Сохранить");save.type="submit";
  actions.append(button("Закрыть","secondary",()=>closeDialog()),save);form.append(errors,actions);content.append(form);
  form.addEventListener("input",()=>{dirty=true;});
  form.addEventListener("change",()=>{dirty=true;});
  form.addEventListener("submit",async(e)=>{
    e.preventDefault();
    if(busy || !form.reportValidity())return;
    const values=Object.fromEntries(new FormData(form));
    values.materials=linked.get();
    if(existing && values.project_id===selectedProject)values.project_id=originalId;
    values.title=values.title.trim();
    if(!values.title){errors.textContent="Введи название задачи.";form.elements.title.focus();return;}
    if(existing){values.id=t.id;values.updated_at=t.updated_at;}
    save.disabled=true;busy=true;form.inert=true;errors.replaceChildren();
    try{
      const saved=await api(existing?"/api/center/tasks/"+encodeURIComponent(t.id):"/api/center/tasks",jsonRequest(existing?"PUT":"POST",values));
      state.tasks=[saved,...state.tasks.filter(item=>item.id!==saved.id)];
      closeDialog(true);render();notify("Задача сохранена");
    }catch(err){
      if(err.status===409){
        errors.append(el("p","","Эту задачу уже изменили в другой вкладке. Твой текст остаётся в форме. Скопируй нужные фрагменты перед загрузкой текущей версии."));
        const reload=button("Загрузить текущую версию","quiet-btn",async()=>{
          if(busy || !confirm("Заменить текст формы текущей сохранённой версией?"))return;
          busy=true;reload.disabled=true;
          try{
            const latest=await api("/api/center/tasks");const current=latest.find(item=>item.id===t.id);
            if(!current)throw new Error("Задача больше не найдена.");
            state.tasks=latest;render();editTask(current);
          }catch(failure){errors.append(el("p","",failure.message));}
          finally{busy=false;reload.disabled=false;}
        });
        errors.append(reload);
      }else{errors.textContent=err.message;}
      errors.scrollIntoView({block:"nearest"});
    }finally{busy=false;save.disabled=false;form.inert=false;}
  });
}
function showBackup(){
  if(!state.ready)return;
  const content=dialog("Резервная копия");
  content.append(el("p","dialog-hint","В копию входят задачи, результаты тренажёров и файлы, добавленные через «Импортировать файл». Можно восстановить и копию прежнего формата. При совпадении сохраняется текущая карточка."));
  const actions=el("div","backup-actions"), file=el("input","hidden");file.type="file";file.accept=".json,application/json";
  const download=el("a","primary");download.href="/api/center/backup";download.download="working-center-backup.json";download.append(icon("download"),document.createTextNode("Скачать копию"));
  const upload=button("Восстановить из файла","secondary",()=>file.click(),"upload");
  const error=el("p","error-msg");error.setAttribute("role","alert");
  file.addEventListener("change",async()=>{
    const chosen=file.files[0];if(!chosen || busy)return;
    busy=true;upload.disabled=true;error.textContent="";
    try{
      let parsed;try{parsed=JSON.parse(await chosen.text());}catch{throw new Error("Выбери корректный JSON-файл резервной копии.");}
      const result=await api("/api/center/restore",jsonRequest("POST",parsed));
      state.tasks=await api("/api/center/tasks");render();
      content.append(el("p","dialog-hint","Добавлено задач: "+result.added+". Совпадений пропущено: "+result.skipped+". Файлов добавлено: "+(result.files_added || 0)+"."));
    }catch(err){error.textContent=err.message;}finally{file.value="";busy=false;upload.disabled=false;}
  });
  actions.append(download,upload,file);content.append(actions,error);
}
async function load(){
  try{
    const [catalog,tasks]=await Promise.all([api("/api/center/catalog"),api("/api/center/tasks")]);
    const projects=catalog?.projects;
    if(!Array.isArray(projects)||!Array.isArray(tasks))throw new Error("Сервер вернул неожиданные данные.");
    state.legacy=new Map(Object.entries(catalog.legacy || {}));
    materials.clear();owners.clear();
    for(const p of projects)for(const item of itemsOf(p)){materials.set(item.id,item);owners.set(item.id,p);}
    state.projects=projects;state.tasks=tasks;state.ready=true;render();
  }catch(err){
    const box=el("div","empty");box.append(el("p","",err.message),button("Повторить загрузку","secondary",load));$("main").replaceChildren(box);
  }
}
document.querySelectorAll("[data-icon]").forEach(n=>n.append(icon(n.dataset.icon)));
$("backup-action").setAttribute("aria-label","Резервная копия");
$("backup-action").addEventListener("click",showBackup);
$("search").addEventListener("input",e=>{state.query=e.target.value.trim().toLocaleLowerCase("ru");render();});
$("modal").addEventListener("cancel",e=>{e.preventDefault();closeDialog();});
document.addEventListener("keydown",e=>{if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k" && !$("modal").open){e.preventDefault();$("search").focus();}});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue="";}});

load();
