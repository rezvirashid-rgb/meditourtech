import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/** Application-level AES-256-GCM for PHI columns. Key from PHI_ENCRYPTION_KEY (base64, 32 bytes). */
@Injectable()
export class CryptoService {
  private key: Buffer;
  constructor() {
    const raw = process.env.PHI_ENCRYPTION_KEY ?? '';
    const decoded = Buffer.from(raw, 'base64');
    this.key = decoded.length === 32 ? decoded : createHash('sha256').update(raw || 'dev-only-key').digest();
  }
  encrypt(plain: unknown): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(plain), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
  }
  decrypt<T = unknown>(token: string | null | undefined): T | null {
    if (!token) return null;
    const [, iv, tag, data] = token.split('.');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const out = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
    return JSON.parse(out.toString('utf8')) as T;
  }
  sha256(v: string | Buffer): string {
    return createHash('sha256').update(v).digest('hex');
  }
}
