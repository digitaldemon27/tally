const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

// Called only by the disposable integration fixture. No browser network mocks.
module.exports = async function testSessions(origin, nextToken) {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const ctx = await browser.newContext({reducedMotion:'reduce'});
    await ctx.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    const errors = [];
    ctx.on('page', page => page.on('pageerror', e => errors.push(e.message)));
    const first = await ctx.newPage();
    ctx.setDefaultTimeout(8000);
    const email = 'reader@example.com';
    const password = 'Aa9' + randomUUID();
    await first.goto(origin+'/forgot-password.html');
    await first.fill('#input-forgot-email',email);
    await first.click('#forgot-submit-btn');
    await first.waitForSelector('#forgot-success-msg');
    const token = await nextToken();
    await first.goto(origin+'/set-password.html?reset=true&token='+token);
    await first.fill('#input-password',password);
    await first.fill('#input-password-confirm',password);
    await first.click('#set-password-submit-btn');
    await first.waitForURL('**/login.html');
    await first.fill('#input-email',email);
    await first.fill('#input-password',password);
    await first.click('#login-submit-btn');
    await first.waitForURL('**/today.html');
    await first.waitForSelector('#first-habit');
    await first.goto(origin+'/dashboard.html');
    await first.waitForSelector('#identity-empty-state');
    const second = await ctx.newPage();
    await second.goto(origin+'/dashboard.html');
    await second.waitForSelector('#identity-empty-state');
    for (let i=0; i<3; i++) {
      await Promise.all([first,second].map(async page => {
        await page.reload();
        await page.waitForSelector('#identity-empty-state');
      }));
    }
    assert.equal((await ctx.cookies()).filter(c=>c.name==='refreshToken' && c.httpOnly).length,1);
    await first.goto(origin+'/today.html');
    await first.setViewportSize({width:390,height:844});
    await first.click('[data-role=Reader]');
    await first.click('#start-form [type=submit]');
    await first.waitForSelector('.day-row');
    assert.match(await first.innerText('.day-row'),/After breakfast/);
    await first.click('.day-row button');
    await first.waitForSelector('.day-row button:has-text("Undo")');
    await first.reload();
    await first.waitForSelector('.day-row button:has-text("Undo")');
    assert.match(await first.innerText('#week'),/1 vote across 1 day/);
    await first.click('#starter summary');
    await first.click('[data-role=Developer]');
    await first.click('#start-form [type=submit]');
    await first.waitForSelector('.day-row:has-text("coding")');
    assert.equal(await first.locator('.day-row').count(),2);
    await first.click('.day-row:has-text("coding") button');
    await first.waitForSelector('#day-state:has-text("2 of 2")');
    await first.click('.day-row:has-text("coding") button');
    await first.waitForSelector('#day-state:has-text("1 of 2")');
    await first.click('#day-list a:has-text("Reader")');
    await first.click('#journey summary');
    await first.waitForSelector('#milestones li:has-text("First vote")');
    const [card]=await Promise.all([first.waitForEvent('download'),first.click('#download-milestone')]);
    assert.equal(card.suggestedFilename(),'tally-milestone.png');
    await first.click('#ai-insights-btn');
    await first.click('button:has-text("Try a routine cue")');
    assert.equal(await first.inputValue('#habit-cue'),'my morning coffee');
    await first.check('#habit-private');
    await first.click('#habit-submit-btn');
    await first.waitForSelector('.habit-row:has-text("Hidden from buddies")');
    await first.reload();
    await first.waitForSelector('.habit-row:has-text("After my morning coffee")');
    await first.goto(origin+'/scorecard.html');
    await first.click('#open-entry-modal-btn');
    await first.selectOption('#mood','Good');
    await first.fill('#helped','Read after lunch');
    await first.click('#entry-submit-btn');
    await first.waitForSelector('.entry-row:has-text("Read after lunch")');
    await first.reload({waitUntil:'load'});
    await first.waitForSelector('.entry-row:has-text("Read after lunch")');
    await first.click('.make-habit');
    await first.click('#convert [type=submit]');
    await first.waitForSelector('.day-row:has-text("Read after lunch")');
    await first.setViewportSize({width:1440,height:900});
    await first.click('#nav-logout-all-btn');
    await first.waitForURL('**/login.html');
    // A signed-out tab must not keep showing account details until a reload.
    await second.waitForURL('**/login.html');
    await second.goto(origin+'/dashboard.html');
    await second.waitForURL('**/login.html');
    assert.equal((await ctx.cookies()).filter(c=>c.name==='refreshToken').length,0);
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
};
