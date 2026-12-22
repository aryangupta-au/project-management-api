'use strict';

/**
 * Cache layer — interface plus in-memory LRU implementation.
 *
 * Every cache implementation exposes the same async contract
 * (see `Cache` in src/types.ts):
 *
 *   get(key)              -> value | null
 *   set(key, value, ttlMs)
 *   delete(key)           -> boolean
 *   deleteByPrefix(prefix)-> number removed
 *   clear()
 *   stats()               -> { hits, misses, sets, evictions, size }
 *
 * The interface is async even though the memory implementation is
 * synchronous internally, so the Redis adapter (redisCache.js) can be
 * swapped in without changing any caller.
 *
 * Design notes:
 * - LRU eviction: a Map preserves insertion order, so the first key is
 *   always the least recently used. Reads re-insert their entry to mark
 *   it as recently used.
 * - TTL per entry (default from the constructor). Expired entries are
 *   removed lazily on read and in bulk via pruneExpired().
 * - Values are deep-cloned on the way in and out (structuredClone), so a
 *   caller mutating a returned list can never poison the cached copy.
 * - Keys are namespaced strings such as
 *   "projects:list:<userId>:<query-fingerprint>"; invalidation works by
 *   prefix, which keeps write paths simple and safe (see services).
 */

const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 30_000;

class MemoryCache {
  /**
   * @param {object} [options]
   * @param {number} [options.maxEntries] LRU capacity (default 500).
   * @param {number} [options.defaultTtlMs] Default entry lifetime.
   * @param {() => number} [options.now] Clock, injectable for tests.
   */
  constructor(options = {}) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
    this.now = options.now ?? Date.now;
    /** @type {Map<string, { value: unknown, expiresAt: number }>} */
    this.entries = new Map();
    this.counters = { hits: 0, misses: 0, sets: 0, evictions: 0 };
    this.mode = 'memory';
  }

  async get(key) {
    const entry = this.entries.get(key);
    if (!entry) {
      this.counters.misses += 1;
      return null;
    }
    if (this.now() >= entry.expiresAt) {
      this.entries.delete(key);
      this.counters.misses += 1;
      return null;
    }
    // Mark as most recently used.
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.counters.hits += 1;
    return structuredClone(entry.value);
  }

  async set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, {
      value: structuredClone(value),
      expiresAt: this.now() + ttlMs,
    });
    this.counters.sets += 1;
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
      this.counters.evictions += 1;
    }
  }

  async delete(key) {
    return this.entries.delete(key);
  }

  async deleteByPrefix(prefix) {
    let removed = 0;
    for (const key of [...this.entries.keys()]) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  async clear() {
    this.entries.clear();
  }

  /** Remove every expired entry; returns how many were pruned. */
  pruneExpired() {
    const now = this.now();
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (now >= entry.expiresAt) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  get size() {
    return this.entries.size;
  }

  stats() {
    return { ...this.counters, size: this.entries.size };
  }
}

/**
 * Deterministic cache key for a list endpoint. The user id (and role) are
 * part of the key because list visibility depends on who is asking —
 * cached results must never leak across users.
 *
 * @param {string} namespace e.g. 'projects:list' or 'tasks:list'
 * @param {{ id: string, role: string }} user
 * @param {import('../types').ListQuery} query
 * @param {object} [filters] Filter name -> value (undefined = unset).
 */
function buildListCacheKey(namespace, user, query, filters = {}) {
  const filterRecord = /** @type {Record<string, string | undefined>} */ (filters);
  const filterPart = Object.keys(filterRecord)
    .sort()
    .map((name) => `${name}=${filterRecord[name] ?? ''}`)
    .join('&');
  const queryPart =
    `page=${query.page}&limit=${query.limit}&sort=${query.sort}` +
    `&order=${query.order}&q=${query.q}`;
  return `${namespace}:${user.id}:${user.role}:${queryPart}:${filterPart}`;
}

module.exports = { MemoryCache, buildListCacheKey, DEFAULT_MAX_ENTRIES, DEFAULT_TTL_MS };
