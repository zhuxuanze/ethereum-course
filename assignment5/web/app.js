const $ = id => document.getElementById(id);
const actions = ['fill', 'settle', 'claim', 'next'];
let state;
let waiting = false;

function status(text, failed = false) {
  $('message').textContent = text;
  $('message').toggleAttribute('data-error', failed);
}

function showOptions(select, numbers, disabledNumbers, placeholder) {
  const selected = Number(select.value);
  if (numbers.every(number => disabledNumbers.includes(number))) {
    select.replaceChildren(new Option(placeholder, ''));
    select.disabled = true;
    return;
  }
  select.disabled = false;
  select.replaceChildren(...numbers.map(number => {
    const used = disabledNumbers.includes(number);
    const option = new Option(`Player ${number}${used ? ' · entered' : ''}`, String(number));
    option.disabled = used;
    return option;
  }));
  if (numbers.includes(selected) && !disabledNumbers.includes(selected)) select.value = String(selected);
}

function render() {
  if (!state) return;
  $('profile').textContent = `Target profile · ${state.profile}   |   Private test chain ${state.chainId}`;
  $('round').textContent = state.round;
  $('entries').textContent = `${state.entries} / ${state.limit}`;
  $('pot').textContent = `${state.pot} ETH`;
  $('winner').textContent = state.winner || 'Pending';
  $('contract').textContent = state.address;
  $('balance').textContent = `${state.balance} test ETH`;
  const receipt = state.lastTransaction;
  $('tx').textContent = `${receipt.hash} · block ${receipt.block}`;
  showOptions($('player'), Array.from({ length: state.limit }, (_, index) => index + 1), state.usedPlayers, 'All players entered');
  const unclaimed = state.winningPlayers.filter(player => !state.claimedPlayers.includes(player));
  showOptions($('winner-account'), unclaimed, [], 'No unclaimed prize');
  $('prize').textContent = state.winner ? `${state.prize} test ETH each · ${state.claimedPlayers.length} of ${state.winningEntries} claimed` : '';
  const locked = waiting || state.busy;
  const full = state.entries === state.limit;
  $('place').disabled = locked || full;
  $('fill').disabled = locked || full;
  $('settle').disabled = locked || !full || Boolean(state.winner);
  $('claim').disabled = locked || unclaimed.length === 0;
  $('next').disabled = locked || !state.winner || unclaimed.length !== 0;
}

async function refresh() {
  const response = await fetch('/api/state');
  if (!response.ok) throw new Error('The test ledger is unavailable.');
  state = await response.json();
  render();
}

async function run(action, options = {}) {
  if (waiting || !state) return;
  waiting = true;
  render();
  status(action === 'fill' ? 'Submitting the remaining entries. Keep this page open.' : 'Waiting for a test-chain receipt…');
  try {
    const response = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lab-Token': state.actionToken },
      body: JSON.stringify({ action, round: state.round, ...options }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    await refresh();
    status(`Confirmed in block ${result.block}. Transaction ${result.hash}`);
  } catch (error) {
    status(error.message, true);
    try { await refresh(); } catch { /* Keep the action error visible. */ }
  } finally {
    waiting = false;
    render();
  }
}

$('bet').addEventListener('submit', event => {
  event.preventDefault();
  run('bet', { player: Number($('player').value), number: Number($('number').value), amount: $('amount').value.trim() });
});
for (const action of actions) {
  $(action).addEventListener('click', () => run(action, action === 'claim' ? { player: Number($('winner-account').value) } : {}));
}
refresh().then(() => status('Ready. Entries and prizes use test ETH on this private ledger.'))
  .catch(error => status(error.message, true));
