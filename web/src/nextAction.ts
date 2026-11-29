import type { Progress } from './campaign.ts';

export const refundedLabel = 'Devoluciones completadas';

export function campaignDisplayStatus(progress: Progress) {
  return progress.status === 'refunding' && progress.claimedCount >= progress.contributorCount
    ? 'refunded' : progress.status;
}

export function nextAction(progress: Progress, now: number) {
  if (progress.status === 'funding') {
    if (progress.contributed >= progress.target) return 'activate';
    return now >= progress.fundingDeadline ? 'close' : 'collect';
  }
  if (progress.status === 'completed') return 'complete';
  if (progress.status === 'refunding') {
    return campaignDisplayStatus(progress) === 'refunded' ? 'refunded' : 'claim';
  }
  if (progress.status !== 'active') return null;
  const milestone = progress.milestones[progress.activeMilestone];
  if (!milestone) return null;
  if (milestone.deadline > 0 && now >= milestone.deadline && milestone.status !== 'payable') return 'advance';
  switch (milestone.status) {
    case 'executing': return 'submit';
    case 'grace': return 'correct';
    case 'review': return 'review';
    case 'objection': return 'object';
    case 'resolving': return 'resolve';
    case 'payable': return 'release';
    default: return null;
  }
}
