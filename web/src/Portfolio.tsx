import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, CircleCheck, Link2 } from 'lucide-react';
import { PublicKey } from '@solana/web3.js';
import type { MilestoneEvidence } from '../shared/evidence';
import type { CampaignProposal } from '../shared/proposal';
import { campaignUrl, explorer, shortAddress, token, type Activity, type Progress } from './campaign';
import { EvidenceText } from './EvidenceText';
import { createClient, explainError, readCampaignMilestoneReceipts, readEvidence, readPortfolioCampaigns, readProgress, readProposal, type Network } from './solana';

type Entry = {
  id: string; proposal: CampaignProposal; progress: Progress;
  evidence: (MilestoneEvidence | null)[]; receipts: Activity[];
};

function addHighlight(url: URL, ids: string[]) {
  if (ids.length) url.searchParams.set('destacar', ids.join(','));
  else url.searchParams.delete('destacar');
  return url.href;
}

export function Portfolio({ owner, address, network, connect }: { owner?: string; address: string; network: Network | null; connect: () => void }) {
  const [input, setInput] = useState(owner ?? '');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(!!owner);
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [highlights, setHighlights] = useState(() => (new URLSearchParams(window.location.search).get('destacar') ?? '').split(',')
    .filter((id) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id)).slice(0, 5));
  const [sharedHighlights] = useState(highlights);
  const editable = !!owner && owner === address;

  useEffect(() => {
    if (!owner || !network) return;
    let live = true;
    setBusy(true);
    setError('');
    setPartial(false);
    async function load(source: Network, wallet: string) {
      const ids = await readPortfolioCampaigns(source, wallet);
      if (!live) return;
      const ordered = [...new Set([...sharedHighlights.filter((id) => ids.includes(id)), ...ids])];
      const valid: Entry[] = [];
      let unavailable = false;
      for (const id of ordered.slice(0, limit)) {
        if (!live) return;
        try {
          const client = createClient(source, id);
          const progress = await readProgress(client, undefined, 'finalized');
          if (progress.creator !== wallet) continue;
          const proposal = await readProposal(client, progress, 'finalized');
          const evidence = await Promise.all(progress.milestones.map((step) =>
            readEvidence(client, progress, step).catch(() => { unavailable = true; return null; })));
          const receipts: Activity[] = [];
          for (const step of progress.milestones.filter(({ status }) => status === 'paid')) {
            try {
              const items = await readCampaignMilestoneReceipts(client, step.index);
              if (!items.some(({ kind }) => kind === 'release')) unavailable = true;
              receipts.push(...items);
            } catch { unavailable = true; }
          }
          valid.push({ id, proposal, progress, evidence, receipts });
        } catch { unavailable = true; }
      }
      if (live) { setEntries(valid); setTotal(ids.length); setPartial(unavailable); }
    }
    void load(network, owner).catch((failure: unknown) => { if (live) setError(explainError(failure)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [owner, network, limit, sharedHighlights, retry]);

  function search(event: FormEvent) {
    event.preventDefault();
    try { window.location.assign(`/portafolio/${new PublicKey(input.trim()).toBase58()}`); }
    catch { setError('Ingresa una dirección de Solana válida.'); }
  }

  async function share() {
    const base = new URL(`/portafolio/${owner}`, window.location.origin);
    try {
      await navigator.clipboard.writeText(addHighlight(base, highlights.filter((id) => entries.some((entry) => entry.id === id))));
      setCopied(true);
    } catch { setError('No pudimos copiar el enlace.'); }
  }

  return <main className="page workspace-page portfolio-page" id="contenido">
    <a className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" />Inicio</a>
    <div className="workspace-heading">
      <div><h1>Portafolio</h1><p>{owner ? <a className="inline-link" href={explorer('address', owner)} target="_blank" rel="noreferrer">{shortAddress(owner)} <ArrowUpRight size={16} aria-hidden="true" /></a> : 'Consulta las campañas, entregables y recibos de una wallet de Devnet.'}</p></div>
      {owner ? <button type="button" className="button button-secondary" onClick={() => { void share(); }}>
        <Link2 size={16} aria-hidden="true" />{copied ? 'Enlace copiado' : 'Compartir portafolio'}
      </button> : address ? <a className="button button-secondary" href={`/portafolio/${address}`}>Abrir mi portafolio</a>
        : <button type="button" className="button button-secondary" onClick={connect}>Conectar wallet</button>}
    </div>
    <form className="workspace-card portfolio-search" onSubmit={search}>
      <label className="field">Wallet de Solana<input autoComplete="off" required maxLength={44} value={input} onChange={(event) => setInput(event.target.value)} /></label>
      <button className="button button-primary" type="submit">Consultar</button>
    </form>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {owner && (busy ? <p className="field-help" role="status">Consultando proyectos y evidencias…</p> : <>
      {editable && entries.length > 0 && <p className="field-help">Selecciona hasta cinco campañas para destacarlas en el enlace que compartas.</p>}
      {partial && <p className="notice" role="status">Algunas campañas, evidencias o firmas siguen pendientes de verificación.</p>}
      {(error || partial) && <button type="button" className="button button-secondary" onClick={() => setRetry((n) => n + 1)}>Reintentar consulta</button>}
      {!entries.length && !error && !partial && <p className="workspace-card">Aún no hay campañas verificadas para esta wallet.</p>}
      <div className="portfolio-entries">{entries.map(({ id, proposal, progress, evidence, receipts }) => <article key={id} className="workspace-card">
        <div className="portfolio-title">
          <div><h2><a href={campaignUrl(id)}>{proposal.title}</a></h2><p className="field-help">{proposal.team}</p></div>
          {progress.status === 'completed' && <span className="portfolio-paid"><CircleCheck size={16} aria-hidden="true" />Completada</span>}
        </div>
        {editable && <label className="portfolio-highlight"><input type="checkbox" checked={highlights.includes(id)} disabled={highlights.length >= 5 && !highlights.includes(id)}
          onChange={(event) => {
            const checked = event.target.checked;
            setHighlights((previous) => checked ? [...previous, id] : previous.filter((item) => item !== id));
            setCopied(false);
          }} /> Destacar en el enlace</label>}
        <ol className="portfolio-milestones">{proposal.milestones.map((step, index) => {
          const recorded = progress.milestones[index];
          const proof = evidence[index];
          const approval = receipts.find((item) => item.kind === 'approval' && item.milestoneIndex === index);
          const payout = receipts.find((item) => item.kind === 'release' && item.milestoneIndex === index);
          return <li key={index}>
            <h3>{step.title}</h3><p>{step.deliverable}</p>
            {proof && <><EvidenceText note={proof.note} /><a className="inline-link" href={campaignUrl(id) + '#hitos'}>Ver evidencia en la campaña</a></>}
            <div className="portfolio-receipts">
              {approval && <a className="inline-link" href={explorer('tx', approval.signature)} target="_blank" rel="noreferrer">Aprobación <ArrowUpRight size={14} aria-hidden="true" /></a>}
              {payout && <a className="inline-link" href={explorer('tx', payout.signature)} target="_blank" rel="noreferrer">Pago · {token(recorded.amount)} tokens <ArrowUpRight size={14} aria-hidden="true" /></a>}
            </div>
          </li>;
        })}</ol>
      </article>)}</div>
      {total > limit && <button type="button" className="button button-secondary" onClick={() => setLimit((n) => n + 5)}>Ver más campañas</button>}
    </>)}
  </main>;
}
