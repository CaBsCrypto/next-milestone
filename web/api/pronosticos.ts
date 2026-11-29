import { head, list, put } from '@vercel/blob';
import type { ForecastChoice, ForecastSummary } from '../shared/forecast.ts';
import { publicBlobUrl } from '../shared/proposal.ts';
import { errorResponse, jsonResponse, methodNotAllowed, readLimitedBody, requestJson } from '../server/apiResponses.ts';
import { forecastContext } from '../server/forecastChain.ts';
import {
  ApiError, asAddress, asObject, campaignProgramId, challengeSecret, issueChallenge, parseMilestoneIndex, parseScope,
  requestOrigin, verifyChallenge, type ForecastScope,
} from '../server/uploadAuth.ts';

const prefixFor = (campaign: string, index: number) => `forecasts/devnet/${campaignProgramId()}/${campaign}/${index}/`;

async function readChoice(url: string): Promise<ForecastChoice> {
  const response = await fetch(publicBlobUrl(url), { redirect: 'error', signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new ApiError(503, 'El registro de pronósticos aún no está disponible.');
  const body = await readLimitedBody(response.body, response.headers.get('content-length'), 32);
  const choice: unknown = JSON.parse(new TextDecoder().decode(body));
  if (choice !== 'yes' && choice !== 'no') throw new ApiError(503, 'Hay un registro de pronóstico incompleto.');
  return choice;
}

async function open(scope: ForecastScope) {
  const context = await forecastContext(scope.campaignId, scope.milestoneIndex, 'confirmed');
  if (context.nonce !== scope.nonce || context.state !== 'open') {
    throw new ApiError(409, 'Este hito ya cerró sus pronósticos.');
  }
}

async function get(request: Request) {
  const params = new URL(request.url).searchParams;
  const campaign = asAddress(params.get('campaign'));
  const rawIndex = params.get('milestone');
  const index = parseMilestoneIndex(rawIndex === '0' || rawIndex === '1' ? Number(rawIndex) : null);
  const wallet = params.has('wallet') ? asAddress(params.get('wallet')) : null;
  const context = await forecastContext(campaign, index, 'finalized');
  const summary: ForecastSummary = {
    state: context.state, deadline: context.deadline, yes: 0, no: 0, choice: null, point: null,
    deliverySignature: context.deliverySignature,
  };
  const close = context.close;
  if (close === null) return jsonResponse(summary);

  const prefix = prefixFor(campaign, index);
  const own = wallet ? `${prefix}${wallet}.json` : null;
  let cursor: string | undefined;
  do {
    const results = await list({ prefix, cursor, limit: 24 });
    const eligible = results.blobs.filter((blob) => blob.uploadedAt.getTime() < close * 1_000);
    const choices = await Promise.all(eligible.map((blob) => readChoice(blob.url)));
    for (const [i, choice] of choices.entries()) {
      summary[choice]++;
      if (eligible[i].pathname === own) {
        summary.choice = choice;
        if (summary.state === 'yes' || summary.state === 'no') summary.point = Number(choice === summary.state);
      }
    }
    cursor = results.hasMore ? results.cursor : undefined;
  } while (cursor);
  return jsonResponse(summary);
}

async function post(request: Request) {
  const origin = requestOrigin(request);
  const body = asObject(await requestJson(request));
  const secret = challengeSecret();
  if (body.type === 'challenge') {
    const scope = parseScope({ ...asObject(body.scope), operation: 'forecast' });
    if (scope.operation !== 'forecast') throw new ApiError(400, 'El pronóstico no es válido.');
    await open(scope);
    return jsonResponse(issueChallenge(scope, origin, secret));
  }
  if (body.type !== 'record') throw new ApiError(400, 'El pronóstico no es válido.');
  const { scope } = verifyChallenge(body.authorization, origin, secret);
  if (scope.operation !== 'forecast') throw new ApiError(403, 'La firma no autoriza un pronóstico.');
  const { choice: expectedChoice } = scope;
  const pathname = `${prefixFor(scope.campaignId, scope.milestoneIndex)}${scope.wallet}.json`;

  async function existing() {
    const saved = await head(pathname).catch(() => null);
    if (!saved) return null;
    const choice = await readChoice(saved.url);
    if (choice !== expectedChoice) throw new ApiError(409, 'Esta wallet ya registró un pronóstico para el hito.');
    return jsonResponse({ choice });
  }

  const saved = await existing();
  if (saved) return saved;
  await open(scope);
  try {
    await put(pathname, JSON.stringify(scope.choice), {
      access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false,
    });
  } catch (error) {
    const recorded = await existing();
    if (recorded) return recorded;
    throw error;
  }
  return jsonResponse({ choice: scope.choice }, 201);
}

export default {
  async fetch(request: Request) {
    try {
      if (request.method === 'GET') return await get(request);
      if (request.method === 'POST') return await post(request);
      return methodNotAllowed('GET, POST');
    } catch (error) {
      return error instanceof ApiError ? errorResponse(error)
        : jsonResponse({ error: 'No se pudo consultar o guardar el pronóstico. Intenta nuevamente.' }, 503);
    }
  },
};
