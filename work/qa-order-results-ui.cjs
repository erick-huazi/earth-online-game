'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const bank = require('./daily-canon-bank.js');

const gameFile = path.resolve(__dirname, '../outputs/earth-online-game.html');
const regularKey = 'earth-online-canon-order-v1';
const challengeKey = regularKey + ':challenge';
const sections = new Map(bank.map(card => [card.id, card.section]));
const slips = page => page.locator('#order-slips > li').evaluateAll(items => items.map(item => item.dataset.slip));
const save = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const alicePlan = ['独立排对','顺序有误','借线索排对'];
const bobPlan = ['顺序有误','借线索排对','顺序有误'];

async function solve(page) {
  const ids = await slips(page);
  const target = ids.slice().sort((a,b) => sections.get(a) - sections.get(b));
  assert.notDeepEqual(ids,target);
  for (const [slot, id] of target.entries()) {
    let current = (await slips(page)).indexOf(id);
    while (current > slot) {
      const up = page.locator('#order-slips [data-slip="'+id+'"] [data-move="up"]');
      await up.press('Enter');
      current--;
      await page.waitForFunction(([card,index]) =>
        document.querySelectorAll('#order-slips > li')[index]?.dataset.slip === card, [id,current]);
    }
  }
}

async function play(page, plan) {
  const books = [];
  for (const result of plan) {
    await page.locator('#order-edit:visible').waitFor();
    assert(!await page.locator('#order-results').isVisible());
    const heading = await page.locator('#order-heading').innerText();
    books.push(heading.match(/《(.+)》/)[1]);
    if (result === '借线索排对') {
      await page.locator('#order-hint').click();
      await page.locator('#order-clue:visible').waitFor();
    }
    if (result !== '顺序有误') await solve(page);
    await page.locator('#order-submit').click();
    const verdict = await page.locator('#order-verdict:visible').innerText();
    assert(verdict.includes(result),verdict);
    assert(!await page.locator('#order-receipt').isVisible());
    await page.locator('#order-next').click();
  }
  await page.locator('#order-results:visible').waitFor();
  assert((await page.locator('#order-score').innerText()).includes('排对 '+plan.filter(x => x !== '顺序有误').length+' 题'));
  return books;
}

async function compare(page, receipt) {
  await page.locator('#order-peer-receipt').fill(receipt);
  await page.locator('#order-peer-receipt').press('Enter');
}

async function checkTable(page, books, mine, theirs) {
  const panel = page.locator('#order-duel:visible');
  await panel.waitFor();
  const rows = await panel.locator('tbody tr').evaluateAll(items =>
    items.map(row => Array.from(row.cells, cell => cell.textContent.trim())));
  assert.equal(rows.length, 3);
  for (const [index,row] of rows.entries()) {
    assert(row[0].includes(books[index]),row[0]);
    assert.deepEqual(row.slice(1), [mine[index],theirs[index]]);
  }
  const totals = await panel.locator('tfoot td').allTextContents();
  assert.deepEqual(totals.map(text => Number(text.match(/\d+/)[0])),
    [mine,theirs].map(plan => plan.filter(item => item !== '顺序有误').length));
}

async function exchange(browser, game, offline) {
  const mode = offline ? 'file' : (process.env.QA_LIVE_BASE ? 'live' : 'http');
  const options = {offline, viewport:{width:320,height:760}, reducedMotion:'reduce'};
  const alice = await browser.newContext(options);
  const bob = await browser.newContext(options);
  const errors = [], network = [];
  try {
    const a = await alice.newPage(), b = await bob.newPage();
    for (const page of [a,b]) {
      page.on('pageerror', e => errors.push(e.message));
      if (offline) page.on('request',req => { if (/^https?:/.test(req.url())) network.push(req.url()); });
    }
    // Exercise both successful clipboard writes and manual selection after a denial.
    await a.addInitScript(deny => Object.defineProperty(navigator, 'clipboard', {value:{
      writeText: async text => {
        if (deny) throw new DOMException('denied', 'NotAllowedError');
        window.resultClipboard = text;
      }
    }}), offline);
    await a.goto(game+'#canon-order');
    await a.locator('#order-edit:visible').waitFor();
    await a.locator('#order-sharing > summary').click();
    const invitation = await a.locator('#order-code').inputValue();
    const link = offline ? null : await a.locator('#order-share-url').inputValue();
    await a.locator('#order-sharing > summary').click();

    await b.goto(game+'#canon-order');
    await b.locator('#order-hint').click();
    await b.locator('#order-clue:visible').waitFor();
    const personal = await save(b,regularKey);
    if (offline) {
      await b.locator('#order-sharing > summary').click();
      await b.locator('#order-join-code').fill(invitation);
      await b.locator('#order-join').click();
    } else {
      await b.goto(link);
    }
    await b.locator('#order-accept').click();
    const books = await play(a,alicePlan);
    assert.deepEqual(await play(b,bobPlan),books);
    const original = await save(a,regularKey);
    const challenged = await save(b,challengeKey);
    const myCode = await a.locator('#order-receipt').inputValue();
    const peerCode = await b.locator('#order-receipt').inputValue();
    assert.notEqual(myCode,peerCode);
    await a.locator('#order-receipt-copy').press('Enter');
    if (offline) {
      await a.waitForFunction(() => {
        const field = document.getElementById('order-receipt');
        return field === document.activeElement && field.selectionStart === 0 && field.selectionEnd === field.value.length;
      });
    } else {
      await a.waitForFunction(code => window.resultClipboard === code, myCode);
    }
    await compare(a,peerCode);
    await checkTable(a,books,alicePlan,bobPlan);
    await compare(b,' '+myCode.toLowerCase()+' ');
    await checkTable(b,books,bobPlan,alicePlan);
    assert(await b.locator('#order-dialog').evaluate(dialog =>
      dialog.scrollWidth <= dialog.clientWidth && dialog.getBoundingClientRect().right <= innerWidth));

    if (process.env.QA_EVIDENCE_DIR) {
      const dest = path.resolve(process.env.QA_EVIDENCE_DIR);
      fs.mkdirSync(dest,{recursive:true});
      await b.locator('#order-duel').screenshot({path:path.join(dest,'result-table-'+mode+'.png')});
      fs.writeFileSync(path.join(dest,'result-exchange-'+mode+'.json'),
        JSON.stringify({mode,invitation,myCode,peerCode,books,alicePlan,bobPlan},null,2));
    }
    const bad = peerCode.slice(0,-1) + (peerCode.endsWith('0') ? '1' : '0');
    const foreign = invitation === 'PJ1-0000000-98' ? 'PR1-000001AN-77' : 'PR1-00000000-98';
    for (const [code, error] of [[bad,/无效|核对/],[foreign,/另一|不同|同一|同卷/]]) {
      await compare(a,code);
      assert.match(await a.locator('#order-receipt-error:visible').innerText(),error);
      await a.reload();
      await checkTable(a,books,alicePlan,bobPlan);
    }
    await b.locator('#order-duel-clear').click();
    await b.locator('#order-duel').waitFor({state:'hidden'});
    await b.reload();
    await b.locator('#order-results:visible').waitFor();
    assert(!await b.locator('#order-duel').isVisible());
    assert.equal(await b.locator('#order-receipt').inputValue(),peerCode);
    assert.equal(await save(a,regularKey),original);
    assert.equal(await save(b,challengeKey),challenged);
    assert.equal(await save(b,regularKey),personal);
    await b.locator('#order-return-normal').click();
    await b.locator('#order-clue:visible').waitFor();
    assert(!await b.locator('#order-results').isVisible());
    // Put a comparison back, then accept and finish another challenge in the same slot.
    await b.goto(game+'#canon-order='+invitation);
    await b.locator('#order-results:visible').waitFor();
    await compare(b,myCode);
    await checkTable(b,books,bobPlan,alicePlan);
    const nextInvite = invitation === 'PJ1-0000000-98' ? 'PJ1-000001A-69' : 'PJ1-0000000-98';
    await b.goto(game+'#canon-order='+nextInvite);
    await b.locator('#order-accept:visible').waitFor();
    assert.equal(await save(b,challengeKey),challenged);
    await b.locator('#order-accept').click();
    await play(b,['顺序有误','顺序有误','顺序有误']);
    assert(!await b.locator('#order-duel').isVisible(),'the previous peer must not appear on the new deck');
    await compare(b,myCode);
    assert.match(await b.locator('#order-receipt-error:visible').innerText(),/另一|不同|同一|同卷/);
    assert.equal(await save(b,regularKey),personal);
    assert.deepEqual(errors,[]);
    assert.deepEqual(network,[]);
    console.log('PASS '+mode+' same-deck finishers exchange distinct receipts, verify both sides across three rounds, reject wrong codes, and retain original games after reload and removal');
  } finally {
    await alice.close();
    await bob.close();
  }
}

async function run() {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    if (process.env.QA_LIVE_BASE) {
      const game = new URL('earth-online-game.html',process.env.QA_LIVE_BASE.replace(/\/?$/,'/'));
      await exchange(browser,game.href,false);
      return;
    }
    const route = '/earth-online/earth-online-game.html';
    server = http.createServer((req,res) => {
      if (req.url?.split('?')[0] !== route) { res.writeHead(404).end(); return; }
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      fs.createReadStream(gameFile).pipe(res);
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    await exchange(browser,'http://127.0.0.1:'+server.address().port+route,false);
    await exchange(browser,pathToFileURL(gameFile).href,true);
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
