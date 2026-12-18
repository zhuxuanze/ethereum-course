// Explicit opt-in. Signs only off-chain messages with disposable accounts.
// Creates one pending membership, verifies isolation and withdraws its own test row.
const { Wallet,hexlify,randomBytes }=require('ethers');
const M=require('../functions/treasury-community/community-model.js');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const url='https://map-of-us-trial-d9fkeswkaf1e1376-1518430773.ap-shanghai.app.tcloudbase.com/g1-treasury-community/e11b5f80';
async function main() {
  assert.equal(process.env.TEST_CLASS_INBOX,'yes','Set TEST_CLASS_INBOX=yes to exercise the shared service');
  const wallet=Wallet.createRandom(), guest=Wallet.createRandom(), account=wallet.address.toLowerCase();
  const results=[];
  async function sign(w,type,version) {
    const address=w.address.toLowerCase(),action={type,version},nonce=hexlify(randomBytes(16)).slice(2),expiry=Date.now()+90000;
    return {account:address,action,nonce,expiry,signature:await w.signMessage(M.message(address,action,expiry,nonce))};
  }
  function call(input,expected,check) {
    const response=execFileSync('curl',['-sS','--max-time','15','-w','\n%{http_code}','-H','Content-Type: text/plain','-H','Origin: '+M.origin,'--data-binary','@-',url],{input:JSON.stringify(input),encoding:'utf8'});
    const code=Number(response.trim().slice(-3));
    const body=JSON.parse(response.slice(0,response.lastIndexOf('\n')));
    assert.equal(code,expected,check+' '+code+' '+String(body.error||'').slice(0,100));
    results.push({check,code});return body.data;
  }
  call({},403,'unsigned read refused');
  const read=await sign(wallet,'read');
  const before=call(read,200,'signed read');
  const join=await sign(wallet,'join',before.version);
  try {
    const joined=call(join,200,'temporary member application');
    assert.equal(joined.members[account].status,'pending');
    call(join,403,'replay refused');
    const separate=call(await sign(guest,'read'),200,'independent guest');
    assert.equal(Object.keys(separate.members).length,0);
    const denied=await sign(guest,'admit',joined.version);
    denied.action.target=account;
    denied.signature=await guest.signMessage(M.message(denied.account,denied.action,denied.expiry,denied.nonce));
    call(denied,403,'guest cannot approve');
  } finally {
    const current=call(read,200,'read back after new request');
    if (current.members[account]?.status==='pending') {
      call(await sign(wallet,'leaveQueue',current.version),200,'withdraw own pending application');
      assert.equal(call(read,200,'verify cleanup').members[account],undefined);
    }
  }
  fs.writeFileSync('evidence/community-service.json',JSON.stringify({time:new Date().toISOString(),url,results,networkTransactions:0},null,2)+'\n');
  console.log('PASS',results.length,'service checks');
}
main().catch(e=>{console.error(e.message.slice(0,160));process.exitCode=1});
