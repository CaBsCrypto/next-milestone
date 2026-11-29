import { deepEqual, equal, rejects } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import anchor, { type Idl } from '@anchor-lang/core';
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, type VersionedTransactionResponse } from '@solana/web3.js';
import { readActivityPage } from '../src/activity.ts';
import { TOKEN_PROGRAM_ID } from '../src/tokenAddress.ts';

const { BN, BorshInstructionCoder, Program, utils } = anchor;
const key = (byte: number) => new PublicKey(new Uint8Array(32).fill(byte));
const connection = new Connection('http://localhost:8899');
const source = JSON.parse(readFileSync(new URL('../public/devnet-idl.json', import.meta.url), 'utf8')) as Idl;
const program = new Program(source, { connection });
const scope = { programId: program.programId, idl: program.idl, campaign: key(1), vault: key(2) };
const coder = new BorshInstructionCoder(scope.idl);
const actor = key(3);

function instruction(name: string, args: Record<string, unknown>, accounts: PublicKey[] = [actor, scope.campaign], programId = scope.programId) {
  return new TransactionInstruction({
    programId, data: coder.encode(name, args),
    keys: accounts.map((pubkey) => ({ pubkey, isSigner: pubkey.equals(actor), isWritable: false })),
  });
}

function transaction(ixs: TransactionInstruction[], transfer?: { index: number; amount: bigint }): VersionedTransactionResponse {
  const message = new TransactionMessage({ payerKey: actor, recentBlockhash: key(4).toBase58(), instructions: ixs }).compileToV0Message();
  const innerInstructions = [];
  if (transfer) {
    const data = Buffer.alloc(10);
    data[0] = 12; // SPL TransferChecked
    data.writeBigUInt64LE(transfer.amount, 1);
    innerInstructions.push({
      index: transfer.index,
      instructions: [{
        programIdIndex: message.staticAccountKeys.findIndex((value) => value.equals(TOKEN_PROGRAM_ID)),
        accounts: [message.staticAccountKeys.findIndex((value) => value.equals(scope.vault))],
        data: utils.bytes.bs58.encode(data),
      }],
    });
  }
  return {
    slot: 1, blockTime: 100, version: 0, transaction: { message, signatures: [] },
    meta: { err: null, fee: 5000, preBalances: [], postBalances: [], innerInstructions },
  };
}

const signature = (value: string, failed = false) => ({
  signature: value, slot: 1, err: failed ? 'AccountInUse' as const : null, memo: null,
});

test('movement receipts distinguish approval and payout in one transaction and skip other campaigns or grace requests', async () => {
  const hash = Array(32).fill(3);
  const uri = 'https://example.test/record.json';
  const records = {
    review: transaction([
      instruction('reviewMilestone', { index: 0, evidenceVersion: 1, decision: { approve: {} } }),
      instruction('releaseMilestone', { index: 0 }, [actor, scope.campaign, key(5), key(6), key(7), scope.vault, TOKEN_PROGRAM_ID]),
      instruction('reviewMilestone', { index: 1, evidenceVersion: 1, decision: { requestGrace: {} } }),
    ], { index: 1, amount: 300n }),
    evidence: transaction([instruction('submitEvidence', { index: 0, hash, uri })]),
    contribution: transaction([instruction('contribute', { amount: new BN(600) })]),
    unrelated: transaction([instruction('publishProposal', { sha256: hash, uri }, [actor, key(10)])]),
    publication: transaction([instruction('publishProposal', { sha256: hash, uri })]),
  };
  const page = await readActivityPage({
    async getSignaturesForAddress(address, options, consistency) {
      equal(address.toBase58(), scope.campaign.toBase58());
      deepEqual(options, { until: 'previous-head', limit: 24 });
      equal(consistency, 'finalized');
      return Object.keys(records).map((value) => signature(value));
    },
    async getTransaction(value, options) {
      deepEqual(options, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
      const record = records[value as keyof typeof records];
      record.transaction.signatures = [value];
      return record;
    },
  }, scope, { until: 'previous-head' });

  deepEqual(page.items.map(({ kind, instructionIndex, milestoneIndex, amount }) => [kind, instructionIndex, milestoneIndex, amount]), [
    ['approval', 0, 0, undefined],
    ['release', 1, 0, '300'],
    ['evidence', 0, 0, undefined],
    ['contribution', 0, undefined, '600'],
    ['publication', 0, undefined, undefined],
  ]);
  deepEqual(page.items.map((item) => item.signature), ['review', 'review', 'evidence', 'contribution', 'publication']);
});

test('pagination advances past failed signatures and retries a page with a missing transaction', async () => {
  const page = await readActivityPage({
    async getSignaturesForAddress(_, options) {
      deepEqual(options, { before: 'previous-page', limit: 24 });
      return Array.from({ length: 24 }, (_, index) => signature(`failed-${index}`, true));
    },
    async getTransaction() { throw new Error('Failed signatures must be excluded'); },
  }, scope, { before: 'previous-page' });
  deepEqual(page, { items: [], newestSignature: 'failed-0', nextCursor: 'failed-23' });

  await rejects(readActivityPage({
    async getSignaturesForAddress() { return [signature('missing')]; },
    async getTransaction() { return null; },
  }, scope, { before: page.nextCursor }), /todavía no está disponible/);
});

test('rejects a receipt returned for a different signature', async () => {
  const receipt = transaction([]);
  receipt.transaction.signatures = ['other'];
  await rejects(readActivityPage({
    async getSignaturesForAddress() { return [signature('expected')]; },
    async getTransaction() { return receipt; },
  }, scope, {}), /todavía no está disponible/);
});
