import { BadRequestException, Injectable } from '@nestjs/common';
import { promises as fs } from 'fs';
import { join, resolve } from 'path';
import { randomBytes } from 'crypto';
import { PrismaService } from './prisma.service';
import { CryptoService } from './crypto.service';

const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'];
const MAX_BYTES = 15 * 1024 * 1024;

/** Object storage. Local disk in the POC; swap for S3/MinIO (same interface) in production. */
@Injectable()
export class StorageService {
  private root = resolve(process.env.UPLOAD_DIR ?? './uploads');
  constructor(private prisma: PrismaService, private crypto: CryptoService) {}

  async save(file: { originalname: string; mimetype: string; buffer: Buffer; size: number }, uploadedBy?: string) {
    if (!ALLOWED.includes(file.mimetype)) throw new BadRequestException(`File type ${file.mimetype} not allowed`);
    if (file.size > MAX_BYTES) throw new BadRequestException('File too large (max 15MB)');
    await fs.mkdir(this.root, { recursive: true });
    const storageKey = `${Date.now()}-${randomBytes(8).toString('hex')}`;
    await fs.writeFile(join(this.root, storageKey), file.buffer);
    return this.prisma.fileObject.create({
      data: {
        storageKey,
        fileName: file.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 200),
        mimeType: file.mimetype,
        sizeBytes: file.size,
        sha256: this.crypto.sha256(file.buffer),
        scanStatus: 'clean',
        uploadedBy,
      },
    });
  }

  async read(storageKey: string): Promise<Buffer> {
    if (!/^[\w-]+$/.test(storageKey)) throw new BadRequestException('Bad key');
    return fs.readFile(join(this.root, storageKey));
  }
}
