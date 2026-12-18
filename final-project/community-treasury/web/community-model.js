// Same state transitions in the isolated classroom demo and in the CloudBase function.
(function (root) {
  'use strict';
  const address = '0xe11b5f80cd77c4c03e980bcca6fe4e5b26546f77';
  const origin = 'https://map-of-us-trial-d9fkeswkaf1e1376-1518430773.tcloudbaseapp.com';
  const legacy = '0x6a5c0394b9160a7918a1427b7e1a2daeb79bf9b8dd95c62ce9f73f81b990b3d2';
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  function initial() { return {version: 0, members: {}, requests: []}; }
  function message(account, action, expiry, nonce) {
    return [origin + '/community-treasury/', 'Off-chain community action. No transfer or token approval.',
      'Sepolia 11155111 / ' + address, 'Account: ' + account,
      'Action: ' + JSON.stringify(action), 'Expires (ms): ' + expiry, 'Nonce: ' + nonce].join('\n');
  }
  function view(db, account, owners) {
    if (owners.includes(account)) return db;
    return {version: db.version, members: db.members[account] ? {[account]: db.members[account]} : {},
      requests: db.requests.filter(r => r.member === account)};
  }
  function transition(db, account, owners, action, now = Date.now()) {
    check(action.version === db.version, 'The inbox changed. Refresh and review before signing again.');
    const next = structuredClone(db);
    const manager = owners.includes(account);
    const member = next.members[account];
    const row = next.requests.find(r => r.id === action.id);
    const target = next.members[action.target];
    switch (action.type) {
      case 'join':
        check(!manager && (!member || member.status === 'declined'), 'Membership is already active or pending.');
        check(member || Object.keys(db.members).length < 150, 'Class roster full.');
        next.members[account] = {status:'pending', applied:now};
        break;
      case 'leaveQueue':
        check(member?.status === 'pending', 'Only a pending application can be withdrawn.');
        delete next.members[account];
        break;
      case 'admit':
      case 'decline':
        check(manager && target?.status === 'pending', 'A manager must review an open application.');
        Object.assign(target, {status: action.type === 'admit' ? 'active' : 'declined', reviewer:account, reviewed:now});
        break;
      case 'request': {
        check(member?.status === 'active', 'Only admitted members can request reimbursement.');
        check(typeof action.purpose === 'string' && action.purpose.trim().length >= 3 && action.purpose.length <= 170 &&
          !/[\x00-\x1f\x7f]/.test(action.purpose), 'Enter 3–170 characters of plain text.');
        check(typeof action.wei === 'string' && /^[1-9]\d{0,35}$/.test(action.wei), 'Invalid amount.');
        check(next.requests.length < 300, 'Class request limit reached.');
        const id = next.version + 1;
        next.requests.push({id, member:account, wei:action.wei, purpose:action.purpose.trim(), created:now, status:'open'});
        break;
      }
      case 'withdraw':
        check(row && row.member === account && row.status === 'open', 'Only an open application can be withdrawn.');
        row.status = 'withdrawn';
        break;
      case 'review':
      case 'reject':
        check(manager && row?.status === 'open' && next.members[row.member]?.status === 'active', 'Check reviewer and membership.');
        Object.assign(row, {status: action.type === 'review' ? 'reviewing' : 'declined', reviewer:account, reviewed:now});
        break;
      case 'release':
        check(row?.status === 'reviewing' && row.reviewer === account, 'Only the assigned reviewer may release this request.');
        row.status = 'open';
        delete row.reviewer;
        break;
      default: throw new Error('Unknown community action.');
    }
    next.version++;
    return next;
  }
  const label = row => '[Community #' + row.id + ' · ' + row.member + '] ' + row.purpose;
  function match(row, tx, hash) {
    return tx.to.toLowerCase() === row.member && String(tx.value) === row.wei && tx.hash === hash(label(row));
  }
  const api = {address, legacy, origin, check, initial, message, transition, view, label, match};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CommunityModel = api;
})(globalThis);
