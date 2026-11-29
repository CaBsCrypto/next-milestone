import { useEffect, useState } from 'react';
import { ChartNoAxesColumnIncreasing, ExternalLink } from 'lucide-react';
import type { ForecastChoice, ForecastResult, ForecastSummary } from '../shared/forecast';
import { explorer, formatDeadline, type Milestone } from './campaign';
import { explainError, type BrowserWallet } from './solana';
import { recordForecast } from './uploads';

const description: Record<ForecastResult, string> = {
  open: 'Pronósticos abiertos',
  waiting: 'Pendiente de resolución',
  yes: 'Resultado: entrega puntual',
  no: 'Resultado: entrega tardía o hito cancelado',
  unverifiable: 'Sin resultado verificable',
};

export function Forecast({ campaignId, nonce, milestone, wallet, address, connect }: {
  campaignId: string; nonce: bigint; milestone: Milestone; wallet: BrowserWallet | null; address: string; connect: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [summary, setSummary] = useState<ForecastSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const { signal } = controller;
    const query = new URLSearchParams({ campaign: campaignId, milestone: String(milestone.index) });
    if (address) query.set('wallet', address);
    setSummary(null);
    setError('');
    void fetch('/api/pronosticos?' + query, { signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('No se pudieron consultar los pronósticos.');
        const data = await response.json() as ForecastSummary;
        if (!signal.aborted) setSummary(data);
      }).catch((failure: unknown) => { if (!signal.aborted) setError(explainError(failure)); });
    return () => controller.abort();
  }, [expanded, campaignId, milestone.index, milestone.status, address, refresh]);

  async function choose(choice: ForecastChoice) {
    if (summary?.state !== 'open' || summary.choice || !wallet?.signMessage || busy) return;
    setBusy(true);
    setError('');
    try {
      await recordForecast(wallet, { campaignId, nonce: nonce.toString(), milestoneIndex: milestone.index, choice });
      setSummary(null);
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(explainError(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!milestone.hardDeadline) return null;
  return <details className="forecast-panel" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary><ChartNoAxesColumnIncreasing size={17} aria-hidden="true" />Pronóstico del hito {milestone.index + 1}</summary>
    <p>¿La versión que se apruebe se entregará antes del plazo original?</p>
    {summary ? <>
      <p className="forecast-state">{description[summary.state]}</p>
      {summary.deadline && <p className="field-help">Plazo original · {formatDeadline(summary.deadline)}</p>}
      <div className="forecast-totals"><span>Sí <strong>{summary.yes}</strong></span><span>No <strong>{summary.no}</strong></span></div>
      {summary.choice && <p role="status">Tu pronóstico · <strong>{summary.choice === 'yes' ? 'Sí' : 'No'}</strong>{summary.point !== null && ` · ${summary.point} punto${summary.point === 1 ? '' : 's'}`}</p>}
      {summary.state === 'open' && !summary.choice && (
        address ? <div className="workspace-actions">
          <button className="button button-secondary" disabled={busy || !wallet?.signMessage} onClick={() => { void choose('yes'); }}>Sí</button>
          <button className="button button-secondary" disabled={busy || !wallet?.signMessage} onClick={() => { void choose('no'); }}>No</button>
        </div> : <button className="button button-secondary" onClick={connect}>Conectar wallet para pronosticar</button>
      )}
      {summary.deliverySignature && <a className="inline-link" href={explorer('tx', summary.deliverySignature)} target="_blank" rel="noreferrer">
        Ver entrega aprobada <ExternalLink size={14} aria-hidden="true" />
      </a>}
      <p className="field-help">Un pronóstico por wallet. Cada acierto vale un punto de prueba sin canje.</p>
    </> : !error && <p className="field-help" role="status">Consultando Devnet…</p>}
    {error && <div className="workspace-actions"><p className="field-error" role="alert">{error}</p>
      <button className="button button-secondary" onClick={() => setRefresh((value) => value + 1)}>Actualizar</button></div>}
  </details>;
}
