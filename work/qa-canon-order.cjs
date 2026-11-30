'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const order = require('./canon-order.js');
const bank = require('./daily-canon-bank.js');

const original = new Map(bank.map(card => [card.id,card]));
const ranks = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
const clone = value => JSON.parse(JSON.stringify(value));
const roundtrip = state => {
  const restored = order.restore(clone(state));
  assert.deepEqual(restored,state);
  return restored;
};

function decks() {
  const before = JSON.stringify(bank);
  const starts = new Set(), pairs = new Set(), seen = new Set();
  for (const seed of [...Array(512).keys(),0xffffffff]) {
    const hands = order.rounds(seed);
    assert.deepEqual(hands.map(h => h.bookId).sort(),['daodejing','yijing','zhuangzi']);
    assert.equal(new Set(hands.flatMap(h => h.cards.map(c=>c.id))).size,9);
    for (const hand of hands) {
      const cards = hand.cards;
      assert.equal(new Set(cards.map(c => c.section)).size,3);
      for (const card of cards) {
        assert.equal(card,original.get(card.id));
        assert.equal(card.bookId,hand.bookId);
        seen.add(card.id);
      }
      const ids = cards.slice().sort((a,b)=>a.section-b.section).map(c=>c.id);
      assert.deepEqual(hand.solution,ids);
      const permutation = cards.map(c=>ids.indexOf(c.id)).join('');
      assert.notEqual(permutation,'012');
      starts.add(permutation);
      const [first,second] = hand.hint.map(id=>ids.indexOf(id));
      assert(first>=0 && second>first);
      pairs.add(String(first)+second);
      // Even knowing the initial hand is unsorted, the clue still leaves the
      // player at least two plausible solutions.
      const layouts = ranks.map(row=>row.map(i=>ids[i]));
      const possible = layouts.filter(row=>row.some((id,i)=>id!==cards[i].id) &&
        row.indexOf(hand.hint[0])<row.indexOf(hand.hint[1]));
      assert(possible.length>=2);
    }
  }
  assert.equal(JSON.stringify(bank),before);
  assert.equal(seen.size,36);
  assert.equal(starts.size,5);
  assert.deepEqual(pairs,new Set(['01','02','12']));
  console.log('PASS 513 seeds deal three distinct chapters per book, every unsorted permutation and a partial clue');
}

function edit(state, target) {
  for (let i=0; i<target.length; i++) {
    while (state.order.indexOf(target[i])>i) {
      const bytes = JSON.stringify(state);
      const moved = order.move(state,target[i],-1);
      assert.notEqual(moved,state);
      assert.equal(JSON.stringify(state),bytes);
      state = roundtrip(moved);
    }
  }
  assert.deepEqual(state.order,target);
  return state;
}

function paths() {
  const seed = 42;
  const hands = order.rounds(seed);
  let completions = 0;
  function visit(start, independent, assisted) {
    if (start.index === hands.length) {
      assert.equal(order.phase(start),'finished');
      assert.deepEqual(start.order,[]);
      assert.equal(order.next(start),start);
      assert.equal(order.submit(start),start);
      assert.equal(order.useHint(start),start);
      assert.deepEqual(order.summary(start),{correct:independent+assisted,independent,assisted,attempted:3});
      completions++;
      return;
    }
    assert.equal(order.phase(start),'arrange');
    assert.equal(order.next(start),start);
    const hand = hands[start.index];
    const sorted = hand.cards.slice().sort((a,b)=>a.section-b.section);
    for (const rank of ranks) {
      const target = rank.map(i=>sorted[i].id);
      const edited = edit(start,target);
      for (const hint of [false,true]) {
        const chosen = hint ? roundtrip(order.useHint(edited)) : edited;
        if (hint) assert.equal(order.useHint(chosen),chosen);
        const scored = roundtrip(order.submit(chosen));
        assert.equal(order.phase(scored),'reveal');
        assert.deepEqual(scored.answers.at(-1),{order:target,hinted:hint});
        assert.equal(order.submit(scored),scored);
        assert.equal(order.move(scored,target[0],1),scored);
        assert.equal(order.useHint(scored),scored);
        const right = rank.every((n,i)=>n===i);
        assert.equal(order.isCorrect(seed,start.index,target),right);
        visit(roundtrip(order.next(scored)),independent+Number(right && !hint),assisted+Number(right && hint));
      }
    }
  }
  visit(roundtrip(order.create(seed)),0,0);
  assert.equal(completions,1728);
  console.log('PASS all 1,728 complete permutation and clue paths restore correctly and count each submission once');
}

function corrupted() {
  const first = order.create(0xffffffff);
  for (const seed of [-1,4294967296,0.5,NaN,null,'42']) assert.throws(()=>order.create(seed),RangeError);
  for (const [id,delta] of [['unknown',1],[first.order[0],-1],[first.order[2],1],[first.order[0],2]]) {
    assert.equal(order.move(first,id,delta),first);
  }
  const edited = order.move(first,first.order[0],1);
  assert.deepEqual(edited.order,[first.order[1],first.order[0],first.order[2]]);
  const revealed = order.submit(order.useHint(edited));
  for (const broken of [null,{}, {...first,seed:0}, {...first,rules:'other'}, {...first,deck:''},
    {...first,order:[first.order[0],first.order[1],first.order[0]]},
    {...first,order:[...first.order,'foreign']}, {...first,hinted:'false'},
    {...first,index:1}, {...first,index:4}, {...first,answers:new Array(1)},
    {...revealed,hinted:false}, {...revealed,order:first.order},
    {...revealed,answers:[{order:first.order,hinted:true}]},
    {...first,index:1,answers:[{order:first.order,hinted:false}],order:first.order}]) {
    assert.equal(order.restore(broken),null);
  }
  const input = clone(revealed);
  const safe = order.restore(input);
  input.order.reverse();
  input.answers[0].order.reverse();
  assert.deepEqual(safe,revealed);
  console.log('PASS mismatched decks, invalid permutations, impossible transitions and mutated save buffers are isolated');
}

function webContract() {
  const context = vm.createContext({});
  for (const file of ['vendor/seedrandom-3.0.5.min.js','daily-canon-bank.js','canon-order.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
  }
  for (const seed of [0,42,0xffffffff]) {
    assert.deepEqual(clone(context.EarthCanonOrder.rounds(seed)),clone(order.rounds(seed)));
    assert.deepEqual(clone(context.EarthCanonOrder.restore(clone(order.create(seed)))),clone(order.create(seed)));
  }
  const actual = order.rounds(42).map(h=>[h.cards.map(c=>c.id),h.hint]);
  assert.deepEqual(actual,[
    [['daodejing-64','daodejing-1','daodejing-11'],['daodejing-11','daodejing-64']],
    [['zhuangzi-2','zhuangzi-20','zhuangzi-3'],['zhuangzi-3','zhuangzi-20']],
    [['yijing-26','yijing-66','yijing-14'],['yijing-26','yijing-66']]
  ]);
  console.log('PASS a frozen hand and browser/CommonJS parity preserve the seed, starting positions and clues');
}

decks();
paths();
corrupted();
webContract();
