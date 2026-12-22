'use strict';

/**
 * Redis cache adapter.
 *
 * The API ships with zero npm dependencies, so this adapter does not bundle
 * a Redis client. Instead it accepts any client object with the small
 * Redis-style surface used below — `get`, `set`, `del`, and optionally
 * `keys`/`scan` — which matches the official `redis` package and
 * `ioredis`. In production you wire it up once at startup:
 *
 *   const { createClient } = require('redis');        // npm i redis
 *   const client = createClient({ url: process.env.REDIS_URL });
 *   await client.connect();
 *   const cache = new RedisCache({ url: process.env.REDIS_URL, client });
 *
 * Graceful fallback (the default path in this repo):
 * - REDIS_URL unset            -> everything delegates to the in-memory
 *                                 LRU cache. This is the real, tested
 *                                 code path for local development.
 * - REDIS_URL set, no client   -> a warning is logged once and the memory
 *                                 cache is used, so the API still boots.
 * - Client call fails at runtime -> the error is logged once, the call
 *                                 falls back to memory, and the request
 *                                 still succeeds. A cache outage must
 *                                 never take the API down.
 *
 * Values are JSON-serialised for Redis; TTLs are passed as PX expiry.
 * Prefix invalidation uses SCAN when the client supports it (never KEYS
 * on a production server if it can be avoided), falling back to a local
 * index of keys this process has written.
 */

const { MemoryCache } = require('./cache');

class RedisCache {
  /**
   * @param {object} [options]
   * @param {string} [options.url] REDIS_URL, e.g. redis://localhost:6379
   * @param {object} [options.client] Redis-style client (see header).
   * @param {MemoryCache} [options.fallback] Fallback cache instance.
   * @param {number} [options.defaultTtlMs]
   * @param {{ warn: Function }} [options.logger]
   */
  constructor(options = {}) {
    this.url = options.url || '';
    this.client = options.client || null;
    this.fallback =
      options.fallback ||
      new MemoryCache({ defaultTtlMs: options.defaultTtlMs });
    this.defaultTtlMs = options.defaultTtlMs ?? this.fallback.defaultTtlMs;
    this.logger = options.logger || console;
    this.warned = false;
    /** Keys written through Redis by this process, for prefix deletes. */
    this.knownKeys = new Set();
    this.counters = { hits: 0, misses: 0, sets: 0, evictions: 0 };

    if (this.url && !this.client) {
      this.warnOnce(
        'REDIS_URL is set but no Redis client was provided; ' +
          'falling back to the in-memory cache. See src/cache/redisCache.js.',
      );
    }
    this.mode = this.client ? 'redis' : 'memory-fallback';
  }

  warnOnce(message) {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(`[cache] ${message}`);
  }

  /** Run a Redis operation, degrading to the fallback on any failure. */
  async withFallback(operation, fallbackOperation) {
    if (!this.client) return fallbackOperation();
    try {
      return await operation(this.client);
    } catch (err) {
      this.warnOnce(`Redis operation failed (${err instanceof Error ? err.message : err}); using in-memory cache.`);
      return fallbackOperation();
    }
  }

  async get(key) {
    return this.withFallback(
      async (client) => {
        const raw = await client.get(key);
        if (raw === null || raw === undefined) {
          this.counters.misses += 1;
          return null;
        }
        this.counters.hits += 1;
        return JSON.parse(raw);
      },
      () => this.fallback.get(key),
    );
  }

  async set(key, value, ttlMs = this.defaultTtlMs) {
    return this.withFallback(
      async (client) => {
        // Official `redis` client: set(key, value, { PX: ttlMs }).
        // ioredis: set(key, value, 'PX', ttlMs). Try the options-object
        // form first, then the positional form.
        try {
          await client.set(key, JSON.stringify(value), { PX: ttlMs });
        } catch {
          await client.set(key, JSON.stringify(value), 'PX', ttlMs);
        }
        this.knownKeys.add(key);
        this.counters.sets += 1;
      },
      () => this.fallback.set(key, value, ttlMs),
    );
  }

  async delete(key) {
    return this.withFallback(
      async (client) => {
        this.knownKeys.delete(key);
        const removed = await client.del(key);
        return removed > 0;
      },
      () => this.fallback.delete(key),
    );
  }

  async deleteByPrefix(prefix) {
    return this.withFallback(
      async (client) => {
        const keys = await this.scanKeys(client, prefix);
        if (keys.length === 0) return 0;
        await client.del(keys);
        for (const key of keys) this.knownKeys.delete(key);
        return keys.length;
      },
      () => this.fallback.deleteByPrefix(prefix),
    );
  }

  /** Find keys by prefix via SCAN, else KEYS, else the local index. */
  async scanKeys(client, prefix) {
    const pattern = `${prefix}*`;
    if (typeof client.scanIterator === 'function') {
      const keys = [];
      for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
        keys.push(key);
      }
      return keys;
    }
    if (typeof client.keys === 'function') {
      return client.keys(pattern);
    }
    return [...this.knownKeys].filter((key) => key.startsWith(prefix));
  }

  async clear() {
    return this.withFallback(
      async (client) => {
        const keys = [...this.knownKeys];
        if (keys.length) await client.del(keys);
        this.knownKeys.clear();
        await this.fallback.clear();
      },
      () => this.fallback.clear(),
    );
  }

  stats() {
    if (!this.client) return this.fallback.stats();
    return { ...this.counters, size: this.knownKeys.size };
  }
}

module.exports = { RedisCache };
