'use strict';

/**
 * Shared cache instance for the process.
 *
 * Selection logic:
 * - REDIS_URL set  -> RedisCache adapter (which itself falls back to
 *                     memory until a real client is injected — see
 *                     redisCache.js for the production wiring).
 * - REDIS_URL unset -> in-memory LRU cache.
 *
 * CACHE_TTL_MS tunes the default entry lifetime (30 s out of the box:
 * long enough to absorb list-endpoint bursts, short enough that even a
 * missed invalidation self-heals quickly).
 *
 * Invalidation policy (enforced in the service layer):
 * - Any project write  -> drop `projects:list:` and `tasks:list:`
 *   (membership changes alter task visibility too).
 * - Any task write     -> drop `tasks:list:`.
 * - Role change        -> drop both (visibility depends on role).
 * Comment writes do not affect list payloads, so they do not invalidate.
 */

const { MemoryCache, buildListCacheKey } = require('./cache');
const { RedisCache } = require('./redisCache');

const defaultTtlMs = Number(process.env.CACHE_TTL_MS) || 30_000;
const maxEntries = Number(process.env.CACHE_MAX_ENTRIES) || 500;

function createCache(env = process.env) {
  const memory = new MemoryCache({ maxEntries, defaultTtlMs });
  if (env.REDIS_URL) {
    return new RedisCache({ url: env.REDIS_URL, fallback: memory, defaultTtlMs });
  }
  return memory;
}

const cache = createCache();

/**
 * Best-effort invalidation: a cache failure must never fail a write that
 * has already succeeded, so errors are logged and swallowed here.
 */
async function invalidate(...prefixes) {
  for (const prefix of prefixes) {
    try {
      await cache.deleteByPrefix(prefix);
    } catch (err) {
      console.warn(`[cache] invalidation failed for ${prefix}: ${err instanceof Error ? err.message : err}`);
    }
  }
}

const PROJECT_LIST_PREFIX = 'projects:list:';
const TASK_LIST_PREFIX = 'tasks:list:';

module.exports = {
  cache,
  createCache,
  invalidate,
  buildListCacheKey,
  PROJECT_LIST_PREFIX,
  TASK_LIST_PREFIX,
};
