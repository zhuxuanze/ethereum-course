import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { ContractFactory, JsonRpcProvider, formatEther, parseEther } from 'ethers';
import solc from 'solc';

export const profiles = {
  aws: { name: 'AWS EC2', chainId: 510001, webPort: 8080, rpcPort: 18545 },
  google: { name: 'Google Compute Engine', chainId: 510002, webPort: 8081, rpcPort: 18546 },
};

const LIMIT = 100;
const STAKE = parseEther('0.001');
const USER_ERRORS = {
  player: 'Choose a test player from 1 to 100.',
  number: 'Choose a whole number from 1 to 10.',
  amount: 'Enter a stake from 0.001 to 0.1 test ETH, with at most 18 decimal places.',
};

export class LabError extends Error {}

function validInteger(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

async function compile() {
  const source = await readFile(new URL('../contracts/NumberDraw.sol', import.meta.url), 'utf8');
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'NumberDraw.sol': { content: source } },
    settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const errors = output.errors?.filter(entry => entry.severity === 'error') ?? [];
  if (errors.length) throw new Error(errors.map(entry => entry.formattedMessage).join('\n'));
  const artifact = output.contracts['NumberDraw.sol'].NumberDraw;
  return { abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}` };
}

function receiptSummary(receipt) {
  return { hash: receipt.hash, block: receipt.blockNumber, status: receipt.status, feeWei: receipt.fee.toString() };
}

async function mined(transaction) {
  const receipt = await transaction.wait(1, 30_000);
  if (receipt?.status !== 1) throw new Error('A transaction did not confirm successfully.');
  return receiptSummary(receipt);
}

async function awaitAnvil(node, url) {
  let startupError;
  node.on('error', error => { startupError = error; });
  for (let attempt = 0; attempt < 60; attempt++) {
    if (startupError) throw startupError;
    if (node.exitCode !== null) throw new Error(`Anvil exited during launch (code ${node.exitCode}).`);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'web3_clientVersion', params: [] }),
        signal: AbortSignal.timeout(1000),
      });
      const client = (await response.json()).result;
      if (typeof client === 'string' && /anvil/i.test(client)) return client;
    } catch {
      // The node may still be starting.
    }
    await delay(100);
  }
  throw new Error('Anvil did not start on the expected private RPC port.');
}

export async function createLab(profile) {
  const artifact = await compile();
  const url = `http://127.0.0.1:${profile.rpcPort}`;
  const node = spawn(process.env.ANVIL_BIN || 'anvil', [
    '--host', '127.0.0.1', '--port', String(profile.rpcPort),
    '--chain-id', String(profile.chainId), '--accounts', String(LIMIT + 1), '--balance', '1',
    '--hardfork', 'shanghai', '--mnemonic-random', '--quiet',
  ], { stdio: 'ignore' });
  let provider;
  async function close() {
    provider?.destroy();
    if (node.pid && node.exitCode === null && node.signalCode === null) {
      const exited = once(node, 'exit');
      node.kill();
      await exited;
    }
  }

  try {
    const client = await awaitAnvil(node, url);
    provider = new JsonRpcProvider(url, undefined, { cacheTimeout: -1, pollingInterval: 100 });
    const [network, accounts, genesis] = await Promise.all([
      provider.getNetwork(), provider.send('eth_accounts', []), provider.getBlock(0),
    ]);
    if (network.chainId !== BigInt(profile.chainId) || accounts.length !== LIMIT + 1 || !genesis?.hash) {
      throw new Error('The active test chain does not match this profile.');
    }
    const operator = await provider.getSigner(accounts[0]);
    const contract = await new ContractFactory(artifact.abi, artifact.bytecode, operator).deploy(STAKE);
    const deployment = await mined(contract.deploymentTransaction());
    const address = await contract.getAddress();
    if (await provider.getCode(address) === '0x') throw new Error('Deployment has no runtime bytecode.');

    let drawSeed;
    let roundId;
    let proof;
    let busy = false;

    async function snapshot() {
      const activeRound = roundId;
      const record = proof;
      const block = await provider.getBlockNumber();
      const [round, balance, carry] = await Promise.all([
        contract.rounds(activeRound, { blockTag: block }),
        provider.getBalance(address, block),
        contract.carryWei({ blockTag: block }),
      ]);
      const winningEntries = round.winner === 0n ? 0 : Number(await contract.numberCounts(activeRound, round.winner, { blockTag: block }));
      return {
        profile: profile.name, chainId: profile.chainId, address, height: block, deployment,
        round: Number(activeRound), entries: Number(round.count), limit: LIMIT, pot: formatEther(round.pool),
        balance: formatEther(balance), carry: formatEther(carry), prize: formatEther(round.prize),
        winner: Number(round.winner), winningEntries,
        winningPlayers: record.winningPlayers, claimedPlayers: record.claims.map(row => row.player),
        usedPlayers: record.bets.map(row => row.player), settlement: record.settlement,
        lastTransaction: record.claims.at(-1) ?? record.settlement ?? record.bets.at(-1) ?? record.open,
        busy,
      };
    }

    async function open() {
      const nextRound = await contract.currentRound() + 1n;
      const nextSeed = `0x${randomBytes(32).toString('hex')}`;
      const commitment = await contract.commitmentFor(nextRound, nextSeed);
      const openReceipt = await mined(await contract.openRound(commitment));
      roundId = nextRound;
      drawSeed = nextSeed;
      proof = { open: openReceipt, commitment, bets: [], settlement: null, winningPlayers: [], claims: [] };
      return openReceipt;
    }

    async function place(player, number, value) {
      const signer = await provider.getSigner(accounts[player]);
      const receipt = await mined(await contract.connect(signer).bet(roundId, number, { value }));
      const entry = { player, address: accounts[player], number, stakeWei: value.toString(), ...receipt };
      proof.bets.push(entry);
      return entry;
    }

    async function fill() {
      const used = new Set(proof.bets.map(entry => entry.player));
      for (let player = 1; player <= LIMIT; player++) {
        if (!used.has(player)) await place(player, (player - 1) % 10 + 1, STAKE);
      }
      return proof.bets.at(-1);
    }

    async function settle() {
      const receipt = await mined(await contract.reveal(roundId, drawSeed));
      const saved = await contract.rounds(roundId);
      proof.settlement = { ...receipt, revealedSeed: drawSeed };
      proof.winningPlayers = proof.bets.filter(entry => entry.number === Number(saved.winner)).map(entry => entry.player);
      return receipt;
    }

    async function claim(player) {
      if (!proof.winningPlayers.includes(player) || proof.claims.some(row => row.player === player)) {
        throw new LabError('Choose a winning player with an unclaimed prize.');
      }
      const signer = await provider.getSigner(accounts[player]);
      const [before, playerBefore] = await Promise.all([
        provider.getBalance(address), provider.getBalance(accounts[player]),
      ]);
      const receipt = await mined(await contract.connect(signer).claim(roundId));
      const [after, playerAfter] = await Promise.all([
        provider.getBalance(address, receipt.block), provider.getBalance(accounts[player], receipt.block),
      ]);
      const entry = {
        player, address: accounts[player], prizeWei: (before - after).toString(),
        recipientChangeWei: (playerAfter - playerBefore).toString(), ...receipt,
      };
      proof.claims.push(entry);
      return entry;
    }

    async function action(body) {
      if (busy) throw new LabError('An operation is in progress. Refresh after it finishes.');
      busy = true;
      try {
        const state = await snapshot();
        if (body?.round !== state.round) throw new LabError('The round changed. Refresh before trying again.');
        switch (body.action) {
          case 'bet': {
            if (state.winner || state.entries === LIMIT) throw new LabError('Betting is closed.');
            if (!validInteger(body.player, 1, LIMIT)) throw new LabError(USER_ERRORS.player);
            if (!validInteger(body.number, 1, 10)) throw new LabError(USER_ERRORS.number);
            if (state.usedPlayers.includes(body.player)) throw new LabError('That player already entered this round.');
            if (typeof body.amount !== 'string' || !/^\d{1,2}(\.\d{1,18})?$/.test(body.amount)) throw new LabError(USER_ERRORS.amount);
            const value = parseEther(body.amount);
            if (value < STAKE || value > parseEther('0.1')) throw new LabError(USER_ERRORS.amount);
            return await place(body.player, body.number, value);
          }
          case 'fill':
            if (state.winner || state.entries === LIMIT) throw new LabError('All entries are already recorded.');
            return await fill();
          case 'settle':
            if (state.winner || state.entries !== LIMIT) throw new LabError('The draw requires 100 entries and can run once per round.');
            return await settle();
          case 'claim':
            if (!validInteger(body.player, 1, LIMIT)) throw new LabError(USER_ERRORS.player);
            return await claim(body.player);
          case 'next':
            if (!state.winner) throw new LabError('Settle the current round first.');
            if (state.winningEntries !== proof.claims.length) throw new LabError('Claim all current prizes before opening the next demo round.');
            return await open();
          default:
            throw new LabError('Unknown action.');
        }
      } finally {
        busy = false;
      }
    }

    await open();
    return {
      close, snapshot, action,
      evidence: async () => {
        const state = await snapshot();
        if (state.busy || state.round !== Number(roundId)) throw new LabError('Wait for the current action to finish before exporting evidence.');
        return {
          observedAt: new Date().toISOString(), targetProfile: profile.name,
          nodeClient: client, genesisHash: genesis.hash, state, receipts: proof,
        };
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
