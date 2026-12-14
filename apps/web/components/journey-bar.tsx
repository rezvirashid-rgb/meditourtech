'use client';
import { JOURNEY_STAGES, stageForStatus, type CaseStatusT } from '@medtour/shared';
import { JOURNEY } from '@/lib/journey-copy';

/** Where a case is on the seven-step path. Pass `status` (and `before` for a case on hold) or a ready stage index. */
export function positionOf(status: string, events?: { type: string; data?: any }[]) {
  const last = [...(events ?? [])].reverse().find((e) => e.type === 'status_changed');
  const before = status === 'on_hold' ? ((last?.data?.from as CaseStatusT | undefined) ?? null) : null;
  return stageForStatus(status as CaseStatusT, before);
}

export function JourneyBar({ index, paused }: { index: number; paused?: boolean }) {
  const stages = JOURNEY.en.stages;
  if (index < 0) return <p className="text-sm text-muted">This journey was cancelled.</p>;
  return (
    <div>
      <ol className="flex items-center gap-1" aria-label="Journey steps">
        {JOURNEY_STAGES.map((id, i) => (
          <li key={id} className="flex flex-1 flex-col items-center gap-1" aria-current={i === index ? 'step' : undefined}>
            <span className={`h-2 w-full rounded-full ${i < index ? 'bg-teal' : i === index ? (paused ? 'bg-warning' : 'bg-coral') : 'bg-line'}`} />
            <span className={`hidden text-[11px] sm:block ${i === index ? 'font-semibold text-navy' : 'text-muted'}`}>{stages[i].title}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-navy">
        <b>Step {index + 1} of 7: {stages[index].title}.</b> <span className="text-muted">{stages[index].line}{paused ? ' (Paused for now.)' : ''}</span>
      </p>
    </div>
  );
}

export function NextStep({ index }: { index: number }) {
  if (index < 0) return null;
  const s = JOURNEY.en.stages[index];
  return (
    <div className="rounded-2xl bg-soft p-4 text-sm">
      <div className="text-xs font-medium uppercase text-muted">Your next step</div>
      <p className="mt-1">{s.you}</p>
      <p className="mt-2 text-muted">{s.beside}</p>
    </div>
  );
}
