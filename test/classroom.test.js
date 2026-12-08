import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ClassroomStore } from '../server/classroom-store.js';
import { exportDiary, mergeDiary } from '../server/classroom-backup.js';
import { BOOKS, COURSE_LESSONS, LESSONS, TOPICS, parseRoute, suggestedTopic } from '../src/classroom/course.js';
import { findLesson } from '../src/data/curriculum.js';

const newTurn = () => ({id:randomUUID(),teacher:'emma',lesson:1,mode:'text',input:'I usually get up at seven.'});
const answer = {reply:'What do you do next?',spoken:'What do you do next?',note:'Ученик самостоятельно назвал время подъёма.',phrase:'get up',meaning:'вставать'};
test('курс начинается с распорядка дня, у каждой темы два локальных разворота', () => {
  assert.equal(LESSONS.length,24);
  assert.equal(LESSONS[0].title,'Мой обычный день');
  for(const [i,l] of LESSONS.entries()) {
    assert.equal(l.id,i+1);
    for(const key of Object.keys(BOOKS)) assert.ok(Number.isInteger(l[key].page) && l[key].label);
  }
});

test('отдельная переписка, общий дневник, повторы, перезапуск и перенос копии', () => {
  const dir=mkdtempSync(join(tmpdir(),'classroom-test-')), file=join(dir,'school.sqlite');
  let store=new ClassroomStore(file);
  const copy=new ClassroomStore(':memory:');
  try {
    const t=newTurn(), now=Date.now();
    assert.equal(store.progress().current,1);
    assert.throws(()=>store.complete(1),/задание/);
    const run=store.begin(t,now);
    assert.equal(store.begin(t,now).status,'pending');
    assert.throws(()=>store.begin(newTurn(),now),/отвечает/);
    assert.throws(()=>store.begin({...t,input:'changed'},now),/другой/);
    store.finish(t.id,run.lease,answer);
    assert.equal(store.begin(t,now).status,'done');
    assert.equal(store.snapshot('emma',1).turns.length,1);
    const anna=store.snapshot('anna',1);
    assert.equal(anna.turns.length,0);
    assert.equal(anna.journal[0].note,answer.note);
    assert.equal(anna.canComplete,true);
    store.setBookmark(1,'english','упр. 2b');
    store.setBookmark(1,'words','упр. 3');
    assert.equal(store.snapshot('anna',1).bookmarks.english,'упр. 2b');
    store.setBookmark(3,'english','упр. 4');
    assert.equal(store.snapshot('emma',3).bookmarks.english,'упр. 4','занятие к курсу открыто сразу, не по очереди');
    // Прежний «Мой словарь» остаётся в базе как копия: страница переносит его в общий словарь
    store.db.prepare('INSERT INTO cards(phrase,meaning,lesson,stage,due,added) VALUES(?,?,?,?,?,?)').run('get up','вставать',1,1,now,now);
    assert.deepEqual(store.snapshot('anna',1).cards.map(c=>[c.phrase,c.stage]),[['get up',1]]);
    assert.deepEqual(store.complete(1).completed,[1]);
    assert.equal(store.complete(1).current,2);
    assert.throws(()=>store.complete(3),/задание/,'занятие завершается после задания, а не по порядку');
    store.close();store=new ClassroomStore(file);
    assert.equal(store.progress().current,2);
    assert.equal(store.snapshot('emma',1).turns[0].reply,answer.reply);
    assert.equal(store.snapshot('leo',1).bookmarks.words,'упр. 3');
    const backup=exportDiary(store.db);
    mergeDiary(copy.db,backup);mergeDiary(copy.db,backup);
    assert.deepEqual(exportDiary(copy.db),backup);
    const {bookmarks,...earlierBackup}=backup;
    mergeDiary(copy.db,earlierBackup);
    assert.deepEqual(exportDiary(copy.db).bookmarks,bookmarks);
    assert.throws(()=>mergeDiary(copy.db,{...backup,cards:[{}]}),/копией/);
    assert.deepEqual(exportDiary(copy.db),backup);
    copy.setBookmark(1,'english','');
    assert.equal(copy.snapshot('sam',1).bookmarks.english,undefined);
  } finally { store.close();copy.close();rmSync(dir,{recursive:true,force:true}); }
});

test('один курс: занятия 1–10 прикреплены к урокам курса, 11–24 — разговорные темы', () => {
  assert.deepEqual(COURSE_LESSONS.map(l=>l.id),[1,2,3,4,5,6,7,8,9,10]);
  assert.deepEqual(TOPICS.map(l=>l.id),Array.from({length:14},(_,i)=>i+11));
  for (const lesson of COURSE_LESSONS) {
    for (const id of lesson.course) assert.ok(findLesson(id),`урока курса ${id} нет — занятие ${lesson.id} ведёт в никуда`);
  }
  // Урок «Past Simple» ведёт к Эмме на ту же тему
  const pastSimple = COURSE_LESSONS.find(l=>l.course.includes('a2-u1-l2'));
  assert.equal(pastSimple.title,'Вчера и на прошлой неделе');
  assert.ok(['a2-u1-l1','a2-u1-l3'].every(id=>pastSimple.course.includes(id)),'весь юнит Past Simple');
  assert.equal(COURSE_LESSONS.find(l=>l.course.includes('a2-u2-l1')).title,'Что происходит сейчас');
});

test('адрес занятия: учитель и номер, куратор предлагает непройденную тему', () => {
  assert.deepEqual(parseRoute('emma-3'),{teacher:'emma',lesson:3});
  assert.deepEqual(parseRoute('anna-10'),{teacher:'anna',lesson:10});
  assert.deepEqual(parseRoute('7'),{teacher:'emma',lesson:7},'просто номер — к Эмме');
  for (const bad of [null,'','emma','emma-0','emma-25','nobody-3','emma-3-x','../3']) assert.equal(parseRoute(bad),null,String(bad));
  assert.equal(suggestedTopic([]).id,11);
  assert.equal(suggestedTopic([1,2,11,12]).id,13);
  assert.equal(suggestedTopic(TOPICS.map(l=>l.id)),null);
});

test('занятие к уроку курса открыто сразу, завершать можно в любом порядке', () => {
  const store=new ClassroomStore(':memory:');
  try {
    const t={...newTurn(),lesson:3,input:'Yesterday I went to the cinema.'}, now=Date.now();
    assert.equal(store.progress().current,1);
    const run=store.begin(t,now);
    store.finish(t.id,run.lease,answer);
    assert.equal(store.snapshot('emma',3).canComplete,true);
    assert.deepEqual(store.complete(3).completed,[3]);
    assert.equal(store.progress().current,1,'следующее занятие — первое непройденное');
  } finally { store.close(); }
});

test('повтор после прерывания сохраняет одну реплику и не принимает опоздавший ответ', () => {
  const store=new ClassroomStore(':memory:');
  try {
    const t=newTurn(), now=Date.now();
    const first=store.begin(t,now);
    const second=store.begin(t,now+160000);
    assert.notEqual(first.lease,second.lease);
    store.finish(t.id,first.lease,answer);
    store.fail(t.id,second.lease,'Ошибка соединения');
    const retry=store.begin(t,now+160100);
    store.finish(t.id,retry.lease,answer);
    const {turns}=store.snapshot('emma',1);
    assert.equal(turns.length,1);
    assert.equal(turns[0].status,'done');
  } finally { store.close(); }
});

test('копия дневника с занятиями, пройденными не по порядку, восстанавливается', () => {
  const source=new ClassroomStore(':memory:'), target=new ClassroomStore(':memory:');
  try {
    const t={...newTurn(),lesson:3}, now=Date.now();
    const run=source.begin(t,now);
    source.finish(t.id,run.lease,answer);
    source.complete(3);
    const backup=exportDiary(source.db);
    assert.deepEqual(backup.completed.map(c=>c.lesson),[3]);
    mergeDiary(target.db,backup);
    assert.deepEqual(target.progress().completed,[3]);
    assert.throws(()=>mergeDiary(target.db,{...backup,completed:[...backup.completed,...backup.completed]}),/копией/,'одно занятие дважды');
    assert.throws(()=>mergeDiary(target.db,{...backup,completed:[null]}),/копией/);
  } finally { source.close();target.close(); }
});

test('копия отдельной «Учительской» (english-teacher-room) восстанавливается в портале', () => {
  const source=new ClassroomStore(':memory:'), target=new ClassroomStore(':memory:');
  try {
    const t=newTurn(), now=Date.now();
    const run=source.begin(t,now);
    source.finish(t.id,run.lease,answer);
    const standalone={...exportDiary(source.db),format:'english-teacher-room'};
    mergeDiary(target.db,standalone);
    assert.equal(target.snapshot('emma',1).turns[0].reply,answer.reply);
    assert.throws(()=>mergeDiary(target.db,{...standalone,format:'something-else'}),/копией/);
  } finally { source.close();target.close(); }
});
