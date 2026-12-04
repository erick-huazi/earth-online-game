'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

// A completed v2.17.0 walker run. Its first official feedback showed +7, -15, +3 and +5.
const replay = 'R1.KYQwTgLgFgtMAeAHYATAlhNB7AdjATAHQAMAPgDaoDmwYMAjPaQO4jkDWtpAjgK5rAIAGmJC+A4aPGCRY-jNEgAxkqxgUAfQBGwcuTkTZ0yQYWmTiMMsxLgG8iAC2ic0fknjbw8SA.n9t1ev';
const initial = [[78,7,85],[54,-15,39],[54,3,57],[0,5,5]];
async function main() {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL});
  const file = path.resolve(__dirname, '../outputs/earth-online-game.html');
  const live = process.env.QA_LIVE_BASE;
  const url = live ? new URL('earth-online-game.html', live).href : pathToFileURL(file).href;
  try {
    const context = await browser.newContext({viewport:{width:320,height:780},offline:!live,reducedMotion:'reduce'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(url);
    await page.locator('#exp-free-start').click();
    await page.locator('#exp-begin').click();
    await page.locator('[data-route="quiet"]').click();
    const saves = () => page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
    const original = await saves();
    await page.goto(url+'#replay='+replay);
    await page.locator('#exp-replay-jump').selectOption('0');
    await page.locator('#exp-practice-start').click();
    const stage = page.locator('#exp-practice-stage');
    await stage.locator('[data-move="quiet"]').click();
    const ledger = stage.locator('#exp-practice-action-ledger');
    const summary = ledger.locator('summary');
    const chooser = ledger.locator('select');
    async function open() {
      await summary.press('Enter');
      await ledger.locator('table').waitFor();
    }
    const rows = () => ledger.locator('[data-ledger-metric]').evaluateAll(groups=>groups.map(g=>
      ['before','delta','after'].map(k=>Number(g.querySelector('[data-'+k+']').textContent))));
    assert.equal(await ledger.evaluate(el=>el.open), false);
    await open();
    assert.deepEqual(await rows(), initial);
    const stamina = ledger.locator('[data-ledger-metric="stamina"] [data-source]');
    assert.deepEqual(await stamina.allTextContents(), ['行动本身 +8','基础旅费 -3','行远履 +2']);
    const count = await page.locator('.exp-practice-history [role="status"]').innerText();
    await chooser.selectOption('1');
    const alternate = await rows();
    assert.notDeepEqual(alternate,initial);
    await chooser.press('Control+z');
    assert.equal(await stage.getAttribute('data-phase'),'event');
    assert.equal(await page.locator('.exp-practice-history [role="status"]').innerText(),count);
    assert.deepEqual(await saves(),original);
    assert(await ledger.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const violations = await page.evaluate(async()=>(await axe.run('#exp-practice-action-ledger',{
      runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}
    })).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,reason:n.failureSummary}))})));
    assert.deepEqual(violations,[]);
    await stage.locator('[data-move="1"]').click();
    await open();
    assert.deepEqual(await rows(),alternate);
    assert.equal(await chooser.count(),0);
    await page.locator('#exp-practice-undo').click();
    await open();
    assert.deepEqual(await rows(),initial);
    await page.locator('#exp-practice-redo').click();
    await open();
    assert.deepEqual(await rows(),alternate);
    const officialChoice = '用口粮换下一班船的预订';
    await page.locator('#exp-practice-return').click();
    assert.equal(await page.locator('#exp-replay-action').innerText(),officialChoice);
    await page.locator('#exp-replay-close').click();
    assert.deepEqual(await saves(),original);
    assert.deepEqual(errors,[]);
    const mode = live ? 'live':'file';
    if (process.env.QA_EVIDENCE_DIR) {
      fs.mkdirSync(process.env.QA_EVIDENCE_DIR,{recursive:true});
      fs.writeFileSync(path.join(process.env.QA_EVIDENCE_DIR,'ledger-practice-'+mode+'.json'),
        JSON.stringify({mode,initial,alternate,officialChoice,archiveIntact:true,undoRedo:true,violations},null,2));
    }
    console.log('PASS '+mode+' a v2.17 replay can preview a different choice, undo and redo its ledger, and return to its unchanged original action');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
