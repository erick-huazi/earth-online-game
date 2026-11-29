'use strict';
const assert = require('node:assert/strict');
const calendar = require('./canon-calendar.js');
const quiz = require('./daily-canon.js');
const blank = () => [];

// Walk an entire Gregorian cycle using month lengths and a known Saturday.
// This oracle uses neither Date normalization nor the production month shifter.
let weekday = 5;
let daysSeen = 0;
for (let year = 2000; year < 2400; year++) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31,30,31,30,31,31,30,31,30,31];
  for (let i = 0; i < 12; i++) {
    const month = year + '-' + String(i + 1).padStart(2, '0');
    const view = calendar.monthView(month, '2400-01-01', blank);
    assert.equal(view.offset, weekday, month);
    assert.equal(view.days.length, lengths[i], month);
    assert.equal(view.days.at(-1).day, month + '-' + lengths[i]);
    assert.equal(calendar.shiftMonth(view.next, -1), month);
    weekday = (weekday + lengths[i]) % 7;
    daysSeen += lengths[i];
  }
}
assert.equal(daysSeen, 146097);
assert.equal(weekday, 5);
assert.equal(calendar.monthView('0001-01','0001-01-01',blank).previous, null);
assert.equal(calendar.monthView('0001-01','0001-01-01',blank).offset, 0);
assert.equal(calendar.monthView('0096-02','0096-02-01',blank).days.length, 29);
assert.equal(calendar.shiftMonth('0099-12', 1), '0100-01');
assert.equal(calendar.monthView('9999-12','9999-12-31',blank).days.at(-1).day, '9999-12-31');
assert.equal(calendar.shiftMonth('9999-12', 1), null);
for (const month of ['0000-01','10000-01','2026-13','2026-1','2026-11-01',null]) {
  assert.equal(calendar.isMonth(month), false);
  assert.equal(calendar.shiftMonth(month, -1), null);
}
console.log('PASS 4,800 Gregorian months match an independent weekday and length oracle, including leap centuries and small years');

// Literal v2.8 deck signatures and picks. The fifth reveal still precedes
// the final action which opens the scorecard.
const round25 = {rules:'daily-canon-v1',day:'2026-11-25',deck:'294b5745',index:4,
  answers:['zhuangzi','daodejing','daodejing','yijing','zhuangzi']};
const round26 = {rules:'daily-canon-v1',day:'2026-11-26',deck:'855f6ebd',index:5,
  answers:['yijing','yijing','yijing','yijing','yijing']};
const round27 = {rules:'daily-canon-v1',day:'2026-11-27',deck:'ff0efe8a',index:0,answers:['zhuangzi']};
const archives = {
  '2026-11-24':[quiz.create('2026-11-24')],
  '2026-11-25':[JSON.stringify(round25)],
  '2026-11-26':[JSON.stringify(round26)],
  '2026-11-27':[round27],
  '2026-11-28':['{'],
};
const before = JSON.stringify(archives);
const reads = [];
const november = calendar.monthView('2026-11','2026-11-29', day => {
  assert(!reads.includes(day), 'date read twice: ' + day);
  reads.push(day);
  return archives[day];
});
assert.deepEqual(reads, Array.from({length:29},(_,i)=>'2026-11-'+String(i + 1).padStart(2,'0')));
assert.deepEqual(november.days.slice(23).map(x=>x.status), ['empty','partial','finished','partial','invalid','empty','future']);
assert.deepEqual(november.stats, {partial:2, finished:1, answered:11, correct:7, invalid:1});
assert.equal(november.days[24].correct, 5);
assert.equal(november.days[25].correct, 2);
assert.equal(november.days[26].correct, 0);
assert.equal(november.next, null);
assert.equal(JSON.stringify(archives),before);
console.log('PASS a last-question reveal remains resumable, monthly totals use verified first answers, and corrupt dates stay isolated');

const other = {...round27, answers:['yijing']};
function day27(candidates) {
  return calendar.monthView('2026-11','2026-11-27',day=>day === round27.day ? candidates : []).days.at(26);
}
assert.equal(day27([JSON.stringify(round27),other]).correct, 0);
assert.equal(day27([round27,{...other,index:1}]).correct, 1);
assert.equal(day27(['not JSON',other]).correct, 1);
assert.equal(day27([{...round27,deck:'unknown'}]).status, 'invalid');
assert.equal(day27([JSON.stringify(round26)]).status, 'invalid');
assert.equal(day27(['null']).status, 'invalid');
assert.equal(day27([null,undefined]).status, 'empty');
console.log('PASS disk and in-memory records use daily-game precedence; wrong date, malformed JSON and mismatched editions cannot supply a score');

const candidates = ['garbage','2026-11-32','2026-10-31','2026-11-26','2026-11-26','2026-11-28',
  '2026-11-27','2026-11-30','2026-12-01'];
const lookedUp = [];
const recent = calendar.recentPartial('2026-11-29',candidates,day=>{
  lookedUp.push(day);
  if (day === round27.day) return [{...round27,deck:'damaged'}];
  if (day === '2026-10-31') return [quiz.answer(quiz.create(day),'zhuangzi')];
  return archives[day];
});
assert.equal(recent,'2026-10-31');
assert.deepEqual(lookedUp,['2026-11-28','2026-11-27','2026-11-26','2026-10-31']);
assert.equal(calendar.recentPartial('2026-11-29',candidates,day=>{
  assert(day > '2026-11-26', 'should stop at the first usable recent record');
  return archives[day];
}), '2026-11-27');
assert.equal(calendar.recentPartial('2026-11-29', ['2026-11-26','2026-11-30'], day=>archives[day]),null);
console.log('PASS the latest unfinished paper skips duplicate, finished, future and corrupt saves and can cross month boundaries');

const dec31 = quiz.today(Date.parse('2026-12-31T15:59:59.999Z'));
const jan01 = quiz.today(Date.parse('2026-12-31T16:00:00.000Z'));
assert.equal(dec31,'2026-12-31');
assert.equal(jan01,'2027-01-01');
const untouched = () => { throw Error('Future day should not load archive data'); };
const beforeMidnight = calendar.monthView('2027-01',dec31,untouched);
assert(beforeMidnight.days.every(entry => entry.status === 'future'));
assert.equal(beforeMidnight.next,null);
const afterMidnight = calendar.monthView('2027-01',jan01,day=>{
  assert.equal(day,jan01);
  return [];
});
assert.equal(afterMidnight.days[0].status,'empty');
assert(afterMidnight.days.slice(1).every(entry=>entry.status === 'future'));
assert.equal(calendar.monthView('2026-12',jan01,blank).next,'2027-01');
console.log('PASS the new Beijing year opens exactly one additional playable date with no future archive reads');
