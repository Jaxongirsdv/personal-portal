import './style.css';
import { esc } from '../core/ui.js';
import * as Mic from '../core/recognition.js';
import * as Speech from '../core/speech.js';
import { today } from '../core/storage.js';
import { addPhrase, importClassroomCards, listPhrases } from '../core/phrases.js';
import { TEACHER_XP, creditTeacherTurn, importTeacherLessons, recordTeacherLesson } from '../core/teacher-progress.js';
import { BOOKS, COURSE_LESSONS, TEACHERS, getLesson, opening, parseRoute } from './course.js';
import { renderClassroom } from './view.js';

async function api(route, body) {
  const options = body === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
  const response = await fetch('/api/classroom/'+route,{...options,cache:'no-store'});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Сервер учительской не отвечает.');
  return data;
}

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem('classroom.'+key)) ?? fallback; }
  catch { return fallback; }
}
function saveLocal(key, value) {
  try { localStorage.setItem('classroom.'+key,JSON.stringify(value)); } catch {}
}

// Учитель вплетает в занятие фразы, которые пора повторить: из общего словаря, не больше восьми
function dueVocabulary() {
  const t = today();
  return listPhrases().filter(p => !p.card || p.card.due <= t).slice(0,8).map(p => p.en);
}

// Один курс: урок курса показывает «Занятие с учителем» и открывает занятие на ту же тему —
// разговор с Эммой или правило с Анной (#/classroom:emma-3)
const COURSE_LINKS = COURSE_LESSONS.flatMap(lesson => lesson.course.flatMap(courseLesson => [
  { lesson:courseLesson, param:'emma-'+lesson.id, label:'Поговорить с Эммой', note:lesson.title },
  { lesson:courseLesson, param:'anna-'+lesson.id, label:'Разобрать правило с Анной', note:lesson.title },
]));

export function createClassroomSection() {
  const root = document.createElement('div');
  root.className = 'cl-room';
  const rememberedTeacher = readLocal('teacher','emma');
  let teacher = Object.hasOwn(TEACHERS,rememberedTeacher) ? rememberedTeacher : 'emma';
  let lesson = null, state = null, active = false, generation = 0, recorder = 0, poll;
  let opened; // адрес, по которому уже открыли занятие: перерисовка портала его не повторяет
  const busy = new Set();
  const drafts = new Map();
  const bookmarkDrafts = new Map();
  const openDetails = new Set();
  const ui = {
    book: teacher==='leo'?'words':'english', reader:false, notice:'',
    listening:false, connectionLost:false, micLang:readLocal('micLang','en-US'), mic:Mic.isSupported(), audio:Speech.isSupported(),
  };
  const currentKey = () => teacher+':'+state?.lesson;

  function draw() {
    if (!active || !state) return;
    const key = currentKey();
    const draft = drafts.get(key) || {text:'',mode:'text'};
    const bookmarkDraft = bookmarkDrafts.get(state.lesson+':'+ui.book) ?? state.bookmarks[ui.book] ?? '';
    root.innerHTML = renderClassroom(state,{...ui,draft:draft.text,draftMode:draft.mode,sending:busy.has(key),bookmarkDraft});
    root.querySelectorAll('details[data-details]').forEach(el=>{el.open = openDetails.has(el.dataset.details);});
  }
  function notice(message) { ui.notice=message; draw(); }
  function stopSound() { window.speechSynthesis?.cancel(); }
  function stopMic() { recorder++; if (ui.listening) Mic.cancel(); ui.listening=false; }
  function stopMedia() { stopMic(); stopSound(); }
  function play(id, slow) {
    if (!state) return;
    const line = id==='opening' ? opening(teacher,getLesson(state.lesson)).spoken : state.turns.find(t=>t.id===id)?.spoken;
    if (line) Speech.speak(line,{voiceIndex:TEACHERS[teacher].voice,rate:slow?0.65:0.92});
  }

  async function refresh() {
    const version = ++generation;
    clearTimeout(poll);
    const params = new URLSearchParams({teacher});
    if (lesson !== null) params.set('lesson',lesson);
    try {
      const next = await api('session?'+params);
      if (!active || version!==generation) return;
      state = next;
      if (ui.connectionLost) ui.notice='';
      // Один словарь: прежний «Мой словарь» из базы Учительской переезжает в общий.
      // Добавляется только новое, база остаётся как есть
      const moved = importClassroomCards(state.cards, n => getLesson(n)?.title);
      if (moved) ui.notice = `Фразы из прежнего «Моего словаря» теперь в общем словаре: ${moved}. Они повторяются в «Практике».`;
      // Один прогресс: занятия, завершённые раньше, засчитываются в курс, XP и серию — один раз
      const counted = importTeacherLessons(state.completedAt, n => getLesson(n));
      if (counted) ui.notice = `Пройденные занятия с учителями засчитаны в общий прогресс: ${counted}.`;
      ui.connectionLost=false;
      const key=currentKey(), queued=readLocal('outbox.'+key,null);
      if (queued && !busy.has(key)) {
        const accepted=state.turns.find(t=>t.id===queued.id);
        if (accepted) saveLocal('outbox.'+key,null);
        else if (!drafts.has(key)) drafts.set(key,{text:queued.input,mode:queued.mode});
      }
      draw();
      if (!busy.has(currentKey()) && state.turns.some(t=>t.status==='pending')) poll=setTimeout(refresh,1800);
    } catch (error) {
      if (!active || version!==generation) return;
      ui.connectionLost=true;
      if (state) notice(error.message);
      else root.innerHTML=`<section class="cl-panel" role="alert"><h2>Учителя</h2><p>${esc(error.message)}</p><button data-action="reload">Повторить</button></section>`;
    }
  }
  function change(teacherId, lessonId) {
    stopMedia(); clearTimeout(poll);
    teacher=teacherId; lesson=lessonId; state=null;
    saveLocal('teacher',teacher);
    ui.notice=''; ui.reader=false; ui.book=teacher==='leo'?'words':'english';
    root.innerHTML='<p class="cl-wait" role="status">Открываю занятие…</p>';
    return refresh();
  }

  async function send(previous) {
    if (!state || busy.has(currentKey())) return;
    const key = currentKey(), person = teacher, lessonId = state.lesson;
    const draft = drafts.get(key) || {text:'',mode:'text'};
    const input = previous?.input ?? draft.text.trim(), mode = previous?.mode ?? draft.mode;
    if (!input) { notice('Напиши ответ или нажми «Говорить».'); root.querySelector('[data-input]')?.focus(); return; }
    stopMedia();
    const outbox = readLocal('outbox.'+key,null);
    const id = previous?.id || (outbox?.input===input && outbox?.mode===mode ? outbox.id : crypto.randomUUID());
    saveLocal('outbox.'+key,{id,input,mode});
    busy.add(key); drafts.delete(key); ui.notice='';
    const visibleTurn = state.turns.find(t=>t.id===id);
    if (visibleTurn) visibleTurn.status='pending';
    else state.turns.push({id,input,mode,status:'pending'});
    draw();
    let failure='';
    try {
      const reply = await api('message',{id,teacher:person,lesson:lessonId,input,mode,book:ui.book,due:dueVocabulary()});
      saveLocal('outbox.'+key,null);
      // Ответ учителя на настоящую попытку засчитывается в XP и серию, как упражнения курса
      if (reply.attempt) creditTeacherTurn();
    } catch (error) { failure=error.message; }
    finally { busy.delete(key); }
    if (!active || person!==teacher || state?.lesson!==lessonId) return;
    await refresh();
    if (!active || person!==teacher || state?.lesson!==lessonId) return;
    const turn = state.turns.find(t=>t.id===id);
    if (failure && !turn) {
      drafts.set(key,{text:input,mode}); notice(failure);
    } else if (failure && turn?.status==='pending') notice(failure);
    else if (!failure && mode==='voice' && turn?.spoken) play(id,false);
    if (turn?.status==='done') root.querySelector('.cl-chat-log article:last-child')?.scrollIntoView({block:'nearest'});
  }

  async function capture() {
    if (!state) return;
    if (ui.listening) { stopMic(); notice('Запись остановлена.'); return; }
    stopSound();
    const key=currentKey(), run=++recorder;
    ui.listening=true; ui.notice='Слушаю. Произнеси одну реплику.'; draw();
    try {
      const heard=await Mic.listen({lang:ui.micLang,timeout:20000});
      if (!active || run!==recorder || currentKey()!==key) return;
      const earlier=drafts.get(key)?.text.trim() || '';
      drafts.set(key,{text:[earlier,heard[0].transcript].filter(Boolean).join(' '),mode:'voice'});
      ui.notice='Проверь расшифровку и нажми «Отправить».';
    } catch (error) { if (run===recorder) ui.notice=Mic.describeError(error.message); }
    finally { if (run===recorder) { ui.listening=false; draw(); root.querySelector('[data-input]')?.focus(); } }
  }

  root.addEventListener('input', e=>{
    if (state && e.target.matches('[data-bookmark-form] input')) {
      bookmarkDrafts.set(state.lesson+':'+ui.book,e.target.value); return;
    }
    if (!e.target.matches('[data-input]') || !state) return;
    const key=currentKey();
    drafts.set(key,{text:e.target.value,mode:drafts.get(key)?.mode || 'text'});
  });
  root.addEventListener('toggle', e=>{
    if (!e.target.matches?.('details[data-details]') || !root.contains(e.target)) return;
    if (e.target.open) openDetails.add(e.target.dataset.details);
    else openDetails.delete(e.target.dataset.details);
  },true);
  root.addEventListener('submit', async e=>{
    if (e.target.matches('[data-compose]')) { e.preventDefault(); return send(); }
    if (!state || !e.target.matches('[data-bookmark-form]')) return;
    e.preventDefault();
    const markedLesson=state.lesson, book=ui.book, label=e.target.elements.label.value.trim();
    try {
      await api('bookmark',{lesson:markedLesson,book,label});
      bookmarkDrafts.delete(markedLesson+':'+book);
      if (active && state?.lesson===markedLesson) {
        ui.notice=label?'Закладка сохранена.':'Закладка удалена.'; await refresh();
      }
    } catch (error) { notice(error.message); }
  });
  root.addEventListener('keydown', e=>{
    if (e.target.matches('[data-input]') && e.key==='Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); void send();
    }
  });
  root.addEventListener('change', async e=>{
    const el=e.target;
    if (el.matches('[data-lesson]')) return change(teacher,Number(el.value));
    if (el.matches('[data-mic-lang]')) { ui.micLang=el.value; saveLocal('micLang',el.value); return; }
    if (el.matches('[data-import]') && el.files[0]) {
      try { const data=JSON.parse(await el.files[0].text()); await api('restore',data); ui.notice='Дневник дополнен записями из копии.'; await refresh(); }
      catch (error) { notice(error.message); }
    }
  });
  root.addEventListener('click', async e=>{
    const el=e.target.closest('button');
    if (!el || !root.contains(el) || el.disabled) return;
    const d=el.dataset;
    try {
      if (d.action==='reload') return refresh();
      if (!state) return;
      if (d.teacher) return change(d.teacher,lesson);
      if (d.action==='curator') return change('curator',lesson);
      if (d.topic) return change('emma',Number(d.topic));
      if (d.action==='continue') return change(teacher,null);
      if (d.action==='stop') return stopSound();
      if (d.action==='mic') return capture();
      if (d.play || d.slow) return play(d.play || d.slow,!!d.slow);
      if (d.retry) return send(state.turns.find(t=>t.id===d.retry));
      if (d.book && Object.hasOwn(BOOKS,d.book)) { ui.book=d.book; draw(); return; }
      if (d.action==='reader') { ui.reader=!ui.reader; draw(); return; }
      if (d.action==='complete') {
        el.disabled=true;
        const finished = getLesson(state.lesson);
        await api('complete',{lesson:finished.id});
        // Один прогресс: занятие засчитывается в курс, XP и серию на всех устройствах
        const counted = recordTeacherLesson({ lesson:finished.id, title:finished.title, course:finished.course });
        await change('emma',null);
        if (counted) notice(`Занятие засчитано: +${TEACHER_XP.lesson} XP${finished.course.length ? ', и оно отмечено в уроках курса' : ''}.`);
        return;
      }
      if (d.save) {
        const turn = state.turns.find(t=>t.id===d.save);
        if (!turn?.phrase || !turn.meaning) return;
        const { added } = addPhrase({ en:turn.phrase, ru:turn.meaning, from:TEACHERS[teacher].name, lesson:state.lesson, topic:getLesson(state.lesson)?.title });
        notice(added ? 'Фраза в словаре: повторишь её в «Практике», в том числе на телефоне.' : 'Эта фраза уже в словаре.');
      }
    } catch (error) { notice(error.message); }
  });
  return {
    // Вкладка «Учительской» между «Курсом» и «Практикой»; адрес прежний — #/classroom,
    // занятие с учителем — #/classroom:emma-3
    id:'classroom',icon:'🧑‍🏫',label:'Учителя',parent:'english',render:()=>'',
    lessons:COURSE_LINKS,
    mount(container, param) {
      active=true; container.append(root);
      const wanted = param !== opened ? parseRoute(param) : null;
      opened = param;
      if (wanted) { void change(wanted.teacher,wanted.lesson); return; }
      if (!state) root.innerHTML='<p class="cl-wait" role="status">Открываю занятие…</p>';
      void refresh();
    },
    unmount() { active=false; opened=undefined; generation++; clearTimeout(poll); stopMedia(); },
  };
}
