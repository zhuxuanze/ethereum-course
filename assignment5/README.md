# Assignment Lab 5 Number Draw DApp

This is the cloud VM port of the number-matching application used in the earlier course labs. Anvil executes the Solidity bytecode on an isolated development chain. The web app, signer and node run together on the host selected for each deployment. The two profiles use independent chains and test accounts.

| Profile | VM service | Chain ID | Web port | Private RPC port |
| --- | --- | ---: | ---: | ---: |
| `aws` | Amazon EC2 | 510001 | 8080 | 18545 |
| `google` | Google Compute Engine | 510002 | 8081 | 18546 |

The two cloud runs each recorded 100 bets, ten prize claims, and 113 independently checked receipts. The [AWS EC2 record](evidence/aws-ec2-evidence.json) is from a Sydney t3.micro instance. The [Google Cloud Shell record](evidence/google-cloud-shell-evidence.json) is from a temporary Google-hosted Compute Engine VM with a working authenticated browser preview. The [local rehearsal](evidence/local-rehearsal.json) remains available for reproduction.

## Run on a local machine

Use Node.js 22 or later on macOS or Linux. Install the locked dependencies and start either profile.

```sh
npm ci --ignore-scripts
npm start -- aws
```

Open [the AWS-profile page](http://127.0.0.1:8080). For the Google profile, run `npm start -- google` and open [port 8081](http://127.0.0.1:8081). Each launch creates a fresh chain, deploys the contract, opens a round and provides 100 pre-funded test players.

1. Choose a player, number and test stake. Place the entry and check its receipt on the page.
2. Fill the remaining slots. The contract accepts one entry per player and closes at 100.
3. Reveal the number. The contract validates the seed against the commitment recorded before entries opened. It calculates a share for each matching player.
4. Claim prizes, export the round evidence, and open the next round. The export covers the current round. Export it before moving on or stopping the server.

`npm test` runs both profiles on the current host. To write a new local evidence file use `LAB_EVIDENCE_PATH=/tmp/number-draw-rehearsal.json npm test`. The tests exercise the HTTP interface and independently read all round receipts from each chain.

## Run on Amazon EC2 and Google Compute Engine

Use a separate Linux VM for each profile. Ubuntu 24.04 on x86-64 or ARM64 with an active SSH session is suitable for this lab. Install Git and Node.js 22 or later on the host. Limit SSH ingress to the operator's source address or use the provider's authenticated tunneling service. The web and RPC listeners bind to the VM's loopback network.

| On the VM | Source checkout | Run |
| --- | --- | --- |
| Amazon EC2 | `git clone --single-branch --branch assignment5 https://github.com/zhuxuanze/ethereum-course.git` | `cd ethereum-course/assignment5 && npm ci --ignore-scripts && npm start -- aws` |
| Google Compute Engine | Same checkout on the second VM | `cd ethereum-course/assignment5 && npm ci --ignore-scripts && npm start -- google` |

Keep the process open in a VM terminal during the lab. In another terminal on the client computer, replace the SSH details with your VM connection details.

```sh
# EC2. Use the key and host from the EC2 console.
ssh -N -L 8080:127.0.0.1:8080 -i PATH_TO_EC2_KEY ubuntu@EC2_HOST

# Compute Engine. Use gcloud with the name, project and zone of your instance.
gcloud compute ssh VM_NAME --project PROJECT_ID --zone ZONE -- -N -L 8081:127.0.0.1:8081
```

If the GCE instance is reachable through IAP, add `--tunnel-through-iap` before `--`. Open the profile's local URL from above in your browser. The request now reaches the DApp and its chain on the VM through SSH.

For each VM, capture its provider and region or zone in the console, its running page, and its evidence export after a full round. Record the chain ID, genesis hash, contract address, deployment, bet, settlement and payout receipts. Keep provider access details out of shared artifacts. Anvil state is temporary, so export evidence while the instance is still running. Stop the process and release lab resources when finished under your cloud account's terms.

On a fresh round, `node scripts/verify-live.mjs aws-ec2 aws-ec2-evidence.json` executes the full round on the already running EC2 instance and verifies its environment and receipts. Use `google-shell` as the first argument for a Google Cloud Shell session.

The Sydney run used the official `node:22-bookworm` container on the Amazon Linux 2023 host. The pinned Linux x64 Anvil binary needs glibc 2.35, while that host provides 2.34. For the container run, install the locked dependencies inside Debian and set `ANVIL_BIN="$PWD/node_modules/@foundry-rs/anvil-linux-amd64/bin/anvil"` before launching `node scripts/serve.mjs aws`. The verified container used host networking so the loopback listeners and EC2 metadata service were reachable for testing, with no application ports published.

Official VM tutorials are available for [Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/EC2_GetStarted.html) and [Compute Engine](https://docs.cloud.google.com/compute/docs/instances/create-start-instance).

## Draw and payment rules

The Solidity port retains the tutorial's numbers 1 through 10, 100-entry rounds and equal shares for matches. It uses 0.001 test ETH as its default and minimum stake. The contract tracks owed and claimed prizes per round. Integer remainders and pots with zero matches carry into the following round.

A lab operator generates a random seed and commits to it before the round opens. After 100 entries, the contract checks the revealed seed and calculates the winner. The operator controls seed selection and reveal timing. The deployment is a single-node teaching environment using disposable accounts and has no real-money settlement.

The original course exercise follows [Merunas Grincalaitis's Ethereum DApp tutorial](https://medium.com/ethereum-developers/the-ultimate-end-to-end-tutorial-to-create-and-deploy-a-fully-descentralized-dapp-in-ethereum-18f0cf6d7e0e). The independent implementation in this directory carries the core workflow forward without the legacy oracle dependency.
