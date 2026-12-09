import { NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';

export function orThrow<T>(v: T | null | undefined, what = 'Resource'): T {
  if (v == null) throw new NotFoundException(`${what} not found`);
  return v;
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60);
}

export function ref(prefix: string): string {
  return `${prefix}-${new Date().getFullYear()}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export function normalizePhone(p: string): string {
  const d = p.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d;
  if (d.startsWith('880')) return `+${d}`;
  if (d.startsWith('01')) return `+88${d}`;
  return d;
}
