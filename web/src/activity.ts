import { BorshInstructionCoder, type BN, type Idl, utils } from '@anchor-lang/core';
import type { Connection, GetVersionedTransactionConfig, PublicKey, VersionedTransactionResponse } from '@solana/web3.js';
import type { Activity } from './campaign';
import { TOKEN_PROGRAM_ID } from './tokenAddress.ts';

type ActivityScope = { campaign: PublicKey; programId: PublicKey; vault: PublicKey; idl: Idl };
type ActivityConnection = Pick<Connection, 'getSignaturesForAddress'> & {
  getTransaction(signature: string, config: GetVersionedTransactionConfig): Promise<VersionedTransactionResponse | null>;
};
export type ActivityCursor = { before?: string; until?: string };
export type ActivityPage = { items: Activity[]; newestSignature?: string; nextCursor?: string };

const pageSize = 24;
const commitment = 'finalized';
const transactionConfig = { commitment, maxSupportedTransactionVersion: 0 } as const;

function vaultDebits(response: VersionedTransactionResponse, outerIndex: number, vaultIndex: number, tokenIndex: number) {
  const inner = response.meta?.innerInstructions?.find((entry) => entry.index === outerIndex);
  let amount: bigint | undefined;
  for (const transfer of inner?.instructions ?? []) {
    if (transfer.programIdIndex !== tokenIndex || transfer.accounts[0] !== vaultIndex) continue;
    const data = Buffer.from(utils.bytes.bs58.decode(transfer.data));
    if (data.length === 10 && data[0] === 12) {
      amount = (amount ?? 0n) + data.readBigUInt64LE(1); // SPL TransferChecked
    }
  }
  return amount?.toString();
}

function transactionActivity(scope: ActivityScope, coder: BorshInstructionCoder, signature: string, response: VersionedTransactionResponse) {
  if (response.meta?.err) return [];
  const message = response.transaction.message;
  const keys = message.getAccountKeys({ accountKeysFromLookups: response.meta?.loadedAddresses });
  const accountKeys = keys.keySegments().flat();
  const vaultIndex = accountKeys.findIndex((key) => key.equals(scope.vault));
  const tokenIndex = accountKeys.findIndex((key) => key.equals(TOKEN_PROGRAM_ID));

  return message.compiledInstructions.flatMap((instruction, index): Activity[] => {
    if (!keys.get(instruction.programIdIndex)?.equals(scope.programId)
      || !keys.get(instruction.accountKeyIndexes[1])?.equals(scope.campaign)) return [];
    const decoded = coder.decode(Buffer.from(instruction.data));
    if (!decoded) return [];

    const data = decoded.data as { amount?: BN; index?: number; decision?: Record<string, unknown> };
    const common = {
      signature, instructionIndex: index, timestamp: response.blockTime ?? undefined, milestoneIndex: data.index,
      wallet: keys.get(instruction.accountKeyIndexes[0])?.toBase58(),
    };
    switch (decoded.name.replaceAll('_', '').toLowerCase()) {
      case 'publishproposal':
        return [{ ...common, kind: 'publication' }];
      case 'contribute':
        return [{ ...common, kind: 'contribution', amount: data.amount?.toString() }];
      case 'submitevidence':
        return [{ ...common, kind: 'evidence' }];
      case 'reviewmilestone':
        return Object.keys(data.decision ?? {}).some((decision) => decision.toLowerCase() === 'approve')
          ? [{ ...common, kind: 'approval' }] : [];
      case 'releasemilestone':
        return [{
          ...common, kind: 'release', wallet: keys.get(instruction.accountKeyIndexes[4])?.toBase58(),
          amount: vaultDebits(response, index, vaultIndex, tokenIndex),
        }];
      case 'claimrefund':
        return [{ ...common, kind: 'refund', amount: vaultDebits(response, index, vaultIndex, tokenIndex) }];
      default:
        return [];
    }
  });
}

export async function readActivityPage(
  connection: ActivityConnection, scope: ActivityScope, cursor: ActivityCursor,
): Promise<ActivityPage> {
  const history = await connection.getSignaturesForAddress(scope.campaign, { ...cursor, limit: pageSize }, commitment);
  const signatures = history.filter((entry) => !entry.err).map((entry) => entry.signature);
  const page: ActivityPage = {
    items: [],
    newestSignature: history[0]?.signature,
    nextCursor: history.length === pageSize ? history.at(-1)?.signature : undefined,
  };
  const coder = new BorshInstructionCoder(scope.idl);
  for (const signature of signatures) {
    page.items.push(...await readTransactionActivity(connection, scope, coder, signature));
  }
  return page;
}

async function readTransactionActivity(connection: ActivityConnection, scope: ActivityScope, coder: BorshInstructionCoder, signature: string) {
  const transaction = await connection.getTransaction(signature, transactionConfig);
  if (!transaction?.meta || transaction.transaction.signatures[0] !== signature) {
    throw new Error('Una transacción finalizada todavía no está disponible en el RPC.');
  }
  return transactionActivity(scope, coder, signature, transaction);
}

export async function readMilestoneReceipts(connection: ActivityConnection, scope: ActivityScope, milestone: PublicKey, index: number) {
  const coder = new BorshInstructionCoder(scope.idl);
  const receipts: Activity[] = [];
  let before: string | undefined;
  for (let page = 0; page < 4; page++) {
    const history = await connection.getSignaturesForAddress(milestone, { before, limit: pageSize }, commitment);
    for (const { signature, err } of history) {
      if (err) continue;
      const items = await readTransactionActivity(connection, scope, coder, signature);
      for (const item of items) {
        if (item.milestoneIndex === index && (item.kind === 'approval' || item.kind === 'release')
          && !receipts.some(({ kind }) => kind === item.kind)) receipts.push(item);
      }
      if (receipts.length === 2 || (receipts.length && items.some((item) => item.kind === 'evidence' && item.milestoneIndex === index))) return receipts;
    }
    if (history.length < pageSize) break;
    before = history.at(-1)?.signature;
  }
  return receipts;
}
