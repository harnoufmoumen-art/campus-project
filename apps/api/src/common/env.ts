/** Typed, validated access to environment variables. */
function req(name: string, fallback?: string): string {
  const v = process.env[name] || fallback;
  if (v === undefined || v === '') throw new Error(`Missing required env var ${name}`);
  return v;
}
const num = (name: string, fallback: number) => Number(process.env[name] || fallback);
const bool = (name: string, fallback: boolean) =>
  process.env[name] === undefined
    ? fallback
    : ['1', 'true', 'yes'].includes(String(process.env[name]).toLowerCase());

export const env = {
  get nodeEnv() {
    return process.env.NODE_ENV ?? 'development';
  },
  get isProd() {
    return this.nodeEnv === 'production';
  },
  get port() {
    return num('PORT', 3000);
  },
  get corsOrigins() {
    return (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  },
  get publicWebUrl() {
    return process.env.PUBLIC_WEB_URL ?? 'http://localhost:3001';
  },
  get redisUrl() {
    return req('REDIS_URL', 'redis://localhost:6379');
  },
  get jwtAccessSecret() {
    const s = req('JWT_ACCESS_SECRET', this.isProd ? undefined : 'dev-only-secret');
    if (this.isProd && s.length < 32) throw new Error('JWT_ACCESS_SECRET must be at least 32 chars in production');
    return s;
  },
  get jwtAccessTtl() {
    return num('JWT_ACCESS_TTL_SECONDS', 900);
  },
  get refreshTtlDays() {
    return num('REFRESH_TOKEN_TTL_DAYS', 30);
  },
  s3: {
    get endpoint() {
      return req('S3_ENDPOINT', 'http://localhost:9000');
    },
    get publicEndpoint() {
      return process.env.S3_PUBLIC_ENDPOINT || req('S3_ENDPOINT', 'http://localhost:9000');
    },
    get region() {
      return process.env.S3_REGION ?? 'us-east-1';
    },
    get bucket() {
      return req('S3_BUCKET', 'campus-media');
    },
    get accessKey() {
      return req('S3_ACCESS_KEY', 'minioadmin');
    },
    get secretKey() {
      return req('S3_SECRET_KEY', 'minioadmin');
    },
    get forcePathStyle() {
      return bool('S3_FORCE_PATH_STYLE', true);
    },
  },
  media: {
    get maxImageBytes() {
      return num('MEDIA_MAX_IMAGE_MB', 15) * 1024 * 1024;
    },
    get maxVideoBytes() {
      return num('MEDIA_MAX_VIDEO_MB', 200) * 1024 * 1024;
    },
    get maxAudioBytes() {
      return num('MEDIA_MAX_AUDIO_MB', 25) * 1024 * 1024;
    },
  },
  smtp: {
    get host() {
      return process.env.SMTP_HOST ?? 'localhost';
    },
    get port() {
      return num('SMTP_PORT', 1025);
    },
    get secure() {
      return bool('SMTP_SECURE', false);
    },
    get user() {
      return process.env.SMTP_USER || undefined;
    },
    get pass() {
      return process.env.SMTP_PASS || undefined;
    },
    get from() {
      return process.env.MAIL_FROM ?? 'Campus Maintenance <no-reply@campus.local>';
    },
  },
  get expoAccessToken() {
    return process.env.EXPO_ACCESS_TOKEN || undefined;
  },
  get fcmServiceAccountPath() {
    return process.env.FCM_SERVICE_ACCOUNT_PATH || undefined;
  },
  get smsDriver() {
    return process.env.SMS_DRIVER ?? 'log';
  },
  get autoCloseHours() {
    return num('AUTO_CLOSE_HOURS', 48);
  },
  get slaWarningPct() {
    return num('SLA_WARNING_PCT', 75);
  },
  get chromiumPath() {
    return process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
  },
};
