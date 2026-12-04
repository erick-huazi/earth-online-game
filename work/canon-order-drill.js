// Review a completed player's eligible hands without writing to the original run.
(() => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const canon = node ? require('./canon-order.js') : globalThis.EarthCanonOrder;
  const version = 'canon-order-drill-v1';
  const freeze = Object.freeze;

  function opening(seed, queue) {
    if (!queue.length) return freeze([]);
    return freeze(canon.rounds(seed)[queue[0]].cards.map(card => card.id));
  }

  function create(raw) {
    const original = canon.restore(raw);
    if (!original || canon.phase(original) !== 'finished') return null;
    const {seed, answers} = original;
    const hands = canon.rounds(seed);
    const targets = [];
    // The same seed and public receipt can arise from different wrong orders
    // or different uses of a clue. Bind to all three exact personal submissions.
    const fingerprints = answers.map((answer, index) => {
      if (answer.hinted || !canon.isCorrect(seed, index, answer.order)) targets.push(index);
      const ids = hands[index].cards.map(card => card.id);
      return answer.order.map(id => ids.indexOf(id)).join('') + Number(answer.hinted);
    });
    freeze(targets);
    return freeze({
      version, binding:[original.rules, seed, ...fingerprints].join('|'), seed,
      targets, queue:targets, missed:freeze([]), pass:1,
      phase:targets.length ? 'arrange' : 'finished', order:opening(seed, targets),
      solved:freeze(targets.map(() => null))
    });
  }

  function validList(list, targets) {
    if (!Array.isArray(list) || list.length > targets.length) return false;
    let last = -1;
    for (const index of list) {
      if (!targets.includes(index) || index <= last) return false;
      last = index;
    }
    return true;
  }

  function restore(original, raw) {
    const start = create(original);
    if (!start || !raw || raw.version !== version || raw.binding !== start.binding || raw.seed !== start.seed) return null;
    const {targets, seed} = start;
    const {queue, missed, solved, phase, order, pass} = raw;
    if (!Array.isArray(raw.targets) || raw.targets.length !== targets.length ||
        !targets.every((index, i) => raw.targets[i] === index) ||
        !Number.isSafeInteger(pass) || pass < 1 || (!targets.length && pass !== 1) ||
        !validList(queue, targets) || !validList(missed, targets) ||
        !Array.isArray(solved) || solved.length !== targets.length || !Array.isArray(order)) return null;

    // A submitted wrong order moves to the next pass only after its reveal.
    // Each other eligible hand must carry the actual order that mastered it.
    const cleanSolved = [];
    for (const [i, index] of targets.entries()) {
      if (queue.includes(index) || missed.includes(index)) {
        if (solved[i] !== null) return null;
        cleanSolved.push(null);
      } else {
        if (!canon.isCorrect(seed, index, solved[i])) return null;
        cleanSolved.push(freeze(solved[i].slice()));
      }
    }
    if (phase === 'finished') {
      if (queue.length || missed.length || order.length) return null;
    } else {
      if ((phase !== 'arrange' && phase !== 'reveal') || !queue.length ||
          missed.some(index => index >= queue[0])) return null;
      // In the first pass, no later hand can already be mastered or missed.
      if (pass === 1 && targets.some(index => index >= queue[0] && !queue.includes(index))) return null;
      const hand = canon.rounds(seed)[queue[0]];
      if (order.length !== hand.cards.length || !hand.cards.every(card => order.includes(card.id))) return null;
    }
    return freeze({...start, queue:freeze(queue.slice()), missed:freeze(missed.slice()),
      solved:freeze(cleanSolved), phase, order:freeze(order.slice()), pass});
  }

  function move(state, cardId, delta) {
    if (state.phase !== 'arrange' || (delta !== -1 && delta !== 1)) return state;
    const from = state.order.indexOf(cardId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= state.order.length) return state;
    const order = state.order.slice();
    [order[from], order[to]] = [order[to], order[from]];
    return freeze({...state, order:freeze(order)});
  }

  function submit(state) {
    return state.phase === 'arrange' ? freeze({...state, phase:'reveal'}) : state;
  }

  function answeredCorrectly(state) {
    return state.phase === 'reveal' && canon.isCorrect(state.seed, state.queue[0], state.order);
  }

  function next(state) {
    if (state.phase !== 'reveal') return state;
    const index = state.queue[0];
    let queue = state.queue.slice(1);
    let missed = state.missed;
    let solved = state.solved;
    let pass = state.pass;
    if (answeredCorrectly(state)) {
      solved = solved.slice();
      solved[state.targets.indexOf(index)] = state.order;
    } else {
      missed = missed.concat(index);
    }
    if (!queue.length && missed.length) {
      queue = missed;
      missed = [];
      pass = Math.min(pass + 1, Number.MAX_SAFE_INTEGER);
    }
    return freeze({...state, queue:freeze(queue), missed:freeze(missed), solved:freeze(solved),
      pass, order:opening(state.seed, queue), phase:queue.length ? 'arrange' : 'finished'});
  }

  function progress(state) {
    return {total:state.targets.length, mastered:state.solved.filter(Boolean).length + Number(answeredCorrectly(state))};
  }

  const api = freeze({create, restore, move, submit, next, progress});
  if (node) module.exports = api;
  else globalThis.EarthCanonOrderDrill = api;
})();
