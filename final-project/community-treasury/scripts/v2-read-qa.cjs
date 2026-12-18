// Live read-only Sepolia RPC through a test EIP-1193 adapter. No wallet extension or chain writes.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {Wallet,getBytes,toUtf8String}=require('ethers');
const {execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const assert=require('node:assert/strict');
const fs=require('node:fs');
const M=require('../functions/treasury-community/community-model.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  const wallet=Wallet.createRandom();
  const page=await browser.newPage();
  let seq=0;
  try {
    await page.exposeFunction('testRequest',async ({method,params})=>{
      if (['eth_accounts','eth_requestAccounts'].includes(method)) return [wallet.address];
      if (method==='personal_sign') {
        const text=toUtf8String(params[0]);
        assert(text.startsWith(M.origin+'/community-treasury/\nOff-chain community action.'));
        assert(text.includes('Action: {"type":"read"}\n'));
        return wallet.signMessage(getBytes(params[0]));
      }
      assert(['eth_chainId','eth_blockNumber','eth_getCode','eth_call','eth_getBalance','eth_getLogs'].includes(method),method);
      const {stdout}=await exec('curl',['-sSf','--max-time','12','--retry','2','-H','content-type: application/json',
        '--data',JSON.stringify({jsonrpc:'2.0',id:++seq,method,params:params||[]}),'https://ethereum-sepolia-rpc.publicnode.com']);
      const json=JSON.parse(stdout);
      if (json.error) throw new Error(json.error.message);
      return json.result;
    });
    await page.addInitScript(()=>{window.ethereum={request:args=>window.testRequest(args)};});
    const url=M.origin+'/community-treasury/index.html';
    page.on('requestfailed',r=>console.error('Failed asset',new URL(r.url()).pathname,r.failure()?.errorText));
    page.on('pageerror',e=>console.error(e.message.slice(0,130)));
    await page.goto(url,{waitUntil:'networkidle'});
    if ((await page.locator('body').innerText()).includes('访问提示') && new URL(page.url()).origin===M.origin)
      await page.getByText(/^确定访问$/).click({timeout:20000});
    await page.waitForFunction(()=>typeof state !== 'undefined' && !!window.Ganache && !!window.ethers && !!window.CommunityModel,undefined,{timeout:60000});
    await page.click('#wallet-mode');
    await page.click('#use-class');
    await page.click('#connect-wallet');
    await page.waitForFunction(()=>!state.busy,undefined,{timeout:75000});
    assert.match(await page.innerText('#status-text'),/Connected to Sepolia/);
    assert.match(await page.innerText('#community-note'),/V2/);
    assert.equal(await page.locator('[data-request-action=cancel]').count(),0);
    const data=await page.evaluate(()=>({address:state.address,chainId:Number(state.chainId),
      managers:state.owners.length,requests:state.requests.map(r=>({id:r.id,confirmations:r.confirmations,executed:r.executed}))}));
    assert.equal(data.address.toLowerCase(),M.address);
    assert.equal(data.chainId,11155111); assert.equal(data.managers,3);
    assert.deepEqual(await page.evaluate(()=>state.owners), require("../evidence/sepolia-v2-deployment.json").owners);
    await page.click('[data-task=login]');
    await page.waitForFunction(()=>!state.busy);
    assert.match(await page.innerText('#community-note'),/signed in/);
    await page.click('[data-task=logout]');
    assert.equal(await page.locator('[data-task=join]').count(),0);
    const report={time:new Date().toISOString(),url,adapter:'test EIP-1193, live read-only RPC, disposable guest login',...data,signInAndOut:true,chainWrites:0};
    fs.writeFileSync('evidence/sepolia-v2-read.json',JSON.stringify(report,null,2)+'\n');
    console.log(report);
  } catch(e) {
    console.error(e.message.slice(0,260),await page.locator('#status-text').textContent({timeout:500}).catch(()=>''));process.exitCode=1;
  } finally {await browser.close();}
})();
