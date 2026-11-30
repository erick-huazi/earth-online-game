'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const file = path.resolve(__dirname, '../outputs/earth-online-game.html');
const regularKey = 'earth-online-canon-order-v1';
const challengeKey = regularKey + ':challenge';
const seedZero = 'PJ1-0000000-98';
const value = (p,key) => p.evaluate(k => localStorage.getItem(k),key);
const hand = p => p.locator('#order-slips > li').evaluateAll(rows =>
  rows.map(li => [li.dataset.slip,li.querySelector('blockquote').textContent]));

async function sharePanel(p) {
  if (!await p.locator('#order-sharing').evaluate(el => el.open))
    await p.locator('#order-sharing > summary').click();
  await p.locator('#order-code:visible').waitFor();
}
async function moveFirst(p) {
  const before = await hand(p);
  await p.locator('#order-slips li').first().locator('[data-move="down"]').click();
  await p.waitForFunction(id => document.querySelector('#order-slips li:nth-child(2)')?.dataset.slip === id,before[0][0]);
}
async function submit(p) {
  await p.locator('#order-submit').click();
  await p.locator('#order-verdict:visible').waitFor();
}
async function advance(p,index) {
  await p.locator('#order-next').click();
  await p.locator(index === 2 ? '#order-score:visible' : '#order-edit:visible').waitFor();
}
async function pagesOn(browser,options) {
  const context = await browser.newContext(options);
  const errors = [];
  context.on('page',page => page.on('pageerror',e => errors.push(e.message)));
  const page = await context.newPage();
  return {context,page,errors};
}
async function webGame(browser,game) {
  const sender = await pagesOn(browser,{reducedMotion:'reduce'});
  const recipient = await pagesOn(browser,{viewport:{width:320,height:780},hasTouch:true,reducedMotion:'reduce'});
  const a = sender.page, b = recipient.page;
  try {
    await a.goto(game+'?source=qa-share#canon-order');
    await a.locator('#order-edit:visible').waitFor();
    await sharePanel(a);
    const code = await a.locator('#order-code').inputValue();
    const invite = await a.locator('#order-share-url').inputValue();
    assert.match(code,/^PJ1-[0-9A-HJKMNP-TV-Z]{7}-[0-9]{2}$/);
    assert.equal(invite,game+'#canon-order='+code);
    const original = [];
    for(let index=0;index<3;index++) {
      original.push(await hand(a));
      if (index===0) {
        await moveFirst(a);
        await a.locator('#order-hint').click();
        await a.locator('#order-clue:visible').waitFor();
      }
      await submit(a);
      await advance(a,index);
    }
    await sharePanel(a);
    assert.equal(await a.locator('#order-share-url').inputValue(),invite,'finishing the run must not put answers into the invitation');
    const sendResult = await value(a,regularKey);

    // The recipient already has their own partially arranged and hinted regular run.
    await b.goto(game+'#canon-order');
    await b.locator('#order-edit:visible').waitFor();
    await moveFirst(b);
    await b.locator('#order-hint').click();
    await b.locator('#order-clue:visible').waitFor();
    const regular = await value(b,regularKey);
    const myHand = await hand(b);
    await b.goto(invite);
    await b.locator('#order-accept:visible').waitFor();
    assert.equal(await value(b,challengeKey),null);
    assert.equal(await value(b,regularKey),regular);
    assert(!await b.locator('#order-verdict').isVisible());
    assert(!await b.locator('#order-clue').isVisible());
    assert(await b.locator('#order-dialog').evaluate(el => el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
    await b.locator('#order-accept').tap();
    await b.locator('#order-edit:visible').waitFor();
    for(let index=0;index<3;index++) {
      assert.deepEqual(await hand(b),original[index],'both players must see identical initial texts in identical positions');
      assert(!await b.locator('#order-clue').isVisible());
      if(index===0) {
        await moveFirst(b);
        const changed = await hand(b);
        await b.reload();
        await b.locator('#order-edit:visible').waitFor();
        assert.deepEqual(await hand(b),changed);
      }
      await submit(b);
      await advance(b,index);
    }
    const score = await b.locator('#order-score').innerText();
    await b.reload();
    await b.locator('#order-score:visible').waitFor();
    assert.equal(await b.locator('#order-score').innerText(),score);
    const finished = await value(b,challengeKey);
    assert(finished);
    // Mutating a single check digit must not reveal or replace either existing game.
    const bad = code.slice(0,-1)+(code.endsWith('0')?'1':'0');
    await b.goto(game+'#canon-order='+bad);
    await b.locator('#order-invite-error:visible').waitFor();
    assert(!await b.locator('#order-accept').isVisible());
    assert.equal(await value(b,challengeKey),finished);
    await b.locator('#order-return-normal').click();
    await b.locator('#order-edit:visible').waitFor();
    assert.deepEqual(await hand(b),myHand);
    assert(await b.locator('#order-clue').isVisible());
    assert.equal(await value(b,regularKey),regular);
    assert.equal(await value(a,regularKey),sendResult);
    assert.deepEqual([...sender.errors,...recipient.errors],[]);
    console.log('PASS two isolated players share all nine initial slips, keep individual hints, answers and regular saves, resume after refresh, and reject a changed check digit');
  } finally {
    await sender.context.close();
    await recipient.context.close();
  }
}
async function offlineGame(browser) {
  const player = await pagesOn(browser,{offline:true,viewport:{width:320,height:780},reducedMotion:'reduce'});
  try {
    const p = player.page, network = [];
    p.on('request',req => {if (/^https?:/.test(req.url())) network.push(req.url());});
    await p.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async()=>{throw new DOMException('denied','NotAllowedError');}
    }}));
    await p.goto(pathToFileURL(file).href+'#canon-order');
    await p.locator('#order-edit:visible').waitFor();
    const regular = await value(p,regularKey);
    await sharePanel(p);
    assert(!await p.locator('#order-share-url').isVisible());
    assert(!await p.locator('#order-qr').isVisible());
    await p.locator('#order-copy').click();
    const selected = await p.locator('#order-code').evaluate(el =>
      el === document.activeElement && el.selectionStart===0 && el.selectionEnd===el.value.length);
    assert(selected,'denied clipboard must leave the offline code ready to select and copy');
    await p.locator('#order-join-code').fill(seedZero);
    await p.locator('#order-join').click();
    await p.locator('#order-accept:visible').waitFor();
    assert.equal(await value(p,challengeKey),null);
    await p.locator('#order-accept').click();
    await p.locator('#order-edit:visible').waitFor();
    assert.deepEqual((await hand(p)).map(([id])=>id),['zhuangzi-6','zhuangzi-2','zhuangzi-4']);
    await p.locator('#order-hint').click();
    await p.locator('#order-clue:visible').waitFor();
    await p.reload();
    await p.locator('#order-clue:visible').waitFor();
    await p.locator('#order-return-normal').click();
    await p.locator('#order-edit:visible').waitFor();
    assert.equal(await value(p,regularKey),regular);
    assert.deepEqual(network,[]);
    assert.deepEqual(player.errors,[]);
    console.log('PASS offline touch-width manual code, checksum fixture, clipboard fallback, refresh and return to the original round without network requests');
  } finally {await player.context.close();}
}
(async()=>{
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  let server;
  try {
    let game;
    if (process.env.QA_LIVE_BASE) {
      game = new URL('earth-online-game.html',process.env.QA_LIVE_BASE.replace(/\/?$/,'/')).href;
    } else {
      const route = '/earth-online/earth-online-game.html';
      server = http.createServer((req,res)=>{
        if (new URL(req.url,'http://localhost').pathname!==route) {res.writeHead(404).end();return;}
        res.writeHead(200,{'Content-Type':'text/html;charset=UTF-8'});
        fs.createReadStream(file).pipe(res);
      });
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      game = 'http://127.0.0.1:'+server.address().port+route;
    }
    await webGame(browser,game);
    if (!process.env.QA_LIVE_BASE) await offlineGame(browser);
  } finally {
    await browser.close();
    if (server) await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
