'use strict';
const community = { db:null, read:null, revision:0, roster:null };
const C = CommunityModel;
const serviceURL = 'https://map-of-us-trial-d9fkeswkaf1e1376-1518430773.ap-shanghai.app.tcloudbase.com/g1-treasury-community/e11b5f80';
const classWallet = () => state.chainId === 11155111n && eq(state.address, C.address) && state.v2;
const viewer = () => state.account.toLowerCase();
const group = () => state.owners.map(a => a.toLowerCase());
const hashLabel = text => ethers.keccak256(ethers.toUtf8Bytes(text));
const inboxKey = () => ['g1-inbox', state.chainId, state.address, viewer()].join(':');
const inClass = () => state.mode === 'sandbox' || classWallet();
const chainStatus = r => r.cancelled ? 'Cancelled' : r.executed ? 'Paid' : r.confirmations >= 2 ?
  (state.balance < r.value ? 'Awaiting funds' : 'Ready to execute') : r.confirmations + '/2 approved';
function communityReset(fresh) {
  community.revision++;
  community.read = community.db = null;
  if (fresh) community.roster = C.initial();
  $('inbox').replaceChildren();
  $('community-forms').replaceChildren();
  $('badge').textContent = 'Offline';
  $('mark-read').hidden = true;
  $('community-note').textContent = 'Connect to check your tasks. Try Supporter → Apply, then switch to Manager A to review.';
}
async function signedAction(action) {
  const account = viewer(), revision = community.revision;
  const expiry = Date.now() + (action.type === 'read' ? 900000 : 120000);
  const nonce = ethers.hexlify(ethers.randomBytes(16)).slice(2);
  const signature = await state.signer.signMessage(C.message(account, action, expiry, nonce));
  C.check(revision === community.revision, 'Wallet changed. Sign in again.');
  return {account, action, expiry, nonce, signature};
}
async function remoteCommunity(input) {
  const result = await fetch(serviceURL, {method:'POST', credentials:'omit', cache:'no-store',
    headers:{'Content-Type':'text/plain'}, body:JSON.stringify(input), signal:AbortSignal.timeout(12000)});
  const json = await result.json();
  if (!result.ok || !json.data) throw new Error(json.error || 'Community service unavailable.');
  return json.data;
}
async function communitySync() {
  const revision = community.revision;
  try {
    if (state.mode === 'sandbox') {
      community.db = C.view(community.roster, viewer(), group());
    } else if (classWallet() && community.read && community.read.expiry > Date.now()) {
      const data = await remoteCommunity(community.read);
      if (revision !== community.revision) return;
      community.db = data;
    } else community.db = community.read = null;
    renderCommunity();
  } catch {
    if (revision !== community.revision) return;
    community.db = null;
    renderCommunity();
    $('community-note').textContent += ' Member records unavailable. Retry Refresh. Chain controls remain independent.';
  }
}
async function communityAction(type, fields = {}) {
  if (state.busy || !state.account || !inClass()) return;
  const revision = community.revision, epoch = state.epoch;
  setBusy(true);
  try {
    const action = type === 'read' ? {type} : {type, version:community.db.version, ...fields};
    if (state.mode === 'sandbox') {
      community.roster = C.transition(community.roster, viewer(), group(), action);
      await communitySync();
    } else {
      const signed = await signedAction(action);
      const result = await remoteCommunity(signed);
      if (revision !== community.revision) return;
      if (type === 'read') community.read = signed;
      community.db = result;
      renderCommunity();
    }
    if (revision === community.revision) announce('Community record verified. No funds moved.', 'success');
  } catch (error) {
    if (revision === community.revision) {
      await communitySync();
      if (revision === community.revision) announce('Community action not confirmed. ' + errorMessage(error), 'error');
    }
  } finally { if (epoch === state.epoch) setBusy(false); }
}
function renderCommunity() {
  const db = community.db, account = viewer(), index = ownerIndex();
  const forms = $('community-forms'), inbox = $('inbox');
  const old = [$('refund-amount')?.value || '', $('refund-note')?.value || ''];
  forms.replaceChildren();
  inbox.replaceChildren();
  const status = db?.members[account]?.status;
  const role = index >= 0 ? names[index] + ' · founding member' : status === 'active' ? 'Community member' :
    status === 'pending' ? 'Application pending' : status === 'declined' ? 'Application declined' : 'Supporter';
  if (index < 0) $('current-role').textContent = status ? role : 'Supporter · view & contribute';
  const scope = state.mode === 'sandbox' ? 'Demo only · resets on reload' :
    classWallet() ? (db ? 'Shared roster · signed in' : 'Sign in to see member records') : 'Chain only · no shared roster configured';
  $('community-note').textContent = [role, scope, state.v2 ? 'V2 · cancellation enabled' :
    'V1 · votes can be revoked, proposals cannot be cancelled'].join('  /  ');
  const button = (parent, label, id, action) => {
    const b = make('button', 'button small outline', label);
    b.type = 'button'; b.dataset.task = id;
    b.addEventListener('click', action);
    parent.append(b);
  };
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(inboxKey()) || '[]'); } catch {}
  const keys = [];
  let unread = 0;
  function item(key, title, subtitle) {
    const fresh = !Array.isArray(seen) || !seen.includes(key);
    if (fresh) unread++;
    keys.push(key);
    const row = make('div', 'task-row' + (fresh ? ' fresh' : ''));
    const copy = make('div', 'task-copy');
    copy.append(make('strong','',title), make('small','',subtitle));
    row.append(copy);
    inbox.append(row);
    return row;
  }
  function locate(row, tx) {
    button(row, 'View #' + tx.id, 'locate', () => {
      document.querySelector('[data-filter="all"]').click();
      document.querySelector('.request-card[data-request-id="' + tx.id + '"]')?.scrollIntoView({block:'center'});
    });
  }
  if (!db && classWallet()) {
    button(forms, 'Sign in with wallet', 'login', () => communityAction('read'));
    forms.append(make('small','','Read session lasts 15 minutes. Each change needs a separate message signature. Never share private keys.'));
  }
  if (db && classWallet()) button(forms, 'Sign out', 'logout', () => {
    communityReset(false); renderCommunity();
  });
  if (db && index < 0) {
    if (status === 'pending') button(forms,'Withdraw membership application','leaveQueue',()=>communityAction('leaveQueue'));
    if (!status || status === 'declined') button(forms,'Apply to join','join', () => communityAction('join'));
    if (status) item('member'+status+db.members[account].applied, 'Membership · ' + status, short(account));
    if (status === 'active') {
      const form = make('form','refund');
      const amount = make('input'), note = make('input'), submit = make('button','button small primary','Request reimbursement');
      amount.id = 'refund-amount'; note.id = 'refund-note';
      for (const [input,text,value] of [[amount,'Amount in ETH',old[0]],[note,'Purpose · no personal data',old[1]]]) {
        input.required = true; input.placeholder = text; input.setAttribute('aria-label', text); input.value = value;
      }
      amount.inputMode = 'decimal'; note.maxLength = 170; note.minLength = 3;
      form.append(amount,note,submit);
      forms.append(form, make('small','','Paid to your connected address. Managers can read the purpose. Only a manager can create the on-chain proposal.'));
      form.onsubmit = async e => {
        e.preventDefault();
        try {
          const version = db.version;
          await communityAction('request',{wei:String(positiveAmount(amount.value)),purpose:note.value.trim()});
          if (community.db?.version > version && $('refund-amount')) $('refund-amount').value = $('refund-note').value = '';
        } catch (error) { announce(error.message, 'error'); }
      };
    }
  }
  if (db && index >= 0) {
    for (const [target, entry] of Object.entries(db.members)) {
      if (entry.status !== 'pending') continue;
      const row = item('join'+target+entry.applied, 'Membership application', target);
      for (const type of ['admit','decline']) button(row, type === 'admit' ? 'Admit' : 'Decline',type, () => communityAction(type,{target}));
    }
  }
  const linked = new Set();
  let restored = false;
  for (const r of [...(db?.requests || [])].reverse()) {
    const matches = state.requests.filter(tx => C.match(r,tx,hashLabel));
    const title = 'Claim ' + r.id + ' · ' + eth(BigInt(r.wei)) + ' ETH · ';
    const detail = r.purpose + ' · ' + r.member;
    if (matches.length) {
      for (const tx of matches) {
        linked.add(tx.id);
        if (!purposeFor(tx.hash).text && storePurpose(tx.hash,C.label(r))) restored = true;
        const row = item('link'+tx.id+chainStatus(tx), title + chainStatus(tx), detail);
        locate(row,tx);
      }
      continue;
    }
    const row = item('claim'+r.id+r.status+r.reviewed, title+r.status,detail);
    const control = (label,type) => button(row,label,type,()=>communityAction(type,{id:r.id}));
    if (r.status === 'open') {
      if (index >= 0) { control('Take review','review'); control('Decline','reject'); }
      else control('Withdraw application','withdraw');
    } else if (r.status === 'reviewing' && account === r.reviewer) {
      control('Release','release');
      if (state.totalCount > state.requests.length) {
        row.append(make('small','','Older records outside this view. Check full history before proposing.'));
      } else button(row,'Propose on chain','propose',async () => {
        if (state.busy || !window.confirm('Create a payment proposal for ' + eth(BigInt(r.wei)) + ' ETH to ' + r.member + '? Review the purpose and check that no earlier submission is pending.')) return;
        const label = C.label(r), hash = hashLabel(label);
        await transact('Member proposal', async session => {
          const count = await session.contract.getTransactionCount();
          if (count !== BigInt(state.totalCount) || state.requests.some(tx=>C.match(r,tx,hashLabel))) throw new Error('Records changed. Refresh before submitting.');
          return session.contract.connect(session.signer).submitTransaction(r.member,BigInt(r.wei),hash,{chainId:session.chainId});
        }, () => { storePurpose(hash,label); });
      });
    }
  }
  if (restored) renderRequests();
  for (const tx of state.requests) {
    if (linked.has(tx.id) || (index < 0 && !eq(tx.to,account))) continue;
    if (index >= 0 && (tx.executed || tx.cancelled) && !eq(tx.proposer,account) && !eq(tx.to,account)) continue;
    const instruction = !tx.executed && !tx.cancelled && index >= 0 && tx.confirmations < 2 ?
      tx.approvals[index] ? ' · waiting for others' : ' · review requested' : '';
    locate(item('tx'+tx.id+chainStatus(tx)+tx.approvals.join(''), 'Payment #' + tx.id + ' · ' + chainStatus(tx) + instruction,
      eth(tx.value) + ' ETH → ' + short(tx.to)), tx);
  }
  if (!keys.length) inbox.append(make('p','muted','No new tasks for this address.'));
  $('badge').textContent = unread + ' unread';
  $('mark-read').hidden = !unread;
  $('mark-read').onclick = () => {
    try { localStorage.setItem(inboxKey(), JSON.stringify(keys)); renderCommunity(); }
    catch { announce('This browser could not save read status.', 'error'); }
  };
  const stats = make('details','member-stats');
  stats.append(make('summary','','Member activity · latest ' + state.requests.length + ' proposals'));
  const accounts = new Set([account,...group(),...Object.keys(db?.members || {})]);
  for (const a of accounts) {
    const sent = state.requests.filter(tx=>eq(tx.proposer,a)).length;
    const paid = state.requests.filter(tx=>eq(tx.to,a) && tx.executed);
    const votes = state.requests.filter(tx=>tx.approvals[group().indexOf(a)] && !tx.cancelled && !tx.executed).length;
    const claims = db?.requests.filter(r=>r.member===a).length || 0;
    const roleLabel = names[group().indexOf(a)] || db?.members[a]?.status || 'Viewer';
    stats.append(make('p','',roleLabel + ' · ' + short(a) + '  /  ' + claims + ' claims · ' + sent + ' proposed · ' +
      votes + ' open votes · ' + paid.length + ' received (' + eth(paid.reduce((n,tx)=>n+tx.value,0n)) + ' ETH)'));
  }
  forms.append(stats);
}
document.addEventListener('DOMContentLoaded', () => {
  $('use-class').onclick = () => { if (!state.busy) $('contract-address').value = ethers.getAddress(C.address); };
  // Catch up on return without submitting transactions or prompting for signatures.
  let last = Date.now();
  const catchUp = async () => {
    if (document.hidden || !classWallet() || state.busy || !state.account || Date.now()-last < 25000) return;
    const epoch = state.epoch;
    last = Date.now();
    setBusy(true);
    try { await refreshData(); }
    catch { if (epoch === state.epoch) announce('Could not refresh the inbox. Check your network before acting.', 'error'); }
    finally { if (epoch === state.epoch) setBusy(false); }
  };
  setInterval(catchUp,30000);
  document.addEventListener('visibilitychange',catchUp);
});
