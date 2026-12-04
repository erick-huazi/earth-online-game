// Read-only analysis of the three chapter relationships in one submission.
(() => {
  'use strict';

  function analyze(hand, submitted) {
    const solution = hand?.solution;
    if (!Array.isArray(solution) || solution.length !== 3 ||
        !Array.isArray(submitted) || submitted.length !== solution.length ||
        new Set(solution).size !== solution.length) return null;
    for (const id of solution) {
      if (typeof id !== 'string' || !id || !submitted.includes(id)) return null;
    }

    const reversedPairs = [];
    for (const [i, earlier] of solution.entries()) {
      for (const later of solution.slice(i + 1)) {
        if (submitted.indexOf(earlier) > submitted.indexOf(later)) {
          reversedPairs.push(Object.freeze({earlier, later}));
        }
      }
    }

    const order = submitted.slice();
    const steps = [];
    function record(moved, before) {
      steps.push(Object.freeze({order:Object.freeze(order.slice()), moved, before}));
    }
    record(null, null);
    // Form the correct prefix from the left. Every crossed neighbour belongs
    // after this card, so the swap fixes exactly one of the original inversions.
    for (const [target, moved] of solution.entries()) {
      for (let at = order.indexOf(moved); at > target; at--) {
        const before = order[at - 1];
        order[at - 1] = moved;
        order[at] = before;
        record(moved, before);
      }
    }
    return Object.freeze({
      correctPairs:3 - reversedPairs.length,
      reversedPairs:Object.freeze(reversedPairs),
      steps:Object.freeze(steps)
    });
  }

  const api = Object.freeze({analyze});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.EarthCanonOrderAnalysis = api;
})();
