import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from './prisma.service';

/**
 * Integration Hub. Every external system sits behind an interface with a clearly labelled
 * simulated adapter. Live adapters (SSL Wireless, SSLCommerz, bKash, LiveKit, ...) plug in here
 * once production credentials exist; none are faked as live.
 */
export interface MessageChannel {
  readonly provider: string;
  readonly simulated: boolean;
  send(to: string, body: string, subject?: string): Promise<{ id: string }>;
}

export interface PaymentGateway {
  readonly provider: string;
  readonly simulated: boolean;
  createIntent(input: { reference: string; amountMinor: number; currency: string; method: string }): Promise<{ checkoutUrl: string; token: string }>;
  capture(token: string, outcome: 'success' | 'fail'): Promise<{ status: 'succeeded' | 'failed' }>;
  refund(token: string, amountMinor: number): Promise<{ refundId: string }>;
}

export interface VideoProvider {
  readonly provider: string;
  readonly simulated: boolean;
  createRoom(appointmentId: string): Promise<{ roomName: string; joinUrl: string }>;
}

class SimulatedChannel implements MessageChannel {
  readonly simulated = true;
  constructor(readonly provider: string, private channel: string, private prisma: PrismaService) {}
  async send(to: string, body: string, subject?: string) {
    const row = await this.prisma.devOutbox.create({ data: { channel: this.channel, to, body, subject } });
    new Logger(`Simulated:${this.channel}`).log(`→ ${to}: ${subject ?? ''} ${body.slice(0, 80)}`);
    return { id: row.id };
  }
}

class SimulatedPaymentGateway implements PaymentGateway {
  readonly provider = 'simulated';
  readonly simulated = true;
  async createIntent(input: { reference: string }) {
    const token = `sim_${randomBytes(8).toString('hex')}`;
    return { checkoutUrl: `/pay/${input.reference}`, token };
  }
  async capture(_token: string, outcome: 'success' | 'fail') {
    return { status: outcome === 'success' ? ('succeeded' as const) : ('failed' as const) };
  }
  async refund() {
    return { refundId: `simref_${randomBytes(6).toString('hex')}` };
  }
}

class SimulatedVideo implements VideoProvider {
  readonly provider = 'simulated';
  readonly simulated = true;
  async createRoom(appointmentId: string) {
    const roomName = `revibecare-${appointmentId}`;
    return { roomName, joinUrl: `/video/${roomName}` };
  }
}

@Injectable()
export class IntegrationHub {
  readonly sms: MessageChannel;
  readonly email: MessageChannel;
  readonly whatsapp: MessageChannel;
  readonly payments: PaymentGateway;
  readonly video: VideoProvider;

  constructor(prisma: PrismaService) {
    this.sms = new SimulatedChannel('simulated', 'sms', prisma);
    this.email = new SimulatedChannel('simulated', 'email', prisma);
    this.whatsapp = new SimulatedChannel('simulated', 'whatsapp', prisma);
    this.payments = new SimulatedPaymentGateway();
    this.video = new SimulatedVideo();
  }

  status() {
    const entry = (kind: string, a: { provider: string; simulated: boolean }) => ({ kind, provider: a.provider, simulated: a.simulated });
    return [
      entry('sms', this.sms),
      entry('email', this.email),
      entry('whatsapp', this.whatsapp),
      entry('payment', this.payments),
      entry('video', this.video),
      { kind: 'ai', provider: process.env.AI_PROVIDER === 'anthropic' && process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'simulated', simulated: !(process.env.AI_PROVIDER === 'anthropic' && process.env.ANTHROPIC_API_KEY) },
      { kind: 'insurance', provider: 'simulated', simulated: true },
      { kind: 'bank_loans', provider: 'simulated', simulated: true },
      { kind: 'fhir', provider: 'fhir_r4_export', simulated: false },
      { kind: 'travel', provider: 'simulated', simulated: true },
    ];
  }
}
