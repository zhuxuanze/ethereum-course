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
    await page.fill('#contract-address','0xad162de88c8919187A88cA8eC8D7384f09948297');
    await page.click('#connect-wallet');
    await page.waitForFunction(()=>!state.busy,undefined,{timeout:75000});
    assert.match(await page.innerText('#status-text'),/Connected to Sepolia/);
    assert.match(await page.innerText('#community-note'),/V1/);
    assert.equal(await page.locator('[data-request-action=cancel]').count(),0);
    const data=await page.evaluate(()=>({address:state.address,chainId:Number(state.chainId),
      managers:state.owners.length,requests:state.requests.map(r=>({id:r.id,confirmations:r.confirmations,executed:r.executed}))}));
    assert.equal(data.address.toLowerCase(),'0xad162de88c8919187a88ca8ec8d7384f09948297');
    assert.equal(data.chainId,11155111); assert.equal(data.managers,3);
    assert(data.requests.some(r=>r.id===0));
    assert.equal(await page.locator('[data-task=login]').count(),0);
    console.log('Archived V1 read passed',data);
  } finally {await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
