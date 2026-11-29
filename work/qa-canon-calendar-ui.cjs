'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const quiz = require('./daily-canon.js');

const game = pathToFileURL(path.resolve(__dirname, '../outputs/earth-online-game.html')).href;
const calendar = game + '#canon-calendar';
const prefix = 'earth-online-daily-canon-v1:';
const today = '2026-11-29';
const leap = '2024-02-29';
const byDay = (page,date) => page.locator('[data-calendar-day="'+date+'"]');
const focusDay = (page,date) => page.locator('[data-calendar-day="'+date+'"]:focus').waitFor();

function record(day, finished) {
  let state=quiz.create(day);
  for (const card of quiz.questions(day)) {
    state=quiz.answer(state,card.bookId);
    if (!finished) break;
    state=quiz.next(state);
  }
  return JSON.stringify(state);
}
async function a11y(page) {
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const issues = await page.evaluate(async()=>{
    const {violations}=await axe.run('#calendar-dialog',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa','best-practice']}});
    return violations.map(issue=>[issue.id,issue.nodes.map(node=>node.target.join(","))]);
  });
  assert.deepEqual(issues,[]);
}
async function dated(browser) {
  const context=await browser.newContext({offline:true,viewport:{width:320,height:740},timezoneId:'America/Los_Angeles'});
  try {
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date('2026-11-29T04:00:00Z'));
    await page.goto(game);
    const saved = {
      [prefix+leap]:record(leap,false),
      [prefix+'2026-11-28']:record('2026-11-28',true),
      [prefix+'2026-11-02']:'{broken'
    };
    await page.evaluate(data=>{for(const [k,v] of Object.entries(data))localStorage.setItem(k,v);},saved);
    const savedBefore=await page.evaluate(()=>JSON.stringify(localStorage));
    await page.goto(calendar);
    await byDay(page,today).waitFor();
    assert.equal(await byDay(page,'2026-11-30').isDisabled(),true);
    assert.equal(await byDay(page,'2026-11-28').getAttribute('data-status'),'finished');
    assert.equal(await byDay(page,'2026-11-02').getAttribute('data-status'),'invalid');
    await byDay(page,'2026-11-02').evaluate(el=>el.click());
    await byDay(page,'2026-11-02').press('Enter');
    assert(await page.locator('#calendar-dialog').isVisible());
    assert.equal(await byDay(page,'2026-11-02').getAttribute('aria-disabled'),'true');
    assert.match(await page.locator('#calendar-stats').innerText(),/5 \/ 5/);
    assert.match(await page.locator('#calendar-resume').innerText(),/2024-02-29/);
    for (const width of [320,768,1280]) {
      await page.setViewportSize({width,height:740});
      assert(await page.locator('#calendar-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
    }
    await page.setViewportSize({width:320,height:740});
    await a11y(page);
    assert.equal(await page.locator('#calendar-grid button[tabindex="0"]').count(),1);
    await page.locator('#calendar-jump').selectOption('2024-02');
    assert.equal(await page.locator('#calendar-grid button').count(),29);
    await byDay(page,'2024-02-01').press('ArrowLeft');
    await focusDay(page,'2024-01-31');
    await page.keyboard.press('PageDown');
    await focusDay(page,leap);
    assert.equal(await byDay(page,leap).getAttribute('data-status'),'partial');
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),savedBefore);
    await page.keyboard.press('Enter');
    await page.locator('#canon-feedback:focus').waitFor();
    assert.match(await page.locator('#canon-date').innerText(),/2024-02-29/);
    assert.equal(new URL(await page.locator('#canon-source').getAttribute('href')).searchParams.get('gameTab'),'kept');
    await page.locator('#canon-calendar-link').click();
    await focusDay(page,leap);
    await page.reload();
    await focusDay(page,leap);
    await page.locator('#calendar-today').click();
    await focusDay(page,today);
    await byDay(page,'2026-11-28').click();
    await page.locator('#canon-summary:focus').waitFor();
    assert.match(await page.locator('#canon-summary').innerText(),/5 \/ 5/);
    await page.keyboard.press('Escape');
    await focusDay(page,'2026-11-28');
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),savedBefore);
    const other=await context.newPage();
    await other.goto(game+'?day='+today+'#daily-canon');
    await other.locator('[data-canon-choice]').first().click();
    await page.waitForFunction(d=>document.querySelector('[data-calendar-day="'+d+'"]').dataset.status==='partial',today);
    assert.match(await page.locator('#calendar-resume').innerText(),/2026-11-29/);
    console.log('PASS indexed history, leap-month jump, one keyboard stop, exact-date return, live second-tab updates, layout and axe');
  } finally { await context.close(); }
}
async function denied(browser) {
  const context=await browser.newContext({offline:true});
  try {
    await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError');}}));
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date('2026-11-29T15:59:00Z'));
    await page.goto(game+'?day='+today+'#daily-canon');
    await page.locator('[data-canon-choice]').first().click();
    await page.locator('#canon-feedback:focus').waitFor();
    await page.locator('#canon-calendar-link').click();
    await focusDay(page,today);
    assert.equal(await byDay(page,today).getAttribute('data-status'),'partial');
    assert.match(await page.locator('#calendar-notice').innerText(),/存储不可用/);
    await page.clock.setFixedTime(new Date('2026-11-29T16:01:00Z'));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>document.querySelector('[data-calendar-day="2026-11-30"]').disabled===false);
    await page.locator('#calendar-resume').click();
    await page.locator('#canon-feedback:focus').waitFor();
    assert.match(await page.locator('#canon-date').innerText(),/2026-11-29/);
    console.log('PASS blocked storage and offline daily first answer survive the calendar and Beijing midnight');
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{});
  try { await dated(browser); await denied(browser); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
