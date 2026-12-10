import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { AbiCoder, keccak256 } from 'ethers';
import { profiles } from './lab.mjs';

async function environment(target) {
  const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (target === 'google-shell') {
    assert.equal(process.env.CLOUD_SHELL, 'true');
    const machineProduct = (await readFile('/sys/class/dmi/id/product_name', 'utf8')).trim();
    assert.equal(machineProduct, 'Google Compute Engine');
    return { provider: 'Google Cloud', service: 'Cloud Shell temporary VM', machineProduct, architecture: process.arch, sourceCommit };
  }
  const metadata = 'http://169.254.169.254/latest';
  const token = await fetch(`${metadata}/api/token`, {
    method: 'PUT', headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '60' },
    signal: AbortSignal.timeout(4000),
  });
  assert.equal(token.status, 200, 'EC2 instance metadata token');
  const response = await fetch(`${metadata}/dynamic/instance-identity/document`, {
    headers: { 'X-aws-ec2-metadata-token': await token.text() },
    signal: AbortSignal.timeout(4000),
  });
  assert.equal(response.status, 200, 'EC2 instance identity');
  const { instanceType, region } = await response.json();
  assert.ok(instanceType && region, 'EC2 metadata identifies the machine type and region');
  return { provider: 'AWS', service: 'Amazon EC2', region, instanceType, architecture: process.arch, sourceCommit };
}

async function verify(target) {
  const ec2 = target === 'aws-ec2';
  const observedEnvironment = await environment(target);
  const profile = ec2 ? profiles.aws : profiles.google;
  const origin = `http://127.0.0.1:${profile.webPort}`;
  const requests = async path => {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(15_000) });
    assert.equal(response.status, 200);
    return response;
  };
  const readState = async () => (await requests('/api/state')).json();
  const rpc = async (method, params) => {
    const response = await fetch(`http://127.0.0.1:${profile.rpcPort}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(8000),
    });
    const { error, result } = await response.json();
    assert.equal(error, undefined);
    return result;
  };
  assert.match(await (await requests('/')).text(), /Number Draw/);
  const initial = await readState();
  assert.equal(initial.chainId, profile.chainId);
  assert.equal(initial.entries, 0, 'Start with a fresh round for the balanced fixture.');

  async function action(name, args = {}) {
    const response = await fetch(`${origin}/api/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lab-Token': initial.actionToken, Origin: origin },
      body: JSON.stringify({ action: name, round: initial.round, ...args }),
      signal: AbortSignal.timeout(180_000),
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    return result;
  }

  await action('bet', { player: 1, number: 1, amount: '0.001' });
  await action('fill');
  const full = await readState();
  assert.equal(full.entries, 100);
  assert.equal(full.balance, '0.1');
  await action('settle');
  const settled = await readState();
  assert.equal(settled.winningPlayers.length, 10);
  assert.equal(settled.prize, '0.01');
  for (const player of settled.winningPlayers) {
    const claim = await action('claim', { player });
    assert.equal(BigInt(claim.prizeWei), 10n ** 16n);
    assert.equal(BigInt(claim.recipientChangeWei) + BigInt(claim.feeWei), 10n ** 16n);
  }

  const evidence = await (await requests('/api/evidence')).json();
  const { state, receipts } = evidence;
  const seed = receipts.settlement.revealedSeed;
  const abi = AbiCoder.defaultAbiCoder();
  const digest = keccak256(abi.encode(
    ['uint256', 'address', 'uint256', 'bytes32'], [state.chainId, state.address, state.round, seed],
  ));
  assert.equal(digest, receipts.commitment);
  assert.equal(state.winner, Number(BigInt(keccak256(abi.encode(['bytes32', 'bytes32'], [digest, seed]))) % 10n + 1n));
  assert.equal(await rpc('eth_chainId', []), `0x${profile.chainId.toString(16)}`);
  assert.equal((await rpc('eth_getBlockByNumber', ['0x0', false])).hash, evidence.genesisHash);
  assert.notEqual(await rpc('eth_getCode', [state.address, 'latest']), '0x');
  assert.equal((await rpc('eth_getTransactionReceipt', [state.deployment.hash])).contractAddress.toLowerCase(), state.address.toLowerCase());
  assert.equal(await rpc('eth_getBalance', [state.address, 'latest']), '0x0');
  assert.equal(state.balance, '0.0');
  assert.equal(new Set(receipts.bets.map(bet => bet.address.toLowerCase())).size, 100);
  const transactions = [state.deployment, receipts.open, ...receipts.bets, receipts.settlement, ...receipts.claims];
  assert.equal(transactions.length, 113);
  for (const recorded of transactions) {
    const found = await rpc('eth_getTransactionReceipt', [recorded.hash]);
    assert.equal(found.status, '0x1');
    assert.equal(Number(found.blockNumber), recorded.block);
  }
  return { observedEnvironment, independentlyCheckedReceipts: transactions.length, ...evidence };
}

const [target, path] = process.argv.slice(2);
if (!['aws-ec2', 'google-shell'].includes(target) || !path) {
  console.error('Usage: node scripts/verify-live.mjs aws-ec2|google-shell OUTPUT.json');
  process.exitCode = 1;
} else {
  const result = await verify(target);
  await writeFile(path, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({
    provider: result.observedEnvironment.provider, service: result.observedEnvironment.service,
    time: result.observedAt, chainId: result.state.chainId, address: result.state.address,
    deployment: result.state.deployment.hash, settlement: result.receipts.settlement.hash,
    bets: result.receipts.bets.length, winningNumber: result.state.winner,
    claims: result.receipts.claims.length, verifiedReceipts: result.independentlyCheckedReceipts,
  }));
}
