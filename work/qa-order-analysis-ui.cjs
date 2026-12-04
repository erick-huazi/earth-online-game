'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const cards = new Map(require('./daily-canon-bank.js').map(card => [card.id, card]));

const output = path.resolve(__dirname, '../outputs');
const gameFile = 'earth-online-game.html';
const names = ['甲简', '乙简', '丙简'];
const seed42 = 'PJ1-000001A-69';
const peer42 = 'PR1-000001AN-77';
const visible = (page, selector) => page.locator(selector + ':visible').waitFor();
const enter = (page, selector) => page.locator(selector).press('Enter');
const getOrder = (page, list) => page.locator(list + ' > [data-slip]')
  .evaluateAll(rows => rows.map(row => row.dataset.slip));

// The catalogue's chapter numbers supply the oracle. Neither the game solver
// nor the analysis model participates in choosing inputs or judging results.
function inversions(solution, submitted) {
  return solution.flatMap((earlier, i) => solution.slice(i + 1)
    .filter(later => submitted.indexOf(earlier) > submitted.indexOf(later))
    .map(later => [earlier, later]));
}

async function setOrder(page, list, target) {
  for (const [slot, id] of target.entries()) {
    let position = (await getOrder(page, list)).indexOf(id);
    while (position > slot) {
      await enter(page, list + ' [data-slip="' + id + '"] [data-move="up"]');
      position--;
      await page.waitForFunction(([selector, i, expected]) =>
        document.querySelector(selector)?.children[i]?.dataset.slip === expected, [list, position, id]);
    }
  }
  assert.deepEqual(await getOrder(page, list), target);
}

async function storage(page) {
  return page.evaluate(() => {
    const entries = store => Object.keys(store).sort().map(key => [key, store.getItem(key)]);
    return {local: entries(localStorage), session: entries(sessionStorage)};
  });
}

async function blindHand(page, prefix) {
  await visible(page, prefix + '-edit');
  const dialog = page.locator('#order-dialog');
  assert.doesNotMatch(await dialog.ariaSnapshot(), /错序讲评|原书顺序|你的顺序|前一步|下一步|馆藏章节顺序/);
  assert.equal(await dialog.locator('[data-analysis]:visible').count(), 0);
  const list = prefix + '-slips';
  const initial = await getOrder(page, list);
  assert.equal(new Set(initial).size, 3);
  assert(initial.every(id => cards.has(id)));
  assert.equal(new Set(initial.map(id => cards.get(id).bookId)).size, 1);
  const solution = [...initial].sort((a, b) => cards.get(a).section - cards.get(b).section);
  assert.equal(new Set(solution.map(id => cards.get(id).section)).size, 3);
  assert.deepEqual(await page.locator(list + ' blockquote').allTextContents(), initial.map(id => cards.get(id).prompt));
  return {initial, solution};
}

async function submit(page, prefix, permutation) {
  const hand = await blindHand(page, prefix);
  hand.submitted = permutation.map(i => hand.solution[i]);
  await setOrder(page, prefix + '-slips', hand.submitted);
  await enter(page, prefix + '-submit');
  await visible(page, prefix + '-verdict');
  const wrong = inversions(hand.solution, hand.submitted);
  assert.match(await page.locator(prefix + '-verdict').innerText(), wrong.length ? /顺序有误/ : /独立排对/);
  assert.deepEqual(await page.locator(prefix + '-sources blockquote').allTextContents(),
    hand.solution.map(id => cards.get(id).text), 'source edition and chapter order');
  return hand;
}

async function inspectStep(root, initial, index, total) {
  const status = await root.locator('[data-analysis-step]').innerText();
  assert.match(status, new RegExp('\\b' + index + '\\s*/\\s*' + total + '\\b'));
  const rows = root.locator('[data-analysis-order] li[data-card]');
  const ids = await rows.evaluateAll(items => items.map(row => row.dataset.card));
  assert.deepEqual([...ids].sort(), [...initial].sort(), 'all three original slips');
  for (const [i, id] of ids.entries()) {
    const text = await rows.nth(i).innerText();
    assert(text.includes(names[initial.indexOf(id)]), 'stable slip name for ' + id);
    assert(text.includes(cards.get(id).prompt), 'exact visible passage for ' + id);
  }
  assert.equal(await root.locator('[data-analysis-prev]').isDisabled(), index === 0);
  assert.equal(await root.locator('[data-analysis-next]').isDisabled(), index === total);
  return ids;
}

async function inspectAnalysis(page, root, hand, screenshot) {
  await root.waitFor({state: 'visible'});
  const before = await storage(page);
  const {initial, solution, submitted} = hand;
  const wrong = inversions(solution, submitted);
  const count = new RegExp('\\b' + (3 - wrong.length) + '\\s*/\\s*3\\b');
  assert.match(await root.locator('[data-analysis-score]').innerText(), count);
  if (!wrong.length) {
    assert.equal(await root.locator('summary, button, [data-analysis-pairs] li').count(), 0);
    assert.deepEqual(await storage(page), before);
    return {correctPairs: 3, steps: [submitted]};
  }

  const summary = root.locator('summary');
  const isOpen = () => summary.evaluate(el => el.parentElement.open);
  assert.equal(await isOpen(), false, 'a new reveal starts collapsed');
  await summary.press('Enter');
  assert.equal(await isOpen(), true);
  const pairs = root.locator('[data-analysis-pairs] li');
  assert.equal(await pairs.count(), wrong.length);
  for (const [earlier, later] of wrong) {
    const pair = pairs.locator('xpath=self::*[@data-earlier="' + earlier + '" and @data-later="' + later + '"]');
    assert.equal(await pair.count(), 1, 'one entry per reversed relationship');
    const namesShown = (await pair.innerText()).match(/你的顺序([\s\S]*?)原书顺序([\s\S]*)/);
    assert(namesShown, 'both directions must be explained');
    const name = id => names[initial.indexOf(id)];
    assert.deepEqual(namesShown[1].match(/[甲乙丙]简/g), [name(later), name(earlier)]);
    assert.deepEqual(namesShown[2].match(/[甲乙丙]简/g), [name(earlier), name(later)]);
  }

  const steps = [await inspectStep(root, initial, 0, wrong.length)];
  assert.deepEqual(steps[0], submitted);
  for (let index = 1; index <= wrong.length; index++) {
    await root.locator('[data-analysis-next]').press('Enter');
    const current = await inspectStep(root, initial, index, wrong.length);
    const previous = steps.at(-1);
    const changed = current.map((id, i) => id === previous[i] ? -1 : i).filter(i => i >= 0);
    assert.equal(changed.length, 2, 'one swap per move');
    assert.equal(changed[1], changed[0] + 1, 'neighboring slips only');
    assert.equal(inversions(solution, current).length, wrong.length - index, 'one reversed pair corrected');
    steps.push(current);
    if (index === 1) {
      await summary.press('Space');
      assert.equal(await isOpen(), false);
      assert.equal(await root.locator('[data-analysis-next]').isVisible(), false);
      await summary.press('Enter');
      assert.equal(await isOpen(), true);
      assert.deepEqual(await inspectStep(root, initial, index, wrong.length), current, 'reopen preserves this step');
      if (screenshot) await screenshot();
    }
  }
  assert.deepEqual(steps.at(-1), solution);
  for (let index = wrong.length - 1; index >= 0; index--) {
    await root.locator('[data-analysis-prev]').press('Space');
    assert.deepEqual(await inspectStep(root, initial, index, wrong.length), steps[index]);
  }
  assert.deepEqual(await storage(page), before, 'viewing the explanation must preserve both save stores');
  return {correctPairs: 3 - wrong.length, wrong, steps};
}

const analysisAt = (page, id) => page.locator(id + '[data-analysis], ' + id + ' [data-analysis]');

async function result(page) {
  await visible(page, '#order-duel');
  return {
    score: await page.locator('#order-score').innerText(),
    breakdown: await page.locator('#order-breakdown').innerText(),
    receipt: await page.locator('#order-receipt').inputValue(),
    duel: await page.locator('#order-duel').innerText(),
    local: (await storage(page)).local
  };
}

async function exercise(browser, url, mode) {
  const offline = mode === 'file';
  const context = await browser.newContext({offline, viewport: {width: 320, height: 780}, reducedMotion: 'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [], network = [], rounds = [], traces = [];
  page.on('pageerror', e => errors.push(e.message));
  if (offline) context.on('request', r => {if (/^https?:/.test(r.url())) network.push(r.url());});
  const dir = process.env.QA_EVIDENCE_DIR;
  if (dir) fs.mkdirSync(dir, {recursive: true});
  try {
    // Each run starts with a fresh player. Cover both official save slots.
    await page.goto(url + '#canon-order' + (offline ? '' : '=' + seed42));
    if (!offline) await enter(page, '#order-accept');
    for (const permutation of [[2, 1, 0], [0, 1, 2], [1, 0, 2]]) {
      const hand = await submit(page, '#order', permutation);
      const root = analysisAt(page, '#order-analysis');
      const first = rounds.length === 0;
      const screenshot = first && dir ? async () => {
        const dialog = page.locator('#order-dialog');
        assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
        await root.screenshot({path: path.join(dir, 'order-analysis-' + mode + '.png')});
      } : null;
      traces.push(await inspectAnalysis(page, root, hand, screenshot));
      if (first) {
        await page.reload();
        assert.deepEqual(await inspectAnalysis(page, root, hand), traces[0], 'saved reveal restored after reload');
      }
      rounds.push(hand);
      await enter(page, '#order-next');
    }
    await visible(page, '#order-score');
    const receipt = await page.locator('#order-receipt').inputValue();
    assert.match(receipt, /^PR1-[A-Z0-9]{8}-\d{2}$/);
    await page.locator('#order-peer-receipt').fill(offline ? receipt : peer42);
    await enter(page, '#order-compare');
    const official = await result(page);
    assert.equal(official.score, '三题排对 1 题');
    assert.match(official.breakdown, /独立排对 1 题.*借线索排对 0 题/);
    await page.reload();
    await visible(page, '#order-score');
    await enter(page, '#order-review > summary');
    const recaps = page.locator('#order-recap [data-analysis]');
    assert.equal(await recaps.count(), 3);
    for (const [index, hand] of rounds.entries()) {
      assert.deepEqual(await inspectAnalysis(page, recaps.nth(index), hand), traces[index], 'round ' + (index + 1) + ' recap');
    }
    assert.deepEqual(await result(page), official, 'review preserves official and peer scores');

    // Retry round one with a different mistake. The drill must explain this
    // submission, while the official recap continues showing its original one.
    await enter(page, '#order-drill-start');
    const retry = await submit(page, '#order-drill', [0, 2, 1]);
    assert.deepEqual(retry.initial, rounds[0].initial);
    assert.notDeepEqual(retry.submitted, rounds[0].submitted);
    const drillTrace = await inspectAnalysis(page, analysisAt(page, '#order-drill-analysis'), retry);
    await enter(page, '#order-drill-next');
    const next = await blindHand(page, '#order-drill');
    assert.deepEqual(next.initial, rounds[2].initial);
    await enter(page, '#order-drill-exit');
    await visible(page, '#order-score');
    assert.deepEqual(await result(page), official, 'drill preserves result, receipt and official save');
    if (!await page.locator('#order-review').evaluate(el => el.open)) await enter(page, '#order-review > summary');
    assert.deepEqual(await inspectAnalysis(page, recaps.first(), rounds[0]), traces[0]);
    await enter(page, offline ? '#order-again' : '#order-return-normal');
    await blindHand(page, '#order');
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    if (dir) fs.writeFileSync(path.join(dir, 'order-analysis-' + mode + '.json'), JSON.stringify({
      mode, viewport: 320, score: official.score, receipt, rounds, traces, drillTrace
    }, null, 2));
    console.log('PASS ' + mode + ' original, restored, recap and drill explanations match source chapter order; keyboard, adjacent steps and saves verified');
  } finally {await context.close();}
}

async function main() {
  const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if (process.env.QA_LIVE_BASE) {
      const game = new URL(gameFile, process.env.QA_LIVE_BASE.replace(/\/?$/, '/')).href;
      await exercise(browser, game, 'live');
      return;
    }
    server = http.createServer((req, res) => {
      if (new URL(req.url, 'http://localhost').pathname !== '/earth-online/' + gameFile) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {'Content-Type': 'text/html;charset=utf-8'});
      fs.createReadStream(path.join(output, gameFile)).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await exercise(browser, 'http://127.0.0.1:' + server.address().port + '/earth-online/' + gameFile, 'http');
    await exercise(browser, pathToFileURL(path.join(output, gameFile)).href, 'file');
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
