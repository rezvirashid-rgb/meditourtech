import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { assertBalanced, LedgerLineInput } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';

type Tx = Prisma.TransactionClient | PrismaService;

/** Account definitions for owner-scoped accounts created on demand. */
const DYNAMIC: Record<string, { type: string; ownerType: string; name: (id: string) => string }> = {
  affiliate: { type: 'liability', ownerType: 'affiliate', name: (id) => `Commission payable to affiliate ${id}` },
  org: { type: 'liability', ownerType: 'org', name: (id) => `Settlement payable to org ${id}` },
};

/**
 * Double-entry ledger. Balances are always derived from journal lines — never stored.
 * Debit-normal accounts (asset, expense) balance = Dr − Cr; credit-normal (liability, revenue) = Cr − Dr.
 */
@Injectable()
export class LedgerService {
  constructor(private prisma: PrismaService) {}

  private async account(tx: Tx, code: string) {
    const existing = await tx.ledgerAccount.findUnique({ where: { code } });
    if (existing) return existing;
    const [kind, id] = code.split(':');
    const def = DYNAMIC[kind];
    if (!def || !id) throw new Error(`Unknown ledger account ${code}`);
    return tx.ledgerAccount.create({ data: { code, name: def.name(id), type: def.type, ownerType: def.ownerType, ownerId: id } });
  }

  async post(tx: Tx, entry: { description: string; sourceType: string; sourceId: string; lines: LedgerLineInput[] }) {
    const lines = entry.lines.filter((l) => l.debitMinor > 0 || l.creditMinor > 0);
    assertBalanced(lines);
    const accounts = await Promise.all(lines.map((l) => this.account(tx, l.accountCode)));
    return tx.journalEntry.create({
      data: {
        description: entry.description,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        lines: { create: lines.map((l, i) => ({ accountId: accounts[i].id, debitMinor: l.debitMinor, creditMinor: l.creditMinor })) },
      },
    });
  }

  async balance(code: string, tx: Tx = this.prisma) {
    const acc = await tx.ledgerAccount.findUnique({ where: { code } });
    if (!acc) return 0;
    const agg = await tx.journalLine.aggregate({ where: { accountId: acc.id }, _sum: { debitMinor: true, creditMinor: true } });
    const dr = agg._sum.debitMinor ?? 0;
    const cr = agg._sum.creditMinor ?? 0;
    return acc.type === 'asset' || acc.type === 'expense' ? dr - cr : cr - dr;
  }

  async trialBalance() {
    const accounts = await this.prisma.ledgerAccount.findMany({ orderBy: { code: 'asc' } });
    const sums = await this.prisma.journalLine.groupBy({ by: ['accountId'], _sum: { debitMinor: true, creditMinor: true } });
    const by = new Map(sums.map((s) => [s.accountId, s._sum]));
    const rows = accounts.map((a) => {
      const s = by.get(a.id);
      const dr = s?.debitMinor ?? 0;
      const cr = s?.creditMinor ?? 0;
      return { code: a.code, name: a.name, type: a.type, debitMinor: dr, creditMinor: cr, balanceMinor: a.type === 'asset' || a.type === 'expense' ? dr - cr : cr - dr };
    });
    const totalDr = rows.reduce((s, r) => s + r.debitMinor, 0);
    const totalCr = rows.reduce((s, r) => s + r.creditMinor, 0);
    return { rows, totalDebitMinor: totalDr, totalCreditMinor: totalCr, balanced: totalDr === totalCr };
  }

  entries(filter: { sourceType?: string; sourceId?: string; accountCode?: string }) {
    return this.prisma.journalEntry.findMany({
      where: {
        ...(filter.sourceType ? { sourceType: filter.sourceType } : {}),
        ...(filter.sourceId ? { sourceId: filter.sourceId } : {}),
        ...(filter.accountCode ? { lines: { some: { account: { code: filter.accountCode } } } } : {}),
      },
      include: { lines: { include: { account: { select: { code: true, name: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
