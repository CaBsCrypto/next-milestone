import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, FilePlus2, NotebookPen, Plus } from 'lucide-react';
import { campaignUrl, shortAddress } from './campaign';
import { ideaIsReady, newIdea, readIdeas, writeIdea, type Idea, type IdeaMilestone } from './ideas';

export function IdeasWorkspace({ address }: { address: string }) {
  const [items, setItems] = useState<Idea[]>([]);
  const [draft, setDraft] = useState<Idea | null>(null);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try { setItems(readIdeas()); }
    catch { setError('El almacenamiento de borradores no está disponible en este navegador.'); }
  }, []);

  function edit(idea: Idea) {
    setDraft(idea);
    setDirty(false);
    setMessage('');
    setError('');
  }

  function update(patch: Partial<Idea>) {
    setDraft((current) => current ? { ...current, ...patch } : null);
    setDirty(true);
    setMessage('');
  }

  function updateStep(index: number, patch: Partial<IdeaMilestone>) {
    if (!draft) return;
    const milestones: [IdeaMilestone, IdeaMilestone] = [...draft.milestones];
    milestones[index] = { ...milestones[index], ...patch };
    update({ milestones });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft?.title.trim()) { setError('Escribe un nombre para guardar la idea.'); return; }
    const next = { ...draft, title: draft.title.trim() };
    try {
      writeIdea(next);
      setItems(readIdeas());
      edit(next);
      setMessage('Idea guardada en este navegador.');
    } catch {
      setError('No pudimos guardar la idea en este navegador.');
    }
  }

  return <main className="page workspace-page" id="contenido">
    <a className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" />Inicio</a>
    <div className="workspace-heading">
      <div><h1>Mis ideas</h1><p>Define qué quieres construir y qué podría comprobar alguien que te apoya.</p></div>
      {address && <a className="button button-secondary" href={`/portafolio/${address}`}>Mi portafolio · {shortAddress(address)}</a>}
    </div>
    <div className="workspace-layout">
      <aside className="workspace-sidebar">
        <button className="button button-primary" type="button" disabled={dirty} onClick={() => edit(newIdea())}><Plus size={17} aria-hidden="true" />Nueva idea</button>
        {items.length ? <ul className="idea-list">{items.map((idea) => <li key={idea.id}>
          <button type="button" disabled={dirty && draft?.id !== idea.id} aria-current={draft?.id === idea.id ? 'true' : undefined}
            onClick={() => { if (draft?.id !== idea.id) edit(idea); }}>
            <strong>{idea.title}</strong>
            <span>{idea.campaignId ? 'Publicada' : ideaIsReady(idea) ? 'Lista para campaña' : 'Borrador'}</span>
          </button>
        </li>)}</ul> : <p className="field-help">Tus ideas guardadas aparecerán aquí.</p>}
      </aside>
      <section className="workspace-card" aria-label={draft ? 'Editar idea' : 'Abrir idea'}>
        {draft ? <form className="idea-form" onSubmit={save}>
          <div className="workspace-card-heading"><NotebookPen size={21} aria-hidden="true" /><h2>{draft.campaignId ? 'Idea publicada' : 'Prepara tu proyecto'}</h2></div>
          <p className="field-help">El borrador se guarda en este navegador. Tú decides qué llevar a la campaña pública.</p>
          <fieldset disabled={!!draft.campaignId}>
            <div className="fields-grid">
              <label className="field">Nombre<input maxLength={100} required value={draft.title} onChange={(e) => update({ title: e.target.value })} /></label>
              <label className="field">¿A quién le sirve?<input maxLength={200} value={draft.audience} onChange={(e) => update({ audience: e.target.value })} /></label>
            </div>
            <label className="field">Problema<textarea rows={2} maxLength={1400} value={draft.problem} onChange={(e) => update({ problem: e.target.value })} /></label>
            <label className="field">Solución<textarea rows={2} maxLength={1400} value={draft.solution} onChange={(e) => update({ solution: e.target.value })} /></label>
            <label className="field">Enlaces de trabajo<textarea rows={2} maxLength={1400} value={draft.links} onChange={(e) => update({ links: e.target.value })} /></label>
          </fieldset>
          {draft.milestones.map((milestone, index) => <fieldset className="idea-milestone" key={index} disabled={!!draft.campaignId}>
            <legend>Hito {index + 1}</legend>
            <div className="fields-grid fields-milestone">
              <label className="field">Nombre del hito<input maxLength={100} value={milestone.title} onChange={(e) => updateStep(index, { title: e.target.value })} /></label>
              <label className="field">Monto en tokens<input inputMode="numeric" maxLength={20} value={milestone.amount} onChange={(e) => updateStep(index, { amount: e.target.value })} /></label>
            </div>
            <label className="field">Entregable<textarea rows={2} maxLength={1000} value={milestone.deliverable} onChange={(e) => updateStep(index, { deliverable: e.target.value })} /></label>
            <label className="field">Criterio de aprobación<textarea rows={2} maxLength={1000} value={milestone.criteria} onChange={(e) => updateStep(index, { criteria: e.target.value })} /></label>
          </fieldset>)}
          {message && <p className="field-help" role="status">{message}</p>}
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="workspace-actions">
            {draft.campaignId ? <a className="button button-primary" href={campaignUrl(draft.campaignId)}>Ver campaña <ArrowRight size={17} aria-hidden="true" /></a> : <>
              <button type="submit" className="button button-primary">Guardar idea</button>
              {dirty && <button type="button" className="button button-secondary" onClick={() => {
                const saved = items.find((idea) => idea.id === draft.id);
                if (saved) edit(saved);
                else { setDraft(null); setDirty(false); }
              }}>Descartar cambios del borrador</button>}
              {!dirty && items.some((idea) => idea.id === draft.id) && ideaIsReady(draft) &&
                <a className="button button-secondary" href={`/crear?idea=${encodeURIComponent(draft.id)}`}>Convertir en campaña <ArrowRight size={17} aria-hidden="true" /></a>}
            </>}
          </div>
        </form> : <div className="workspace-empty">
          <FilePlus2 size={32} aria-hidden="true" /><h2>Da forma a tu próxima idea</h2>
          <p>Empieza con un problema y dos entregables. Puedes guardar el borrador aunque todavía falten detalles.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
        </div>}
      </section>
    </div>
  </main>;
}
