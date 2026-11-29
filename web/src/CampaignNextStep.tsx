import { ArrowDownRight } from 'lucide-react';
import type { CampaignProposal } from '../shared/proposal';
import { formatDeadline, token, type Progress } from './campaign';
import { nextAction } from './nextAction';

const actions = {
  advance: ['El plazo venció. Aplica el vencimiento para conocer el siguiente estado.', 'Cualquier wallet'],
  submit: ['Presentar la evidencia del entregable.', 'Equipo creador'],
  correct: ['Presentar la evidencia corregida.', 'Equipo creador'],
  review: ['Revisar la versión actual de la evidencia.', 'Revisor'],
  object: ['Los aportantes pueden objetar antes del cierre de la ventana.', 'Aportantes'],
  resolve: ['Resolver la objeción para decidir cómo continúa el hito.', 'Árbitro'],
  release: ['Liberar el pago aprobado al equipo.', 'Cualquier wallet'],
} as const;

export function CampaignNextStep({ progress, proposal, now, contributionAvailable, address }: {
  progress: Progress; proposal: CampaignProposal | null; now: number; contributionAvailable: boolean; address: string;
}) {
  const action = nextAction(progress, now);
  if (!action) return null;
  const milestone = progress.milestones[progress.activeMilestone];
  const deliverable = proposal?.milestones[progress.activeMilestone];
  let lead: string;
  let description: string | undefined;
  let who: string | undefined;
  let deadline: number | undefined;
  let amount: bigint | undefined;
  let actionLink = true;

  switch (action) {
    case 'collect':
      lead = `Faltan ${token(progress.target - progress.contributed)} tokens para la meta`;
      description = contributionAvailable ? 'El primer hito empieza al completar la recaudación.' : 'La propuesta está pendiente de verificación.';
      who = 'Aportantes';
      deadline = progress.fundingDeadline;
      break;
    case 'activate':
      lead = 'Activar el primer hito';
      who = 'Cualquier wallet';
      break;
    case 'close':
      lead = 'Finalizar la recaudación';
      description = 'Al cerrar la campaña se habilitará la devolución para quienes aportaron.';
      who = 'Cualquier wallet';
      break;
    case 'complete':
      lead = `${token(progress.paid)} tokens pagados al equipo`;
      description = 'Los dos hitos están pagados. Sus recibos están junto a cada entrega.';
      actionLink = false;
      break;
    case 'claim':
      lead = `${token(progress.contributed - progress.paid - progress.refunded)} tokens pendientes de devolución`;
      description = 'Cada persona puede reclamar desde la wallet con la que aportó.';
      who = 'Aportantes';
      break;
    case 'refunded':
      lead = 'Devoluciones completadas';
      description = `${token(progress.refunded)} tokens devueltos a los aportantes.`;
      actionLink = false;
      break;
    default:
      lead = deliverable?.title || `Hito ${milestone.index + 1}`;
      description = actions[action][0];
      who = actions[action][1];
      deadline = milestone.deadline || undefined;
      amount = milestone.amount;
  }

  const contributor = !!progress.walletContribution;
  const canAct = address && (who === 'Cualquier wallet'
    || who === 'Equipo creador' && address === progress.creator
    || who === 'Revisor' && address === progress.reviewer
    || who === 'Árbitro' && address === progress.arbitrator
    || action === 'collect' && contributionAvailable
    || action === 'claim' && contributor && !progress.walletContribution?.claimed
    || action === 'object' && contributor && !milestone.disputeOpened);
  const label = !address ? 'Conectar wallet' : canAct ? {
    activate: 'Activar primer hito', close: 'Finalizar recaudación', collect: 'Preparar aporte', claim: 'Reclamar devolución',
    advance: 'Aplicar vencimiento', submit: 'Presentar evidencia', correct: 'Presentar corrección', review: 'Revisar evidencia',
    object: 'Objetar hito', resolve: 'Resolver objeción', release: 'Liberar pago', complete: '', refunded: '',
  }[action] : 'Ver tu participación';
  return <section className="campaign-next" aria-labelledby="campaign-next-title">
    <h2 id="campaign-next-title">Próximo paso</h2>
    <p className="campaign-next-lead">{lead}</p>
    {amount !== undefined && deliverable && <p className="campaign-next-detail">{deliverable.deliverable}</p>}
    {description && <p className="campaign-next-detail">{description}</p>}
    {(who || deadline || amount !== undefined) && <dl className="campaign-next-facts">
      {who && <div><dt>Quién actúa</dt><dd>{who}</dd></div>}
      {amount !== undefined && <div><dt>Monto del hito</dt><dd>{token(amount)} tokens</dd></div>}
      {deadline && <div><dt>{action === 'collect' ? 'Cierre' : 'Plazo del paso'}</dt><dd><time dateTime={new Date(deadline * 1000).toISOString()}>{formatDeadline(deadline)}</time></dd></div>}
    </dl>}
    {actionLink ? <a href="#participacion" className="inline-link">{label} <ArrowDownRight size={14} aria-hidden="true" /></a>
      : action === 'complete' ? <a href="#hitos" className="inline-link">Ver hitos y comprobantes <ArrowDownRight size={14} aria-hidden="true" /></a>
        : action === 'refunded' && <a href="#movimientos" className="inline-link">Ver comprobantes de devolución <ArrowDownRight size={14} aria-hidden="true" /></a>}
  </section>;
}
