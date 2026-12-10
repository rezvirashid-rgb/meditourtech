import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission, Role } from '@medtour/shared';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMS = 'perms';
/** Requires ANY of the listed permissions. */
export const RequirePerms = (...perms: Permission[]) => SetMetadata(PERMS, perms);

export interface AuthUser {
  id: string;
  roles: Role[];
  fullName: string;
  orgIds: string[];
  /** set when the request is made with a partner API key */
  apiKeyOrgId?: string;
  apiScopes?: string[];
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** On @Public() routes: the signed-in user when a valid token was sent, otherwise undefined. */
export const OptionalUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => ctx.switchToHttp().getRequest().user ?? undefined);
