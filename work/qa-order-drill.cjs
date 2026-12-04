'use strict';
const assert = require('node:assert/strict');
const canon = require('./canon-order.js');
const drill = require('./canon-order-drill.js');

const clone = value => JSON.parse(JSON.stringify(value));

function arrange(engine, state, order) {
  for (let i = 0; i < order.length; i++) {
    while (state.order.indexOf(order[i]) > i) state = engine.move(state, order[i], -1);
  }
  assert.deepEqual(state.order, order);
  return state;
}

function finish(seed, outcomes) {
  let game = canon.create(seed);
  for (const [index, outcome] of outcomes.entries()) {
    if (outcome !== 'wrong') game = arrange(canon, game, canon.rounds(seed)[index].solution);
    if (outcome === 'assisted') game = canon.useHint(game);
    game = canon.next(canon.submit(game));
  }
  return game;
}

function verifyResume(game, state) {
  const resumed = drill.restore(game, clone(state));
  assert.deepEqual(resumed, state);
  return resumed;
}

function eligibilityAndPasses() {
  const outcomes = ['wrong','assisted','independent'];
  let paths = 0;
  for (const seed of [0, 42, 0xffffffff]) {
    for (let pattern = 0; pattern < 27; pattern++) {
      const firstAnswers = [Math.floor(pattern/9),Math.floor(pattern/3)%3,pattern%3].map(i => outcomes[i]);
      const game = finish(seed, firstAnswers);
      const before = JSON.stringify(game);
      const receipt = canon.encodeReceipt(game);
      const wanted = [0,1,2].filter(i => firstAnswers[i] !== 'independent');
      const initial = verifyResume(game, drill.create(game));
      assert.deepEqual(initial.targets, wanted);
      assert.deepEqual(initial.queue, wanted);
      for (let mask = 0; mask < 2 ** wanted.length; mask++) {
        let state = initial;
        const misses = [];
        let mastered = 0;
        for (const [i, index] of wanted.entries()) {
          const hand = canon.rounds(seed)[index];
          assert.equal(state.queue[0], index);
          assert.equal(state.pass, 1);
          assert.deepEqual(state.order, hand.cards.map(card => card.id));
          assert.equal(canon.isCorrect(seed, index, state.order), false);
          assert.equal(drill.next(state), state, 'A hand cannot be skipped');
          if (mask & (1 << i)) {
            state = verifyResume(game, arrange(drill, state, hand.solution));
            mastered++;
          } else misses.push(index);
          const reveal = verifyResume(game, drill.submit(state));
          assert.equal(drill.submit(reveal), reveal);
          assert.equal(drill.move(reveal, reveal.order[0], 1), reveal);
          assert.deepEqual(drill.progress(reveal), {total:wanted.length, mastered});
          state = verifyResume(game, drill.next(reveal));
          assert.deepEqual(drill.progress(state), {total:wanted.length, mastered});
        }
        assert.deepEqual(state.queue, misses);
        for (const index of misses) {
          const hand = canon.rounds(seed)[index];
          assert.equal(state.pass, 2);
          assert.equal(state.queue[0], index);
          assert.deepEqual(state.order, hand.cards.map(card => card.id));
          state = verifyResume(game, drill.next(drill.submit(arrange(drill, state, hand.solution))));
        }
        assert.equal(state.phase, 'finished');
        assert.deepEqual(drill.progress(state), {total:wanted.length, mastered:wanted.length});
        assert.equal(drill.submit(state), state);
        assert.equal(drill.next(state), state);
        paths++;
      }
      assert.equal(JSON.stringify(game), before);
      assert.equal(canon.encodeReceipt(game), receipt);
    }
  }
  assert.equal(paths, 375);
  console.log('PASS all 27 original outcomes and 375 first-pass hit/miss paths preserve the original answers and select only personal review hands');
}

function invalidAndIndependent() {
  const game = finish(42, ['wrong','assisted','wrong']);
  const start = drill.create(game);
  assert(start);
  for (const notFinished of [null, {}, canon.create(42), canon.submit(canon.create(42)), {...game, deck:'other'}]) {
    assert.equal(drill.create(notFinished), null);
    assert.equal(drill.restore(notFinished, start), null);
  }
  const other = clone(game);
  const options = canon.rounds(42)[0].cards.map(card => card.id);
  const wrong = [options.slice(1).concat(options[0]), options.slice(2).concat(options.slice(0,2))]
    .find(order => !canon.isCorrect(42,0,order));
  other.answers[0].order = wrong;
  assert.notDeepEqual(other.answers, game.answers);
  assert.equal(canon.encodeReceipt(other), canon.encodeReceipt(game));
  assert.equal(drill.restore(other, start), null);
  assert.equal(drill.restore(finish(0,['wrong','assisted','wrong']), start), null);
  for (const broken of [null, {}, {...start, version:'v0'}, {...start, binding:'x'},
    {...start, seed:0}, {...start, targets:[0]}, {...start, pass:-1}, {...start, pass:0.5},
    {...start, pass:Infinity}, {...start, phase:'wrong'}, {...start, phase:'finished'},
    {...start, queue:[1,0,2]}, {...start, queue:[0,0,2]}, {...start, missed:[0]},
    {...start, order:[]}, {...start, order:Array(3).fill(start.order[0])},
    {...start, solved:[null,null,start.order]}, {...start, solved:[]},
    {...start, phase:'finished', queue:[], order:[]},
    {...start, queue:[0,1], solved:[null,null,canon.rounds(42)[2].solution]}]) {
    assert.equal(drill.restore(game, broken), null);
  }
  const moved = drill.move(start,start.order[0],1);
  assert.notDeepEqual(moved.order, start.order);
  assert.equal(drill.move(start,'unknown',1), start);
  assert.equal(drill.move(start,start.order[0],-1), start);
  assert.equal(drill.move(start,start.order[0],2), start);
  const buffer = clone(moved);
  const safe = drill.restore(game,buffer);
  buffer.order.reverse(); buffer.queue.reverse(); buffer.targets.reverse();
  assert.deepEqual(safe,moved);
  console.log('PASS invalid drill saves, unfinished games and differing personal submissions with the same public receipt cannot resume another practice');
}

function repeatedPasses() {
  const game = finish(0, ['wrong','wrong','wrong']);
  let state = drill.create(game);
  const maxBytes = 1200;
  for (let pass = 1; pass <= 100; pass++) {
    for (const index of [0,1,2]) {
      assert.equal(state.queue[0],index);
      assert.equal(state.pass,pass);
      state = verifyResume(game,drill.next(drill.submit(state)));
      assert(JSON.stringify(state).length < maxBytes);
    }
  }
  assert.deepEqual(drill.progress(state),{total:3,mastered:0});
  const seed = state.seed;
  for (const hand of canon.rounds(seed)) {
    state = drill.next(drill.submit(arrange(drill,state,hand.solution)));
  }
  assert.equal(state.phase,'finished');
  assert.equal(state.pass,101);
  assert.deepEqual(drill.progress(state),{total:3,mastered:3});
  console.log('PASS repeated mistakes remain retryable in order and use bounded storage across 100 passes');
}

eligibilityAndPasses();
invalidAndIndependent();
repeatedPasses();
