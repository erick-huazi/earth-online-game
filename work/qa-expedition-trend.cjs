'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const box = vm.createContext({});
box.window = box;
for (const filename of ['vendor/seedrandom-3.0.5.min.js','expedition-content.js','expedition-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,filename),'utf8'),box,{filename});
}
const engine = box.EarthExpedition;
const resources = ['stamina','supply','trust'];

// Observe the opening and each balance immediately after an actual choice,
// independently of the history rows used by the chart.
function travel(role, seed) {
  let state = engine.create({role,seed:'trend-' + seed});
  const balances = [state.resources];
  while (state.phase !== 'ending') {
    const route = engine.getRoutes(state)[(seed + state.turn) % 3];
    const decision = engine.chooseRoute(state,route.id);
    let index = (seed + state.turn) % 3;
    if (seed % 2 === 0) {
      const margins = engine.getEvent(decision).options.map(option =>
        Math.min(...resources.map(key => decision.resources[key] + option.delta[key])));
      index = margins.indexOf(Math.max(...margins));
    }
    const settled = engine.chooseOption(decision,index);
    balances.push(settled.resources);
    state = engine.advance(settled);
    if (state.phase === 'relic') state = engine.chooseRelic(state,engine.getRelicChoices(state)[seed % 3].id);
  }
  return {state,balances};
}

const digest = crypto.createHash('sha256');
let series = 0;
let points = 0;
const observed = new Set();
for (const {id:role} of engine.roles) {
  for (let seed = 0; seed < 24; seed++) {
    const {state,balances} = travel(role,seed);
    digest.update(JSON.stringify([role,seed,balances]) + '\n');
    const saved = JSON.stringify(state);
    for (const resource of resources) {
      const values = balances.map(row => row[resource]);
      const changes = values.map((value,i) => i ? value - values[i - 1] : 0);
      const min = Math.min(...values);
      const drop = Math.min(...changes);
      const trend = engine.resourceTrend(state,resource);
      const expected = values.map((value,turn) => ({turn,value,delta:changes[turn]}));
      assert.deepEqual(JSON.parse(JSON.stringify(trend.points)),expected);
      assert.equal(trend.lowest,trend.points[values.indexOf(min)]);
      assert.equal(trend.largestDrop,drop < 0 ? trend.points[changes.indexOf(drop)] : null);
      trend.points[0].value = -1000;
      assert.equal(engine.resourceTrend(state,resource).points[0].value,values[0]);
      series++;
      points += values.length;
      if (min === 0) observed.add('empty');
      if (values.includes(100)) observed.add('full');
      if (values.indexOf(min) !== values.lastIndexOf(min)) observed.add('tied-low');
      if (drop < 0 && changes.indexOf(drop) !== changes.lastIndexOf(drop)) observed.add('tied-drop');
      if (drop === 0) observed.add('no-drop');
      if (values.indexOf(min) === 0) observed.add('departure-low');
      if (values.indexOf(min) > 0 && values.indexOf(min) !== changes.indexOf(drop)) observed.add('different-stations');
    }
    assert.equal(JSON.stringify(state),saved);
  }
}
// Balances captured by running the same expeditions on the released v2.18.0.
assert.equal(digest.digest('hex'),'6ce2ff4fabb860e42203d7a69a1b1cc05e46275070141d710084c8c8614b9789');
console.log('PASS ' + series + ' resource histories and ' + points + ' plotted balances match 72 v2.18 expeditions across all three roles');
assert.deepEqual(observed,new Set(['empty','full','tied-low','tied-drop','no-drop','departure-low','different-stations']));
assert.equal(engine.resourceTrend(engine.create({role:'walker',seed:'just-started'}),'stamina'),null);
assert.equal(engine.resourceTrend(travel('walker',1).state,'insight'),null);
console.log('PASS departure lows, earliest ties, no decline, zero reserves and full reserves select the correct stations without changing stored runs');
