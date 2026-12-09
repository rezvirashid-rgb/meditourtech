import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { IntegrationHub } from './integrations';
import { RealtimeGateway } from './realtime.gateway';

export type Channel = 'in_app' | 'sms' | 'email' | 'whatsapp' | 'push';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService, private hub: IntegrationHub, private rt: RealtimeGateway) {}

  async notify(userId: string, n: { type: string; title: string; body: string; link?: string; channels?: Channel[] }) {
    const channels = n.channels ?? ['in_app'];
    const row = await this.prisma.notification.create({
      data: { userId, type: n.type, title: n.title, body: n.body, link: n.link, channels },
    });
    this.rt.toUser(userId, 'notification', row);
    if (channels.some((c) => c !== 'in_app')) {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, email: true } });
      if (channels.includes('sms') && user?.phone) await this.hub.sms.send(user.phone, `${n.title}: ${n.body}`);
      if (channels.includes('whatsapp') && user?.phone) await this.hub.whatsapp.send(user.phone, `${n.title}\n${n.body}`);
      if (channels.includes('email') && user?.email) await this.hub.email.send(user.email, n.body, n.title);
    }
    return row;
  }

  async notifyMany(userIds: string[], n: Parameters<NotificationsService['notify']>[1]) {
    for (const id of new Set(userIds)) await this.notify(id, n);
  }
}
