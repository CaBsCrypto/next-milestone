import { BorshInstructionCoder, Program, type BN, type Idl } from '@anchor-lang/core';
import { PublicKey, SYSVAR_CLOCK_PUBKEY, type Commitment } from '@solana/web3.js';
import idl from '../public/devnet-idl.json' with { type: 'json' };
import { forecastWindow, originalDeadline, type Submission } from '../shared/forecast.ts';
import { campaignAddress } from '../shared/proposal.ts';
import { ApiError, campaignProgramId, getDevnet } from './uploadAuth.ts';

const hex = (bytes: number[]) => Buffer.from(bytes).toString('hex');

export async function forecastContext(address: string, index: number, commitment: Commitment) {
  const connection = await getDevnet();
  const program = new Program(idl as Idl, { connection });
  if (!program.programId.equals(campaignProgramId())) throw new ApiError(503, 'La interfaz de Devnet no está disponible.');
  const campaign = new PublicKey(address);
  const milestone = PublicKey.findProgramAddressSync([Buffer.from('milestone'), campaign.toBuffer(), Buffer.of(index)], program.programId)[0];
  const proposal = PublicKey.findProgramAddressSync([Buffer.from('proposal'), campaign.toBuffer()], program.programId)[0];
  const [campaignAccount, milestoneAccount, proposalAccount, clock] = await connection.getMultipleAccountsInfo(
    [campaign, milestone, proposal, SYSVAR_CLOCK_PUBKEY], commitment,
  );
  if (!campaignAccount?.owner.equals(program.programId) || !milestoneAccount?.owner.equals(program.programId)
    || !proposalAccount?.owner.equals(program.programId) || !clock || clock.data.length < 40) {
    throw new ApiError(404, 'La campaña o el hito no están disponibles.');
  }
  const data = program.coder.accounts.decode('campaign', campaignAccount.data) as {
    creator: PublicKey; nonce: BN; windows: { review: BN; grace: BN; objection: BN; resolution: BN };
  };
  const item = program.coder.accounts.decode('milestone', milestoneAccount.data) as {
    campaign: PublicKey; index: number; status: object; hardDeadline: BN; evidenceVersion: number; evidenceHash: number[];
  };
  const published = program.coder.accounts.decode('campaignProposal', proposalAccount.data) as { campaign: PublicKey };
  if (!campaignAddress(program.programId, data.creator, BigInt(data.nonce.toString())).equals(campaign)
    || !item.campaign.equals(campaign) || !published.campaign.equals(campaign) || item.index !== index) {
    throw new ApiError(404, 'La campaña o el hito no están disponibles.');
  }
  const deadline = originalDeadline(item.hardDeadline.toNumber(), {
    review: data.windows.review.toNumber(), grace: data.windows.grace.toNumber(),
    objection: data.windows.objection.toNumber(), resolution: data.windows.resolution.toNumber(),
  });
  const base = { deadline, status: Object.keys(item.status)[0], version: item.evidenceVersion, hash: hex(item.evidenceHash) };
  const now = Number(clock.data.readBigInt64LE(32));
  const submissions: Submission[] = [];
  let complete = base.version === 0;

  if (commitment === 'finalized' && base.version > 0) {
    const coder = new BorshInstructionCoder(program.idl);
    let before: string | undefined;
    for (let page = 0; page < 8 && submissions.length < base.version; page++) {
      const entries = await connection.getSignaturesForAddress(milestone, { before, limit: 16 }, 'finalized');
      if (!entries.length) break;
      before = entries.at(-1)?.signature;
      for (const { signature, err } of entries) {
        if (err) continue;
        const tx = await connection.getTransaction(signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
        if (!tx?.meta || tx.transaction.signatures[0] !== signature) {
          return { ...forecastWindow(base, now, null), deadline, nonce: data.nonce.toString() };
        }
        if (tx.meta.err) continue;
        const message = tx.transaction.message;
        const keys = message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
        for (const ix of [...message.compiledInstructions].reverse()) {
          if (!keys.get(ix.programIdIndex)?.equals(program.programId)
            || !keys.get(ix.accountKeyIndexes[0])?.equals(data.creator)
            || !keys.get(ix.accountKeyIndexes[1])?.equals(campaign)
            || !keys.get(ix.accountKeyIndexes[2])?.equals(milestone)) continue;
          const instruction = coder.decode(Buffer.from(ix.data));
          if (instruction?.name.replaceAll('_', '').toLowerCase() !== 'submitevidence') continue;
          const evidence = instruction.data as { index: number; hash: number[] };
          if (evidence.index === index) submissions.push({ signature, hash: hex(evidence.hash), time: tx.blockTime ?? null });
        }
        if (submissions.length >= base.version) break;
      }
      complete = submissions.length === base.version && submissions[0]?.hash === base.hash;
      if (entries.length < 16) break;
    }
  }
  return { ...forecastWindow(base, now, complete ? submissions.reverse() : null), deadline, nonce: data.nonce.toString() };
}
