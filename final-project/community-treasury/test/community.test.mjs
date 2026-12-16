import test from 'node:test';
import assert from 'node:assert/strict';
import { Wallet, id, randomBytes, hexlify } from 'ethers';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {handle} = require('../functions/treasury-community/index.js');
const M = require('../functions/treasury-community/community-model.js');

function fixture() {
  const [a,b,c,guest,outsider] = Array.from({length:5},()=>Wallet.createRandom());
  const owners = [a,b,c].map(w=>w.address.toLowerCase());
  let db = M.initial();
  const store = {
    async load() {return db;},
    async save(version,next) {if (db.version !== version) return false; db=next;return true;}
  };
  async function signed(w,type,attrs={},duration=30000) {
    const account = w.address.toLowerCase(), action = {type,version:db.version,...attrs};
    const expiry = Date.now()+duration, nonce=hexlify(randomBytes(16)).slice(2);
    return {account,action,expiry,nonce,signature:await w.signMessage(M.message(account,action,expiry,nonce))};
  }
  const call = input=>handle(input,store,owners);
  const act = async (...args)=>call(await signed(...args));
  return {a,b,c,guest,outsider,call,signed,act,target:guest.address.toLowerCase()};
}
test('same membership rules delivered to browser and cloud',()=>{
  assert.deepEqual(fs.readFileSync('web/community-model.js'),fs.readFileSync('functions/treasury-community/community-model.js'));
});
test('reject expired, altered, forged and replayed actions',async()=>{
  const {guest,a,signed,call}=fixture();
  const request = await signed(guest,'join');
  await assert.rejects(call({...request,account:a.address.toLowerCase()}),/Invalid signer/);
  await assert.rejects(call({...request,action:{type:'read'}}),/Invalid signer/);
  await assert.rejects(call(await signed(guest,'join',{},-1000)),/expired/);
  await call(request);
  await assert.rejects(call(request),/inbox changed/);
});
test('members may only access their own records, managers arbitrate concurrent reviews', async()=>{
  const {a,b,guest,outsider,target,act,signed,call}=fixture();
  const claim={wei:'120000000000',purpose:'Documentation'};
  await assert.rejects(act(guest,'request',claim),/admitted/);
  await act(guest,'join');
  await assert.rejects(act(guest,'admit',{target}),/manager/);
  await act(a,'admit',{target});
  await assert.rejects(act(guest,'request',{...claim,wei:'-1'}),/amount/);
  const row=(await act(guest,'request',claim)).requests[0];
  const other = await act(outsider,'read');
  assert.deepEqual(other.members,{}); assert.deepEqual(other.requests,[]);
  const ref = {id:row.id};
  await assert.rejects(act(outsider,'withdraw',ref),/withdrawn/);
  const results=await Promise.allSettled((await Promise.all([a,b].map(w=>signed(w,'review',ref)))).map(call));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(act(guest,'release',ref),/assigned/);
  await act(a,'release',ref); await act(b,'reject',ref);
  assert.equal((await act(guest,'read')).requests[0].status,'declined');
});
test('a member record only links if address, amount and description digest all match',()=>{
  const row={id:4,member:'0x'+'a'.repeat(40),wei:'5',purpose:'Docs'};
  const tx={to:row.member,value:5n,hash:id(M.label(row))};
  assert(M.match(row,tx,id));
  for(const spoof of [{to:'0x'+'b'.repeat(40)},{value:6n},{hash:id('Docs')}]) assert(!M.match(row,{...tx,...spoof},id));
});
test('withdraw join request, revoke review eligibility and allow a fresh application',async()=>{
  const {guest,a,target,act}=fixture();
  await act(guest,'join');
  assert.deepEqual((await act(guest,'leaveQueue')).members,{});
  await assert.rejects(act(a,'admit',{target}),/manager/);
  await act(guest,'join'); await act(a,'admit',{target});
  await assert.rejects(act(guest,'leaveQueue'),/pending/);
});
