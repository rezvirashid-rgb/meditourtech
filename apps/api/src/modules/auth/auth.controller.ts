import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ROLES } from '@medtour/shared';
import { CurrentUser, Public, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { AuthService } from './auth.service';

const AUTH_LIMIT = Number(process.env.AUTH_THROTTLE_LIMIT ?? 10);
const OtpReq = z.object({ target: z.string().min(5).max(120) });
const OtpVerify = z.object({ target: z.string().min(5), code: z.string().length(6), totp: z.string().optional() });
const Register = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  role: z.enum(ROLES),
  otp: z.string().length(6),
  orgName: z.string().max(160).optional(),
  referralCode: z.string().optional(),
});
const Login = z.object({ email: z.string().email(), password: z.string().min(1), totp: z.string().optional() });
const Refresh = z.object({ refreshToken: z.string().min(10) });

const meta = (req: any) => ({ ua: req.headers['user-agent'], ip: req.ip });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: AUTH_LIMIT, ttl: 60_000 } })
  @Post('otp/request')
  requestOtp(@Body(new ZodPipe(OtpReq)) b: z.infer<typeof OtpReq>) {
    return this.auth.requestOtp(b.target);
  }

  @Public()
  @Throttle({ default: { limit: AUTH_LIMIT, ttl: 60_000 } })
  @Post('otp/verify')
  verify(@Body(new ZodPipe(OtpVerify)) b: z.infer<typeof OtpVerify>, @Req() req: any) {
    return this.auth.verifyOtp(b.target, b.code, b.totp, meta(req));
  }

  @Public()
  @Post('register')
  register(@Body(new ZodPipe(Register)) b: z.infer<typeof Register>, @Req() req: any) {
    return this.auth.register(b, meta(req));
  }

  @Public()
  @Throttle({ default: { limit: AUTH_LIMIT, ttl: 60_000 } })
  @Post('login')
  login(@Body(new ZodPipe(Login)) b: z.infer<typeof Login>, @Req() req: any) {
    return this.auth.passwordLogin(b.email, b.password, b.totp, meta(req));
  }

  @Public()
  @Post('refresh')
  refresh(@Body(new ZodPipe(Refresh)) b: z.infer<typeof Refresh>) {
    return this.auth.refresh(b.refreshToken);
  }

  @Public()
  @Post('logout')
  logout(@Body(new ZodPipe(Refresh)) b: z.infer<typeof Refresh>) {
    return this.auth.logout(b.refreshToken);
  }

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.id);
  }

  @Get('sessions')
  sessions(@CurrentUser() u: AuthUser) {
    return this.auth.sessions(u.id);
  }

  @Post('mfa/setup')
  mfaSetup(@CurrentUser() u: AuthUser) {
    return this.auth.mfaSetup(u.id);
  }

  @Post('mfa/enable')
  mfaEnable(@CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ code: z.string().length(6) }))) b: { code: string }) {
    return this.auth.mfaEnable(u.id, b.code);
  }
}
