'use strict';

/**
 * Unit tests for list-query parsing/application and the declarative
 * validator — the pure functions behind every list endpoint.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseListQuery, applyListQuery } = require('../src/utils/pagination');
const { validate } = require('../src/middleware/validation');

const params = (obj) => new URLSearchParams(obj);

/* ------------------------------------------------------------------ */
/* parseListQuery                                                      */
/* ------------------------------------------------------------------ */

test('parseListQuery: defaults are page 1, limit 20, desc, empty search', () => {
  const query = parseListQuery(params({}), ['createdAt', 'name']);
  assert.deepEqual(query, {
    page: 1, limit: 20, sort: 'createdAt', order: 'desc', q: '',
  });
});

test('parseListQuery: limit is clamped to 1..100', () => {
  assert.equal(parseListQuery(params({ limit: '500' }), ['createdAt']).limit, 100);
  assert.equal(parseListQuery(params({ limit: '0' }), ['createdAt']).limit, 20);
  assert.equal(parseListQuery(params({ limit: '-5' }), ['createdAt']).limit, 1);
  assert.equal(parseListQuery(params({ limit: '7' }), ['createdAt']).limit, 7);
});

test('parseListQuery: invalid page falls back to 1', () => {
  assert.equal(parseListQuery(params({ page: 'abc' }), ['createdAt']).page, 1);
  assert.equal(parseListQuery(params({ page: '-2' }), ['createdAt']).page, 1);
  assert.equal(parseListQuery(params({ page: '3' }), ['createdAt']).page, 3);
});

test('parseListQuery: sort is whitelisted, order and q are normalised', () => {
  const allowed = ['createdAt', 'name'];
  assert.equal(parseListQuery(params({ sort: 'name' }), allowed).sort, 'name');
  // Non-whitelisted fields (e.g. internal ones) fall back to the default.
  assert.equal(parseListQuery(params({ sort: 'passwordHash' }), allowed).sort, 'createdAt');
  assert.equal(parseListQuery(params({ order: 'asc' }), allowed).order, 'asc');
  assert.equal(parseListQuery(params({ order: 'sideways' }), allowed).order, 'desc');
  assert.equal(parseListQuery(params({ q: '  Alpha ' }), allowed).q, 'alpha');
});

/* ------------------------------------------------------------------ */
/* applyListQuery                                                      */
/* ------------------------------------------------------------------ */

const items = [
  { name: 'Gamma', description: 'third', createdAt: '2026-01-03' },
  { name: 'Alpha', description: 'first', createdAt: '2026-01-01' },
  { name: 'Beta', description: 'second', createdAt: '2026-01-02' },
];
const baseQuery = { page: 1, limit: 20, sort: 'createdAt', order: 'asc', q: '' };

test('applyListQuery: sorts ascending and descending', () => {
  const asc = applyListQuery(items, baseQuery, ['name']);
  assert.deepEqual(asc.items.map((i) => i.name), ['Alpha', 'Beta', 'Gamma']);
  const desc = applyListQuery(items, { ...baseQuery, order: 'desc' }, ['name']);
  assert.deepEqual(desc.items.map((i) => i.name), ['Gamma', 'Beta', 'Alpha']);
});

test('applyListQuery: search is case-insensitive across fields', () => {
  const byName = applyListQuery(items, { ...baseQuery, q: 'alph' }, ['name', 'description']);
  assert.deepEqual(byName.items.map((i) => i.name), ['Alpha']);
  const byDescription = applyListQuery(items, { ...baseQuery, q: 'second' }, ['name', 'description']);
  assert.deepEqual(byDescription.items.map((i) => i.name), ['Beta']);
  const noMatch = applyListQuery(items, { ...baseQuery, q: 'zzz' }, ['name']);
  assert.equal(noMatch.pagination.total, 0);
  assert.equal(noMatch.pagination.totalPages, 1);
});

test('applyListQuery: paginates and reports totals', () => {
  const page1 = applyListQuery(items, { ...baseQuery, limit: 2, page: 1 }, ['name']);
  assert.equal(page1.items.length, 2);
  assert.deepEqual(page1.pagination, { page: 1, limit: 2, total: 3, totalPages: 2 });
  const page2 = applyListQuery(items, { ...baseQuery, limit: 2, page: 2 }, ['name']);
  assert.deepEqual(page2.items.map((i) => i.name), ['Gamma']);
  const beyond = applyListQuery(items, { ...baseQuery, limit: 2, page: 9 }, ['name']);
  assert.equal(beyond.items.length, 0);
  assert.equal(beyond.pagination.total, 3);
});

test('applyListQuery: does not mutate the input array', () => {
  const input = [...items];
  applyListQuery(input, { ...baseQuery, order: 'desc' }, ['name']);
  assert.deepEqual(input.map((i) => i.name), ['Gamma', 'Alpha', 'Beta']);
});

test('applyListQuery: missing sort values do not crash', () => {
  const sparse = [{ name: 'B', dueDate: null }, { name: 'A' }, { name: 'C', dueDate: '2026-02-01' }];
  const result = applyListQuery(
    sparse,
    { page: 1, limit: 20, sort: 'dueDate', order: 'asc', q: '' },
    ['name'],
  );
  assert.equal(result.items.length, 3);
});

/* ------------------------------------------------------------------ */
/* validate                                                            */
/* ------------------------------------------------------------------ */

test('validate: collects every problem in one error', () => {
  assert.throws(
    () => validate(
      { email: 'not-an-email', role: 'superuser' },
      {
        name: { required: true, minLength: 2 },
        email: { required: true, format: 'email' },
        role: { enum: ['admin', 'member'] },
      },
    ),
    (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.deepEqual(
        err.details.map((d) => d.field).sort(),
        ['email', 'name', 'role'],
      );
      return true;
    },
  );
});

test('validate: length, type, array and date rules', () => {
  const schema = {
    title: { required: true, minLength: 2, maxLength: 5 },
    memberIds: { isArray: true },
    dueDate: { format: 'date' },
  };
  assert.throws(() => validate({ title: 'x' }, schema), /Validation failed/);
  assert.throws(() => validate({ title: 'toolongtitle' }, schema), /Validation failed/);
  assert.throws(() => validate({ title: 42 }, schema), /Validation failed/);
  assert.throws(() => validate({ title: 'Ok', memberIds: 'u1' }, schema), /Validation failed/);
  assert.throws(() => validate({ title: 'Ok', dueDate: 'not-a-date' }, schema), /Validation failed/);
  assert.doesNotThrow(() => validate(
    { title: 'Ok', memberIds: ['u1'], dueDate: '2027-01-15' },
    schema,
  ));
});

test('validate: optional absent fields are skipped', () => {
  assert.doesNotThrow(() => validate({}, { description: { maxLength: 10 } }));
  assert.doesNotThrow(() => validate(
    { description: null },
    { description: { maxLength: 10 } },
  ));
});
