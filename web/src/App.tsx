import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, BadgeCheck, Check, CircleAlert,
  ExternalLink, FileCheck2, Link2, Megaphone, Plus, RefreshCw, Wallet,
} from 'lucide-react';
import type { CampaignProposal } from '../shared/proposal';
import type { MilestoneEvidence } from '../shared/evidence';
import { CampaignFlow } from './CampaignFlow';
import { CampaignNextStep } from './CampaignNextStep';
import { Catalog } from './Catalog';
import { EnglishDemo } from './EnglishDemo';
import { campaignUrl, evidenceLink, exampleCampaign, explorer, formatDeadline, shortAddress, token, type Activity, type Milestone, type Progress } from './campaign';
import { Creator } from './Creator';
import { EvidenceText } from './EvidenceText';
import { Forecast } from './Forecast';
import { IdeasWorkspace } from './IdeasWorkspace';
import { Portfolio } from './Portfolio';
import { Pilot } from './Pilot';
import { campaignDisplayStatus, refundedLabel } from './nextAction';
import {
  createClient, explainError, isPendingSignature, loadNetwork, readActivity, readCampaignMilestoneReceipts, readEvidence, readPendingSignature, readProgress, readProposal, sendAction,
  type Action, type BrowserWallet, type Client, type Network, type PendingSignature,
} from './solana';
import { WalletActions } from './WalletActions';

type Route = { page: 'home' | 'create' | 'ideas' | 'pilot' | 'catalog' | 'demo' | 'missing' } | { page: 'campaign'; address: string } | { page: 'portfolio'; owner?: string };
type Notice = { text: string; tone: 'pending' | 'success' | 'error'; signature?: string };
type HistoryRequest = 'recent' | 'older';

const statusLabels: Record<string, string> = {
  funding: 'Recaudando', active: 'En ejecución', refunding: 'En reembolso', completed: 'Completada',
  refunded: refundedLabel,
  pending: 'Pendiente', executing: 'En ejecución', review: 'En revisión', objection: 'En objeciones', resolving: 'En disputa',
  grace: 'En subsanación', payable: 'Listo para pagar', paid: 'Pagado', cancelled: 'Cancelado',
};

const movementKinds = {
  publication: { label: 'Campaña publicada', icon: Megaphone, prefix: '', tone: 'update' },
  contribution: { label: 'Aporte recibido', icon: ArrowDownLeft, prefix: '+', tone: 'in' },
  evidence: { label: 'Evidencia entregada', icon: FileCheck2, prefix: '', tone: 'update' },
  approval: { label: 'Hito aprobado', icon: BadgeCheck, prefix: '', tone: 'in' },
  release: { label: 'Pago al equipo', icon: ArrowUpRight, prefix: '−', tone: 'out' },
  refund: { label: 'Devolución reclamada', icon: ArrowLeftRight, prefix: '−', tone: 'refund' },
};

const protocolMessage = 'La publicación en Devnet estará disponible cuando se configure el programa y su token de prueba.';

function getRoute(): Route {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/piloto') return { page: 'pilot' };
  if (path === '/crear') return { page: 'create' };
  if (path === '/ideas') return { page: 'ideas' };
  if (path === '/campanas') return { page: 'catalog' };
  if (path === '/demo') return { page: 'demo' };
  if (path === '/portafolio') return { page: 'portfolio' };
  const owner = /^\/portafolio\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(path)?.[1];
  if (owner) return { page: 'portfolio', owner };
  const campaign = /^\/campanas\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(path)?.[1];
  if (campaign) return { page: 'campaign', address: campaign };
  return { page: path === '/' ? 'home' : 'missing' };
}

function loadPending(address: string): PendingSignature | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(`next-milestone:pending:${address}`) ?? 'null') as PendingSignature | null;
    return isPendingSignature(data) ? data : null;
  } catch {
    return null;
  }
}

function useWallet() {
  const [provider, setProvider] = useState<BrowserWallet | null>(() => window.phantom?.solana ?? window.solana ?? null);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!provider) return;
    let active = true;
    const change = () => { if (active) setAddress(provider.publicKey?.toBase58() ?? ''); };
    const disconnect = () => { if (active) setAddress(''); };
    provider.on?.('accountChanged', change);
    provider.on?.('disconnect', disconnect);
    void provider.connect({ onlyIfTrusted: true }).then(change).catch(() => undefined);
    return () => {
      active = false;
      provider.off?.('accountChanged', change);
      provider.off?.('disconnect', disconnect);
    };
  }, [provider]);

  async function toggle() {
    if (busy) return;
    setError('');
    const wallet = provider ?? window.phantom?.solana ?? window.solana;
    if (!wallet) { setError('Abre Next Milestone con Phantom y activa Solana Devnet para conectar tu wallet.'); return; }
    setBusy(true);
    try {
      if (address) { await wallet.disconnect(); setAddress(''); }
      else setAddress((await wallet.connect()).publicKey.toBase58());
      setProvider(wallet);
    } catch (failure) { setError(explainError(failure)); }
    finally { setBusy(false); }
  }

  return { provider, address, error, busy, toggle };
}

export function App() {
  const route = getRoute();
  const wallet = useWallet();
  const needsNetwork = route.page === 'demo' || route.page === 'pilot' || route.page === 'create' || route.page === 'campaign' || route.page === 'catalog' || route.page === 'portfolio' && !!route.owner;
  const [network, setNetwork] = useState<Network | null>(null);
  const [loading, setLoading] = useState(needsNetwork);
  const [loadError, setLoadError] = useState('');
  const [networkRetry, setNetworkRetry] = useState(0);

  useEffect(() => {
    if (!needsNetwork) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    void loadNetwork().then((data) => {
      if (active) setNetwork(data);
    }).catch((failure) => {
      if (active) setLoadError(explainError(failure));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [needsNetwork, networkRetry]);

  useEffect(() => {
    const titles: Partial<Record<Route['page'], string>> = { create: 'Crea tu campaña', ideas: 'Mis ideas', portfolio: 'Portafolio', catalog: 'Explorar campañas' };
    const title = titles[route.page];
    document.title = title ? `${title} | Next Milestone` : 'Next Milestone | Crowdfunding por hitos';
  }, [route.page]);

  if (route.page === 'demo') return <EnglishDemo network={network} loading={loading} retry={() => setNetworkRetry((n) => n + 1)} />;
  const networkMessage = loadError || (!network && !loading ? protocolMessage : '');
  const connect = () => { void wallet.toggle(); };
  let screen: ReactNode;
  if (route.page === 'create') screen = <Creator network={network} networkMessage={networkMessage} address={wallet.address} wallet={wallet.provider} connect={connect} />;
  else if (route.page === 'pilot') screen = <Pilot network={network} message={networkMessage} />;
  else if (route.page === 'ideas') screen = <IdeasWorkspace address={wallet.address} />;
  else if (route.page === 'catalog') screen = network ? <Catalog network={network} />
    : <main className="page workspace-page" id="contenido">
      <h1>Explorar campañas</h1>
      <p role={loading ? 'status' : 'alert'}>{loading ? 'Conectando con Devnet…' : networkMessage}</p>
      {!loading && <button type="button" className="button button-secondary" onClick={() => setNetworkRetry((n) => n + 1)}>Reintentar consulta</button>}
    </main>;
  else if (route.page === 'portfolio') screen = route.owner && !network && !loading
    ? <PageMessage title="Portafolio en Solana Devnet" text={networkMessage} />
    : <Portfolio owner={route.owner} address={wallet.address} network={network} connect={connect} />;
  else if (route.page === 'campaign') screen = network
    ? <CampaignPage key={route.address} network={network} id={route.address} address={wallet.address} wallet={wallet.provider} connect={connect} />
    : <PageMessage title={loading ? 'Cargando campaña' : 'Campaña en Solana Devnet'} text={loading ? 'Consultando la configuración de la red.' : networkMessage} />;
  else if (route.page === 'missing') screen = <PageMessage title="Página no encontrada" text="En el inicio puedes crear y compartir tu propia campaña." />;
  else screen = <Home />;

  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="Inicio de Next Milestone"><img src="/favicon.svg" width="36" height="36" alt="" /><span>Next<span className="brand-accent">Milestone</span></span></a>
          <nav className="main-nav" aria-label="Principal">
            <a href="/#como-funciona">Cómo funciona</a>
            <a href="/campanas" aria-current={route.page === 'catalog' ? 'page' : undefined}>Explorar campañas</a>
            <a href="/demo" lang="en">English demo</a>
            <a href="/ideas" aria-current={route.page === 'ideas' ? 'page' : undefined}>Mis ideas</a>
            <a href="/crear" aria-current={route.page === 'create' ? 'page' : undefined}>Crear campaña</a>
            <a href={wallet.address ? `/portafolio/${wallet.address}` : '/portafolio'} aria-current={route.page === 'portfolio' ? 'page' : undefined}>Portafolio</a>
          </nav>
          <div className="header-controls"><span className="network"><span />Solana Devnet</span><button className="button button-wallet" type="button" onClick={connect} disabled={wallet.busy} aria-label={wallet.address ? `Desconectar wallet ${wallet.address}` : 'Conectar wallet'}><Wallet size={16} aria-hidden="true" />{wallet.address ? shortAddress(wallet.address) : 'Conectar wallet'}</button></div>
        </div>
      </header>
      {wallet.error && <div className="page-width notice notice-error top-notice" role="alert"><CircleAlert size={17} aria-hidden="true" />{wallet.error}</div>}
      {screen}
      <footer className="site-footer"><div className="page-width"><a href="/">Next Milestone</a><span>Campañas en Solana Devnet</span></div></footer>
    </>
  );
}

function Home() {
  return (
    <main className="page home-page" id="contenido">
      <section className="home-hero">
        <div className="home-copy">
          <span className="product-caption"><span />Crowdfunding en Solana</span>
          <h1>Financia tu proyecto por hitos.</h1>
          <p>Reúne aportes para construir tu proyecto. Los fondos quedan en una bóveda en Solana y se liberan por cada entrega aprobada.</p>
          <div className="hero-actions">
            <a href="/crear" className="button button-primary hero-cta"><Plus size={20} aria-hidden="true" />Crear campaña<ArrowRight className="cta-arrow" size={19} aria-hidden="true" /></a>
            <a href="/campanas" className="button button-secondary hero-cta">Explorar campañas <ArrowRight size={17} aria-hidden="true" /></a>
          </div>
        </div>
        <CampaignFlow />
      </section>
      <section className="home-roles" aria-labelledby="home-roles-title">
        <h2 id="home-roles-title">Qué obtienes al participar</h2>
        <div className="home-role-grid">
          <article>
            <h3>Equipo creador</h3>
            <strong>Financia tu idea y cobra por cada entrega aprobada.</strong>
            <p>Publica tu pitch, define los hitos y presenta la evidencia de tu trabajo.</p>
            <a className="inline-link" href="/crear">Crear mi campaña <ArrowRight size={16} aria-hidden="true" /></a>
          </article>
          <article>
            <h3>Aportante</h3>
            <strong>Apoya proyectos con entregas y pagos verificables.</strong>
            <p>Consulta los hitos antes de aportar. Si vence el plazo sin alcanzar la meta, puedes reclamar tu aporte.</p>
            <a className="inline-link" href="/campanas">Buscar un proyecto <ArrowRight size={16} aria-hidden="true" /></a>
          </article>
          <article>
            <h3>Revisor</h3>
            <strong>Decide con criterios de entrega y evidencia verificable.</strong>
            <p>Si te designan, revisa la versión vigente y pide una corrección o aprueba el hito. Tu decisión queda registrada en Solana.</p>
            <a className="inline-link" href={`${campaignUrl(exampleCampaign)}#hitos`}>Ver un hito de ejemplo <ArrowRight size={16} aria-hidden="true" /></a>
          </article>
        </div>
        <p className="home-visitor">Como visitante puedes leer evidencias y abrir comprobantes sin conectar una wallet.</p>
      </section>
    </main>
  );
}

function PageMessage({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <main className="page message-page" id="contenido"><a className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" />Inicio</a><h1>{title}</h1><p>{text}</p>{action}</main>;
}

function CampaignPage({ network, id, address, wallet, connect }: { network: Network; id: string; address: string; wallet: BrowserWallet | null; connect: () => void }) {
  const client = useMemo(() => {
    try { return createClient(network, id); } catch { return null; }
  }, [network, id]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [proposal, setProposal] = useState<CampaignProposal | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState('');
  const [proposalError, setProposalError] = useState('');
  const [historyError, setHistoryError] = useState<HistoryRequest | null>(null);
  const [historyLoading, setHistoryLoading] = useState<HistoryRequest | null>(null);
  const [historyChecked, setHistoryChecked] = useState(false);
  const [hasOlderMovements, setHasOlderMovements] = useState(false);
  const [readFor, setReadFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => loadPending(id));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [copied, setCopied] = useState(false);
  const [evidenceJump, setEvidenceJump] = useState<{ index: number } | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const fetchSequence = useRef(0);
  const historyInFlight = useRef(false);
  const historyCursor = useRef<{ newest?: string; older?: string }>({});
  const initialHash = useRef(window.location.hash);
  const campaignVisible = progress !== null;
  const position = useRef(address);
  position.current = address;

  const loadMovements = useCallback(async (request: HistoryRequest = 'recent') => {
    const { newest, older } = historyCursor.current;
    if (!client || historyInFlight.current || request === 'older' && !older) return;
    historyInFlight.current = true;
    setHistoryLoading(request);
    try {
      if (request === 'older') {
        const page = await readActivity(client, { before: older });
        historyCursor.current.older = page.nextCursor;
        setActivities((items) => [...items, ...page.items]);
      } else {
        const first = await readActivity(client, { until: newest });
        const recent = [...first.items];
        if (newest) {
          // Catch up to the previous most recent signature, even after several pages of new activity.
          for (let before = first.nextCursor; before;) {
            const page = await readActivity(client, { before, until: newest });
            recent.push(...page.items);
            before = page.nextCursor;
          }
        } else {
          historyCursor.current.older = first.nextCursor;
        }
        historyCursor.current.newest = first.newestSignature ?? newest;
        if (recent.length) setActivities((items) => [...recent, ...items]);
      }
      setHasOlderMovements(!!historyCursor.current.older);
      setHistoryError((previous) => previous === request ? null : previous);
    } catch {
      setHistoryError(request);
    } finally {
      historyInFlight.current = false;
      setHistoryChecked(true);
      setHistoryLoading(null);
    }
  }, [client]);

  const refresh = useCallback(async () => {
    if (!client) return false;
    const sequence = ++fetchSequence.current;
    try {
      const reader = position.current;
      const next = await readProgress(client, reader || undefined);
      if (sequence !== fetchSequence.current) return false;
      setProgress(next);
      setReadFor(reader);
      setReadError('');
      const current = () => sequence === fetchSequence.current;
      void loadMovements();
      await readProposal(client, next).then((data) => { if (current()) { setProposal(data); setProposalError(''); } }).catch((failure: unknown) => {
        if (current()) { setProposal(null); setProposalError(explainError(failure)); }
      });
      return current();
    } catch (failure) {
      if (sequence === fetchSequence.current) setReadError(explainError(failure));
      return false;
    } finally {
      if (sequence === fetchSequence.current) setLoading(false);
    }
  }, [client, loadMovements]);

  useEffect(() => {
    if (!client) { setLoading(false); return; }
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 18_000);
    const clock = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1_000);
    return () => { fetchSequence.current++; window.clearInterval(timer); window.clearInterval(clock); };
  }, [client, refresh, address]);

  useEffect(() => {
    if (proposal) document.title = `${proposal.title} | Next Milestone`;
  }, [proposal]);

  useEffect(() => {
    const hash = initialHash.current;
    if (!campaignVisible || loading || !['#hitos', '#participacion', '#movimientos'].includes(hash) || window.location.hash !== hash) return;
    const frame = window.requestAnimationFrame(() => {
      initialHash.current = '';
      const section = document.getElementById(hash.slice(1));
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [campaignVisible, loading]);

  const remember = useCallback((entry: PendingSignature | null) => {
    setPending(entry);
    try {
      const key = `next-milestone:pending:${id}`;
      if (entry) sessionStorage.setItem(key, JSON.stringify(entry));
      else sessionStorage.removeItem(key);
    } catch { /* The current tab still tracks the transaction. */ }
  }, [id]);

  useEffect(() => {
    if (!client || !pending || busy) return;
    let active = true;
    const check = async () => {
      try {
        const status = await readPendingSignature(client, pending);
        if (!active || status === 'pending' || !await refresh() || !active) return;
        remember(null);
        setNotice({
          tone: status === 'confirmed' ? 'success' : 'error', signature: pending.signature,
          text: status === 'confirmed' ? 'Transacción confirmada.' : status === 'expired' ? 'La firma venció. Ya puedes volver a intentarlo.' : 'Solana rechazó la transacción.',
        });
      } catch { /* Keep the pending action until Devnet responds. */ }
    };
    void check();
    const timer = window.setInterval(() => { void check(); }, 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [client, pending, busy, refresh, remember]);

  async function execute(action: Action) {
    if (!client || !wallet || !address || readFor !== address || !progress || readError || busy || pending) return;
    if (action.kind === 'contribute' && (!proposal || proposalError)) return;
    setBusy(true);
    setNotice({ text: 'Esperando firma en tu wallet.', tone: 'pending' });
    let signature: string | undefined;
    try {
      if (action.kind === 'contribute') await readProposal(client, progress);
      if (action.kind === 'approveAndRelease' || action.kind === 'review' && action.decision === 'approve') {
        const milestone = progress.milestones[action.index];
        if (!milestone || milestone.evidenceVersion !== action.version || !await readEvidence(client, progress, milestone)) {
          throw new Error('Actualiza el hito y verifica la evidencia registrada antes de aprobar.');
        }
      }
      signature = await sendAction(client, wallet, address, progress, action, (entry) => {
        signature = entry.signature;
        remember(entry);
        setNotice({ text: 'Confirmando en Solana.', tone: 'pending', signature });
      });
      if (await refresh()) remember(null);
      setNotice({ text: 'Transacción confirmada.', tone: 'success', signature });
    } catch (failure) {
      await refresh();
      setNotice({ text: explainError(failure), tone: 'error', signature });
    } finally { setBusy(false); }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(new URL(campaignUrl(id), window.location.origin).href); setCopied(true); }
    catch { setCopied(false); }
  }

  if (!client || !progress) return <PageMessage title={loading ? 'Cargando campaña' : 'Campaña no disponible'} text={loading ? 'Consultando el estado del programa en Solana.' : readError || 'Revisa la dirección en el enlace que recibiste.'} action={client && !loading && <button type="button" className="button button-secondary" onClick={() => { void refresh(); }}>Actualizar</button>} />;

  const completion = progress.target ? Number(progress.contributed * 100n / progress.target) : 0;
  const video = evidenceLink(proposal?.videoUrl ?? '');
  return (
    <main className="page campaign-page" id="contenido">
      <a className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" />Next Milestone</a>
      {readError && <div className="notice notice-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{readError}</div>}
      {proposalError && <div className="notice notice-error" role="alert"><CircleAlert size={17} aria-hidden="true" /><span>La propuesta no pudo verificarse. Los nuevos aportes están pausados. {proposalError}</span></div>}
      <div className="campaign-layout">
        <div className="campaign-content">
          <section className="campaign-intro" aria-labelledby="campaign-title">
            <div className="campaign-flags"><Status state={campaignDisplayStatus(progress)} />{id === exampleCampaign && <span className="status status-example">Campaña de ejemplo · Devnet</span>}</div>
            <h1 id="campaign-title">{proposal?.title || 'Campaña en Solana'}</h1>
            {proposal?.team && <p className="byline">Por {proposal.team} · <a className="inline-link" href={`/portafolio/${progress.creator}`}>Ver portafolio <ArrowUpRight size={14} aria-hidden="true" /></a></p>}
            <CampaignNextStep progress={progress} proposal={proposal} now={now} address={readFor === address ? address : ''} contributionAvailable={!!proposal && !proposalError} />
            {video && <video className="campaign-video" src={video} controls playsInline preload="metadata" aria-label="Video de la campaña" />}
            {proposal && <p className="speech">{proposal.speech}</p>}
          </section>
          <section className="wallet-card campaign-participation" id="participacion" aria-labelledby="participacion-title" tabIndex={-1}>
            <h2 id="participacion-title">Tu participación</h2>
            {!address || !wallet ? <><p className="field-help">Conecta tu wallet de Devnet para ver las acciones disponibles según tu rol.</p><button type="button" className="button button-primary" onClick={connect}><Wallet size={17} aria-hidden="true" />Conectar wallet</button><a className="inline-link" href="#hitos">Consultar evidencias y comprobantes sin wallet</a></>
              : readFor === address ? <WalletActions progress={progress} address={address} wallet={wallet} campaignId={id} now={now} busy={busy || !!pending || !!readError} allowContribution={!!proposal && !proposalError} execute={execute} showEvidence={(index) => setEvidenceJump({ index })} />
              : <p className="field-help" role="status">Actualizando la participación de tu wallet.</p>}
            {(notice || pending) && <div className={`notice transaction-notice notice-${pending ? 'pending' : notice?.tone || 'pending'}`} role="status">{pending && notice?.tone === 'error' ? 'Comprobando la firma pendiente en Solana.' : notice?.text || 'Comprobando la firma pendiente.'} {(notice?.signature || pending?.signature) && <a href={explorer('tx', notice?.signature || pending!.signature)} target="_blank" rel="noreferrer">Ver firma</a>}</div>}
          </section>
          <section className="campaign-milestones" aria-labelledby="milestones-title" id="hitos" tabIndex={-1}>
            <h2 id="milestones-title">Hitos de la campaña</h2>
            <ol className="milestone-list">{progress.milestones.map((milestone) => <MilestoneCard
              key={`${milestone.index}-${milestone.evidenceVersion}-${milestone.evidenceHash}`}
              client={client} progress={progress} milestone={milestone} details={proposal?.milestones[milestone.index]}
              evidenceJump={evidenceJump?.index === milestone.index ? evidenceJump : undefined}
              lookupReceipt={historyChecked} payment={activities.find((activity) => activity.kind === 'release' && activity.milestoneIndex === milestone.index)}>
              {proposal && <Forecast campaignId={id} nonce={progress.nonce} milestone={milestone} address={address} wallet={wallet} connect={connect} />}
            </MilestoneCard>)}</ol>
          </section>
          <section className="movement-section" aria-labelledby="movements-title" id="movimientos" tabIndex={-1}>
            <div><h2 id="movements-title">Movimientos en Solana</h2><a className="inline-link" href={explorer('address', id)} target="_blank" rel="noreferrer">Ver historial en Explorer <ExternalLink size={14} aria-hidden="true" /></a></div>
            {historyError && <p className="field-help" role="status">No pudimos {historyError === 'older' ? 'cargar los movimientos anteriores' : 'actualizar el historial'}.</p>}
            {activities.length > 0 && <ul className="movement-list">{activities.map((activity) => <Movement key={`${activity.signature}-${activity.instructionIndex}`} activity={activity} />)}</ul>}
            {!activities.length && !historyError && <p className="field-help" role="status">
              {historyLoading ? 'Consultando los movimientos en Solana…' : 'Los movimientos finalizados aparecerán aquí.'}
            </p>}
            {hasOlderMovements && <button className="button button-secondary movement-more" type="button" disabled={!!historyLoading} onClick={() => { void loadMovements('older'); }}>
              {historyLoading === 'older' ? 'Cargando…' : 'Cargar más movimientos'}
            </button>}
            {historyError === 'recent' && <button className="button button-secondary movement-more" type="button" disabled={!!historyLoading} onClick={() => { void loadMovements(); }}>
              Reintentar
            </button>}
          </section>
        </div>
        <aside className="campaign-sidebar" aria-label="Financiamiento y acciones">
          <section className="funding-card">
            <h2>Meta de financiamiento</h2>
            <div className="funding-amount"><strong>{token(progress.contributed)}</strong><span>de {token(progress.target)} tokens</span></div>
            <progress value={completion} max={100} aria-label="Progreso de recaudación" />
            <div className="funding-progress"><span>{completion}% de la meta</span><span>{progress.contributorCount} {progress.contributorCount === 1 ? 'aportante' : 'aportantes'}</span></div>
            <dl className="funding-details"><div><dt>Pagado al equipo</dt><dd>{token(progress.paid)}</dd></div><div><dt>Devuelto</dt><dd>{token(progress.refunded)}</dd></div><div><dt>En la bóveda</dt><dd>{token(progress.contributed - progress.paid - progress.refunded)}</dd></div></dl>
            <p className="field-help">Cierre de recaudación el {formatDeadline(progress.fundingDeadline)}</p>
            <button type="button" className="button button-secondary copy-link" onClick={() => { void copyLink(); }}>{copied ? <Check size={17} aria-hidden="true" /> : <Link2 size={17} aria-hidden="true" />}{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
          </section>
          <section className="wallet-card roles-card">
            <h2>Responsables</h2><dl><div><dt>Equipo</dt><dd><a href={explorer('address', progress.creator)} target="_blank" rel="noreferrer" title={progress.creator}>{shortAddress(progress.creator)}</a></dd></div><div><dt>Revisor</dt><dd><a href={explorer('address', progress.reviewer)} target="_blank" rel="noreferrer" title={progress.reviewer}>{shortAddress(progress.reviewer)}</a></dd></div></dl>
            <button className="text-button" type="button" onClick={() => { void refresh(); }}><RefreshCw size={14} aria-hidden="true" />Actualizar estado</button>
          </section>
        </aside>
      </div>
    </main>
  );
}

function Status({ state }: { state: string }) {
  return <span className={`status status-${state}`}>{statusLabels[state] ?? 'En consulta'}</span>;
}

function MilestoneCard({ client, progress, milestone, details, payment, lookupReceipt, evidenceJump, children }: {
  client: Client; progress: Progress; milestone: Milestone; details?: CampaignProposal['milestones'][number]; payment?: Activity; lookupReceipt: boolean; evidenceJump?: { index: number }; children?: ReactNode;
}) {
  const [evidence, setEvidence] = useState<MilestoneEvidence | null>(null);
  const [error, setError] = useState(false);
  const [evidenceRetry, retryEvidence] = useState(0);
  const [receipt, setReceipt] = useState<Activity | null>(null);
  const [receiptPending, setReceiptPending] = useState(true);
  const [receiptRetry, retryReceipt] = useState(0);
  const evidencePanel = useRef<HTMLDivElement>(null);
  const handledJump = useRef<typeof evidenceJump>(undefined);
  useEffect(() => {
    if (!evidenceJump || handledJump.current === evidenceJump || !evidencePanel.current) return;
    const panel = evidencePanel.current;
    const details = panel.querySelector('details');
    const summary = details?.querySelector('summary');
    if (details) details.open = true;
    (summary ?? panel).focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'center' });
    if (details || error) handledJump.current = evidenceJump;
  }, [evidenceJump, evidence, error]);
  const paid = milestone.status === 'paid';
  const finalPayment = payment ?? receipt;
  const fingerprint = `${milestone.index}:${milestone.evidenceVersion}:${milestone.evidenceHash}:${milestone.evidenceUri}`;
  useEffect(() => {
    if (!milestone.evidenceVersion) return;
    let active = true;
    void readEvidence(client, progress, milestone).then((value) => {
      if (active) { setEvidence(value); setError(!value); }
    }).catch(() => { if (active) { setEvidence(null); setError(true); } });
    return () => { active = false; };
  // The fingerprint names the exact on-chain evidence revision.
  }, [client, fingerprint, evidenceRetry]);
  useEffect(() => {
    if (!paid || finalPayment || !lookupReceipt) return;
    let active = true;
    void readCampaignMilestoneReceipts(client, milestone.index).then((records) => {
      if (active) setReceipt(records.find((record) => record.kind === 'release') ?? null);
    }).catch(() => { if (active) setReceipt(null); }).finally(() => { if (active) setReceiptPending(false); });
    return () => { active = false; };
  }, [client, milestone.index, paid, finalPayment, lookupReceipt, receiptRetry]);
  const video = evidenceLink(evidence?.videoUrl ?? '');
  return (
    <li className="milestone-card">
      <span className={`milestone-number ${milestone.status === 'paid' ? 'milestone-done' : ''}`}>{milestone.status === 'paid' ? <Check size={18} aria-hidden="true" /> : milestone.index + 1}</span>
      <div className="milestone-body">
        <div className="milestone-heading"><h3>{details?.title || `Hito ${milestone.index + 1}`}</h3><Status state={milestone.status} /></div>
        {details && <><p>{details.deliverable}</p><p className="milestone-criteria"><strong>Criterio de aprobación</strong> {details.criteria}</p></>}
        {milestone.deadline > 0 && <p className="field-help">Plazo vigente hasta el {formatDeadline(milestone.deadline)}</p>}
        {milestone.status === 'pending' && progress.deliverySeconds >= 86400 && <p className="field-help">Entrega dentro de {Math.floor(progress.deliverySeconds / 86400)} días desde su activación.</p>}
        {(milestone.evidenceVersion > 0 || paid) && <div className="milestone-proof">
          {milestone.evidenceVersion > 0 && <div className="milestone-evidence" ref={evidencePanel} tabIndex={-1}>
            <strong>Evidencia de entrega</strong>
            {evidence ? <details className="evidence-details">
              <summary>Ver evidencia verificada</summary>
              <EvidenceText note={evidence.note} />
              {video && <video src={video} controls playsInline preload="metadata" aria-label={`Evidencia del hito ${milestone.index + 1}`} />}
            </details> : <p className="field-help" role="status">{error ? 'La evidencia registrada está pendiente de verificación.' : 'Verificando la evidencia registrada…'}</p>}
            {error && <button className="text-button" type="button" onClick={() => { setError(false); retryEvidence((value) => value + 1); }}>Reintentar evidencia</button>}
          </div>}
          {paid && <div className="milestone-payment">
            <strong>{token(finalPayment?.amount === undefined ? milestone.amount : BigInt(finalPayment.amount))} SPL pagados al equipo</strong>
            {finalPayment ? <><p>Pago finalizado en Solana Devnet.</p><a className="inline-link" href={explorer('tx', finalPayment.signature)} target="_blank" rel="noreferrer"
              aria-label={`Ver pago del hito ${milestone.index + 1} en Solana Explorer`}>Ver pago en Solana <ExternalLink size={14} aria-hidden="true" /></a></>
              : <><p className="field-help" role="status">{receiptPending ? 'Buscando la firma finalizada…' : 'La firma del pago está pendiente de verificación.'}</p>
                {!receiptPending && <button className="text-button" type="button" onClick={() => { setReceiptPending(true); retryReceipt((value) => value + 1); }}>Reintentar comprobante</button>}</>}
          </div>}
        </div>}
        {children}
      </div>
      <div className="milestone-amount"><strong>{token(milestone.amount)}</strong><span>tokens</span></div>
    </li>
  );
}

function Movement({ activity }: { activity: Activity }) {
  const movement = movementKinds[activity.kind];
  const Icon = movement.icon;
  const label = activity.milestoneIndex === undefined ? movement.label : `${movement.label} · Hito ${activity.milestoneIndex + 1}`;
  return (
    <li className="movement">
      <span className={`activity-icon movement-${movement.tone}`}><Icon size={17} aria-hidden="true" /></span>
      <div><strong>{label}</strong>{activity.timestamp !== undefined && <time dateTime={new Date(activity.timestamp * 1000).toISOString()}>{formatDeadline(activity.timestamp)}</time>}</div>
      <span className="movement-amount">{activity.amount !== undefined && <>{movement.prefix}{token(BigInt(activity.amount))}</>}</span>
      <a className="transaction-link" href={explorer('tx', activity.signature)} target="_blank" rel="noreferrer" aria-label={`Ver transacción de ${label} en Explorer`}><ExternalLink size={16} aria-hidden="true" /></a>
    </li>
  );
}
