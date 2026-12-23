import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_PREFIX: z.string().default('api/v1'),
    CORS_ORIGINS: z.string().default('http://localhost:3001,http://localhost:3000'),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),

    DATABASE_URL: z.string().min(1),
    REDIS_HOST: z.string().default('localhost'),
    REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
    REDIS_PASSWORD: z.string().optional().default(''),
    REDIS_URL: z.string().optional().default(''),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    DEVICE_SIGNAL_PEPPER: z.string().min(32, 'DEVICE_SIGNAL_PEPPER must be at least 32 characters'),
    WATERMARK_SIGNING_SECRET: z
      .string()
      .min(32, 'WATERMARK_SIGNING_SECRET must be at least 32 characters'),

    S3_ENDPOINT: z.string().default('http://localhost:9000'),
    S3_PUBLIC_ENDPOINT: z.string().optional().default(''),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z.string().default('coursatak-assets'),
    S3_ACCESS_KEY_ID: z.string().default('coursatak_minio'),
    S3_SECRET_ACCESS_KEY: z.string().default('change_me_local_minio_password'),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

    DRM_PROVIDER: z.enum(['PLACEHOLDER', 'VDOCIPHER', 'BUNNY_STREAM', 'CUSTOM_DRM']).default('PLACEHOLDER'),
    ALLOW_PLACEHOLDER_DRM: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    VDOCIPHER_API_SECRET: z.string().optional().default(''),
    VDOCIPHER_API_BASE_URL: z.string().url().default('https://dev.vdocipher.com/api'),
    VDOCIPHER_FOLDER_ID: z.string().optional().default(''),

    ATTESTATION_MODE: z.enum(['STRICT', 'DEV_MOCK']).default('DEV_MOCK'),
    GOOGLE_PLAY_INTEGRITY_PACKAGE_NAME: z.string().optional().default(''),
    APPLE_APP_ATTEST_TEAM_ID: z.string().optional().default(''),
    APPLE_APP_ATTEST_BUNDLE_ID: z.string().optional().default(''),

    THROTTLE_DEFAULT_TTL_MS: z.coerce.number().int().min(1000).default(60000),
    THROTTLE_DEFAULT_LIMIT: z.coerce.number().int().min(1).default(120),
    AUTH_LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
    AUTH_LOGIN_LOCKOUT_SECONDS: z.coerce.number().int().min(30).default(300),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.ATTESTATION_MODE === 'DEV_MOCK') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ATTESTATION_MODE'],
          message: 'ATTESTATION_MODE=DEV_MOCK is forbidden in production.',
        });
      }
      if (data.DRM_PROVIDER === 'PLACEHOLDER' && !data.ALLOW_PLACEHOLDER_DRM) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DRM_PROVIDER'],
          message: 'PLACEHOLDER DRM provider is forbidden in production unless ALLOW_PLACEHOLDER_DRM=true.',
        });
      }
    }
    if (data.DRM_PROVIDER === 'VDOCIPHER' && data.VDOCIPHER_API_SECRET.trim().length < 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['VDOCIPHER_API_SECRET'],
        message: 'VDOCIPHER_API_SECRET is required when DRM_PROVIDER=VDOCIPHER.',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
