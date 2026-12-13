'use client';
import { useEffect, useRef, useState } from 'react';

/** Four-petal Healing Bloom. progress 0 = closed bud, 1 = fully open. */
export function Bloom({ progress = 1, className = '' }: { progress?: number; className?: string }) {
  const p = Math.min(1, Math.max(0, progress));
  const colors = ['#0F6B6B', '#2FA39A', '#0F6B6B', '#2FA39A'];
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="Healing bloom">
      <defs>
        <radialGradient id="bloom-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#C4EEE4" stopOpacity={0.9} />
          <stop offset="100%" stopColor="#C4EEE4" stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r={60 + 38 * p} fill="url(#bloom-glow)" />
      {colors.map((c, i) => (
        <path
          key={i}
          className="petal"
          d="M0 -8 C 24 -30, 24 -68, 0 -90 C -24 -68, -24 -30, 0 -8 Z"
          fill={c}
          fillOpacity={0.92}
          transform={`translate(100 100) rotate(${i * 90 + (1 - p) * 40}) scale(${0.3 + 0.7 * p})`}
        />
      ))}
      <circle cx="100" cy="100" r={7 + 6 * p} fill="#F2765E" />
    </svg>
  );
}

/** Adds the "in" class once the element scrolls into view. */
export function Reveal({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return void el.classList.add('in');
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} style={{ ['--d' as string]: `${delay}ms` }} className={`reveal ${className}`}>{children}</div>;
}

/** 0..1 progress of scrolling through an element. */
export function useScrollProgress<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const calc = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      setP(Math.min(1, Math.max(0, (vh * 0.6 - r.top) / (r.height - vh * 0.2))));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return [ref, p] as const;
}
