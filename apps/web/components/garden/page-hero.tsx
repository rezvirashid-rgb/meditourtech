import { Bloom } from '@/components/journey';

/** A quiet, flat piece of the garden for the top of inner pages. No 3D. */
export function PageHero({ eyebrow, title, lead, children, bloom = 0.8 }: { eyebrow?: React.ReactNode; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode; bloom?: number }) {
  return (
    <div className="relative isolate overflow-hidden bg-gradient-to-b from-[#103440] to-[#1F666C] text-white">
      <svg aria-hidden viewBox="0 0 1440 200" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 -z-10 h-24 w-full md:h-32">
        <path d="M0 110C240 30 420 60 720 100S1230 150 1440 60V200H0Z" fill="#2C7C7B" opacity=".55" />
        <path d="M0 160C300 100 560 150 800 150S1260 110 1440 150V200H0Z" fill="#14564C" />
      </svg>
      <Bloom progress={bloom} className="pointer-events-none absolute -right-12 -top-6 -z-10 h-56 w-56 opacity-40 md:right-12 md:h-72 md:w-72 md:opacity-90" />
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 md:pb-20 md:pt-12">
        {eyebrow && <div className="text-sm text-mint">{eyebrow}</div>}
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight tracking-tight md:text-5xl">{title}</h1>
        {lead && <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/90">{lead}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
    </div>
  );
}
