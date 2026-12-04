'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const canon = require('./canon-order.js');
const bank = require('./daily-canon-bank.js');
const {analyze} = require('./canon-order-analysis.js');

// Independently enumerate the permutation graph and its shortest distances
// starting at the order printed in the book. Edges are all adjacent swaps.
function shortestDistances(solution) {
  const seen = new Map([[JSON.stringify(solution), 0]]);
  const queue = [solution];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i], distance = seen.get(JSON.stringify(node));
    for (const index of [0,1]) {
      const next = node.slice();
      [next[index], next[index+1]] = [node[index+1], next[index]];
      const key = JSON.stringify(next);
      if (seen.has(key)) continue;
      seen.set(key, distance + 1);
      queue.push(next);
    }
  }
  assert.equal(queue.length, 6);
  return seen;
}

function checkBankAndPaths() {
  let cases = 0;
  const cardsSeen = new Set();
  for (const seed of [...Array(128).keys(), 0x80000000, 0xffffffff]) {
    for (const hand of canon.rounds(seed)) {
      const solution = hand.cards.slice().sort((a,b) => a.section - b.section).map(card => card.id);
      const [a,b,c] = solution;
      const printedPairs = [[a,b],[a,c],[b,c]];
      for (const id of solution) cardsSeen.add(id);
      const distances = shortestDistances(solution);
      for (const [key, distance] of distances) {
        const submitted = Object.freeze(JSON.parse(key));
        const report = analyze(hand, submitted);
        const wrong = printedPairs.filter(([early,late]) => submitted.indexOf(late) < submitted.indexOf(early));
        assert.deepEqual(report.reversedPairs, wrong.map(([earlier,later]) => ({earlier,later})));
        assert.equal(report.correctPairs, 3 - wrong.length);
        assert.equal(report.steps.length, distance + 1);
        assert.deepEqual(report.steps[0], {order:submitted, moved:null, before:null});
        assert.deepEqual(report.steps.at(-1).order, solution);
        for (let i = 1; i < report.steps.length; i++) {
          const previous = report.steps[i-1].order;
          const {order, moved, before} = report.steps[i];
          const from = previous.indexOf(moved);
          assert(from > 0);
          assert.equal(previous[from-1], before);
          assert(solution.indexOf(moved) < solution.indexOf(before));
          const swapped = previous.slice();
          [swapped[from-1],swapped[from]] = [moved,before];
          assert.deepEqual(order, swapped);
          assert.equal(distances.get(JSON.stringify(order)), distance - i);
        }
        cases++;
      }
    }
  }
  assert.deepEqual(cardsSeen, new Set(bank.map(card=>card.id)));
  console.log('PASS all six permutations use the minimum adjacent moves and report the exact reversed chapter pairs across '+cases+' hands and orders');
}

function frozenContract() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'canon-order-analysis.js'),'utf8'), context);
  const hand = canon.rounds(42)[0];
  const [a,b,c] = hand.solution;
  const order = [c,b,a];
  const report = analyze(hand, order);
  // Several shortest traces exist. Pin which earlier card is placed first
  // so both keyboard and pointer navigation present the same explanation.
  assert.deepEqual(report.steps, [
    {order:[c,b,a], moved:null, before:null},
    {order:[c,a,b], moved:a, before:b},
    {order:[a,c,b], moved:a, before:c},
    {order:[a,b,c], moved:b, before:c}
  ]);
  assert.equal(JSON.stringify(context.EarthCanonOrderAnalysis.analyze(hand,order)), JSON.stringify(report));
  assert(Object.isFrozen(report) && Object.isFrozen(report.steps) && Object.isFrozen(report.reversedPairs));
  assert(report.steps.every(step => Object.isFrozen(step) && Object.isFrozen(step.order)));
  assert(report.reversedPairs.every(Object.isFrozen));
  order.reverse();
  assert.deepEqual(report.steps[0].order,[c,b,a]);
  assert.deepEqual(hand.solution,[a,b,c]);
  for (const bad of [null, {}, a, [a,b,c,a], [a,b], [a,a,c], [a,b,'unknown'], [a,b,,]]) {
    assert.equal(analyze(hand,bad),null);
  }
  for (const bad of [null, {}, {solution:'abc'}, {solution:[a,b,b]}, {solution:[a,'',c]}, {solution:[a,b,,]}]) {
    assert.equal(analyze(bad,[a,b,c]),null);
  }
  console.log('PASS deterministic browser and Node traces preserve input arrays and expose only immutable snapshots for valid submissions');
}

checkBankAndPaths();
frozenContract();
