'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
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
    assert.equal(context.EarthCanonOrder.decodeChallenge(order.encodeChallenge(seed)),seed);
    assert.equal(context.EarthCanonOrder.encodeChallenge(seed),order.encodeChallenge(seed));
  }
  const actual = order.rounds(42).map(h=>[h.cards.map(c=>c.id),h.hint]);
  assert.deepEqual(actual,[
    [['daodejing-64','daodejing-1','daodejing-11'],['daodejing-11','daodejing-64']],
    [['zhuangzi-2','zhuangzi-20','zhuangzi-3'],['zhuangzi-3','zhuangzi-20']],
    [['yijing-26','yijing-66','yijing-14'],['yijing-26','yijing-66']]
  ]);
  console.log('PASS a frozen hand and browser/CommonJS parity preserve the seed, starting positions and clues');
}

function challengeCompatibility() {
  // PJ1 promises the original bank order, prompts, source locations and clues.
  // If the library changes, keep this deal for existing codes or version the protocol.
  const pinned = bank.map(c=>[c.id,c.bookId,c.section,c.title,c.text,c.prompt,c.start,c.prefix,c.suffix]);
  assert.equal(createHash('sha256').update(JSON.stringify(pinned)).digest('hex'),
    '745468407e3a704908106825b99dfde841db13acd22ee73e64030ca941c311b0');
  for (const [seed,code] of [[0,'PJ1-0000000-98'],[42,'PJ1-000001A-69'],
    [0x7fffffff,'PJ1-1ZZZZZZ-97'],[0x80000000,'PJ1-2000000-94'],[0xffffffff,'PJ1-3ZZZZZZ-93']]) {
    assert.equal(order.encodeChallenge(seed),code);
    assert.equal(order.decodeChallenge(code),seed);
    const sender = order.submit(order.useHint(order.create(seed)));
    const receiver = order.create(order.decodeChallenge(order.encodeChallenge(sender.seed)));
    assert.equal(receiver.deck,sender.deck);
    assert.deepEqual(receiver.answers,[]);
    assert.equal(receiver.hinted,false);
  }
  const boundaryHands = [
    [0,[
      ['zhuangzi-6 zhuangzi-2 zhuangzi-4','zhuangzi-2 zhuangzi-6'],
      ['daodejing-41 daodejing-9 daodejing-33','daodejing-9 daodejing-41'],
      ['yijing-66 yijing-2 yijing-14','yijing-2 yijing-66']]],
    [0xffffffff,[
      ['zhuangzi-19 zhuangzi-1 zhuangzi-6','zhuangzi-6 zhuangzi-19'],
      ['daodejing-41 daodejing-12 daodejing-44','daodejing-12 daodejing-44'],
      ['yijing-22 yijing-28 yijing-4','yijing-22 yijing-28']]]
  ];
  for (const [seed,expected] of boundaryHands) {
    const hands = order.rounds(seed).map(hand=>[hand.cards.map(c=>c.id).join(' '),hand.hint.join(' ')]);
    assert.deepEqual(hands,expected);
  }
  console.log('PASS PJ1 golden codes reproduce the original 36-card bank, positions and clues without sender progress');
}

function mistypedChallenges() {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (const value of [-1,0x100000000,1.5,'42',null,undefined,{}]) {
    assert.throws(()=>order.encodeChallenge(value),RangeError);
  }
  for (const value of [null,0,{},['PJ1-000001A-69'],'', 'PJ2-000001A-69','PJ1-000001A-6９',
    'pj1-000001a-69','PJ1-000001I-69','PJ1-4000000-90','PJ1-000001A-69\n',
    'PJ1-000001A-69&score=3',' PJ1-000001A-69','x'.repeat(65536)]) {
    assert.equal(order.decodeChallenge(value),null);
  }
  // At every position check every pair of differing digits, both a single
  // substitution and (where possible) the original pair typed in reverse.
  for (let position = 0; position < 7; position++) {
    const place = 32 ** (6-position);
    for (let a = 0; a < (position === 0 ? 4 : 32); a++) {
      for (let b = 0; b < 32; b++) {
        if (a === b) continue;
        const seed = a * place + (position < 6 ? b * (place / 32) : 0);
        const code = order.encodeChallenge(seed);
        assert.equal(order.decodeChallenge(code),seed);
        const offset = 4 + position;
        const prefix = code.slice(0,offset);
        assert.equal(order.decodeChallenge(prefix + alphabet[b] + code.slice(offset+1)),null);
        if (position < 6) {
          assert.equal(order.decodeChallenge(prefix + alphabet[b] + alphabet[a] + code.slice(offset+2)),null);
        }
      }
    }
  }
  for (let seed = 0; seed < 97; seed++) {
    const code = order.encodeChallenge(seed);
    for (let digits = 0; digits < 100; digits++) {
      const variant = code.slice(0,12) + String(digits).padStart(2,'0');
      assert.equal(order.decodeChallenge(variant),variant === code ? seed : null);
    }
  }
  console.log('PASS all payload digit substitutions and adjacent transpositions, changed checksums and malformed codes are rejected');
}

function finishWith(seed, results, varyWrong = false) {
  let state = order.create(seed);
  for (const result of results) {
    const hand = order.rounds(seed)[state.index];
    if (result !== 'wrong') state = edit(state,hand.solution);
    else if (varyWrong) {
      const otherWrong = ranks.map(row => row.map(i => hand.solution[i])).find(ids =>
        !order.isCorrect(seed,state.index,ids) && ids.some((id,i) => id !== state.order[i]));
      state = edit(state,otherWrong);
    }
    if (result === 'assisted' || (result === 'wrong' && varyWrong)) state = order.useHint(state);
    state = order.next(order.submit(state));
  }
  return state;
}

function resultPairs() {
  const values = ['wrong','assisted','independent'];
  for (const seed of [0,42,0x7fffffff,0x80000000,0xffffffff]) {
    const fixtures = [];
    for (const first of values) for (const second of values) for (const last of values) {
      const expected = [first,second,last];
      const state = finishWith(seed,expected);
      const code = order.encodeReceipt(state);
      assert.deepEqual(order.decodeReceipt(code),{seed,results:expected});
      assert.equal(order.decodeChallenge(code),null);
      assert.equal(order.encodeReceipt(finishWith(seed,expected,true)),code);
      assert.equal(order.summary(state).independent,expected.filter(v => v==='independent').length);
      assert.equal(order.summary(state).assisted,expected.filter(v => v==='assisted').length);
      fixtures.push({expected,state,code});
    }
    assert.equal(new Set(fixtures.map(row => row.code)).size,27);
    for (const own of fixtures) {
      const before = JSON.stringify(own.state);
      for (const peer of fixtures) {
        assert.deepEqual(order.compareReceipt(own.state,peer.code),{status:'ok',own:own.expected,peer:peer.expected});
      }
      assert.equal(JSON.stringify(own.state),before);
    }
  }
  console.log('PASS all 27 result patterns for both players across five seeds preserve scores and hide individual wrong guesses and hint use on misses');
}

function receiptContract() {
  const fixtures = [
    [0,['wrong','wrong','wrong'],'PR1-00000000-98'],
    [42,['independent','assisted','wrong'],'PR1-000001AN-77'],
    [42,['wrong','assisted','independent'],'PR1-000001A5-28'],
    [0x7fffffff,['assisted','assisted','assisted'],'PR1-1ZZZZZZD-27'],
    [0x80000000,['independent','independent','independent'],'PR1-2000000T-86'],
    [0xffffffff,['independent','independent','independent'],'PR1-3ZZZZZZT-54']
  ];
  for (const [seed,results,code] of fixtures) {
    assert.equal(order.encodeReceipt(finishWith(seed,results)),code);
    assert.deepEqual(order.decodeReceipt(code),{seed,results});
    for (let i=4; i<12; i++) {
      for (const other of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') {
        if (other !== code[i]) assert.equal(order.decodeReceipt(code.slice(0,i)+other+code.slice(i+1)),null);
      }
      if (i<11 && code[i]!==code[i+1]) {
        assert.equal(order.decodeReceipt(code.slice(0,i)+code[i+1]+code[i]+code.slice(i+2)),null);
      }
    }
    for (let check=0; check<100; check++) {
      const changed = code.slice(0,-2) + String(check).padStart(2,'0');
      if (changed !== code) assert.equal(order.decodeReceipt(changed),null);
    }
  }
  const code = fixtures[1][2];
  const completed = finishWith(42,fixtures[1][1]);
  const third = finishWith(42,['wrong','wrong']);
  for (const partial of [null,{},order.create(42),third,order.submit(third),{...completed,deck:''}]) {
    assert.equal(order.encodeReceipt(partial),null);
    assert.deepEqual(order.compareReceipt(partial,code),{status:'unfinished'});
  }
  for (const invalid of [order.encodeChallenge(42),'PR2-000001AN-77','PR1-0000000V-17','PR1-40000000-36',
    code.toLowerCase(),code+'\n',' '+code,code.replace('1A','1Ａ'),code+code,'x'.repeat(65536),null,42,{},[code]]) {
    assert.equal(order.decodeReceipt(invalid),null);
    assert.deepEqual(order.compareReceipt(completed,invalid),{status:'invalid'});
  }
  assert.deepEqual(order.compareReceipt(completed,fixtures[0][2]),{status:'different'});
  console.log('PASS frozen PR1 receipts verify all payload and checksum positions, reject invitations and other deals, and require a completed valid run');
}

decks();
paths();
corrupted();
webContract();
challengeCompatibility();
mistypedChallenges();
resultPairs();
receiptContract();
