'use strict';

/**
 * In-memory data layer.
 *
 * Repositories expose a small, storage-shaped interface (insert / findById /
 * findAll / update / delete) so the Map-backed implementation can later be
 * swapped for SQLite/Postgres/MongoDB without touching services or
 * controllers. Services depend on this interface, never on the Maps directly.
 */
class Collection {
  constructor() {
    this.records = new Map();
  }
  insert(record) {
    this.records.set(record.id, record);
    return record;
  }
  findById(id) {
    return this.records.get(id) || null;
  }
  findAll() {
    return [...this.records.values()];
  }
  findWhere(predicate) {
    return this.findAll().filter(predicate);
  }
  update(id, patch) {
    const existing = this.records.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id };
    this.records.set(id, updated);
    return updated;
  }
  delete(id) {
    return this.records.delete(id);
  }
  clear() {
    this.records.clear();
  }
  get size() {
    return this.records.size;
  }
}

class Store {
  constructor() {
    this.users = new Collection();
    this.projects = new Collection();
    this.tasks = new Collection();
    this.comments = new Collection();
    // token string -> { userId, expiresAt }
    this.tokens = new Map();
  }
  reset() {
    this.users.clear();
    this.projects.clear();
    this.tasks.clear();
    this.comments.clear();
    this.tokens.clear();
  }
}

// Single shared instance for the process; tests call store.reset().
const store = new Store();

module.exports = { store, Store, Collection };
