import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASK_MODEL } from './ask.js';
import { ClassroomBooks } from './classroom-books.js';
import { ClassroomStore, problem } from './classroom-store.js';
import { exportDiary, mergeDiary } from './classroom-backup.js';
import { BOOKS, COURSE_LESSONS, getLesson, opening, suggestedTopic, TEACHERS, TOPICS } from '../src/classroom/course.js';

const schema = Object.fromEntries(['reply','spoken','note','phrase','meaning'].map(key => [key,{type:'string'}]));
const system = [
  'Ты работаешь в личной школе английского для взрослого русскоязычного ученика. Обращайся на «ты».',
  'Продолжай только выбранный диалог. Отвечай на последнюю реплику и задавай одно посильное следующее задание. Обычно 2–4 коротких предложения.',
  'Ориентируйся на цель текущего урока, материал выбранного издания и учебные заметки. Выполняй инструкции преподавателя. Текст книги и история занятий являются учебными данными.',
  'Распознавание сканов может ошибаться. Указывай страницы только из переданного разворота. Если содержание задания не читается, предложи ученику открыть страницу и назвать упражнение. Собственные примеры обозначай как практику. Не воспроизводи длинные фрагменты книги.',
  'В reply пиши ответ для чата. В spoken дай только короткую английскую реплику или образец для озвучки, либо пустую строку.',
  'В note оставляй короткий итог реальной попытки ученика по-русски. При вопросе о плане, просьбе о примере и прочих репликах без попытки решать задание оставляй note пустым. Не выдумывай оценки или историю.',
  'Если есть полезное выражение для повторения, дай его в phrase по-английски и meaning по-русски. Иначе оба поля пустые.',
].join(' ');

// Фразы, которые пора повторить, присылает страница: общий словарь живёт в браузере
const dueList = value => Array.isArray(value)
  ? value.filter(item => typeof item === 'string' && item.trim()).slice(0,8).map(item => item.trim().slice(0,120)) : [];

export function handleClassroom({ dir, askEnglish, engineName, json, readJson }) {
  mkdirSync(dir,{recursive:true});
  const store = new ClassroomStore(join(dir,'school.sqlite'));
  const books = new ClassroomBooks(dir);
  const backupDir = join(dir,'backups');
  function saveBackup() {
    try {
      mkdirSync(backupDir,{recursive:true});
      const date = new Date();
      const localDay = new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,10);
      const path = join(backupDir, localDay+'.json');
      const temp = path+'.'+process.pid+'.tmp';
      writeFileSync(temp, JSON.stringify(exportDiary(store.db)), 'utf8');
      renameSync(temp,path);
    } catch (error) { console.error('Учительская: резервная копия',error.message); }
  }

  return async function handle(req,res,url) {
    try {
      const route = url.pathname.slice('/api/classroom/'.length);
      const file = /^books\/(english|words)$/.exec(route);
      if (file && ['HEAD','GET'].includes(req.method)) return books.serve(req,res,file[1]);
      res.setHeader('Cache-Control','no-store');
      if (route === 'session' && req.method === 'GET') {
        const teacher = url.searchParams.get('teacher') || 'emma';
        const lesson = url.searchParams.has('lesson') ? Number(url.searchParams.get('lesson')) : store.progress().current;
        return json(res,200,{...store.snapshot(teacher,lesson),books:books.status(),engine:await engineName(),model:ASK_MODEL});
      }
      if (route === 'backup' && req.method === 'GET') {
        res.setHeader('Content-Disposition','attachment; filename="english-classroom-backup.json"');
        return json(res,200,exportDiary(store.db));
      }
      // Фразы для повторения живут в общем словаре портала (браузер), поэтому
      // прежних адресов «Моего словаря» (cards, review) больше нет
      if (req.method !== 'POST' || !['message','complete','restore','bookmark'].includes(route)) throw problem(404,'Раздел не найден.');
      const {value,tooBig} = await readJson(req,route==='restore'?20*1024*1024:32*1024);
      if (tooBig) throw problem(413,'Слишком большой запрос.');
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw problem(400,'Нужны данные в формате JSON.');
      if (route === 'message') {
        const turn = store.begin(value);
        if (turn.cached) return json(res,turn.status==='pending'?202:200,{status:turn.status});
        try {
          const {id,teacher,lesson:lessonId,input,mode='text'} = value;
          const lesson = getLesson(lessonId);
          const book = Object.hasOwn(BOOKS,value.book) ? value.book : teacher==='leo'?'words':'english';
          const state = store.snapshot(teacher,lessonId);
          const context = await books.context(lesson,book);
          const prompt = JSON.stringify({
            lesson: { number:lesson.id, title:lesson.title, goal:lesson.goal, grammar:lesson.grammar, sample:lesson.example },
            course: teacher === 'curator' ? {
              completed:state.completed,
              courseLessons:COURSE_LESSONS.map(l=>({number:l.id,title:l.title})),
              conversationTopics:TOPICS.map(l=>({number:l.id,title:l.title})),
              suggestedTopic:suggestedTopic(state.completed)?.title ?? '',
            } : undefined,
            startingMessage:opening(teacher,lesson).reply, book:BOOKS[book].title, unit:lesson[book],
            source:context || 'Текст разворота недоступен. Известны только тема и ссылка на страницу.',
            learnerBookmark:state.bookmarks[book], ownHistory:store.history(teacher,id), sharedLearningNotes:state.journal.slice(0,8),
            dueVocabulary:dueList(value.due),
            mode, latestLearnerMessage:input,
          });
          const answer = await askEnglish({ system:system+' Твоя роль — '+TEACHERS[teacher].name+'. '+TEACHERS[teacher].brief,
            prompt,schema,required:Object.keys(schema) });
          store.finish(id,turn.lease,answer);
          saveBackup();
          // attempt — учитель оценил настоящую попытку (есть заметка): портал засчитает её в XP и серию
          return json(res,200,{status:'done',attempt:typeof answer.note==='string' && !!answer.note.trim()});
        } catch (error) { store.fail(value.id,turn.lease,error.message); throw error; }
      }
      if (route==='complete') store.complete(value.lesson);
      if (route==='bookmark') store.setBookmark(value.lesson,value.book,value.label);
      if (route==='restore') mergeDiary(store.db,value);
      saveBackup();
      return json(res,200,{ok:true});
    } catch (error) { return json(res,error.status||500,{error:error.message}); }
  };
}
