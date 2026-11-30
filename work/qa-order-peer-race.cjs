'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const engine = require('./canon-order.js');

const game = fs.readFileSync(path.resolve(__dirname,'../outputs/earth-online-game.html'));
const gameKey = engine.storageKey;
const peerKey = gameKey + ':peer';
const first = 'PR1-000001AN-77';
const replacement = 'PR1-000001A5-28';

async function enterReceipt(page,code) {
  await page.locator('#order-peer-receipt').fill(code);
  await page.locator('#order-compare').click();
}
function saved(page,code) {
  return page.waitForFunction(([key,value]) => localStorage.getItem(key)===value,[peerKey,code]);
}
function queued(page,count) {
  return page.waitForFunction(async ([key,n]) =>
    (await navigator.locks.query()).pending.filter(lock => lock.name===key).length===n,[gameKey,count]);
}
async function changeWhileQueued(oldTab,other,control,action) {
  // B queues a replacement before A's handler can obtain the same game lock.
  await control.evaluate(key => new Promise(held => {
    navigator.locks.request(key,()=>new Promise(release=>{ window.releaseTestLock=release; held(); }));
  }),gameKey);
  await enterReceipt(other,replacement);
  await queued(control,1);
  if (action==='replace') await enterReceipt(oldTab,first);
  else await oldTab.locator('#order-duel-clear').click();
  await queued(control,2);
  await control.evaluate(()=>window.releaseTestLock());
  await control.evaluate(key=>navigator.locks.request(key,()=>true),gameKey);
}
async function runCase(browser,url,action) {
  const context = await browser.newContext({viewport:{width:360,height:780},reducedMotion:'reduce'});
  try {
    const [oldTab,other,control] = await Promise.all([context.newPage(),context.newPage(),context.newPage()]);
    // A background tab may receive storage notifications after a user action.
    // Delay only those notifications in A; both tabs keep real storage and locks.
    await oldTab.addInitScript(()=>addEventListener('storage',event=>event.stopImmediatePropagation(),true));
    let finished = engine.create(42);
    while (engine.phase(finished)!=='finished') finished=engine.next(engine.submit(finished));
    await control.goto(url);
    await control.evaluate(([key,state])=>localStorage.setItem(key,JSON.stringify(state)),[gameKey,finished]);
    await other.goto(url+'#canon-order');
    await enterReceipt(other,first);
    await saved(other,first);
    await oldTab.goto(url+'#canon-order');
    await oldTab.locator('#order-duel-clear:visible').waitFor();

    let expected=replacement;
    if (action==='new-game') {
      await other.locator('#order-again').click();
      for (let round=0; round<3; round++) {
        await other.locator('#order-submit:visible').click();
        await other.locator('#order-next:visible').click();
      }
      await other.locator('#order-receipt:visible').waitFor();
      expected=await other.locator('#order-receipt').inputValue();
      assert.notEqual(engine.decodeReceipt(expected).seed,42);
      await enterReceipt(other,expected);
      await saved(other,expected);
      await oldTab.locator('#order-duel-clear').click();
      await oldTab.waitForFunction(code=>document.querySelector('#order-receipt').value===code,expected);
    } else {
      await changeWhileQueued(oldTab,other,control,action);
      await oldTab.locator('#order-duel-sync:visible').waitFor();
    }
    assert.equal(await control.evaluate(key=>localStorage.getItem(key),peerKey),expected);
    await other.reload();
    await other.locator('#order-duel:visible').waitFor();
    if (action==='clear') {
      await oldTab.locator('#order-duel-clear').click();
      await saved(other,null);
    } else if (action==='replace') {
      await enterReceipt(oldTab,first);
      await saved(other,first);
    }
  } finally {await context.close();}
}

(async()=>{
  const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(game));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    const url='http://127.0.0.1:'+server.address().port+'/earth-online-game.html';
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
    for (const action of ['new-game','clear','replace']) await runCase(browser,url,action);
    console.log('PASS late comparison removals and replacements preserve another tab’s newer game or peer and require a fresh user action');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
