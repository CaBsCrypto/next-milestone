import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BadgeCheck, FileCheck2, RotateCcw, Vault } from 'lucide-react';
import { campaignUrl, explorer, type Activity, type Progress } from './campaign';
import { createClient, readEvidence, readProgress, readProposal, type Network } from './solana';

const cases = [
  { id: 'CAQnmmAh5QsCq8QmKrixdaycgRpS9GwDTsQE12Scinor', title: 'Milestone payouts', letter: 'A', intro: 'Two backers fund a project. The team gets paid as its work is approved.' },
  { id: 'FJpXn7rSEnZ2VrweJmVWi6bcyxZrmb5Lbz6PcEQnZ6EU', title: 'Campaign refunds', letter: 'B', intro: 'Funding falls short. Each backer claims their contribution back.' },
] as const;
const milestones = [
  { title: 'Documentation and workflow', summary: 'The corrected submission documents the four roles, acceptance criteria, and how to verify each funding and payment state.' },
  { title: 'Working prototype', summary: 'The submission links to the working campaign and explains how to find the first milestone, open its evidence, and verify its payment.' },
];
const number = new Intl.NumberFormat('en-US');
type CaseData = { progress: Progress; evidence: boolean[] };
// These signatures were checked against the final token balance changes in the pilot.
const receipts: Pick<Activity, 'signature' | 'amount' | 'milestoneIndex'>[][] = [
  [
    { milestoneIndex: 0, amount: '30', signature: '3frpALEAjMHKBcxwwhgnWQ8ZV1zfHeSorkLHQB18YzYsppCHSPBR95gBeKi8JarUcdxnVTXKiDwTREjEkk3HJhQG' },
    { milestoneIndex: 1, amount: '70', signature: '3iXA9LtYJ3seXM7zQwJEy3L8oanatcVYhYWYkZUCfqTWcn7j2536QVv9yRBbeiReSoXs9r77vF2617rSxXwgMtx' },
  ],
  [
    { amount: '30', signature: 'Z712dtiYQujZo6sDZYjcoXHMdSvGDZw4Fx5pxHjPD8K79vbu9yDKh8QCsNAgGrfRWkWVNevskZuFqN7kduqhRZa' },
    { amount: '20', signature: '4iUaqnv1Z9WAh2FSgw1nDTPZNakRUP13Ki1Ycn7voPA9CeHgsrxrXSEYzX6cKyT4jpc3qeLNkcGFE99UimcbHvMC' },
  ],
];

export function EnglishDemo({ network, loading, retry }: { network: Network | null; loading: boolean; retry: () => void }) {
  const [selected, setSelected] = useState(0);
  const [data, setData] = useState<Record<string, CaseData>>({});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const demo = cases[selected];
  const current = data[demo.id];
  useEffect(() => {
    const previousLang = document.documentElement.lang;
    document.documentElement.lang = 'en';
    document.title = 'Next Milestone | Solana Devnet demo';
    return () => { document.documentElement.lang = previousLang; };
  }, []);
  useEffect(() => {
    if (!network || current) return;
    let active = true;
    setFailed(false);
    async function load(source: Network) {
      const client = createClient(source, demo.id);
      const progress = await readProgress(client, undefined, 'finalized');
      await readProposal(client, progress, 'finalized');
      const evidence = await Promise.all(progress.milestones.map(async (milestone) => !!await readEvidence(client, progress, milestone)));
      if (active) setData((previous) => ({ ...previous, [demo.id]: { progress, evidence } }));
    }
    void load(network).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [network, demo.id, current, attempt]);

  const money = (value: bigint) => number.format(value);
  return <div className="demo-shell">
    <a className="skip-link" href="#demo-content">Skip to content</a>
    <header className="demo-header"><a href="/demo" className="brand"><img src="/favicon.svg" width="34" height="34" alt="" />Next Milestone</a><span className="network"><span />Solana Devnet</span></header>
    <main className="page demo-page" id="demo-content">
      <section className="demo-hero">
        <div className="demo-hero-copy">
        <h1>Fund projects.<br />Pay for proven work.</h1>
        <p>Backers fund a project together. A Solana vault holds contributions until a reviewer approves the work or refunds become available.</p>
        <a className="button button-primary" href="#live-cases">Explore both outcomes <ArrowDownRight size={17} aria-hidden="true" /></a>
        </div>
        <ol className="demo-flow" aria-label="How custody works">
          <li><Vault size={22} aria-hidden="true" /><div><strong>Contributions enter the vault</strong><p>Backers contribute tokens to the campaign.</p></div></li>
          <li><FileCheck2 size={22} aria-hidden="true" /><div><strong>The reviewer checks the work</strong><p>Each milestone has evidence and approval criteria.</p></div></li>
          <li><BadgeCheck size={22} aria-hidden="true" /><div><strong>The program settles the funds</strong><p>Verify each payout or eligible refund in Explorer.</p></div></li>
        </ol>
      </section>
      <dl className="demo-roles">
        <div><dt>Creators</dt><dd>Raise funding and get paid for approved milestones.</dd></div>
        <div><dt>Backers</dt><dd>Track what gets delivered and reclaim eligible funds.</dd></div>
        <div><dt>Reviewers</dt><dd>Assess evidence against the agreed criteria.</dd></div>
      </dl>
      <section id="live-cases" aria-labelledby="live-title" className="demo-live">
        <div className="demo-workbench-head"><div><h2 id="live-title">Two outcomes, verified on Solana</h2><p>Inspect both Devnet campaigns without connecting a wallet.</p></div></div>
        <div className="demo-switch" role="group" aria-label="Choose a demo campaign">
          {cases.map((item, index) => <button type="button" className="button button-secondary" key={item.id} aria-pressed={selected === index}
            onClick={() => { if (selected !== index) setSelected(index); }}><span>Campaign {item.letter}</span>{item.title}</button>)}
        </div>
        <article className="demo-case" aria-label={demo.title}>
          <h3>{demo.title}</h3><p>{demo.intro}</p>
          {!current && (failed || !loading && !network
            ? <><p role="alert">Could not load the finalized Devnet records.</p><button type="button" className="button button-secondary" onClick={() => network ? setAttempt((n) => n + 1) : retry()}>Try again</button></>
            : <p role="status">Verifying finalized Devnet records…</p>)}
          {current && <>
            <div className="demo-results">
            <section className="demo-ledger" aria-label="Campaign balances">
            <dl className="demo-metrics">
              <div><dt>Raised</dt><dd>{money(current.progress.contributed)} / {money(current.progress.target)}</dd></div>
              <div><dt>{selected === 0 ? 'Paid to team' : 'Refunded'}</dt><dd>{money(selected === 0 ? current.progress.paid : current.progress.refunded)} tokens</dd></div>
              <div><dt>Remaining in vault</dt><dd>{money(current.progress.contributed - current.progress.paid - current.progress.refunded)} tokens</dd></div>
            </dl>
            </section>
            {selected === 0 ? <ol className="demo-receipts">
              {milestones.map((milestone, index) => {
                const payment = receipts[0].find((item) => item.milestoneIndex === index);
                return <li key={milestone.title}>
                  <FileCheck2 size={20} aria-hidden="true" /><div><h4>{milestone.title}</h4>
                    {current.evidence[index] && <details><summary>Verified evidence summary</summary><p>{milestone.summary}</p></details>}
                    {payment?.amount && <a className="inline-link" href={explorer('tx', payment.signature)} target="_blank" rel="noreferrer">{payment.amount} tokens paid · View receipt <ArrowUpRight size={15} aria-hidden="true" /></a>}
                  </div>
                </li>;
              })}
            </ol> : <ul className="demo-receipts">
              {receipts[1].map((item) => <li key={item.signature}>
                <RotateCcw size={20} aria-hidden="true" /><div><h4>{item.amount ? `${item.amount} tokens refunded` : 'Refund finalized'}</h4>
                  <a className="inline-link" href={explorer('tx', item.signature)} target="_blank" rel="noreferrer">View refund receipt <ArrowUpRight size={15} aria-hidden="true" /></a>
                </div>
              </li>)}
            </ul>}
            </div>
            <p className="demo-note"><BadgeCheck size={16} aria-hidden="true" /> Finalized on Solana Devnet. All amounts use test tokens.</p>
          </>}
          <a className="inline-link" href={campaignUrl(demo.id)}>Open original campaign · Spanish <ArrowUpRight size={15} aria-hidden="true" /></a>
        </article>
      </section>
      <footer className="demo-note"><Vault size={17} aria-hidden="true" /> Next Milestone · Milestone-based crowdfunding on Solana</footer>
    </main>
  </div>;
}
