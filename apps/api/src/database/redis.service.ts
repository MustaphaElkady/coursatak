import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../config/app-config.service';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public readonly client: Redis;

  constructor(private readonly config: AppConfigService) {
    const url = this.config.get('REDIS_URL');
    this.client = url
      ? new Redis(url, { maxRetriesPerRequest: null })
      : new Redis({
          host: this.config.get('REDIS_HOST'),
          port: this.config.get('REDIS_PORT'),
          password: this.config.get('REDIS_PASSWORD') || undefined,
          maxRetriesPerRequest: null,
        });

    this.client.on('error', (err) => {
      this.logger.error(`Redis error: ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  // --- Immediate Token & User Revocation ---
  async revokeAccessJti(jti: string, ttlSeconds = 1800): Promise<void> {
    await this.client.set(`revoked:jti:${jti}`, '1', 'EX', ttlSeconds);
  }

  async isAccessJtiRevoked(jti: string): Promise<boolean> {
    return (await this.client.exists(`revoked:jti:${jti}`)) === 1;
  }

  async markUserRevoked(userId: string, reason: string, ttlSeconds = 3600): Promise<void> {
    await this.client.set(`revoked:user:${userId}`, reason, 'EX', ttlSeconds);
  }

  async clearUserRevoked(userId: string): Promise<void> {
    await this.client.del(`revoked:user:${userId}`);
  }

  async getUserRevokedReason(userId: string): Promise<string | null> {
    return this.client.get(`revoked:user:${userId}`);
  }

  async markDeviceRevoked(deviceBindingId: string, ttlSeconds = 3600): Promise<void> {
    await this.client.set(`revoked:device:${deviceBindingId}`, '1', 'EX', ttlSeconds);
  }

  async isDeviceRevoked(deviceBindingId: string): Promise<boolean> {
    return (await this.client.exists(`revoked:device:${deviceBindingId}`)) === 1;
  }

  // --- Cryptographic Device Login Challenge Nonces ---
  async storeChallenge(challengeId: string, nonce: string, ttlSeconds = 120): Promise<void> {
    await this.client.set(`auth:challenge:${challengeId}`, nonce, 'EX', ttlSeconds);
  }

  async consumeChallenge(challengeId: string): Promise<string | null> {
    const key = `auth:challenge:${challengeId}`;
    const value = await this.client.get(key);
    if (value) {
      await this.client.del(key);
    }
    return value;
  }

  // --- Progressive Login Abuse Lockout ---
  async recordFailedLogin(key: string, lockoutSeconds: number): Promise<number> {
    const redisKey = `auth:fail:${key}`;
    const attempts = await this.client.incr(redisKey);
    if (attempts === 1) {
      await this.client.expire(redisKey, lockoutSeconds);
    }
    return attempts;
  }

  async getFailedLoginAttempts(key: string): Promise<number> {
    const val = await this.client.get(`auth:fail:${key}`);
    return val ? parseInt(val, 10) : 0;
  }

  async resetFailedLogin(key: string): Promise<void> {
    await this.client.del(`auth:fail:${key}`);
  }
}
