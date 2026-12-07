"use strict";

async function openMaterial(item, taskId) {
  // Материал стал разделом портала (английский, ИИ-офис) — открываем сам раздел
  if (item.portal) { window.top.location.href = "/" + item.portal; return; }
  const dialog = $("module-dialog"), body = $("module-body");
  const top = el("header","module-bar"), title = el("h2","",item.title);
  title.id = "module-title";
  const back = button("Назад","secondary",()=>dialog.close(), "x");
  const input = el("input"); input.type="file"; input.multiple=true; input.hidden=true;
  const upload = button("Импортировать файл","secondary",()=>input.click(),"upload");
  const controls = el("div","module-controls"); controls.append(upload,back,input);
  top.append(title,controls);
  const menu = el("div","module-tabs"), panel=el("section","module-panel");
  const status=el("p","module-status"); status.setAttribute("role","status");
  body.replaceChildren(top,menu,status,panel);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  let files=[],selected,selection=0;
  function alive(){ return dialog.open && panel.isConnected; }
  function local(path){
    if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
    const u = new URL(path,location.origin);
    return u.origin===location.origin && (u.pathname.startsWith("/tools/") || u.pathname.startsWith("/api/library/")) ? u : null;
  }
  async function show(file) {
    selected=file;
    const seq=++selection;
    panel.replaceChildren();
    for (const b of menu.children) b.setAttribute("aria-pressed",String(b.dataset.path===file?.path));
    if (!file) {
      panel.append(el("p","empty",item.needed || "Импортируй оригинальный файл, чтобы работать с ним здесь."));
      return;
    }
    const path=local(file.path);
    if(!path) return;
    const imported=path.pathname.startsWith("/api/library/");
    if(file.kind==="app") {
      if(taskId)path.searchParams.set("task",taskId);
      const frame=el("iframe","module-frame");frame.title=file.title;frame.src=path.href;
      panel.append(frame);return;
    }
    const actions=el("div","document-head");
    const download=el("a","secondary","Скачать оригинал");download.href=path.href;download.download=file.name || file.title;
    actions.append(el("strong","",file.title),download);panel.append(actions);
    if(file.kind==="media") {
      if(imported)path.searchParams.set("preview","1");
      const ext=(file.name || file.path).toLowerCase().split(".").pop();
      if(["mp3","wav"].includes(ext)) { const audio=el("audio");audio.controls=true;audio.src=path.href;panel.append(audio); }
      else if(ext==="pdf"){ const frame=el("iframe","module-frame");frame.title=file.title;frame.src=path.href;panel.append(frame); }
      else {const picture=el("img","module-picture");picture.alt=file.title;picture.src=path.href;panel.append(picture);}
    } else if(file.kind==="document") {
      const reader=el("pre","module-reader","Загружаем документ…");panel.append(reader);
      try {
        let content;
        if(imported){path.searchParams.set("preview","1");content=(await api(path.href)).text;}
        else {
          const url=local(file.preview || file.path);
          if(!url)throw new Error();
          const response=await fetch(url);if(!response.ok)throw new Error();content=await response.text();
        }
        if(alive() && selection===seq)reader.textContent=content;
      } catch { if(alive() && selection===seq)reader.textContent="Предпросмотр недоступен. Можно скачать оригинал."; }
    } else panel.append(el("p","dialog-hint",file.note || "Оригинальный файл хранится на этом компьютере."));
  }
  async function refresh(preferred) {
    let stored=[];
    try {stored=await api("/api/library/"+item.id);}
    catch(err){ if(alive())status.textContent=err.message; }
    if(!alive())return;
    files=[...(item.library || []),...stored];
    menu.replaceChildren();
    for(const f of files){
      const b=button(f.title,"filter",()=>show(f));b.dataset.path=f.path;menu.append(b);
    }
    const match=preferred && files.find(f=>f.path===preferred || f.title===preferred);
    await show(match || files[0]);
  }
  if(item.needed)status.textContent=item.needed;
  input.addEventListener("change", async()=>{
    const pending=Array.from(input.files);if(!pending.length)return;
    input.value="";upload.disabled=true;let added=0, existing=0, last;
    try{
      for(const file of pending){
        status.textContent="Импортируем "+file.name+"…";
        const response=await api("/api/library/"+item.id+"?name="+encodeURIComponent(file.name),{
          method:"POST",headers:{"Content-Type":"application/octet-stream"},body:file
        });
        if(response.added)added++;else existing++;
        last=response.path;
      }
      status.textContent="Файлов добавлено: "+added+". Уже в центре: "+existing+".";
    }catch(err){status.textContent=err.message;}
    finally{upload.disabled=false;if(alive())await refresh(last || selected?.path);}
  });
  await refresh();
}
$("module-dialog").addEventListener("close",()=>$("module-body").replaceChildren());
