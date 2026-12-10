import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { AbiCoder, JsonRpcProvider, keccak256, parseEther } from 'ethers';
import { profiles } from './lab.mjs';
import { start } from './serve.mjs';

test('complete on-chain round and browser API on both cloud profiles', { timeout: 150_000 }, async () => {
  const completed = [];
  for (const profile of Object.values(profiles)) {
    const service = await start(profile, 0);
    const node = new JsonRpcProvider(`http://127.0.0.1:${profile.rpcPort}`, undefined, { cacheTimeout: -1 });
    try {
      const page = await fetch(service.url);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /Number Draw/);
      const readState = async () => (await fetch(`${service.url}/api/state`)).json();
      let state = await readState();
      assert.equal(state.chainId, profile.chainId);
      assert.equal(state.entries, 0);

      async function action(body, expected = 200) {
        const response = await fetch(`${service.url}/api/action`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json', Origin: service.url, 'X-Lab-Token': state.actionToken,
          },
          body: JSON.stringify({ round: state.round, ...body }),
        });
        const result = await response.json();
        assert.equal(response.status, expected, JSON.stringify(result));
        return result;
      }

      await action({ action: 'settle' }, 400);
      await action({ action: 'bet', player: 1, number: 11, amount: '0.001' }, 400);
      await action({ action: 'bet', player: 1, number: 1, amount: '0.0009' }, 400);
      const first = await action({ action: 'bet', player: 1, number: 1, amount: '0.001' });
      assert.equal(first.status, 1);
      await action({ action: 'bet', player: 1, number: 1, amount: '0.001' }, 400);
      await action({ action: 'fill' });
      state = await readState();
      assert.equal(state.entries, 100);
      assert.equal(state.balance, '0.1');
      await action({ action: 'bet', player: 1, number: 1, amount: '0.001' }, 400);
      await action({ action: 'settle' });
      state = await readState();
      assert.ok(state.winner >= 1 && state.winner <= 10);
      assert.equal(state.winningPlayers.length, 10);
      assert.equal(state.prize, '0.01');
      const losingPlayer = state.usedPlayers.find(player => !state.winningPlayers.includes(player));
      await action({ action: 'claim', player: losingPlayer }, 400);
      await action({ action: 'next' }, 400);
      for (const player of state.winningPlayers) {
        const payout = await action({ action: 'claim', player });
        assert.equal(BigInt(payout.prizeWei), parseEther('0.01'));
        assert.equal(BigInt(payout.recipientChangeWei) + BigInt(payout.feeWei), parseEther('0.01'));
      }
      await action({ action: 'claim', player: state.winningPlayers[0] }, 400);

      const evidenceResponse = await fetch(`${service.url}/api/evidence`);
      assert.equal(evidenceResponse.status, 200);
      const evidence = await evidenceResponse.json();
      assert.equal(evidence.state.balance, '0.0');
      assert.equal(evidence.receipts.bets.length, 100);
      assert.equal(new Set(evidence.receipts.bets.map(x => x.address)).size, 100);
      const coder = AbiCoder.defaultAbiCoder();
      const seed = evidence.receipts.settlement.revealedSeed;
      const digest = keccak256(coder.encode(['uint256', 'address', 'uint256', 'bytes32'], [
        state.chainId, state.address, state.round, seed,
      ]));
      assert.equal(digest, evidence.receipts.commitment);
      assert.equal(Number(BigInt(keccak256(coder.encode(['bytes32', 'bytes32'], [digest, seed]))) % 10n + 1n), state.winner);
      const transactions = [
        evidence.state.deployment, evidence.receipts.open, ...evidence.receipts.bets,
        evidence.receipts.settlement, ...evidence.receipts.claims,
      ];
      for (const recorded of transactions) {
        const receipt = await node.getTransactionReceipt(recorded.hash);
        assert.equal(receipt.status, 1);
        assert.equal(receipt.blockNumber, recorded.block);
      }
      assert.equal((await node.getBlock(0)).hash, evidence.genesisHash);
      assert.equal(await node.getBalance(state.address), 0n);
      await action({ action: 'next' });
      state = await readState();
      assert.equal(state.round, 2);
      assert.equal(state.entries, 0);
      await action({ action: 'bet', round: 1, player: 1, number: 3, amount: '0.001' }, 400);
      await action({ action: 'bet', player: 1, number: 3, amount: '0.001' });
      assert.equal((await readState()).entries, 1);
      completed.push({ ...evidence, independentlyCheckedReceipts: transactions.length, subsequentRoundAcceptedEntry: true });
      console.log(`${profile.name} profile: 100 entries, winner ${evidence.state.winner}, 10 prizes paid, ${transactions.length} receipts verified.`);
    } finally {
      node.destroy();
      await service.close();
    }
  }
  assert.notEqual(completed[0].genesisHash, completed[1].genesisHash);
  if (process.env.LAB_EVIDENCE_PATH) {
    await writeFile(process.env.LAB_EVIDENCE_PATH, JSON.stringify({
      observedEnvironment: 'Local rehearsal on two independent Anvil chains',
      runs: completed,
    }, null, 2) + '\n', 'utf8');
  }
});
