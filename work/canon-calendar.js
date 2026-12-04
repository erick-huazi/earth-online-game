// One calendar reads the same per-day saves as the daily game. All date
// arithmetic is on Gregorian date labels, after the caller obtains Beijing today.
(() => {
  'use strict';
  const commonJS = typeof module === 'object' && module.exports;
  const quiz = commonJS ? require('./daily-canon.js') : globalThis.EarthDailyCanon;

  function isMonth(month) {
    return typeof month === 'string' && quiz.isDay(month + '-01');
  }

  function shiftMonth(month, step) {
    if (!isMonth(month) || !Number.isInteger(step)) return null;
    // Parsing the ISO label also handles years 0001–0099, where the numeric
    // Date.UTC(year, ...) constructor would add 1900.
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + step);
    if (!(date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999)) return null;
    return date.toISOString().slice(0, 7);
  }

  function decode(raw) {
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); }
    catch { return null; }
  }

  function describe(day, readDay, partialOnly = false) {
    const candidates = (readDay(day) || []).filter(value => value != null).map(decode);
    // Most old papers are finished. Only generate the seeded deck when at
    // least one candidate could actually be the unfinished paper we seek.
    if (partialOnly && !candidates.some(p => p?.day === day && Array.isArray(p.answers) &&
        p.answers.length && quiz.phase(p) !== 'finished')) return null;
    let best;
    let progress = -1;
    for (const candidate of candidates) {
      const saved = quiz.restore(candidate, day);
      if (!saved) continue;
      const position = saved.index + saved.answers.length;
      // The disk record comes first and wins ties, as in the daily game.
      if (position > progress) {
        progress = position;
        best = saved;
      }
    }
    if (!best) return {day, status:candidates.length ? 'invalid' : 'empty', answered:0, correct:0};
    const answered = best.answers.length;
    const status = quiz.phase(best) === 'finished' ? 'finished' : answered ? 'partial' : 'empty';
    return {day, status, answered, correct:answered ? quiz.score(best) : 0};
  }

  function monthView(month, today, readDay) {
    if (!isMonth(month) || !quiz.isDay(today)) throw new RangeError('Invalid calendar date');
    const date = new Date(month + '-01T00:00:00Z');
    const offset = (date.getUTCDay() + 6) % 7;
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    const days = [];
    const stats = {partial:0, finished:0, answered:0, correct:0, invalid:0};
    for (let n = 1; n <= date.getUTCDate(); n++) {
      const day = month + '-' + String(n).padStart(2, '0');
      const entry = day > today ? {day, status:'future', answered:0, correct:0} : describe(day, readDay);
      days.push(entry);
      if (['partial','finished','invalid'].includes(entry.status)) stats[entry.status]++;
      stats.answered += entry.answered;
      stats.correct += entry.correct;
    }
    const next = month < today.slice(0, 7) ? shiftMonth(month, 1) : null;
    return {month, previous:shiftMonth(month, -1), next, offset, days, stats};
  }

  function recentPartial(today, candidateDays, readDay) {
    if (!quiz.isDay(today)) throw new RangeError('Invalid calendar date');
    const days = [...new Set(candidateDays)].filter(day => quiz.isDay(day) && day <= today).sort();
    for (let i = days.length - 1; i >= 0; i--) {
      if (describe(days[i], readDay, true)?.status === 'partial') return days[i];
    }
    return null;
  }

  const api = Object.freeze({isMonth, shiftMonth, describe, monthView, recentPartial});
  if (commonJS) module.exports = api;
  else globalThis.EarthCanonCalendar = api;
})();
