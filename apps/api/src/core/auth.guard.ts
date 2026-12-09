import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { permissionsFor, type Permission, type Role } from '@medtour/shared';
import { IS_PUBLIC, PERMS, type AuthUser } from './auth.decorators';
import { PrismaService } from './prisma.service';
import { CryptoService } from './crypto.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwt: JwtService,
    private prisma: PrismaService,
    private crypto: CryptoService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const apiKey: string | undefined = req.headers['x-api-key'];

    if (apiKey) {
      req.user = await this.fromApiKey(apiKey);
    } else if (header?.startsWith('Bearer ')) {
      try {
        const payload = await this.jwt.verifyAsync(header.slice(7), { secret: process.env.JWT_SECRET });
        req.user = { id: payload.sub, roles: payload.roles, fullName: payload.name, orgIds: payload.orgs ?? [] } satisfies AuthUser;
      } catch {
        if (!isPublic) throw new UnauthorizedException('Invalid or expired token');
      }
    }
    if (isPublic) return true;
    if (!req.user) throw new UnauthorizedException();

    const required = this.reflector.getAllAndOverride<Permission[]>(PERMS, [ctx.getHandler(), ctx.getClass()]);
    // Partner API keys are least-privilege: only routes that declare a permission the key holds.
    if ((req.user as AuthUser).apiScopes && !required?.length) throw new ForbiddenException('This endpoint is not available to API keys');
    if (required?.length) {
      const user = req.user as AuthUser;
      const granted = user.apiScopes ? new Set(user.apiScopes as Permission[]) : permissionsFor(user.roles);
      if (!required.some((p) => granted.has(p))) throw new ForbiddenException(`Missing permission: ${required.join(' | ')}`);
    }
    return true;
  }

  private async fromApiKey(raw: string): Promise<AuthUser> {
    const prefix = raw.slice(0, 12);
    const key = await this.prisma.apiKey.findUnique({ where: { prefix }, include: { org: true } });
    if (!key || key.revokedAt || key.keyHash !== this.crypto.sha256(raw)) throw new UnauthorizedException('Invalid API key');
    await this.prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    return { id: `apikey:${key.id}`, roles: [] as Role[], fullName: `${key.org.name} (API)`, orgIds: [key.orgId], apiKeyOrgId: key.orgId, apiScopes: key.scopes };
  }
}
