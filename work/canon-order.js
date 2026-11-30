// A seed fixes the three hands, their starting positions and the optional clues.
(() => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const bank = node ? require('./daily-canon-bank.js') : globalThis.EarthDailyCanonBank;
  const seedrandom = node ? require('./vendor/seedrandom-3.0.5.min.js') : Math.seedrandom;
  const rules = 'canon-order-v1';
  const storageKey = 'earth-online-' + rules;
  const books = ['yijing', 'daodejing', 'zhuangzi'];
  const pools = books.map(book => bank.filter(card => card.bookId === book));
  // Sampling these five permutations directly gives each incorrect starting
  // order equal probability without having to retry an already sorted hand.
  const starts = [[0,2,1], [1,0,2], [1,2,0], [2,0,1], [2,1,0]];
  const pairs = [[0,1], [0,2], [1,2]];
  let lastDeck;

  function validSeed(seed) {
    return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
  }
  // PJ1 identifies the canon-order-v1 deal with the original 36-card bank.
  // The compatibility fixtures pin the deck order, texts and source anchors.
  const challengeDigits = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function checkDigits(value) {
    // Appending the two decimal digits produces a value congruent to 1 mod 97.
    // Both PJ1 (32 bits) and PR1 (37 bits) remain exact after scaling by 100.
    return String(98 - (value * 100) % 97).padStart(2,'0');
  }
  function encodeCode(prefix, value, width) {
    let remaining = value;
    let payload = '';
    for (let i = 0; i < width; i++) {
      payload = challengeDigits[remaining % 32] + payload;
      remaining = Math.floor(remaining / 32);
    }
    return prefix + '-' + payload + '-' + checkDigits(value);
  }
  function decodeCode(code, prefix, width) {
    const end = prefix.length + 1 + width;
    if (typeof code !== 'string' || code.length !== end + 3 || !code.startsWith(prefix + '-') || code[end] !== '-') return null;
    let value = 0;
    for (const character of code.slice(prefix.length + 1,end)) {
      const digit = challengeDigits.indexOf(character);
      if (digit < 0) return null;
      value = value * 32 + digit;
    }
    return code.slice(end + 1) === checkDigits(value) ? value : null;
  }
  function encodeChallenge(seed) {
    if (!validSeed(seed)) throw new RangeError('Expected an unsigned 32-bit seed');
    return encodeCode('PJ1',seed,7);
  }
  function decodeChallenge(code) {
    const seed = decodeCode(code,'PJ1',7);
    return validSeed(seed) ? seed : null;
  }
  function shuffled(items, random) {
    const copy = items.slice();
    for (let end = copy.length - 1; end > 0; end--) {
      const other = Math.floor(random() * (end + 1));
      [copy[end], copy[other]] = [copy[other], copy[end]];
    }
    return copy;
  }
  function getDeck(seed) {
    if (!validSeed(seed)) throw new RangeError('Expected an unsigned 32-bit seed');
    if (lastDeck?.seed === seed) return lastDeck;
    const random = new seedrandom(rules + '|' + seed);
    const hands = pools.map(pool => {
      const chosen = [];
      for (const card of shuffled(pool, random)) {
        if (!chosen.some(previous => previous.section === card.section)) chosen.push(card);
        if (chosen.length === 3) break;
      }
      if (chosen.length !== 3) throw new Error('Expected at least three distinct chapters per book');
      chosen.sort((a,b) => a.section - b.section);
      const start = starts[Math.floor(random() * starts.length)];
      const pair = pairs[Math.floor(random() * pairs.length)];
      return Object.freeze({
        bookId:chosen[0].bookId,
        cards:Object.freeze(start.map(i => chosen[i])),
        solution:Object.freeze(chosen.map(card => card.id)),
        hint:Object.freeze(pair.map(i => chosen[i].id))
      });
    });
    const rounds = Object.freeze(shuffled(hands,random));
    // The human-readable signature ties saves to card identity, chapter
    // order, initial positions and the precise clue the player could see.
    const signature = JSON.stringify(rounds.map(hand => [
      hand.cards.map(card => [card.id,card.section]), hand.hint
    ]));
    lastDeck = {seed,rounds,signature};
    return lastDeck;
  }
  function rounds(seed) {
    return getDeck(seed).rounds;
  }
  function initial(hand) {
    return hand.cards.map(card => card.id);
  }
  function snapshot(seed, index, order, hinted, answers) {
    return Object.freeze({rules,seed,deck:getDeck(seed).signature,index,
      order:Object.freeze(order),hinted,answers:Object.freeze(answers)});
  }
  function create(seed) {
    return snapshot(seed,0,initial(rounds(seed)[0]),false,[]);
  }
  function validOrder(order, hand) {
    return Array.isArray(order) && order.length === 3 && hand.solution.every(id => order.includes(id));
  }
  function same(a,b) {
    return a.length === b.length && a.every((id,i) => id === b[i]);
  }
  function isCorrect(seed, index, order) {
    if (!validSeed(seed) || !Number.isInteger(index) || index < 0 || index >= books.length) return false;
    return Array.isArray(order) && same(rounds(seed)[index].solution,order);
  }
  function submission(order, hinted) {
    return Object.freeze({order:Object.freeze(order.slice()),hinted});
  }
  function restore(raw) {
    if (!raw || raw.rules !== rules || !validSeed(raw.seed) || typeof raw.hinted !== 'boolean') return null;
    const {seed,index,order,hinted,answers} = raw;
    const deck = getDeck(seed);
    if (raw.deck !== deck.signature || !Number.isInteger(index) || index < 0 || index > books.length ||
        !Array.isArray(answers) || answers.length < index || answers.length > Math.min(index+1,books.length)) return null;
    const clean = [];
    for (let i=0; i<answers.length; i++) {
      const answer = answers[i];
      if (!answer || typeof answer.hinted !== 'boolean' || !validOrder(answer.order,deck.rounds[i])) return null;
      clean.push(submission(answer.order,answer.hinted));
    }
    if (index === books.length) {
      if (!Array.isArray(order) || order.length || hinted) return null;
    } else if (!validOrder(order,deck.rounds[index])) return null;
    if (clean[index] && (hinted !== clean[index].hinted || !same(order,clean[index].order))) return null;
    return snapshot(seed,index,order.slice(),hinted,clean);
  }
  function phase(state) {
    if (state.index === books.length) return 'finished';
    return state.answers.length > state.index ? 'reveal' : 'arrange';
  }
  function move(state, cardId, delta) {
    if (phase(state) !== 'arrange' || (delta !== -1 && delta !== 1)) return state;
    const from = state.order.indexOf(cardId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= state.order.length) return state;
    const order = state.order.slice();
    [order[from], order[to]] = [order[to], order[from]];
    return snapshot(state.seed,state.index,order,state.hinted,state.answers);
  }
  function useHint(state) {
    return phase(state) === 'arrange' && !state.hinted
      ? snapshot(state.seed,state.index,state.order,true,state.answers) : state;
  }
  function submit(state) {
    if (phase(state) !== 'arrange') return state;
    return snapshot(state.seed,state.index,state.order,state.hinted,
      state.answers.concat(submission(state.order,state.hinted)));
  }
  function next(state) {
    if (phase(state) !== 'reveal') return state;
    const index = state.index + 1;
    const hand = rounds(state.seed)[index];
    return snapshot(state.seed,index,hand ? initial(hand) : [],false,state.answers);
  }
  function roundResult(state,index) {
    const answer = state.answers[index];
    if (!isCorrect(state.seed,index,answer.order)) return 'wrong';
    return answer.hinted ? 'assisted' : 'independent';
  }
  function summary(state) {
    let independent = 0, assisted = 0;
    for (let i = 0; i < state.answers.length; i++) {
      const result = roundResult(state,i);
      if (result === 'independent') independent++;
      if (result === 'assisted') assisted++;
    }
    return {correct:independent+assisted, independent, assisted, attempted:state.answers.length};
  }
  // PR1 binds a result to the same deal as PJ1. The low five bits encode
  // three base-three outcomes, first round first. Values 27..31 are reserved.
  const outcomes = ['wrong','assisted','independent'];
  function finishedResults(raw) {
    const state = restore(raw);
    if (!state || phase(state) !== 'finished') return null;
    return state.answers.map((_,index) => roundResult(state,index));
  }
  function encodeReceipt(state) {
    const results = finishedResults(state);
    if (!results) return null;
    const rank = results.reduce((value,result) => value * 3 + outcomes.indexOf(result),0);
    return encodeCode('PR1',state.seed * 32 + rank,8);
  }
  function decodeReceipt(code) {
    const value = decodeCode(code,'PR1',8);
    if (value === null) return null;
    const seed = Math.floor(value / 32);
    const rank = value % 32;
    if (!validSeed(seed) || rank >= 27) return null;
    const results = [outcomes[Math.floor(rank / 9)], outcomes[Math.floor(rank / 3) % 3], outcomes[rank % 3]];
    return {seed,results};
  }
  function compareReceipt(state,code) {
    const own = finishedResults(state);
    if (!own) return {status:'unfinished'};
    const receipt = decodeReceipt(code);
    if (!receipt) return {status:'invalid'};
    if (receipt.seed !== state.seed) return {status:'different'};
    return {status:'ok',own,peer:receipt.results};
  }
  const api = Object.freeze({storageKey,create,restore,rounds,phase,move,useHint,submit,next,summary,isCorrect,
    encodeChallenge,decodeChallenge,encodeReceipt,decodeReceipt,compareReceipt});
  if (node) module.exports = api;
  else globalThis.EarthCanonOrder = api;
})();
