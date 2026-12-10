import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomInt } from 'crypto';
import { authenticator } from 'otplib';
import { MFA_REQUIRED_ROLES, permissionsFor, portalForRole, type Role } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { IntegrationHub } from '../../core/integrations';
import { AuditService } from '../../core/audit.service';
import { EventsService } from '../../core/events.service';
import { normalizePhone, slugify } from '../../core/util';

const SELF_SIGNUP_ROLES: Role[] = ['patient', 'doctor', 'affiliate', 'agency_owner', 'hospital_admin', 'diagnostic_admin', 'nurse'];
const ACCESS_TTL = '30m';
const REFRESH_DAYS = 30;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private crypto: CryptoService,
    private hub: IntegrationHub,
    private audit: AuditService,
    private events: EventsService,
  ) {}

  private normTarget(t: string) {
    return t.includes('@') ? t.trim().toLowerCase() : normalizePhone(t);
  }

  async requestOtp(target: string) {
    const t = this.normTarget(target);
    const recent = await this.prisma.otpChallenge.count({ where: { target: t, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent >= 5) throw new BadRequestException('Too many OTP requests, try again later');
    const code = String(randomInt(100000, 999999));
    await this.prisma.otpChallenge.create({ data: { target: t, codeHash: this.crypto.sha256(`${t}:${code}`), expiresAt: new Date(Date.now() + 5 * 60_000) } });
    const body = `Your ReVibe Care verification code is ${code}. It expires in 5 minutes.`;
    if (t.includes('@')) await this.hub.email.send(t, body, 'ReVibe Care verification code');
    else await this.hub.sms.send(t, body);
    const userExists = !!(await this.prisma.user.findFirst({ where: t.includes('@') ? { email: t } : { phone: t } }));
    // In dev/simulated mode the code is returned so the POC can be driven without a real SMS provider.
    return { sent: true, userExists, simulated: this.hub.sms.simulated, devCode: process.env.NODE_ENV === 'production' ? undefined : code };
  }

  private async consumeOtp(target: string, code: string) {
    const t = this.normTarget(target);
    const ch = await this.prisma.otpChallenge.findFirst({ where: { target: t, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    if (!ch || ch.attempts >= 5) throw new UnauthorizedException('OTP expired or not found');
    if (ch.codeHash !== this.crypto.sha256(`${t}:${code}`)) {
      await this.prisma.otpChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException('Invalid OTP');
    }
    await this.prisma.otpChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
    return t;
  }

  async verifyOtp(target: string, code: string, totp?: string, meta?: { ua?: string; ip?: string }) {
    const t = await this.consumeOtp(target, code);
    const user = await this.prisma.user.findFirst({ where: t.includes('@') ? { email: t } : { phone: t } });
    if (!user) throw new UnauthorizedException('No account for this number/email. Please register.');
    return this.issue(user.id, totp, meta);
  }

  async register(input: { fullName: string; phone?: string; email?: string; password?: string; role: Role; otp: string; orgName?: string; referralCode?: string }, meta?: { ua?: string; ip?: string }) {
    if (!SELF_SIGNUP_ROLES.includes(input.role)) throw new ForbiddenException('This role cannot self-register');
    const target = input.phone ?? input.email;
    if (!target) throw new BadRequestException('Phone or email required');
    await this.consumeOtp(target, input.otp);
    const phone = input.phone ? normalizePhone(input.phone) : undefined;
    const email = input.email?.toLowerCase();
    const exists = await this.prisma.user.findFirst({ where: { OR: [...(phone ? [{ phone }] : []), ...(email ? [{ email }] : [])] } });
    if (exists) throw new BadRequestException('Account already exists, please log in');

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          fullName: input.fullName,
          phone,
          email,
          passwordHash: input.password ? await bcrypt.hash(input.password, 10) : null,
          roles: [input.role],
          status: input.role === 'patient' || input.role === 'affiliate' ? 'active' : 'pending',
        },
      });
      if (input.role === 'patient') await tx.patientProfile.create({ data: { userId: u.id } });
      if (input.role === 'doctor')
        await tx.doctor.create({ data: { userId: u.id, slug: `${slugify(input.fullName)}-${randomBytes(2).toString('hex')}`, specialties: [], qualifications: [], languages: ['Bangla', 'English'] } });
      if (input.role === 'affiliate' || input.role === 'doctor' || input.role === 'nurse') {
        const aff = await tx.affiliate.create({
          data: { userId: u.id, code: `MT${randomBytes(3).toString('hex').toUpperCase()}`, category: input.role === 'affiliate' ? 'independent_agent' : input.role, status: 'active' },
        });
        if (input.referralCode) {
          const parent = await tx.affiliate.findUnique({ where: { code: input.referralCode } });
          // Parent links start unapproved; ops approves before they count for upline commission.
          if (parent) await tx.referralRelationship.create({ data: { parentId: parent.id, childId: aff.id } });
        }
      }
      const orgType = input.role === 'agency_owner' ? 'agency' : input.role === 'hospital_admin' ? 'hospital' : input.role === 'diagnostic_admin' ? 'diagnostic_centre' : null;
      if (orgType) {
        const org = await tx.organization.create({
          data: { type: orgType, name: input.orgName ?? `${input.fullName}'s organisation`, slug: `${slugify(input.orgName ?? input.fullName)}-${randomBytes(2).toString('hex')}` },
        });
        await tx.membership.create({ data: { userId: u.id, orgId: org.id, role: input.role } });
        if (orgType === 'agency') await tx.agency.create({ data: { orgId: org.id } });
        if (orgType === 'diagnostic_centre') await tx.diagnosticCentre.create({ data: { orgId: org.id } });
      }
      await this.events.emit('user.registered', { userId: u.id, role: input.role, referralCode: input.referralCode }, tx);
      return u;
    });
    await this.audit.log(user.id, 'user.register', 'User', user.id, { role: input.role });
    return this.issue(user.id, undefined, meta);
  }

  async passwordLogin(email: string, password: string, totp?: string, meta?: { ua?: string; ip?: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Invalid credentials');
    return this.issue(user.id, totp, meta);
  }

  async issue(userId: string, totp?: string, meta?: { ua?: string; ip?: string }, skipMfa = false) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { memberships: true } });
    if (user.status === 'suspended' || user.deletedAt) throw new ForbiddenException('Account suspended');
    if (user.mfaEnabled && !skipMfa) {
      if (!totp) return { mfaRequired: true as const };
      if (!user.mfaSecret || !authenticator.verify({ token: totp, secret: user.mfaSecret })) throw new UnauthorizedException('Invalid MFA code');
    }
    const roles = user.roles as Role[];
    const orgs = user.memberships.map((m) => m.orgId);
    const accessToken = await this.jwt.signAsync({ sub: user.id, roles, name: user.fullName, orgs }, { secret: process.env.JWT_SECRET, expiresIn: ACCESS_TTL });
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await this.prisma.session.create({
      data: { userId: user.id, refreshHash: this.crypto.sha256(refreshToken), userAgent: meta?.ua?.slice(0, 200), ip: meta?.ip, expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400_000) },
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return { accessToken, refreshToken: `${session.id}.${refreshToken}`, user: await this.me(user.id) };
  }

  async refresh(token: string) {
    const [sid, raw] = token.split('.');
    const s = await this.prisma.session.findUnique({ where: { id: sid ?? '' } });
    if (!s || s.revokedAt || s.expiresAt < new Date() || s.refreshHash !== this.crypto.sha256(raw ?? '')) throw new UnauthorizedException('Invalid refresh token');
    await this.prisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } }); // rotation
    // The refresh token was issued after a completed (MFA-verified) login.
    return this.issue(s.userId, undefined, undefined, true);
  }

  async logout(token: string) {
    const [sid] = token.split('.');
    await this.prisma.session.updateMany({ where: { id: sid }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { memberships: { include: { org: true } }, patientProfile: true, doctor: true, affiliate: true, agentProfile: true },
    });
    const roles = u.roles as Role[];
    return {
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      email: u.email,
      roles,
      status: u.status,
      locale: u.locale,
      portal: portalForRole(roles[0]),
      permissions: [...permissionsFor(roles)],
      mfaEnabled: u.mfaEnabled,
      mfaRecommended: roles.some((r) => MFA_REQUIRED_ROLES.includes(r)) && !u.mfaEnabled,
      patientId: u.patientProfile?.id ?? null,
      doctorId: u.doctor?.id ?? null,
      doctorSlug: u.doctor?.slug ?? null,
      affiliate: u.affiliate ? { id: u.affiliate.id, code: u.affiliate.code, category: u.affiliate.category } : null,
      orgs: u.memberships.map((m) => ({ id: m.orgId, name: m.org.name, type: m.org.type, role: m.role, verificationStatus: m.org.verificationStatus })),
    };
  }

  async mfaSetup(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaSecret: secret, mfaEnabled: false } });
    return { secret, otpauthUrl: authenticator.keyuri(user.email ?? user.phone ?? user.id, 'ReVibe Care', secret) };
  }

  async mfaEnable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret || !authenticator.verify({ token: code, secret: user.mfaSecret })) throw new BadRequestException('Invalid code');
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    await this.audit.log(userId, 'mfa.enable', 'User', userId);
    return { mfaEnabled: true };
  }

  async sessions(userId: string) {
    return this.prisma.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, userAgent: true, ip: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  }
}
