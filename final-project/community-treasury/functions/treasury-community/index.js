'use strict';
const {verifyMessage} = require('ethers');
const M = require('./community-model.js');
// Fixed, public owners read from the pinned, immutable Sepolia deployment.
// Never accept a role, contract, membership status or payment status from the client.
const owners = ['0xf022a488d7730a66d9aa986077162425ca910200',
  '0x393576b6763ed1c24d5691afc9cf278382d6afb2', '0x55bb0ab845568fee27e7afa5b2777ce941a10f3b'];

async function handle(input, store, managers = owners) {
  const {account, action, expiry, nonce, signature} = input;
  const read = action?.type === 'read';
  const now = Date.now();
  M.check(/^0x[a-f0-9]{40}$/.test(account) && typeof account === 'string' &&
    typeof nonce === 'string' && /^[a-f0-9]{32}$/.test(nonce) && Number.isSafeInteger(expiry) &&
    expiry > now && expiry <= now + (read ? 950000 : 180000), 'Invalid or expired session.');
  M.check(typeof signature === 'string' &&
    verifyMessage(M.message(account, action, expiry, nonce), signature).toLowerCase() === account, 'Invalid signer.');
  const db = await store.load();
  if (read) return M.view(db, account, managers);
  const next = M.transition(db, account, managers, action, now);
  M.check(await store.save(db.version, next), 'Concurrent update. Refresh and review.');
  return M.view(next, account, managers);
}

function cloudStore() {
  const sdk = require('@cloudbase/node-sdk');
  const table = sdk.init({env:'map-of-us-trial-d9fkeswkaf1e1376'}).database().collection('g1_treasury_v2');
  const _id = 'sepolia-community';
  return {
    async load() {
      const {data} = await table.where({_id}).limit(1).get();
      if (!Array.isArray(data)) throw new Error('Database unavailable');
      if (data.length !== 1) throw new Error('Missing class roster');
      const record = JSON.parse(data[0].payload);
      if (record.version !== data[0].version) throw new Error('Roster version mismatch');
      return record;
    },
    async save(version, value) {
      const doc = {version:value.version, payload:JSON.stringify(value)};
      return (await table.where({_id, version}).update(doc)).updated === 1;
    }
  };
}

async function api(body) {
  let parsed;
  try {
    if (typeof body !== 'string' || body.length > 3200) throw new Error();
    parsed = JSON.parse(body);
  } catch { return [400, {error:'Invalid request.'}]; }
  try {
    return [200, {data:await handle(parsed, cloudStore())}];
  } catch (error) {
    if (/^(Invalid |Only |Unknown |Concurrent |The inbox |A manager |Check |Membership |Enter |Class )/.test(error.message) && error.message.length < 95)
      return [403, {error:error.message}];
    if (error.code === 'INVALID_ARGUMENT') return [403, {error:'Invalid signature.'}];
    console.warn('Community request failed', String(error.code || 'STORE').slice(0,40));
    return [503, {error:'Community service unavailable. Refresh and check the latest state before retrying.'}];
  }
}

exports.handle = handle;
exports.main = async function(event) {
  const headers = {'Content-Type':'application/json', 'Cache-Control':'no-store',
    'Access-Control-Allow-Origin':M.origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'content-type'};
  if (event.httpMethod === 'OPTIONS') return {statusCode:204, headers, body:''};
  const [statusCode, response] = await api(event.isBase64Encoded ?
    Buffer.from(event.body,'base64').toString() : event.body);
  return {isBase64Encoded:false, statusCode, headers, body:JSON.stringify(response)};
};
