import { createClient } from 'redis';

const client = createClient({
  socket: {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    tls: process.env.REDIS_TLS === 'true',
  },
  password: process.env.REDIS_PASSWORD || undefined,
});

client.on('error', (err) => console.error('Redis error:', err));
client.on('connect', () => console.log('✅ Redis connected'));

export const connectRedis = async () => {
  if (!client.isOpen) await client.connect();
};

export const redis = {
  get: (key: string) => client.get(key),
  set: (key: string, value: string, ttlSeconds?: number) =>
    ttlSeconds
      ? client.set(key, value, { EX: ttlSeconds })
      : client.set(key, value),
  del: (key: string) => client.del(key),
  exists: (key: string) => client.exists(key),
  expire: (key: string, seconds: number) => client.expire(key, seconds),
  incr: (key: string) => client.incr(key),
  keys: (pattern: string) => client.keys(pattern),
  flushPattern: async (pattern: string) => {
    const keys = await client.keys(pattern);
    if (keys.length > 0) await client.del(keys);
  },
};

export default client;
