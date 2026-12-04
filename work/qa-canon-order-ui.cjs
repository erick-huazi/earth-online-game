'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const bank = require('./daily-canon-bank.js');
const engine = require('./canon-order.js');

const game = pathToFileURL(path.resolve(__dirname,'../outputs/earth-online-game.html')).href;
const route = game+'#canon-order';
const cards = new Map(bank.map(card=>[card.id,card]));
const list = page=>page.locator('#order-slips li');
const ids = page=>list(page).evaluateAll(nodes=>nodes.map(node=>node.dataset.slip));
const byId = (page,id)=>page.locator('#order-slips [data-slip="'+id+'"]');
function readSaved(page) { return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),engine.storageKey); }
async function axe(page) {
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const violations = await page.evaluate(async()=> (await window.axe.run('#order-dialog',{runOnly:{type:'tag',
    values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa','best-practice']}}))
    .violations.map(item=>[item.id,item.nodes.map(node=>node.target)]));
  assert.deepEqual(violations,[]);
}
async function position(page,id,index) {
  await page.waitForFunction(([item,slot])=>document.querySelectorAll('#order-slips li')[slot]?.dataset.slip===item,[id,index]);
}
async function solve(page) {
  const initial=await ids(page);
  const target=initial.slice().sort((a,b)=>cards.get(a).section-cards.get(b).section);
  assert.notDeepEqual(initial,target);
  for (let slot=0;slot<target.length;slot++) {
    let index=(await ids(page)).indexOf(target[slot]);
    while(index>slot) {
      await byId(page,target[slot]).locator('[data-move="up"]').press('Enter');
      await position(page,target[slot],--index);
    }
  }
  return target;
}
async function realGame(browser) {
  const context=await browser.newContext({offline:true,hasTouch:true,viewport:{width:320,height:740},reducedMotion:'reduce'});
  const page=await context.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(game+'?day=2026-11-28#daily-canon');
    await page.locator('[data-canon-choice]').first().click();
    await page.locator('#canon-feedback:focus').waitFor();
    const before=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
    await page.goto(game);
    await page.locator('#order-entry').tap();
    await page.locator('#order-heading:focus').waitFor();
    await axe(page);
    for (const width of [320,768,1280,320]) {
      await page.setViewportSize({width,height:740});
      assert(await page.locator('#order-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
    }
    const original=await ids(page), id=original[1];
    await byId(page,id).locator('[data-move="up"]').focus();
    await page.keyboard.press('Alt+ArrowUp');
    await position(page,id,0);
    assert.equal(await page.locator(':focus').evaluate(el=>el.closest('li').dataset.slip),id);
    await page.keyboard.press('Alt+ArrowDown');
    await position(page,id,1);
    assert.deepEqual(await ids(page),original);
    await byId(page,id).locator('[data-move="down"]').tap();
    await position(page,id,2);
    const edited=await ids(page);
    await page.locator('#order-hint').click();
    await page.locator('#order-clue:focus').waitFor();
    const clue=await page.locator('#order-clue').innerText();
    assert.match(clue,/[甲乙丙]简所在章节早于[甲乙丙]简/);
    await page.reload();
    await page.locator('#order-heading:focus').waitFor();
    assert.deepEqual(await ids(page),edited);
    assert.equal(await page.locator('#order-clue').innerText(),clue);
    // Return to the known (shuffled) initial order before solving by chapter.
    await byId(page,id).locator('[data-move="up"]').click();
    await position(page,id,1);
    const solved=await solve(page);
    await page.locator('#order-submit').press('Enter');
    await page.locator('#order-verdict:focus').waitFor();
    assert.match(await page.locator('#order-verdict').innerText(),/借线索排对/);
    await page.reload();
    await page.locator('#order-verdict:focus').waitFor();
    assert.deepEqual(await page.locator('#order-sources blockquote').allTextContents(),solved.map(id=>cards.get(id).text));
    await axe(page);
    const opening=page.waitForEvent('popup');
    await page.locator('#order-sources a').first().click();
    const source=await opening;
    await source.waitForFunction(text=>String(getSelection())===text,cards.get(solved[0]).text);
    assert.equal(new URL(source.url()).searchParams.get('from'),'canon-order');
    const closing=source.waitForEvent('close');
    await source.getByRole('button',{name:'回到游戏标签页'}).click();
    await closing;
    await page.locator('#order-next').click();
    await page.locator('#order-heading:focus').waitFor();
    await page.locator('#order-submit').click();
    await page.locator('#order-verdict:focus').waitFor();
    assert.match(await page.locator('#order-verdict').innerText(),/顺序有误/);
    await page.locator('#order-next').click();
    await page.locator('#order-heading:focus').waitFor();
    await solve(page);
    await page.locator('#order-submit').click();
    await page.locator('#order-verdict:focus').waitFor();
    await page.locator('#order-next').click();
    await page.locator('#order-score:focus').waitFor();
    assert.equal(await page.locator('#order-score').textContent(),'三题排对 2 题');
    assert.equal(await page.locator('#order-breakdown').textContent(),'独立排对 1 题 · 借线索排对 1 题');
    assert.equal(await page.locator('#order-review').evaluate(el=>el.open),false);
    await page.locator('#order-review > summary').press('Enter');
    assert.equal(await page.locator('#order-recap li a:visible').count(),9);
    await axe(page);
    const complete=await readSaved(page);
    await page.reload();
    await page.locator('#order-score:focus').waitFor();
    await page.locator('#order-again').click();
    await page.locator('#order-heading:focus').waitFor();
    assert.notEqual((await readSaved(page)).seed,complete.seed);
    const after=await page.evaluate(except=>Object.fromEntries(Object.keys(localStorage).filter(k=>k!==except && !k.startsWith('earth-online-full-book-v1:')).map(k=>[k,localStorage.getItem(k)])),engine.storageKey);
    assert.deepEqual(after,before);
    assert.deepEqual(errors,[]);
    console.log('PASS touch and keyboard reorder, stable clue and reload, exact book selection, independent and assisted scores, nine review links and daily-save isolation');
  } finally {await context.close();}
}
async function parallelTabs(browser) {
  const context=await browser.newContext();
  try {
    const a=await context.newPage(), b=await context.newPage();
    for (const p of [a,b]) {await p.goto(route);await p.locator('#order-heading:focus').waitFor();}
    await a.evaluate(key=>new Promise(ready=>{
      navigator.locks.request(key,()=>new Promise(done=>{window.orderUnlock=done;ready();}));
    }),engine.storageKey);
    await a.locator('#order-hint').click();
    await a.waitForFunction(async key=>(await navigator.locks.query()).pending.filter(lock=>lock.name===key).length===1,engine.storageKey);
    await b.locator('#order-submit').click();
    await b.waitForFunction(async key=>(await navigator.locks.query()).pending.filter(lock=>lock.name===key).length===2,engine.storageKey);
    await a.evaluate(()=>window.orderUnlock());
    await b.locator('#order-clue:visible').waitFor();
    assert.equal((await readSaved(b)).answers.length,0);
    await b.locator('#order-submit').click();
    await a.locator('#order-verdict:visible').waitFor();
    assert.equal((await readSaved(a)).answers.length,1);
    console.log('PASS concurrent stale submission waits for the hint and requires a fresh confirmation');
  } finally {await context.close();}
}
async function unavailable(browser) {
  const context=await browser.newContext({offline:true});
  try {
    await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError');}}));
    const p=await context.newPage();
    await p.goto(route);
    await p.locator('#order-heading:focus').waitFor();
    assert(await p.locator('#order-storage').isVisible());
    const original=await ids(p);
    await p.locator('#order-hint').click(); await p.locator('#order-clue:focus').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#order-dialog').waitFor({state:'hidden'});
    await p.locator('#order-entry').press('Enter');
    await p.locator('#order-heading:focus').waitFor();
    assert.deepEqual(await ids(p),original);
    assert(await p.locator('#order-clue').isVisible());
    for(let i=0;i<3;i++){
      await p.locator('#order-submit').press('Enter');
      await p.locator('#order-verdict:focus').waitFor();
      await p.locator('#order-next').press('Enter');
      await p.locator(i<2?'#order-heading:focus':'#order-score:focus').waitFor();
    }
    assert.equal(await p.locator('#order-score').textContent(),'三题排对 0 题');
    console.log('PASS offline file and blocked storage retain the in-tab order across close and reopen');
  } finally {await context.close();}
}
(async()=>{
  const browser=await chromium.launch(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{});
  try {await realGame(browser);await parallelTabs(browser);await unavailable(browser);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
