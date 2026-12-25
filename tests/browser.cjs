const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const express = require('../server/node_modules/express');

const root = join(__dirname, '../client');
const {fixtures,id} = require('./fixtures.cjs');

async function checkLayout(page) {
  const issues = await page.evaluate(() => {
    const outside = [...document.querySelectorAll('h1,h2,a,p,button,input,li,form')].filter(el => {
      const box = el.getBoundingClientRect();
      return box.width && getComputedStyle(el).visibility === 'visible' && !el.matches('.skip-link:not(:focus)')
        && (box.left < -2 || box.right > innerWidth + 2);
    });
    return {overflow:document.documentElement.scrollWidth - innerWidth,
      outside:outside.map(el => el.id || el.className)};
  });
  assert.deepEqual(issues, {overflow:0,outside:[]});
}

async function audit(page) {
  const violations = await page.evaluate(async () => {
    const result = await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return result.violations.map(v => [v.id, v.nodes.map(n => n.target),v.nodes[0].failureSummary]);
  });
  assert.deepEqual(violations, []);
}

test('Chrome layout, accessibility and keyboard controls', async t => {
  const server = express().use(express.static(root)).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({channel:'chrome'});
  t.after(() => browser.close());
  for (const width of [320,390,768,1440]) {
    const mobile = width < 600;
    const scan = width === 390 || width === 1440;
    const routes = fixtures(!scan);
    const ctx = await browser.newContext({viewport:{width,height:mobile?844:950},
      isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.port === '4000') return r.fulfill({json:routes[u.pathname.slice(4)] ?? {success:true},headers:{
        'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Credentials':'true',
        'Access-Control-Allow-Headers':'authorization,content-type,x-timezone'}});
      return u.origin === origin ? r.continue() : r.abort();
    });
    for (const file of readdirSync(root).filter(f=>f.endsWith('.html'))) {
      await t.test(width+' '+file, async sub => {
        const page = await ctx.newPage();
        sub.after(()=>page.close());
        page.setDefaultTimeout(4500);
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        const query = '?id='+id+'&identityId='+id+(file==='set-password.html'?'&token='+'a'.repeat(64):'');
        await page.goto(origin+'/'+file+query);
        const ready = {'today.html':'.day-row','dashboard.html':'.identity-card','identity.html':'.habit-row',
          'scorecard.html':'.entry-row','buddy-view.html':'.habit-row'}[file];
        if (ready) await page.locator(ready).first().waitFor();
        await checkLayout(page);
        if (scan) {
          await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
          await audit(page);
        }
        if(file==='today.html'){
          if(scan && process.env.TALLY_SCREENSHOTS) await page.screenshot({path:join(__dirname,'../qa-previews/'+width+'today.png'),fullPage:true});
          await page.selectOption('#vote-date',{index:1});
          await page.click('.day-row button');
          await page.waitForSelector('.day-row button:has-text("Vote")');
          await page.click('.day-row button');
          await page.waitForSelector('.day-row button:has-text("Undo")');
          await page.click('#starter summary');
          await checkLayout(page);
          if(scan) await audit(page);
        }
        if(file==='dashboard.html'){
          await page.click('#sharing summary');
          await checkLayout(page);
          if(scan)await audit(page);
        }
        if(file==='scorecard.html'){
          await page.click('.make-habit');
          await page.waitForSelector('#convert[open] [type=submit]:enabled');
          await checkLayout(page);
          if(scan)await audit(page);
          await page.keyboard.press('Escape');
        }
        const menu = page.locator('.nav-toggle').first();
        if (mobile && await menu.isVisible()) {
          await menu.click();
          assert.ok(await page.locator('.nav-links').first().isVisible());
          await page.keyboard.press('Escape');
          assert.equal(await menu.getAttribute('aria-expanded'),'false');
        }
        const dialog = {'dashboard.html':'identity','identity.html':'habit','scorecard.html':'entry'}[file];
        if (dialog) {
          const trigger = page.locator('#open-'+dialog+'-modal-btn');
          await trigger.click();
          const modal = page.locator('#'+dialog+'-modal-overlay');
          assert.equal(await modal.getAttribute('aria-hidden'),'false');
          if (scan) await audit(page);
          for (const key of ['Shift+Tab','Tab','Tab']) {
            await page.keyboard.press(key);
            assert.ok(await modal.evaluate(m=>m.contains(document.activeElement)), 'focus escaped '+dialog);
          }
          await page.keyboard.press('Escape');
          assert.equal(await modal.getAttribute('aria-hidden'),'true');
          assert.ok(await trigger.evaluate(b=>b===document.activeElement),'focus was not restored');
        }
        assert.deepEqual(errors,[]);
      });
    }
    await ctx.close();
  }
});
