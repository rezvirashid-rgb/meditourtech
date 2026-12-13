'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Flower2, Footprints, HeartHandshake, Pause, Play, UserRound } from 'lucide-react';
import { Bloom } from '@/components/journey';
import { JOURNEY, type StageCopy } from '@/lib/journey-copy';
import { usePrefs } from '@/lib/lang';
import { GardenStill } from './garden-still';
import type { Garden } from './create-garden';

type Mode = 'still' | '3d';

/** ?garden=3d or ?garden=2d overrides the choice, for testing on a particular device. */
function chooseMode(): Mode {
  const forced = new URLSearchParams(location.search).get('garden');
  if (forced === '3d') return '3d';
  if (forced === '2d') return 'still';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'still';
  if (nav.connection?.saveData || /(^|-)2g$/.test(nav.connection?.effectiveType ?? '')) return 'still';
  if ((nav.deviceMemory ?? 8) < 3 || (nav.hardwareConcurrency ?? 8) < 4) return 'still';
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return 'still';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { return 'still'; }
  return '3d';
}

/** Which side the text sits on from tablet size up, per stop (entrance first). */
const sideOf = (stop: number): -1 | 1 => (stop % 2 === 0 ? -1 : 1);

export function GardenWalk({ entrance, count = 7 }: { entrance: React.ReactNode; count?: number }) {
  const { lang } = usePrefs();
  const t = JOURNEY[lang];
  const stages = t.stages.slice(0, count);
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const garden = useRef<Garden | null>(null);
  const [mode, setMode] = useState<Mode>('still');
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stop, setStop] = useState(0);
  const [inView, setInView] = useState(true);

  useEffect(() => setMode(chooseMode()), []);

  const track = useCallback(() => {
    const blocks = root.current?.querySelectorAll<HTMLElement>('[data-stop]');
    if (!blocks?.length) return;
    const wide = innerWidth >= 768;
    const mid = innerHeight * (wide ? 0.5 : 0.8);
    setInView(root.current!.getBoundingClientRect().bottom > innerHeight * 0.6);
    const centres = Array.from(blocks, (b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2; });
    let s = 0;
    if (centres[0] < mid) {
      s = centres.length - 1;
      for (let i = 0; i < centres.length - 1; i++) {
        if (centres[i + 1] >= mid) {
          const f = (mid - centres[i]) / (centres[i + 1] - centres[i]);
          // linger at each place, walk in between
          const w = Math.min(1, Math.max(0, (f - 0.18) / 0.64));
          s = i + w * w * (3 - 2 * w);
          break;
        }
      }
    }
    const near = Math.round(s);
    setStop(near);
    garden.current?.setStop(s);
    garden.current?.setFocus(wide ? -sideOf(near) * 0.42 : 0, wide ? 0 : near === 0 ? 0.3 : 0.62);
  }, []);

  useEffect(() => {
    let raf = 0;
    const on = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; track(); }); };
    const size = () => { garden.current?.resize(); on(); };
    track();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', size);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', size); cancelAnimationFrame(raf); };
  }, [track]);

  // The 3D code loads only after the page is usable, and only where it will run well.
  useEffect(() => {
    if (mode !== '3d' || !canvas.current) return;
    let off = false, io: IntersectionObserver | undefined;
    const el = canvas.current;
    const start = async () => {
      try {
        const { createGarden } = await import('./create-garden');
        if (off) return;
        garden.current = createGarden(el, { low: innerWidth < 900 || (navigator.hardwareConcurrency ?? 8) <= 4, onReady: () => setReady(true), fixed: new URLSearchParams(location.search).get('garden') === '3d', onTooSlow: () => setMode('still') });
        track();
        io = new IntersectionObserver(([e]) => garden.current?.setVisible(e.isIntersecting && !document.hidden));
        io.observe(el);
      } catch { if (!off) setMode('still'); }
    };
    const lost = (e: Event) => { e.preventDefault(); setMode('still'); };
    const hidden = () => garden.current?.setVisible(!document.hidden && el.getBoundingClientRect().bottom > 0);
    el.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', hidden);
    const idle = 'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 300);
    return () => {
      off = true;
      if ('cancelIdleCallback' in window) cancelIdleCallback(idle as number); else clearTimeout(idle as number);
      io?.disconnect();
      el.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', hidden);
      garden.current?.dispose();
      garden.current = null;
      setReady(false);
    };
  }, [mode, track]);
  useEffect(() => garden.current?.setPaused(paused), [paused, ready]);

  return (
    <section ref={root} className="relative bg-navy">
      <div className="sticky top-0 h-svh overflow-hidden">
        <GardenStill stop={stop} side={sideOf(stop) === -1 ? 1 : -1} />
        {mode === '3d' && <canvas ref={canvas} aria-hidden className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`} />}
        {/* keeps entrance text readable over the scene */}
        <div aria-hidden className={`absolute inset-0 bg-gradient-to-t from-[#0A1F28]/90 via-[#0A1F28]/45 to-transparent transition-opacity duration-700 md:bg-gradient-to-r ${stop === 0 ? 'opacity-100' : 'opacity-0'}`} />
      </div>

      <div className="relative -mt-[100svh]">
        <div data-stop className="flex min-h-svh items-end pb-20 pt-20 md:items-center md:py-16">{entrance}</div>
        <ol aria-label={t.labels.nav}>
          {stages.map((s, i) => (
            <li key={s.id} id={`step-${s.id}`} data-stop className={`mx-auto flex min-h-[170svh] max-w-7xl items-center px-4 ${sideOf(i + 1) === 1 ? 'md:justify-end' : ''}`}>
              <StageCard s={s} n={i + 1} active={stop === i + 1} />
            </li>
          ))}
        </ol>
      </div>

      {mode === '3d' && ready && (
        <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? t.labels.play : t.labels.pause} className={`fixed right-3 top-[4.75rem] z-10 inline-flex h-11 items-center gap-2 rounded-full bg-white/90 px-3.5 text-xs font-medium text-navy shadow-sm backdrop-blur transition-opacity hover:bg-white md:bottom-4 md:right-4 md:top-auto ${inView ? '' : 'pointer-events-none invisible opacity-0'}`}>
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}<span className="hidden md:inline">{paused ? t.labels.play : t.labels.pause}</span>
        </button>
      )}

      <nav aria-label={t.labels.nav} className={`fixed right-3 top-1/2 z-10 hidden -translate-y-1/2 transition-opacity duration-500 lg:block ${stop > 0 && inView ? 'opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <ol className="space-y-1">
          {stages.map((s, i) => (
            <li key={s.id}>
              <a href={`#step-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`step-${s.id}`)?.scrollIntoView({ block: 'center', behavior: mode === 'still' ? 'auto' : 'smooth' }); }} aria-current={stop === i + 1 ? 'step' : undefined} aria-label={s.title} className="group flex h-8 w-8 items-center justify-center">
                <span className={`block rounded-full border border-white/70 shadow transition-all ${stop === i + 1 ? 'h-4 w-4 bg-coral' : i + 1 < stop ? 'h-2.5 w-2.5 bg-mint' : 'h-2.5 w-2.5 bg-navy/60'}`} />
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}

function StageCard({ s, n, active }: { s: StageCopy; n: number; active: boolean }) {
  const { lang, who } = usePrefs();
  const { labels } = JOURNEY[lang];
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (active) setSeen(true); }, [active]);
  const rows = [
    { key: 'what', icon: Footprints, label: labels.what, text: s.what, tone: '' },
    { key: 'you', icon: UserRound, label: who === 'patient' ? labels.you : labels.patient, text: s.you, tone: who === 'patient' ? 'bg-coral/10 ring-1 ring-coral/30' : '', mark: 'text-[#B8452F]' },
    { key: 'beside', icon: HeartHandshake, label: who === 'patient' ? labels.beside : labels.meBeside, text: s.beside, tone: who === 'companion' ? 'bg-turquoise-100 ring-1 ring-turquoise/40' : '', mark: 'text-teal' },
    { key: 'end', icon: Flower2, label: labels.end, text: s.end, tone: '' },
  ];
  if (who === 'companion') rows.splice(1, 2, rows[2], rows[1]);
  return (
    <article className={`step-card mt-[32svh] w-full max-w-md rounded-3xl bg-white/95 p-4 shadow-2xl sm:p-5 shadow-navy/25 backdrop-blur md:mt-0 md:p-6 lg:mr-10 ${seen ? 'is-open' : ''}`}>
      <header className="flex items-start gap-4">
        <Bloom progress={0.35 + (n / 7) * 0.65} className="h-14 w-14 shrink-0" />
        <div>
          <p className="text-xs font-medium text-teal">{labels.step(n)}</p>
          <h2 className="text-2xl font-semibold leading-tight text-navy">{s.title}</h2>
          <p className="mt-1 text-sm text-muted">{s.line}</p>
        </div>
      </header>
      <dl className="mt-4 space-y-1.5">
        {rows.map((r, i) => (
          <div key={r.key} className={`step-row flex gap-3 rounded-2xl p-2 sm:p-2.5 ${r.tone}`} style={{ ['--i' as string]: i }}>
            <r.icon aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 ${r.mark ?? 'text-muted'}`} />
            <div>
              <dt className="text-xs font-medium text-muted">{r.label}</dt>
              <dd className="text-sm leading-relaxed text-charcoal">{r.text}</dd>
            </div>
          </div>
        ))}
      </dl>
      <Link href={s.href} className="step-row mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal px-5 text-sm font-medium text-white hover:bg-navy-700" style={{ ['--i' as string]: 4 }}>{s.cta}<ArrowRight className="h-4 w-4" /></Link>
    </article>
  );
}
