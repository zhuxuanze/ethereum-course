// Runs only the in-browser EVM. No injected wallet access, testnet broadcasts or gas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  const checks = [], errors = [];
  try {
    const page = await browser.newPage({viewport:{width:1280,height:920}});
    page.setDefaultTimeout(9000);
    page.on('pageerror',e => errors.push(e.message));
    page.on('dialog',d=>d.accept());
    page.on('requestfailed',r=>console.error('Failed asset',new URL(r.url()).pathname,r.failure()?.errorText));
    page.on('pageerror',e=>console.error(e.message.slice(0,130)));
    await page.goto(process.env.QA_URL || 'http://127.0.0.1:8874/', {waitUntil:'networkidle'});
    if (process.env.QA_URL && (await page.locator('body').innerText()).includes('访问提示') &&
        new URL(page.url()).hostname.endsWith('.tcloudbaseapp.com')) {
      await page.getByText(/^确定访问$/).click({timeout:20000});
      await page.waitForSelector('#launch-demo',{timeout:25000});
    }
    await page.waitForFunction(()=>typeof state !== 'undefined' && !!window.Ganache && !!window.ethers && !!window.CommunityModel,undefined,{timeout:60000});
    const idle = () => page.waitForFunction(()=>!state.busy);
    const text = s => page.locator(s).innerText();
    const click = async s => {await page.locator(s).first().click(); await idle();};
    const role = async n => {await page.locator('#demo-role').selectOption(String(n)); await idle();};
    const task = id => click('[data-task="'+id+'"]');
    const act = (id,n=0) => click('[data-request-action="'+id+'"][data-request-id="'+n+'"]');
    await click('#launch-demo');
    await role(3); await task('join');
    assert.match(await text('#inbox'),/pending/);
    await role(5);
    assert.doesNotMatch(await text('#inbox'),/pending/);
    assert.equal(await page.locator('#refund-note').count(),0);
    checks.push('Separate applicant and guest views');
    await role(0); await task('decline');
    await role(3); assert.match(await text('#inbox'),/declined/); await task('join');
    await role(1); await task('admit');
    await role(3); assert.match(await text('#current-role'),/Community member/);
    assert(await page.locator('#submit-request').isDisabled());
    checks.push('Decline, reapply and admit without granting proposal rights');
    const claim=async purpose=>{
      await page.fill('#refund-amount','0.125'); await page.fill('#refund-note',purpose);
      await click('.refund button');
    };
    await claim('Old expense'); await task('withdraw');
    assert.match(await text('#inbox'),/withdrawn/);
    await claim('Documentation reimbursement');
    await role(0);
    await click('#mark-read');
    await click('#refresh');
    assert.match(await text('#badge'),/^0 unread/);
    await task('review');
    await role(1);
    assert.equal(await page.locator('[data-task=propose]').count(),0);
    checks.push('Withdrawal, per-account read status and exclusive review');
    await role(0); await task('release');
    await role(1); await task('review'); await task('propose');
    assert.match(await text('#inbox'),/0\/2 approved/);
    assert.equal(await page.locator('[data-task=propose]').count(),0);
    await act('confirm');
    assert(await page.locator('[data-request-action=execute]').isDisabled());
    await role(2);
    assert.equal(await page.locator('[data-request-action=cancel]').count(),0);
    await page.evaluate(()=>localStorage.removeItem(metadataKey(state.requests[0].hash)));
    await click('#refresh');
    assert.match(await text('.request-title'),/Documentation reimbursement/);
    await act('confirm');
    assert.match(await text('#inbox'),/Ready to execute/);
    assert.equal(await text('#balance'),'10');
    checks.push('Matched recipient, value and purpose digest, restored notes, two votes without automatic payout');
    await role(0); await act('execute');
    assert.equal(await text('#balance'),'9.875');
    const transfer=await page.evaluate(async()=>{
      const receipt = await state.provider.getTransactionReceipt(document.querySelector('#receipt-hash').textContent.trim());
      return {hash:receipt.hash,block:receipt.blockNumber,status:receipt.status,
        recipientETH:ethers.formatEther(await state.provider.getBalance(state.accounts[3]))};
    });
    assert.equal(transfer.status,1); assert.equal(transfer.recipientETH,'100.125');
    await role(3);
    assert.match(await text('#inbox'),/Paid/);
    await page.locator('.member-stats summary').click();
    assert.match(await text('.member-stats'),/1 received \(0.125 ETH\)/);
    checks.push('Member paid exactly 0.125 demo ETH, receipt and member statistics verified');
    await claim('Cancelled expense');
    await role(0); await task('review'); await task('propose'); await act('confirm',1);
    await act('cancel',1);
    await click('[data-filter=cancelled]');
    assert.equal(await page.locator('.request-card').count(),1);
    assert.equal(await page.locator('[data-request-action]').count(),0);
    assert.equal(await text('#pending-count'),'0');
    assert.equal(await text('#executed-count'),'1');
    assert.equal(await text('#balance'),'9.875');
    assert.match(await text('#activity-list'),/Proposal cancelled/);
    await role(3);
    assert.match(await text('#inbox'),/Cancelled/);
    checks.push('Permanent cancellation reflected in inbox, activity, filters and balance');
    await page.setViewportSize({width:375,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await click('#reset-demo');
    await role(3);
    assert.equal(await page.locator('#refund-note').count(),0);
    assert.doesNotMatch(await text('#inbox'),/expense/);
    assert.deepEqual(errors,[]);
    checks.push('375px layout and reset isolation');
    const report={time:new Date().toISOString(),url:page.url().split(/[?#]/)[0],network:'Browser-only Ganache 1337',checks,transfer};
    fs.writeFileSync('evidence/community-'+(process.env.QA_URL?'hosted':'local')+'.json',JSON.stringify(report,null,2)+'\n');
    console.log('PASS',checks.length,transfer);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
