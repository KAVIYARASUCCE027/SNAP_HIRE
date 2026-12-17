import crypto from 'crypto';
import { getRedisClient } from '../config/redis.js';

const DEFAULT_TTL = parseInt(process.env.AI_CACHE_TTL || '86400', 10);

export const generateRequestHash = (payload: any): string => {
    const str = JSON.stringify(payload);
    return crypto.createHash('sha256').update(str).digest('hex');
};

export const getCachedResult = async (hash: string): Promise<any | null> => {
    const client = getRedisClient();
    const result = await client.get(`ai:cache:${hash}`);
    if (result) {
        return JSON.parse(result);
    }
    return null;
};

export const cacheResult = async (hash: string, result: any, ttl: number = DEFAULT_TTL): Promise<void> => {
    const client = getRedisClient();
    await client.setex(`ai:cache:${hash}`, ttl, JSON.stringify(result));
};

export const acquireLock = async (hash: string, lockTimeoutMs: number = 30000): Promise<boolean> => {
    const client = getRedisClient();
    const result = await client.set(`ai:lock:${hash}`, 'LOCKED', 'PX', lockTimeoutMs, 'NX');
    return result === 'OK';
};

export const releaseLock = async (hash: string): Promise<void> => {
    const client = getRedisClient();
    await client.del(`ai:lock:${hash}`);
};
