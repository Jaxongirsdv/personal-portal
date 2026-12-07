import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ClassroomStore } from '../server/classroom-store.js';
import { exportDiary, mergeDiary } from '../server/classroom-backup.js';
import { BOOKS, LESSONS } from '../src/classroom/course.js';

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
    assert.throws(()=>store.setBookmark(2,'english','упр. 4'),/откроется/);
    store.addCard(t.id,now);store.addCard(t.id,now);
    let cards=store.snapshot('anna',1).cards;
    assert.equal(cards.length,1);
    store.review(cards[0].id,true,cards[0].due);
    store.review(cards[0].id,true,cards[0].due);
    assert.equal(store.snapshot('anna',1).cards[0].stage,1);
    assert.deepEqual(store.complete(1).completed,[1]);
    assert.equal(store.complete(1).current,2);
    assert.throws(()=>store.complete(3),/текущий/);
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
