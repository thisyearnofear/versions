// Read-only verifier for a committed x402 placement-scoring evidence artifact.
// It requires no buyer key and spends nothing.

import { readFileSync } from 'node:fs';
import { decodeEventLog } from 'viem';
import {
  ERC20EvidenceAbi,
  TRANSFER_EVENT_TOPIC,
  arcChainForNetwork,
  createX402EvidenceClient,
} from './x402-chain';


type Evidence = {
  discovery?: {
    requirements?: {
      network?: string;
      amount?: string;
      asset?: string;
      payTo?: string;
    };
  };
  settlement?: {
    success?: boolean;
    transaction?: string;
    network?: string;
    payer?: string;
    amount?: string;
  };
  chainBalanceBefore?: {
    buyerBalance?: string;
    payToBalance?: string;
    blockNumber?: string;
  };
  chainVerification?: {
    transactionStatus?: string;
    blockNumber?: string;
    buyerBalance?: string;
    payToBalance?: string;
    matchingTransfer?: { from?: string; to?: string; value?: string } | null;
  };
};


function sameAddress(left: string | undefined, right: string | undefined): boolean {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
}

function check(results: Array<{ name: string; pass: boolean; detail: string }>, name: string, pass: boolean, detail: string) {
  results.push({ name, pass, detail });
}

async function main() {
  const artifactPath = process.argv[2] || 'docs/circle-evidence/x402-placement-score-client.json';
  const evidence = JSON.parse(readFileSync(artifactPath, 'utf8')) as Evidence;
  const requirements = evidence.discovery?.requirements;
  const settlement = evidence.settlement;
  const network = settlement?.network || requirements?.network || '';
  const amount = settlement?.amount || requirements?.amount || '';
  const asset = requirements?.asset || '';
  const payTo = requirements?.payTo || '';
  const tx = settlement?.transaction || '';
  const chain = arcChainForNetwork(network);
  const results: Array<{ name: string; pass: boolean; detail: string }> = [];

  check(results, 'artifact-settlement-success', settlement?.success === true, `success=${String(settlement?.success)}`);
  check(results, 'artifact-network-arc', Boolean(chain), `network=${network}`);
  check(results, 'artifact-transaction-shape', /^0x[0-9a-fA-F]{64}$/.test(tx), tx);
  check(results, 'artifact-amount-shape', /^\d+$/.test(amount) && BigInt(amount) > 0n, `amount=${amount}`);
  check(results, 'artifact-asset-shape', /^0x[0-9a-fA-F]{40}$/.test(asset), `asset=${asset}`);
  check(results, 'artifact-payto-shape', /^0x[0-9a-fA-F]{40}$/.test(payTo), `payTo=${payTo}`);

  if (!chain || !/^0x[0-9a-fA-F]{64}$/.test(tx)) {
    printAndExit(artifactPath, results, false);
  }

  const client = createX402EvidenceClient(chain!);
  const receipt = await client.getTransactionReceipt({ hash: tx as `0x${string}` });
  check(results, 'chain-transaction-success', receipt.status === 'success', `status=${receipt.status}`);
  check(
    results,
    'chain-block-matches-artifact',
    !evidence.chainVerification?.blockNumber || receipt.blockNumber.toString() === evidence.chainVerification.blockNumber,
    `artifact=${evidence.chainVerification?.blockNumber || 'missing'} chain=${receipt.blockNumber.toString()}`,
  );

  const matchingTransfers = receipt.logs.flatMap((log) => {
    if (log.address.toLowerCase() !== asset.toLowerCase()) return [];
    if (log.topics[0]?.toLowerCase() !== TRANSFER_EVENT_TOPIC) return [];
    const decoded = decodeEventLog({ abi: ERC20EvidenceAbi, data: log.data, topics: log.topics });
    if (decoded.eventName !== 'Transfer') return [];
    const transfer = decoded.args as { from: string; to: string; value: bigint };
    return transfer.from.toLowerCase() === settlement?.payer?.toLowerCase()
      && transfer.to.toLowerCase() === payTo.toLowerCase()
      && transfer.value.toString() === amount
      ? [{ from: transfer.from, to: transfer.to, value: transfer.value.toString() }]
      : [];
  });

  check(results, 'chain-transfer-found', matchingTransfers.length > 0, `matches=${matchingTransfers.length}`);
  const artifactTransfer = evidence.chainVerification?.matchingTransfer;
  const liveTransfer = matchingTransfers[0];
  check(
    results,
    'artifact-transfer-matches-chain',
    Boolean(
      liveTransfer
      && sameAddress(artifactTransfer?.from, liveTransfer.from)
      && sameAddress(artifactTransfer?.to, liveTransfer.to)
      && artifactTransfer?.value === liveTransfer.value,
    ),
    liveTransfer ? `${liveTransfer.from} → ${liveTransfer.to}: ${liveTransfer.value}` : 'no live matching transfer',
  );

  const before = evidence.chainBalanceBefore;
  const after = evidence.chainVerification;
  if (before?.buyerBalance && before.payToBalance && after?.buyerBalance && after.payToBalance && /^\d+$/.test(amount)) {
    const amountBig = BigInt(amount);
    check(
      results,
      'artifact-buyer-balance-arithmetic',
      BigInt(before.buyerBalance) - amountBig === BigInt(after.buyerBalance),
      `${before.buyerBalance} - ${amount} = ${after.buyerBalance}`,
    );
    check(
      results,
      'artifact-payto-balance-arithmetic',
      BigInt(before.payToBalance) + amountBig === BigInt(after.payToBalance),
      `${before.payToBalance} + ${amount} = ${after.payToBalance}`,
    );
    if (before.blockNumber && after.blockNumber) {
      check(
        results,
        'artifact-before-block-is-parent',
        BigInt(before.blockNumber) + 1n === BigInt(after.blockNumber),
        `before=${before.blockNumber} settlement=${after.blockNumber}`,
      );
    }
  }

  printAndExit(artifactPath, results, true);
}

function printAndExit(artifactPath: string, results: Array<{ name: string; pass: boolean; detail: string }>, chainQueried: boolean): never {
  const passed = results.filter((result) => result.pass).length;
  const output = {
    verifiedAt: new Date().toISOString(),
    artifact: artifactPath,
    chainQueried,
    passed,
    total: results.length,
    ok: passed === results.length,
    checks: results,
  };
  console.log(JSON.stringify(output, null, 2));
  process.exit(output.ok ? 0 : 1);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }, null, 2));
  process.exit(1);
});
