import { deepEqual, equal, throws } from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import { PublicKey } from '@solana/web3.js';
import { forecastWindow, originalDeadline } from '../shared/forecast.ts';
import { issueChallenge, parseScope, verifyChallenge } from '../server/uploadAuth.ts';

test('original delivery deadline and first submission close the forecast independently of approval', () => {
  const deadline = originalDeadline(200, { review: 10, grace: 10, objection: 10, resolution: 30 });
  equal(deadline, 100);
  const step = { deadline, status: 'executing', version: 0, hash: 'none' };
  equal(forecastWindow(step, 99, []).state, 'open');
  equal(forecastWindow(step, 100, []).state, 'waiting');
  const submission = { signature: 'delivery', hash: 'corrected', time: 98 };
  deepEqual(forecastWindow({ ...step, status: 'paid', version: 1, hash: 'corrected' }, 190, [submission]),
    { state: 'yes', close: 98, deliverySignature: 'delivery' });
});

test('corrected late deliveries, cancellations and incomplete receipts are distinct outcomes', () => {
  const step = { status: 'paid', deadline: 100, version: 2, hash: 'second' };
  const first = { signature: 'first', hash: 'first', time: 95 };
  const final = { signature: 'second', hash: 'second', time: 100 };
  equal(forecastWindow(step, 140, [first, final]).state, 'no');
  equal(forecastWindow(step, 140, [first, final]).close, 95);
  equal(forecastWindow(step, 140, [first, { ...final, time: null }]).state, 'unverifiable');
  equal(forecastWindow(step, 140, [final]).state, 'unverifiable');
  equal(forecastWindow(step, 140, [first, { ...final, hash: 'other' }]).state, 'unverifiable');
  equal(forecastWindow({ ...step, status: 'cancelled' }, 140, [first, final]).state, 'no');
});

test('forecast signatures bind the wallet, campaign, milestone, choice and origin', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const wallet = new PublicKey(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)).toBase58();
  const campaignId = new PublicKey(Buffer.alloc(32, 12)).toBase58();
  const origin = 'https://next-milestone.example';
  const secret = Buffer.from('forecast-test-secret');
  const scope = parseScope({ operation: 'forecast', wallet, campaignId, nonce: '5', milestoneIndex: 1, choice: 'yes' });
  const challenge = issueChallenge(scope, origin, secret, 1000);
  equal(challenge.message.includes('Hito 2 · Sí'), true);
  const signature = sign(null, Buffer.from(challenge.message), privateKey).toString('base64');
  deepEqual(verifyChallenge({ ticket: challenge.ticket, signature }, origin, secret, 1001).scope, scope);
  throws(() => verifyChallenge({ ticket: challenge.ticket, signature }, 'https://another.example', secret, 1001));
  const changed = issueChallenge(parseScope({ ...scope, choice: 'no' }), origin, secret, 1000);
  throws(() => verifyChallenge({ ticket: changed.ticket, signature }, origin, secret, 1001));
});
