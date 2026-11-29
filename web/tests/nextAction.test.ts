import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import type { Milestone, Progress } from '../src/campaign.ts';
import { nextAction } from '../src/nextAction.ts';

const hito: Milestone = {
  index: 0, amount: 30n, status: 'executing', deadline: 200, hardDeadline: 300,
  evidenceVersion: 0, evidenceHash: '', evidenceUri: '', graceUsed: false, disputeOpened: false,
};
const campaign: Progress = {
  creator: 'creator', reviewer: 'reviewer', activeMilestone: 0, target: 100n,
  contributed: 100n, paid: 0n, refunded: 0n, refundSnapshot: 0n, fundingDeadline: 100,
  deliverySeconds: 86_400, status: 'active', contributorCount: 2, claimedCount: 0,
  milestones: [hito, { ...hito, index: 1, amount: 70n, status: 'pending' }], walletContribution: null, nonce: 1n,
};

test('uses the active milestone and distinguishes review, correction, expiry and payable', () => {
  const second = (status: string, deadline: number) => ({ ...campaign, activeMilestone: 1,
    milestones: [hito, { ...campaign.milestones[1], status, deadline }] as Progress['milestones'] });
  equal(nextAction(second('review', 200), 199), 'review');
  equal(nextAction(second('grace', 200), 199), 'correct');
  equal(nextAction(second('review', 200), 200), 'advance');
  equal(nextAction(second('payable', 0), 250), 'release');
});

test('distinguishes closing underfunded campaigns and fully claimed refunds', () => {
  const funding = { ...campaign, status: 'funding', contributed: 50n };
  equal(nextAction(funding, 99), 'collect');
  equal(nextAction(funding, 100), 'close');
  equal(nextAction({ ...funding, contributed: 100n }, 100), 'activate');
  equal(nextAction({ ...funding, status: 'refunding', refunded: 30n, claimedCount: 1 }, 100), 'claim');
  equal(nextAction({ ...funding, status: 'refunding', refunded: 50n, claimedCount: 2 }, 100), 'refunded');
  equal(nextAction({ ...campaign, status: 'completed', paid: 100n }, 250), 'complete');
});
