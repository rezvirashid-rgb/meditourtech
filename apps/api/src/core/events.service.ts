import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import type { DomainEventType } from '@medtour/shared';
import { PrismaService } from './prisma.service';

type Handler = (payload: any, eventId: string) => Promise<void>;
type Tx = Prisma.TransactionClient | PrismaService;

/**
 * Transactional outbox. emit() is written in the caller's transaction; the dispatcher
 * fans events out to in-process subscribers (notifications, agents, commissions, webhooks).
 * Set OUTBOX_DISPATCH=false to run the dispatcher in a separate worker instead.
 */
@Injectable()
export class EventsService implements OnModuleInit {
  private log = new Logger('Outbox');
  private handlers = new Map<string, Handler[]>();
  private running = false;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    this.log.log(`dispatcher ${process.env.OUTBOX_DISPATCH === 'false' ? 'disabled' : 'enabled'}`);
  }

  on(type: DomainEventType | '*', handler: Handler) {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  async emit(type: DomainEventType, payload: Record<string, unknown>, tx: Tx = this.prisma) {
    return tx.outboxEvent.create({ data: { type, payload: payload as object } });
  }

  @Interval(1000)
  async tick() {
    if (process.env.OUTBOX_DISPATCH === 'false') return;
    await this.dispatchPending();
  }

  /** Exposed for tests and the worker. */
  async dispatchPending(limit = 50) {
    if (this.running) return 0;
    this.running = true;
    try {
      const events = await this.prisma.outboxEvent.findMany({ where: { status: 'pending', attempts: { lt: 5 } }, orderBy: { createdAt: 'asc' }, take: limit });
      for (const ev of events) {
        const handlers = [...(this.handlers.get(ev.type) ?? []), ...(this.handlers.get('*') ?? [])];
        try {
          for (const h of handlers) await h(ev.payload, ev.id);
          await this.prisma.outboxEvent.update({ where: { id: ev.id }, data: { status: 'processed', processedAt: new Date(), attempts: { increment: 1 } } });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          this.log.warn(`event ${ev.type} ${ev.id} failed: ${msg}`);
          await this.prisma.outboxEvent.update({
            where: { id: ev.id },
            data: { attempts: { increment: 1 }, error: msg.slice(0, 1000), status: ev.attempts + 1 >= 5 ? 'failed' : 'pending' },
          });
        }
      }
      return events.length;
    } finally {
      this.running = false;
    }
  }
}
