import { Program, utils, type Idl } from '@anchor-lang/core';
import { PublicKey } from '@solana/web3.js';
import idl from '../public/devnet-idl.json' with { type: 'json' };
import { errorResponse, jsonResponse, methodNotAllowed } from '../server/apiResponses.ts';
import { ApiError, asAddress, campaignProgramId, getDevnet } from '../server/uploadAuth.ts';
import { readActivityPage } from '../src/activity.ts';

function cursor(params: URLSearchParams, name: string) {
  const value = params.get(name);
  if (value === null) return undefined;
  try {
    if (/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(value) && utils.bytes.bs58.decode(value).length === 64) return value;
  } catch { /* A malformed cursor is rejected below. */ }
  throw new ApiError(400, 'El cursor del historial no es válido.');
}

export default {
  async fetch(request: Request) {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    try {
      const params = new URL(request.url).searchParams;
      const campaign = new PublicKey(asAddress(params.get('campaign')));
      const before = cursor(params, 'before');
      const until = cursor(params, 'until');
      const connection = await getDevnet();
      const program = new Program(idl as Idl, { connection });
      if (!program.programId.equals(campaignProgramId())) throw new ApiError(503, 'La interfaz de Devnet no está disponible.');
      const account = await connection.getAccountInfo(campaign, 'finalized');
      if (!account?.owner.equals(program.programId)) throw new ApiError(404, 'La campaña no está disponible.');
      const { vault } = program.coder.accounts.decode('campaign', account.data) as { vault: PublicKey };
      const page = await readActivityPage(connection, { campaign, vault, programId: program.programId, idl: program.idl }, { before, until });
      const response = jsonResponse(page);
      response.headers.set('Vercel-CDN-Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
      return response;
    } catch (error) {
      if (!(error instanceof ApiError)) console.error('Failed to read finalized Devnet activity', error);
      return error instanceof ApiError ? errorResponse(error)
        : jsonResponse({ error: 'No pudimos consultar los movimientos finalizados en Devnet.' }, 503);
    }
  },
};
