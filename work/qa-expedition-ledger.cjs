'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const box = vm.createContext({});
box.window = box;
for (const name of ['vendor/seedrandom-3.0.5.min.js','expedition-content.js','expedition-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),box,{filename:name});
}
const E = box.EarthExpedition;
const resources = ['stamina','supply','trust'];
const amounts = [...resources,'insight'];
const copy = value => JSON.parse(JSON.stringify(value));

// Fingerprint precisely what v2.17.0 offered to callers, including every
// unchosen route and option at each station, serialized saves, and final scores.
function journeys(engine, visit) {
  const digest = crypto.createHash('sha256');
  const include = value => digest.update(JSON.stringify(value) + '\n');
  let choices = 0;
  for (const role of engine.roles) {
    for (let seed = 0; seed < 12; seed++) {
      let state = engine.create({seed:'ledger-' + seed,role:role.id});
      while (state.phase !== 'ending') {
        include(state);
        if (state.phase === 'route') {
          const routes = engine.getRoutes(state);
          include(routes);
          for (const route of routes) {
            const decision = engine.chooseRoute(state,route.id);
            const event = engine.getEvent(decision);
            include(event);
            visit(decision,event);
            choices += event.options.length;
          }
          state = engine.chooseRoute(state,routes[(state.turn + seed) % 3].id);
        } else if (state.phase === 'event') {
          // Alternate a fixed choice with a survival-minded choice to include
          // both early endings and expeditions with two book-seal rewards.
          const options = engine.getEvent(state).options;
          const reserves = options.map(option => Math.min(...resources.map(key => state.resources[key] + option.delta[key])));
          const index = seed % 2 ? (seed + state.turn) % 3 : reserves.indexOf(Math.max(...reserves));
          state = engine.chooseOption(state,index);
        } else if (state.phase === 'feedback') {
          state = engine.advance(state);
        } else {
          assert.equal(state.phase,'relic');
          const offered = engine.getRelicChoices(state);
          include(offered);
          state = engine.chooseRelic(state,offered[seed % offered.length].id);
        }
      }
      include(state);
      include(engine.summarize(state));
      assert.deepEqual(copy(engine.validateRestore(copy(state))),copy(state));
    }
  }
  return {sha:digest.digest('hex'),choices};
}

const observed = new Set();
const knownSources = new Map(Object.entries({
  action:'行动本身', travel:'基础旅费', routeBonus:'路线见识', upperLimit:'上限修正（100）', lowerLimit:'下限修正（0）'
}));
for (const relic of E.relics) knownSources.set(relic.id,relic.name);

function checkDecision(state, event) {
  const original = JSON.stringify(state);
  const manuscript = box.EARTH_EXPEDITION_CONTENT.find(item => item.id === event.id);
  for (const [index, option] of event.options.entries()) {
    const {label,metrics} = E.explainOption(state,index);
    const committed = E.chooseOption(state,index);
    const base = manuscript.options.find(item => item.label === label);
    assert.equal(label,option.label);
    assert.deepEqual(Object.keys(metrics),amounts);
    for (const key of amounts) {
      const metric = metrics[key], isInsight = key === 'insight';
      const contributions = new Map(metric.parts.map(part => [part.source,part.amount]));
      assert.equal(contributions.size,metric.parts.length);
      for (const part of metric.parts) {
        assert.equal(part.label,knownSources.get(part.source));
        assert(Number.isInteger(part.amount) && part.amount !== 0);
        if (E.relics.some(relic => relic.id === part.source)) assert(state.relics.includes(part.source));
        observed.add(part.source);
      }
      assert.equal(contributions.get('action') || 0, isInsight ? base.insight : base.delta[key]);
      if (isInsight) assert.equal(contributions.get('routeBonus') || 0,event.route.insightBonus);
      else assert.equal(contributions.get('travel') || 0,event.route.baseCost[key]);
      assert.equal(metric.before,isInsight ? state.insight : state.resources[key]);
      assert.equal(metric.after,isInsight ? committed.insight : committed.resources[key]);
      assert.equal(metric.delta,isInsight ? option.insight : option.delta[key]);
      assert.equal(metric.delta,metric.parts.reduce((sum,part) => sum + part.amount,0));
      assert.equal(metric.before + metric.delta,metric.after);
    }
  }
  assert.equal(JSON.stringify(state),original);
}

const pinned = 'ace267604a71f763040da1a8264035e4d35dbd77bf873b937e00ac5d83d10873';
const trace = journeys(E,checkDecision);
assert.equal(trace.sha,pinned,'v2.17 options, saves, or scores changed');
assert.deepEqual([...observed].sort(),[...knownSources.keys()].sort());
console.log('PASS ' + trace.choices + ' itemized choices balance against committed outcomes across 36 v2.17 expeditions, all seals, limits and route kinds');

function amountsBySource(metric) {
  return Object.fromEntries(metric.parts.map(part => [part.source,part.amount]));
}
const normal = E.chooseRoute(E.create({seed:'ledger-0',role:'planner'}),'hazard');
const supply = E.explainOption(normal,1).metrics.supply;
assert.deepEqual(amountsBySource(supply),{action:6,travel:-8,grain_pouch:2});
assert.equal(supply.before,78);
assert.equal(supply.after,78);
const bounded = E.chooseRoute(E.create({seed:'ledger-guide',role:'walker'}),'quiet');
bounded.resources = {stamina:99,supply:54,trust:2};
bounded.relics.push('climate_dial','water_seal');
const capped = E.explainOption(bounded,0).metrics;
assert.deepEqual(amountsBySource(capped.stamina),{action:6,water_seal:4,travel:-3,swift_sandals:2,climate_dial:1,upperLimit:-9});
assert.deepEqual(amountsBySource(capped.trust),{action:-11,lowerLimit:9});
assert.equal(capped.stamina.after,100);
assert.equal(capped.trust.after,0);
for (const index of [-1,3,0.5,null]) assert.throws(() => E.explainOption(normal,index));
assert.throws(() => E.explainOption(E.create({seed:'never-chosen'}),0));
const saved = JSON.stringify(E.explainOption(normal,1));
supply.parts[0].amount = 999;
assert.equal(JSON.stringify(E.explainOption(normal,1)),saved);
console.log('PASS discounted fares, partial guard, capped recovery and depleted reserves retain exact signed attribution');
