'use strict';

process.env.LOG_REQUESTS = 'false';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { MemoryCache, buildListCacheKey } = require('../src/cache/cache');
const { RedisCache } = require('../src/cache/redisCache');
const { createCache, cache } = require('../src/cache');
const { createApp } = require('../src/app');
const { store } = require('../src/models/store');

/* ------------------------------------------------------------------ */
/* MemoryCache (LRU + TTL)                                             */
/* ------------------------------------------------------------------ */

test('memory cache: set/get round-trip and miss returns null', async () => {
  const c = new MemoryCache();
  assert.equal(await c.get('missing'), null);
  await c.set('k', { items: [1, 2, 3] });
  assert.deepEqual(await c.get('k'), { items: [1, 2, 3] });
  assert.equal(c.stats().hits, 1);
  assert.equal(c.stats().misses, 1);
});

test('memory cache: entries expire after their TTL', async () => {
  let now = 1_000;
  const c = new MemoryCache({ now: () => now, defaultTtlMs: 500 });
  await c.set('k', 'v');
  now += 499;
  assert.equal(await c.get('k'), 'v');
  now += 1; // exactly at expiry
  assert.equal(await c.get('k'), null);
  assert.equal(c.size, 0);
});

test('memory cache: per-entry TTL overrides the default', async () => {
  let now = 0;
  const c = new MemoryCache({ now: () => now, defaultTtlMs: 10_000 });
  await c.set('short', 1, 100);
  await c.set('long', 2);
  now = 200;
  assert.equal(await c.get('short'), null);
  assert.equal(await c.get('long'), 2);
});

test('memory cache: LRU eviction drops the least recently used entry', async () => {
  const c = new MemoryCache({ maxEntries: 3 });
  await c.set('a', 1);
  await c.set('b', 2);
  await c.set('c', 3);
  await c.get('a'); // a is now most recently used; b is oldest
  await c.set('d', 4);
  assert.equal(await c.get('b'), null);
  assert.equal(await c.get('a'), 1);
  assert.equal(await c.get('c'), 3);
  assert.equal(await c.get('d'), 4);
  assert.equal(c.stats().evictions, 1);
});

test('memory cache: overwriting a key refreshes value and recency', async () => {
  const c = new MemoryCache({ maxEntries: 2 });
  await c.set('a', 1);
  await c.set('b', 2);
  await c.set('a', 10);
  await c.set('c', 3); // evicts b, not the refreshed a
  assert.equal(await c.get('a'), 10);
  assert.equal(await c.get('b'), null);
});

test('memory cache: delete, deleteByPrefix and clear', async () => {
  const c = new MemoryCache();
  await c.set('projects:list:u1:x', 1);
  await c.set('projects:list:u2:x', 2);
  await c.set('tasks:list:u1:x', 3);
  assert.equal(await c.deleteByPrefix('projects:list:'), 2);
  assert.equal(await c.get('tasks:list:u1:x'), 3);
  assert.equal(await c.delete('tasks:list:u1:x'), true);
  assert.equal(await c.delete('tasks:list:u1:x'), false);
  await c.set('k', 1);
  await c.clear();
  assert.equal(c.size, 0);
});

test('memory cache: returned values are copies, not references', async () => {
  const c = new MemoryCache();
  const original = { items: [{ name: 'Alpha' }] };
  await c.set('k', original);
  original.items[0].name = 'Mutated after set';
  const first = await c.get('k');
  assert.equal(first.items[0].name, 'Alpha');
  first.items[0].name = 'Mutated after get';
  const second = await c.get('k');
  assert.equal(second.items[0].name, 'Alpha');
});

test('memory cache: pruneExpired removes only expired entries', async () => {
  let now = 0;
  const c = new MemoryCache({ now: () => now });
  await c.set('a', 1, 100);
  await c.set('b', 2, 1_000);
  now = 500;
  assert.equal(c.pruneExpired(), 1);
  assert.equal(await c.get('b'), 2);
});

/* ------------------------------------------------------------------ */
/* Cache keys                                                          */
/* ------------------------------------------------------------------ */

test('buildListCacheKey: user, role, query and filters all matter', () => {
  const query = { page: 1, limit: 20, sort: 'createdAt', order: 'desc', q: '' };
  const alice = { id: 'u1', role: 'member' };
  const bob = { id: 'u2', role: 'member' };
  const aliceAdmin = { id: 'u1', role: 'admin' };
  const base = buildListCacheKey('projects:list', alice, query, { status: 'active' });
  assert.notEqual(base, buildListCacheKey('projects:list', bob, query, { status: 'active' }));
  assert.notEqual(base, buildListCacheKey('projects:list', aliceAdmin, query, { status: 'active' }));
  assert.notEqual(base, buildListCacheKey('projects:list', alice, { ...query, page: 2 }, { status: 'active' }));
  assert.notEqual(base, buildListCacheKey('projects:list', alice, query, { status: 'archived' }));
  assert.notEqual(base, buildListCacheKey('tasks:list', alice, query, { status: 'active' }));
  // Filter key order must not change the cache key.
  assert.equal(
    buildListCacheKey('tasks:list', alice, query, { status: 'todo', priority: 'high' }),
    buildListCacheKey('tasks:list', alice, query, { priority: 'high', status: 'todo' }),
  );
});

/* ------------------------------------------------------------------ */
/* RedisCache adapter + fallback                                       */
/* ------------------------------------------------------------------ */

test('redis cache: without REDIS_URL/client it falls back to memory', async () => {
  const warnings = [];
  const c = new RedisCache({ logger: { warn: (m) => warnings.push(m) } });
  assert.equal(c.mode, 'memory-fallback');
  await c.set('k', { ok: true });
  assert.deepEqual(await c.get('k'), { ok: true });
  assert.equal(warnings.length, 0);
});

test('redis cache: REDIS_URL without a client warns once and still works', async () => {
  const warnings = [];
  const c = new RedisCache({
    url: 'redis://127.0.0.1:6379',
    logger: { warn: (m) => warnings.push(m) },
  });
  assert.equal(c.mode, 'memory-fallback');
  await c.set('k', 1);
  assert.equal(await c.get('k'), 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /REDIS_URL/);
});

test('redis cache: uses an injected Redis-style client with JSON + PX expiry', async () => {
  const backing = new Map();
  const calls = [];
  const fakeClient = {
    async get(key) { calls.push(['get', key]); return backing.get(key) ?? null; },
    async set(key, value, options) {
      calls.push(['set', key, options]);
      backing.set(key, value);
      return 'OK';
    },
    async del(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      let removed = 0;
      for (const key of list) if (backing.delete(key)) removed += 1;
      return removed;
    },
    async keys(pattern) {
      const prefix = pattern.replace(/\*$/, '');
      return [...backing.keys()].filter((k) => k.startsWith(prefix));
    },
  };
  const c = new RedisCache({ url: 'redis://127.0.0.1:6379', client: fakeClient });
  assert.equal(c.mode, 'redis');
  await c.set('projects:list:u1:x', { items: [] }, 5_000);
  assert.deepEqual(await c.get('projects:list:u1:x'), { items: [] });
  assert.deepEqual(calls.find(([op]) => op === 'set')[2], { PX: 5_000 });
  await c.set('projects:list:u2:x', { items: [1] });
  assert.equal(await c.deleteByPrefix('projects:list:'), 2);
  assert.equal(await c.get('projects:list:u1:x'), null);
});

test('redis cache: client failures degrade to memory instead of throwing', async () => {
  const warnings = [];
  const brokenClient = {
    async get() { throw new Error('connection refused'); },
    async set() { throw new Error('connection refused'); },
    async del() { throw new Error('connection refused'); },
  };
  const c = new RedisCache({
    url: 'redis://127.0.0.1:6379',
    client: brokenClient,
    logger: { warn: (m) => warnings.push(m) },
  });
  await c.set('k', 'from-fallback');
  assert.equal(await c.get('k'), 'from-fallback');
  assert.equal(warnings.length, 1); // warned once, not per operation
});

test('createCache: selects memory without REDIS_URL, adapter with it', () => {
  assert.equal(createCache({}).mode, 'memory');
  assert.equal(createCache({ REDIS_URL: 'redis://127.0.0.1:6379' }).mode, 'memory-fallback');
});

/* ------------------------------------------------------------------ */
/* End-to-end: list caching + invalidation through the HTTP API        */
/* ------------------------------------------------------------------ */

let server;
let base;

before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(async () => {
  store.reset();
  await cache.clear();
});

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

async function registerAdmin() {
  const res = await api('POST', '/auth/register', {
    body: { name: 'Cache Tester', email: 'cache@test.dev', password: 'Password123!' },
  });
  return res.json.data.token;
}

test('project list is cached, and a create invalidates it', async () => {
  const token = await registerAdmin();
  await api('POST', '/projects', { token, body: { name: 'Alpha' } });

  const first = await api('GET', '/projects', { token });
  assert.equal(first.json.pagination.total, 1);
  const hitsAfterFirst = cache.stats().hits;

  const second = await api('GET', '/projects', { token });
  assert.equal(second.json.pagination.total, 1);
  assert.ok(cache.stats().hits > hitsAfterFirst, 'second list should be a cache hit');

  await api('POST', '/projects', { token, body: { name: 'Beta' } });
  const third = await api('GET', '/projects', { token });
  assert.equal(third.json.pagination.total, 2, 'write must invalidate the cached list');
});

test('task list cache is invalidated by task and project writes', async () => {
  const token = await registerAdmin();
  const project = await api('POST', '/projects', { token, body: { name: 'Alpha' } });
  const projectId = project.json.data.project.id;

  await api('POST', `/projects/${projectId}/tasks`, { token, body: { title: 'First task' } });
  let list = await api('GET', '/tasks', { token });
  assert.equal(list.json.pagination.total, 1);
  list = await api('GET', '/tasks', { token }); // served from cache
  assert.equal(list.json.pagination.total, 1);

  await api('POST', `/projects/${projectId}/tasks`, { token, body: { title: 'Second task' } });
  list = await api('GET', '/tasks', { token });
  assert.equal(list.json.pagination.total, 2);

  // Deleting the project cascades and must also drop cached task lists.
  await api('DELETE', `/projects/${projectId}`, { token });
  list = await api('GET', '/tasks', { token });
  assert.equal(list.json.pagination.total, 0);
});

test('cached lists never leak across users', async () => {
  const adminToken = await registerAdmin();
  await api('POST', '/projects', { token: adminToken, body: { name: 'Admin only project' } });
  const adminList = await api('GET', '/projects', { token: adminToken });
  assert.equal(adminList.json.pagination.total, 1);

  const member = await api('POST', '/auth/register', {
    body: { name: 'Member', email: 'member@test.dev', password: 'Password123!' },
  });
  const memberList = await api('GET', '/projects', { token: member.json.data.token });
  assert.equal(memberList.json.pagination.total, 0);
});

test('health endpoint reports cache mode and stats', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.data.cache.mode, cache.mode);
  assert.equal(typeof res.json.data.cache.hits, 'number');
});
