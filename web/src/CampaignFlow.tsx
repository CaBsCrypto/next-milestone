import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowDownRight, Check, Clapperboard, Hand, MousePointer2, Pause, Play, RotateCcw, Vault } from 'lucide-react';
import type { FlowScene } from './flowScene';

const steps = [
  { title: 'Presenta tu proyecto', text: 'Comparte tu video, tu discurso y lo que entregarás.', icon: Clapperboard },
  { title: 'Reúne la meta', text: 'Los aportes se guardan en una bóveda en Solana.', icon: Vault },
  { title: 'Entrega y cobra', text: 'Al aprobar cada entrega, el programa libera ese pago.', icon: Check },
];

const stepDuration = 2_600;
const tapTolerance = 10;
const tourControls = {
  idle: { text: 'Ver recorrido', icon: Play },
  playing: { text: 'Pausar recorrido', icon: Pause },
  paused: { text: 'Continuar recorrido', icon: Play },
  finished: { text: 'Repetir recorrido', icon: RotateCcw },
};

export function CampaignFlow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<FlowScene | null>(null);
  const selection = useRef(0);
  const press = useRef<{ pointer: number; x: number; y: number; step: number } | null>(null);
  const hover = useRef<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [tour, setTour] = useState<keyof typeof tourControls>('idle');

  const preview = useCallback((index: number | null) => {
    if (hover.current === index) return;
    hover.current = index;
    setHovered(index);
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let active = true;
    void import('./flowScene').then(({ createFlowScene }) => {
      if (active) scene.current = createFlowScene(target, selection.current, (available) => {
        if (!available) preview(null);
        setReady(available);
      });
    }).catch(() => { if (active) setReady(false); });
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [preview]);

  const showStep = useCallback((index: number) => {
    selection.current = index;
    setCurrent(index);
    scene.current?.select(index);
  }, []);

  useEffect(() => {
    if (tour !== 'playing') return;
    const timer = window.setTimeout(() => {
      if (current < steps.length - 1) showStep(current + 1);
      else setTour('finished');
    }, stepDuration);
    const pauseWhenHidden = () => { if (document.hidden) setTour('paused'); };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', pauseWhenHidden);
    };
  }, [current, showStep, tour]);

  function select(index: number, keepDetails: boolean) {
    setTour('idle');
    if (keepDetails) preview(null);
    setPinned(keepDetails ? index : null);
    showStep(index);
  }

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    press.current = null;
    const view = scene.current;
    if (!view) return;
    if (!event.isPrimary || event.button !== 0) {
      if (event.pointerType !== 'mouse') view.highlight(null);
      return;
    }
    const step = view.hitTest(event.clientX, event.clientY);
    view.highlight(step);
    if (event.pointerType === 'mouse') preview(step);
    if (step != null) press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, step };
  }

  function moved(event: PointerEvent<HTMLCanvasElement>, start: { x: number; y: number }) {
    return Math.hypot(event.clientX - start.x, event.clientY - start.y) > tapTolerance;
  }

  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const start = press.current;
    if (start?.pointer === event.pointerId && moved(event, start)) {
      press.current = null;
      if (event.pointerType !== 'mouse') scene.current?.highlight(null);
    }
    if (event.pointerType === 'mouse') {
      const view = scene.current;
      if (view) {
        const step = view.hitTest(event.clientX, event.clientY);
        view.highlight(step);
        preview(step);
      }
    }
  }

  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    const start = press.current;
    if (start?.pointer !== event.pointerId) return;
    press.current = null;
    if (event.pointerType !== 'mouse') scene.current?.highlight(null);
    if (!moved(event, start) && scene.current?.hitTest(event.clientX, event.clientY) === start.step) {
      select(start.step, event.pointerType !== 'mouse');
    }
  }

  function clearPointer(event: PointerEvent<HTMLCanvasElement>) {
    if (press.current?.pointer === event.pointerId) press.current = null;
    scene.current?.highlight(null);
    if (event.pointerType === 'mouse') preview(null);
  }

  function toggleTour() {
    if (tour === 'playing') {
      setTour('paused');
      return;
    }
    if (tour !== 'paused') showStep(0);
    setPinned(null);
    setTour('playing');
  }

  const { text: tourText, icon: TourIcon } = tourControls[tour];
  const detailIndex = hovered ?? pinned;
  const details = detailIndex === null ? null : steps[detailIndex];
  const DetailIcon = details?.icon;

  return <section className="flow-panel" id="como-funciona" aria-labelledby="flow-title">
    <div className="flow-heading">
      <h2 id="flow-title">De la propuesta al pago</h2>
      <span className="flow-counter" aria-hidden="true"><strong>0{current + 1}</strong> / 03</span>
    </div>
    <div className="flow-visual" aria-hidden="true">
      <div className="flow-stage" data-ready={ready} data-step={current + 1}>
        <div className="flow-stage-fallback">
          {steps.map(({ title, icon: Icon }, index) => (
            <span key={title} data-active={index === current} onClick={() => select(index, true)}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') preview(index); }}
              onPointerLeave={(event) => { if (event.pointerType === 'mouse') preview(null); }}>
              <Icon size={27} strokeWidth={1.6} />
            </span>
          ))}
        </div>
        <canvas ref={canvas} onPointerEnter={pointerMove} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
          onPointerCancel={clearPointer} onPointerLeave={clearPointer} onLostPointerCapture={clearPointer} />
      </div>
      <div className="flow-scene-caption" data-object={detailIndex === null ? undefined : detailIndex + 1}>
        <span className="flow-scene-symbol">
          {DetailIcon ? <DetailIcon size={16} /> : <><MousePointer2 size={16} className="flow-mouse-hint" /><Hand size={16} className="flow-touch-hint" /></>}
        </span>
        {details ? <div><strong>{details.title}</strong><p>{details.text}</p></div> : <>
          <p className="flow-mouse-hint">Pasa el cursor sobre un objeto</p>
          <p className="flow-touch-hint">Toca un objeto</p>
        </>}
      </div>
    </div>
    <div className="flow-controls">
      <div className="flow-progress" aria-hidden="true">
        {steps.map(({ title }, index) => <span key={title} data-progress={index === current ? 'current' : index < current ? 'complete' : undefined} />)}
      </div>
      <button className="flow-tour" type="button" onClick={toggleTour}>
        <TourIcon size={14} aria-hidden="true" />{tourText}
      </button>
      <span className="flow-live" role="status">{tour !== 'idle' ? steps[current].title : ''}</span>
    </div>
    <ol className="flow-steps" role="list">
      {steps.map(({ title, text }, index) => <li key={title}>
        <button type="button" onClick={() => select(index, true)} aria-pressed={index === current} aria-describedby={`flow-step-${index}`}>
          <span className="flow-step-number" aria-hidden="true">0{index + 1}</span>
          <strong>{title}</strong>
          <ArrowDownRight className="flow-step-arrow" size={17} aria-hidden="true" />
        </button>
        <p id={`flow-step-${index}`}>{text}</p>
      </li>)}
    </ol>
  </section>;
}
