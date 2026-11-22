import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../../common/audit/audit.service';
import { JwtPayload } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { env } from '../../common/env';
import { Errors } from '../../common/errors/app.exception';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginDto } from './auth.dto';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
// Constant-time-ish dummy hash so unknown emails cost the same as wrong passwords.
const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8.0bEaTq0rGDS3e5lZVBk9iB5Eavzi';

export function toUserDto(u: User & { role: Role }) {
  const { passwordHash: _ph, roleId: _rid, role, ...rest } = u;
  return { ...rest, role: role.name };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    // Cross-tenant lookup: the tenant is not known before login.
    const candidates = await this.prisma.raw.user.findMany({
      where: {
        email,
        isActive: true,
        tenant: { isActive: true, ...(dto.tenantSlug ? { slug: dto.tenantSlug } : {}) },
      },
      include: { role: true },
    });
    if (candidates.length > 1) throw Errors.tenantAmbiguous();
    const user = candidates[0];
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw Errors.invalidCredentials();

    return RequestCtx.asTenant(user.tenantId, async () => {
      const tokens = await this.issueTokens(user);
      await this.prisma.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await this.audit.log({ action: 'auth.login', entity: 'User', entityId: user.id, actorId: user.id });
      return { ...tokens, user: toUserDto(user) };
    }, { ip: RequestCtx.get()?.ip, userAgent: RequestCtx.get()?.userAgent });
  }

  /** Rotating refresh tokens: each refresh revokes the old token; reuse of a revoked token revokes the whole family. */
  async refresh(rawToken: string) {
    const hash = sha256(rawToken);
    const stored = await this.prisma.raw.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { user: { include: { role: true } } },
    });
    if (!stored) throw Errors.invalidRefreshToken();
    if (stored.revokedAt) {
      // Token reuse → likely theft. Revoke every live token for this user.
      await this.prisma.raw.refreshToken.updateMany({
        where: { tenantId: stored.tenantId, userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw Errors.invalidRefreshToken();
    }
    if (stored.expiresAt < new Date() || !stored.user.isActive) throw Errors.invalidRefreshToken();

    return RequestCtx.asTenant(stored.tenantId, async () => {
      const tokens = await this.issueTokens(stored.user);
      await this.prisma.db.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date(), replacedBy: tokens.refreshTokenId },
      });
      const { refreshTokenId: _, ...pair } = tokens;
      return pair;
    });
  }

  async logout(userId: string, rawToken?: string, deviceToken?: string) {
    if (rawToken) {
      await this.prisma.db.refreshToken.updateMany({
        where: { userId, tokenHash: sha256(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (deviceToken) await this.prisma.db.deviceToken.deleteMany({ where: { userId, token: deviceToken } });
    await this.audit.log({ action: 'auth.logout', entity: 'User', entityId: userId });
  }

  async me(userId: string) {
    const user = await this.prisma.db.user.findUnique({ where: { id: userId }, include: { role: true } });
    if (!user) throw Errors.unauthorized();
    return toUserDto(user);
  }

  private async issueTokens(user: User & { role: Role }) {
    const payload: JwtPayload = { sub: user.id, tid: user.tenantId, role: user.role.name, lang: user.preferredLanguage };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: env.jwtAccessTtl });
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshTtl = env.refreshTtlDays * 86400;
    const ctx = RequestCtx.get();
    const row = await this.prisma.db.refreshToken.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
        ip: ctx?.ip,
        userAgent: ctx?.userAgent?.slice(0, 500),
      },
    });
    return {
      accessToken,
      refreshToken,
      accessTokenExpiresIn: env.jwtAccessTtl,
      refreshTokenExpiresIn: refreshTtl,
      refreshTokenId: row.id,
    };
  }
}
