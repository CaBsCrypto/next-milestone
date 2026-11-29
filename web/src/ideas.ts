export type IdeaMilestone = { title: string; deliverable: string; criteria: string; amount: string };
export type Idea = {
  id: string;
  nonce: string;
  title: string;
  audience: string;
  problem: string;
  solution: string;
  links: string;
  milestones: [IdeaMilestone, IdeaMilestone];
  campaignId?: string;
};

const storageKey = 'next-milestone:ideas:v1';
const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const maxU64 = (1n << 64n) - 1n;

export function newIdea(): Idea {
  return {
    id: crypto.randomUUID(), nonce: crypto.getRandomValues(new BigUint64Array(1))[0].toString(),
    title: '', audience: '', problem: '', solution: '', links: '',
    milestones: [
      { title: 'Documentación y flujos', deliverable: '', criteria: '', amount: '30' },
      { title: 'Prototipo funcional', deliverable: '', criteria: '', amount: '70' },
    ],
  };
}

function isIdea(idea: Idea | null) {
  return idea && typeof idea.id === 'string' && typeof idea.nonce === 'string' && /^\d{1,20}$/.test(idea.nonce)
    && BigInt(idea.nonce) <= maxU64
    && [idea.title, idea.audience, idea.problem, idea.solution, idea.links].every((value) => typeof value === 'string')
    && (!idea.campaignId || addressPattern.test(idea.campaignId))
    && Array.isArray(idea.milestones) && idea.milestones.length === 2
    && idea.milestones.every((milestone) => milestone &&
      [milestone.title, milestone.deliverable, milestone.criteria, milestone.amount].every((value) => typeof value === 'string'));
}

export function readIdeas(): Idea[] {
  const records: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  return Array.isArray(records) ? records.filter(isIdea) : [];
}

export function readIdea(id: string | null) {
  if (id) {
    try { return readIdeas().find((idea) => idea.id === id); }
    catch { return undefined; }
  }
}

export function writeIdea(idea: Idea) {
  const all = readIdeas();
  const existing = all.find((entry) => entry.id === idea.id);
  const saved = existing?.campaignId ? { ...idea, campaignId: existing.campaignId } : idea;
  localStorage.setItem(storageKey, JSON.stringify([saved, ...all.filter((entry) => entry.id !== idea.id)]));
}

export function ideaIsReady(idea: Idea) {
  const { title, audience, problem, solution, milestones } = idea;
  if (![title, audience, problem, solution].every((value) => value.trim())) return false;
  let total = 0n;
  for (const { title, deliverable, criteria, amount } of milestones) {
    if (![title, deliverable, criteria].every((value) => value.trim()) || !/^\d{1,20}$/.test(amount) || BigInt(amount) < 1n) return false;
    total += BigInt(amount);
  }
  return total <= maxU64;
}
