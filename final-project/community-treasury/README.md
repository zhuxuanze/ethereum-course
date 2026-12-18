# Community Treasury

A course project for **Introduction to Ethereum and Cloud Blockchain Solutions Engineering**: one ETH treasury, three fixed managers, and two distinct approvals before a payment can be executed.

The application runs the compiled Solidity contract on a real, temporary EVM inside the browser sandbox. Sandbox ETH has no monetary value. Wallet mode instead connects an existing deployment and verifies that its runtime bytecode exactly matches this project's compiled contract before enabling actions.

## Sepolia V2 · December 18

The current class address is [0xE11b5F80CD77C4C03e980bCCA6fE4E5b26546F77](https://sepolia.etherscan.io/address/0xE11b5F80CD77C4C03e980bCCA6fE4E5b26546F77). See [creation and owner verification](evidence/sepolia-v2-deployment.json). Select **Use class Sepolia V2 address**. This classroom configuration uses three accounts controlled by one operator. It demonstrates the address threshold without independent human oversight. V1 payments and roster data remain separate. The V2 deployment started with zero proposals and zero balance.

**Request #0 paid.** All six Sepolia receipts succeeded, including the initial gas top-up. Account 2 deposited 0.0001 test ETH and submitted the proposal. Accounts 2 and 1 approved it. Account 2 then executed the payment in block 12360083. The treasury balance fell from 0.0001 to 0 test ETH and Account 3 gained 0.0001 test ETH. Account 2 paid the execution fee separately. [Verified receipts, events and balances](evidence/sepolia-v2-payment.json) · [Execution on Sepolia](https://sepolia.etherscan.io/tx/0x41ac2f67c5fc42a6a7a9366c9c96403b47831d9662383a2f7c6e9d56d1dfda02)

## December classroom update

The browser sandbox deploys **V2** on each launch. The existing Sepolia treasury at `0xad162de88c8919187A88cA8eC8D7384f09948297` remains **V1**. The dashboard checks the exact runtime of either version. V1 supports vote revocation only. V2 also lets the proposing manager permanently cancel an unpaid proposal. A new on-chain deployment requires three independently controlled signing addresses. Do not use an exchange deposit address as a signer.

### Member demo

1. Launch the sandbox and switch to **Supporter**. In **Community inbox** select **Apply to join**. Switch to **Manager A** and admit the applicant.
2. As **Supporter**, request reimbursement for documentation. The destination is the member's own address. A member cannot vote or create a payment on the contract.
3. As **Manager A**, take the review and select **Propose on chain**. Another reviewer can take over after release. A pending off-chain application can be withdrawn by its applicant. A reviewer can decline an open claim.
4. Confirm as A and B. Check that the balance is unchanged until a manager selects **Execute payment**. Return as the member to inspect the paid claim. To demonstrate cancellation, propose a second expense and cancel it as its proposer. Inspect the **Cancelled** filter and activity.
5. The inbox is pull-based. Open it on return or select **Refresh**. The class wallet view also refreshes while visible every 30 seconds. Read flags are local to this device and wallet. No external messages are sent.

### Data boundaries

- **Sandbox** uses a temporary roster for the current page. Reset starts a fresh chain and roster.
- **Class Sepolia** uses a CloudBase function and the separate `g1_treasury_v2` collection. The three fixed contract owners are founding members. A manager admits an applicant, which grants reimbursement access only. Connecting a wallet alone grants no membership. The service pins the manager list from the specific immutable deployment. Other contract addresses show chain data only.
- The service verifies a wallet signature over the class domain, chain, treasury, account, action, expiry and random nonce. A read signature works for up to 15 minutes. Each write includes a version and is committed by conditional update. Sign-out clears the in-memory session. Never enter confidential information. Use test ETH from a faucet or a teammate, including gas for transactions. The website does not exchange fiat.
- The off-chain store holds application and review records. The browser reconciles them with the latest 50 proposals on refresh using the exact recipient, wei and hash of a unique claim label. The chain supplies the live approvals, cancellation and payment result. The database has no independently writable paid flag. Counts are computed from the displayed window. History and the inbox do not require background email or a continuously running chain indexer. Check earlier and unconfirmed transactions before resubmitting. A direct manager proposal is independent of the member workflow.
- Service source is in `functions/treasury-community`. Keep its model identical to `web/community-model.js`. Run `npm test` to verify parity. Deployment uses an event function, Node 20, and HTTP path `/g1-treasury-community/e11b5f80`. Grant database access only to the function. Initialize a **new** collection once with an entry whose `_id` is `sepolia-e11b5f80`, `version` is 0 and `payload` is the JSON string of `{"version":0,"members":{},"requests":[]}`. Never reset an active roster. Configure the origin, API URL, verified addresses and chain together when migrating.
- `node scripts/community-qa.cjs` runs the browser member flow. `node scripts/v2-read-qa.cjs` checks the published V2 view with a disposable guest and read-only Sepolia calls. `TEST_CLASS_INBOX=yes node scripts/community-service-qa.cjs` creates and withdraws one temporary pending application on the class service. No public chain writes are involved.

## Published coursework snapshot

- This repository publishes the application source, tests, and execution records. Course reports, presentation files, and speaker notes are maintained separately.
- [Source branch](https://github.com/zhuxuanze/ethereum-course/tree/final-community-treasury/final-project/community-treasury)
- [Public classroom demo](https://map-of-us-trial-d9fkeswkaf1e1376-1518430773.tcloudbaseapp.com/community-treasury/index.html). After the CloudBase access notice, open **Browser sandbox** and select **Launch sandbox**.
- The public frontend runs the contract in a temporary browser EVM (chain ID 1337). The November 25 release uploaded 16 files. Eleven browser checks on the public website covered the 0.25 demo ETH payment, its four per-request events, both wallet selectors, the Sepolia deployment page and mobile layout. The browser verified all 16 public file hashes against the build. See [the hosting and browser receipt](evidence/cloudbase-release-2026-11-25.json).
- On November 25 the team deployed the treasury on Ethereum Sepolia (chain ID 11155111) at `0xad162de88c8919187A88cA8eC8D7384f09948297`. The successful creation receipt is in block 12209921. Independent checks matched the creation data and deployed bytecode to the project build and verified all three expected managers and the two-approval threshold. The dashboard connected through MetaMask on localhost and read 0 ETH, zero open requests and zero payments. [Verified deployment record](evidence/sepolia-deployment-2026-11-25.json) · [Sepolia creation transaction](https://sepolia.etherscan.io/tx/0x599086f638e33b371dc05b74472118cbd5a818db8d98ee803d12834150ea442b)
- On Sepolia, a 0.0001 test ETH deposit funded request #0. Its submission and first distinct owner approval were confirmed in blocks 12209958 and 12209975. The request had one of two required approvals and remained unexecuted at block 12209975. The public record links each step to a transaction hash. [Payment progress](evidence/sepolia-payment-progress-2026-11-25.json)
- The software archive includes a built `dist/` directory. The source branch includes the application, tests, build scripts, lockfile and run records.

## Proposal summary

Open-source communities can pool ETH to reimburse contributors or pay for documented work. A supporter funds the treasury. A manager proposes a recipient, an amount and a purpose. Two different managers must approve before one of the three managers executes a payment. The website shows the approval count, spending history and transaction receipt. The browser sandbox provides an end-to-end classroom demonstration. The contract stores a hash of each purpose, and the browser keeps the corresponding text.

## Run the complete demonstration

Use Node.js 20 or later (recorded development run: Node.js 24.21.0).

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

Open `http://127.0.0.1:8874`. Click **Launch sandbox**. The app creates a fresh Ganache EVM, deploys the contract with three manager accounts, and deposits 10 simulated ETH. Runtime libraries are copied into `dist/`, so no CDN or wallet installation is needed for this mode after the build.

1. Launch the browser sandbox. The starting balance is 10 demo ETH. Under **Act as**, select **Supporter** and deposit 1 demo ETH.
2. Select Manager A and submit a 0.25 demo ETH request using the prefilled recipient. A new request starts with zero approvals. Manager A then selects **Approve**.
3. At one approval the execution control stays disabled. Switch to Manager B and approve the same request.
4. Select Manager C and execute once. The balance falls from 11 to 10.75 demo ETH. Open **Payment history** on the request to see its submission, each approval or revocation, and the execution receipt.
5. To repeat the exercise, use **Reset sandbox**. A page reload also starts a new browser session.

Switching to wallet mode asks for confirmation before ending a running sandbox. Cancel keeps the balance, requests and drafts. Confirm clears the session, including the recipient, amount, purpose and deposit fields. A wallet account, network or treasury change also clears those drafts. Reloading or resetting replaces the sandbox blockchain. Its addresses and transaction hashes are local demonstration identifiers, not Etherscan records.

## What the prototype implements

- Three distinct, nonzero owner addresses fixed at deployment; approval threshold fixed at two.
- ETH deposits from any address and immutable payment requests containing recipient, amount and purpose hash.
- Explicit owner approvals, revocation before execution, and an explicit execution transaction.
- Owner authorization, sufficient-balance checks, checks-effects-interactions, a reentrancy guard and rollback when a recipient rejects payment.
- Exact ETH display, confirmed receipts, approval history and role-aware browser controls.
- Off-chain purpose text in browser local storage, checked against its on-chain Keccak-256 commitment. Other managers can paste the exact purpose text to verify it.
- A wallet connection path for an existing matching contract on the wallet's selected network. The application never requests a private key or seed phrase.

## Architecture

```text
Browser interface and purpose storage
        +-- Signed class member actions -> CloudBase function -> private roster and claims
        | ethers.js / EIP-1193
        +-- Browser sandbox: Ganache EVM, simulated accounts and ETH
        +-- Connected wallet: selected Ethereum-compatible RPC network
                                  |
                         CommunityTreasury.sol
                    fixed owners + approvals + ETH
```

The contract stores a Keccak-256 digest of the purpose. Direct proposal text stays in the submitting browser. For a member reimbursement, the signed-in member and managers can reconstruct the label from the shared claim. The UI verifies the digest before showing a match. A digest alone guarantees neither availability nor confidentiality.

Each payment card reads its own contract event logs by indexed request number. The history opens with the newest events and shows the manager address, confirmed block, transaction hash and, when available, the UTC block time. On Ethereum mainnet and Sepolia the hash links to the network's explorer. The local sandbox displays the hash directly. Use **Show earlier events** or **Load earlier blocks** to read back to the submission. The interface reads at most 1,000 blocks per query and reduces this range if the provider reports a limit. **Refresh records** reloads an open history against the latest block.

### Configure wallet networks

The **Browser wallet** selector lists installed wallets that announce their provider (EIP-6963), with a fallback for a single injected browser wallet. Select the desired wallet before connecting. Changing the wallet extension clears the previous treasury connection and payment drafts. Enter the treasury address again to connect with the new wallet. All account checks, confirmations and signing requests use the selected provider.

The CloudBase site hosts the classroom sandbox. During the live wallet check, MetaMask flagged the hosted domain and the connection was canceled. If your wallet displays a risk warning for that domain, cancel the request. To connect a wallet for Sepolia signing, build the verified source locally and run `npm start`, or launch the verified classroom bundle. Open the loopback URL printed by the launcher, select your wallet, and review the network, treasury address and transaction details in the wallet before signing.

The browser reads `web/networks.json` (served as `networks.json`) on each wallet connection. Each entry maps a positive decimal chain ID string to a display name. The default IDs are 1, 11155111, 1337 and 31337. To support a course-approved cloud EVM, confirm its chain ID with the operator and the instructor, add the ID and name, then rebuild and deploy the frontend. The interface uses ETH amounts with 18 decimals; list only networks that use that denomination. Users select the matching network in their wallet and enter the contract address deployed on that chain. The app checks the runtime bytecode, owners and threshold on the selected network. Configuring an ID does not deploy the contract. For configured chains without a built-in explorer link the receipt displays its transaction hash.

## Tests and evidence

The December run covers 32 contract cases, five signed community workflow tests, seven end-to-end browser scenarios, and nine shared-service checks. See [browser workflow](evidence/community-local.json), [service checks](evidence/community-service.json), and [CloudBase file verification](evidence/cloudbase-release-2026-12-16.json).

`npm test` recompiles the Solidity sources before running the suite. The tests check the compiled artifacts against their source hashes and deploy them on isolated Ganache providers. `evidence/contract-test-results.json` records the execution environment, source hash and 29 scenario results. `evidence/contract-gas.json` records receipt gas for one local canonical lifecycle. Scenarios include unauthorized actions, duplicate/missing approvals, revocation, insufficient balance and retry, exactly-once payment, a reverting receiver, competing requests and reentrant owner-recipients.

`evidence/browser-test-results.json` records the sandbox browser integration checks, with screenshots in `evidence/browser/`. Separately, `evidence/wallet-browser-test-results.json` records the local injected-provider integration results. Those cases use an isolated Ganache EVM behind a controlled EIP-1193 wallet wrapper: they exercise contract identity, allowed networks, wallet-mode deposits, account/network changes, metadata integrity and transaction tracking. They do not establish acceptance by a real wallet extension or deployment on a public network.

To reproduce both browser checks, install the optional Playwright dependency and start the built app. Normal app use and the contract suite do not require Playwright.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run build
npm start
```

Keep the server running, then execute these commands from the project directory in a second terminal:

```sh
node scripts/browser-qa.cjs
node scripts/wallet-browser-qa.cjs
```

Both scripts use `http://127.0.0.1:8874` by default; set `QA_URL` if the local server uses another address. `PLAYWRIGHT_MODULE` can point to a separately installed Playwright package. Without that override, the scripts load the project's ordinary `playwright` package. `BROWSER_EXECUTABLE` selects an existing Chromium-compatible browser. Otherwise, the scripts use Microsoft Edge when installed in its standard macOS location, or Playwright's installed Chromium. The Chromium installation command can be omitted when using an existing compatible browser. The recorded run used Playwright 1.62.1 and headless Microsoft Edge in an isolated profile.

The browser sandbox passed 14 checks, including per-request approval history. Eighteen injected-wallet checks covered wallet selection, account changes and transaction tracking. The Sepolia deployment page and payment verifier passed 16 local scenarios, including transactions routed through a wallet that forwards a call to the treasury. [Deployment rehearsal](evidence/sepolia-deployment-rehearsal.json)

Local test pass counts are functional evidence, not an independent security audit, a claim of novel multisignature research, or proof of mainnet deployment. Gas observations depend on compiler, optimizer and EVM fork and are not USD cost estimates.

## RPC deployment

See [deploy/README.md](deploy/README.md). `npm run demo:chain` starts a separate loopback development node. `npm run deploy` prints a plan without sending a transaction; `npm run deploy -- --broadcast` executes a reviewed deployment. A mined receipt and exact bytecode/owner/threshold verification are retained in `deployments/`.

For an external deployment plan, supply the RPC URL, expected chain ID, three owner addresses and the public funding address. Use `--unsigned-file` to prepare a transaction for wallet review. A broadcast requires an authorized signer. The separate verifier requires expected owners on external networks. The wallet panel connects to an existing treasury. Its separate **Deploy on Sepolia** link opens a wallet-reviewed creation flow for three fixed manager addresses. The deployment page checks the creation transaction, runtime bytecode, owners and approval threshold before exporting its JSON record.

## Scope and limitations

This project applies the established multisignature pattern to a small community's spending workflow. Managers judge whether an expense is appropriate. The contract enforces approvals and payment conditions; it cannot validate work quality. Two colluding managers can approve an inappropriate payment. Loss of two owner keys prevents further spending; owner rotation, recovery, upgrades, token governance, ERC-20 assets and automatic subscriptions are outside this fixed-owner prototype. Approved requests do not reserve funds; execution uses the balance available at that moment.

Cloud **web hosting** and browser-local EVM execution are different from an Ethereum-mainnet contract or an additional cloud **blockchain** deployment. The final network targets await confirmation with the instructor. The supplied course documents differ on one versus two additional cloud blockchain platforms. No deployment or submission is complete without its recorded receipt.

## Project map

| Location | Content |
|---|---|
| `contracts/` | Treasury contract and local receiver test fixtures |
| `test/` | Executable contract checks |
| `web/` | Editable HTML, CSS and browser logic |
| `scripts/` | Compile, build, preview, deployment and verification |
| `artifacts/` | Reproducible ABI and bytecode |
| `evidence/` | Recorded tests, gas, browser checks and build hashes |
| `deployments/` | Actual local or external deployment receipts, labeled by network |

## Interface references

The payment view draws on two open-source projects. [Safe Wallet’s signer timeline](https://github.com/safe-global/safe-wallet-monorepo/blob/c802d58f6b89b926ea3695f5a5d207f2fae9afba/apps/web/src/components/transactions/TxSigners/index.tsx#L246-L315) shows approvals and execution as distinct events. [Open Collective’s transaction table](https://github.com/opencollective/opencollective-frontend/blob/687fe2ba99d766ac68ec40b977c1e26177fb039f/components/dashboard/sections/transactions/TransactionsTable.tsx#L206-L282) gives each transaction an amount and a detailed record. These patterns informed the approval statuses and request details in this interface.

## Primary technical references

1. [Ethereum smart contracts and multisignature accounts](https://ethereum.org/developers/docs/smart-contracts/)
2. [Solidity security considerations](https://docs.soliditylang.org/en/v0.8.30/security-considerations.html)
3. [Solidity ABI specification](https://docs.soliditylang.org/en/v0.8.30/abi-spec.html)
4. [EIP-1193 Ethereum provider JavaScript API](https://eips.ethereum.org/EIPS/eip-1193)
5. [ethers.js documentation](https://docs.ethers.org/v6/)
6. [Ganache source and documentation](https://github.com/trufflesuite/ganache)
7. [Safe smart account documentation](https://docs.safe.global/)

The proposal, course instructions and final report describe the coursework context. The team records its contributions and signs its course materials separately.
