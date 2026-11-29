import { useEffect, useState } from 'react';
import type { CampaignProposal } from '../shared/proposal';
import { campaignUrl, token, type Progress } from './campaign';
import { campaignDisplayStatus, refundedLabel } from './nextAction';
import { createClient, explainError, readCampaignAddresses, readProgress, readProposal, type Network } from './solana';

const filters = [
  { value: 'all', label: 'Todas' },
  { value: 'funding', label: 'En recaudación' },
  { value: 'active', label: 'En ejecución' },
  { value: 'completed', label: 'Completadas' },
  { value: 'refunded', label: refundedLabel },
] as const;
const labels: Record<string, string> = {
  funding: 'En recaudación', active: 'En ejecución', completed: 'Completada', refunding: 'En reembolso',
};
type Entry = { id: string; progress: Progress; proposal: CampaignProposal };

export function Catalog({ network }: { network: Network }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]['value']>('all');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [partial, setPartial] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    setPartial(false);
    async function load() {
      const ids = await readCampaignAddresses(network);
      const valid: Entry[] = [];
      let incomplete = false;
      for (let offset = 0; active && offset < ids.length; offset += 4) {
        const results = await Promise.allSettled(ids.slice(offset, offset + 4).map(async (id) => {
          const client = createClient(network, id);
          const progress = await readProgress(client, undefined, 'finalized');
          const proposal = await readProposal(client, progress, 'finalized');
          return { id, progress, proposal };
        }));
        for (const result of results) {
          if (result.status === 'fulfilled') valid.push(result.value);
          else incomplete = true;
        }
      }
      if (active) {
        setEntries(valid.sort((a, b) => b.progress.fundingDeadline - a.progress.fundingDeadline || a.id.localeCompare(b.id)));
        setPartial(incomplete);
      }
    }
    void load().catch((failure: unknown) => { if (active) setError(explainError(failure)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [network, retry]);

  const visible = entries.filter(({ progress }) => filter === 'all' || campaignDisplayStatus(progress) === filter);
  return <main className="page workspace-page" id="contenido">
    <div className="workspace-heading"><div><h1>Explorar campañas</h1><p>Descubre proyectos y comprueba sus entregas en Solana Devnet.</p></div></div>
    <div className="catalog-filters" role="group" aria-label="Estado de campaña">
      {filters.map(({ value, label }) => <button className="button button-secondary" type="button" key={value}
        aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>
    {busy ? <p role="status">Verificando campañas en Devnet…</p> : <>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      {partial && <p role="status" className="notice">Algunas campañas no pudieron verificarse.</p>}
      {(error || partial) && <button type="button" className="button button-secondary" onClick={() => setRetry((n) => n + 1)}>Reintentar consulta</button>}
      {!error && !visible.length && <p className="workspace-card">{filter === 'all' ? 'Aún no hay campañas verificadas disponibles.' : 'No hay campañas con este estado.'}</p>}
      <div className="catalog-grid">
        {visible.map(({ id, progress, proposal }) => <article className="workspace-card catalog-card" key={id}>
          {campaignDisplayStatus(progress) === 'refunded'
            ? <span className="status status-refunded">{refundedLabel}</span>
            : <span className="field-help">{labels[progress.status] ?? 'Estado en Devnet'}</span>}
          <h2><a className="inline-link" href={campaignUrl(id)}>{proposal.title}</a></h2>
          <p>{proposal.team}</p>
          <p><strong>{token(progress.contributed)} de {token(progress.target)} SPL de prueba</strong> aportados</p>
          {progress.status === 'active' && <p>Hito activo · {proposal.milestones[progress.activeMilestone]?.title}</p>}
        </article>)}
      </div>
    </>}
  </main>;
}
