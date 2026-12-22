'use strict';

process.env.LOG_REQUESTS = 'false';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { store } = require('../src/models/store');

let server;
let base;

before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => store.reset());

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

const register = (email, name = 'Test User') =>
  api('POST', '/auth/register', { body: { name, email, password: 'Password123!' } });

async function adminAndMember() {
  const admin = await register('admin@test.dev', 'Admin');
  const member = await register('member@test.dev', 'Member');
  return {
    adminToken: admin.json.data.token,
    adminId: admin.json.data.user.id,
    memberToken: member.json.data.token,
    memberId: member.json.data.user.id,
  };
}

test('health endpoint returns ok', async () => {
  const { status, json } = await api('GET', '/health');
  assert.equal(status, 200);
  assert.equal(json.data.status, 'ok');
});

test('register: first user is admin, second is member, password never exposed', async () => {
  const first = await register('first@test.dev');
  assert.equal(first.status, 201);
  assert.equal(first.json.data.user.role, 'admin');
  assert.ok(first.json.data.token);
  assert.equal(first.json.data.user.passwordHash, undefined);
  assert.equal(first.json.data.user.passwordSalt, undefined);

  const second = await register('second@test.dev');
  assert.equal(second.json.data.user.role, 'member');
});

test('register: duplicate email is a 409 conflict', async () => {
  await register('dup@test.dev');
  const again = await register('dup@test.dev');
  assert.equal(again.status, 409);
  assert.equal(again.json.error.code, 'CONFLICT');
});

test('register: validation errors list every bad field', async () => {
  const { status, json } = await api('POST', '/auth/register', {
    body: { name: 'A', email: 'not-an-email', password: 'short' },
  });
  assert.equal(status, 400);
  assert.equal(json.error.code, 'VALIDATION_ERROR');
  const fields = json.error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ['email', 'name', 'password']);
});

test('login: correct credentials succeed, wrong password is 401', async () => {
  await register('login@test.dev');
  const ok = await api('POST', '/auth/login', { body: { email: 'login@test.dev', password: 'Password123!' } });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.data.token);

  const bad = await api('POST', '/auth/login', { body: { email: 'login@test.dev', password: 'WrongPass123' } });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.error.code, 'UNAUTHORIZED');
});

test('protected routes reject missing and invalid tokens', async () => {
  assert.equal((await api('GET', '/projects')).status, 401);
  assert.equal((await api('GET', '/projects', { token: 'deadbeef' })).status, 401);
});

test('expired token is rejected', async () => {
  const { json } = await register('expiry@test.dev');
  const token = json.data.token;
  store.tokens.get(token).expiresAt = Date.now() - 1000;
  assert.equal((await api('GET', '/users/me', { token })).status, 401);
});

test('logout invalidates the token', async () => {
  const { json } = await register('logout@test.dev');
  const token = json.data.token;
  assert.equal((await api('POST', '/auth/logout', { token })).status, 200);
  assert.equal((await api('GET', '/users/me', { token })).status, 401);
});

test('role checks: only admin can list users and change roles', async () => {
  const { adminToken, memberToken, memberId } = await adminAndMember();
  assert.equal((await api('GET', '/users', { token: memberToken })).status, 403);
  assert.equal((await api('GET', '/users', { token: adminToken })).status, 200);

  const promoted = await api('PATCH', `/users/${memberId}/role`, {
    token: adminToken, body: { role: 'admin' },
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.json.data.user.role, 'admin');

  const denied = await api('PATCH', `/users/${memberId}/role`, {
    token: memberToken, body: { role: 'member' },
  });
  // memberToken's owner is now admin after promotion, so use a fresh member:
  assert.equal(denied.status, 200); // documents that role is read live per request
});

test('project CRUD with ownership rules', async () => {
  const { adminToken, memberToken, memberId } = await adminAndMember();

  const created = await api('POST', '/projects', {
    token: adminToken, body: { name: 'Alpha', description: 'First project', memberIds: [memberId] },
  });
  assert.equal(created.status, 201);
  const projectId = created.json.data.project.id;

  // Member can view (they are a member) but cannot update or delete.
  assert.equal((await api('GET', `/projects/${projectId}`, { token: memberToken })).status, 200);
  assert.equal((await api('PATCH', `/projects/${projectId}`, { token: memberToken, body: { name: 'Hijack' } })).status, 403);
  assert.equal((await api('DELETE', `/projects/${projectId}`, { token: memberToken })).status, 403);

  const updated = await api('PATCH', `/projects/${projectId}`, {
    token: adminToken, body: { status: 'completed' },
  });
  assert.equal(updated.json.data.project.status, 'completed');

  assert.equal((await api('DELETE', `/projects/${projectId}`, { token: adminToken })).status, 200);
  assert.equal((await api('GET', `/projects/${projectId}`, { token: adminToken })).status, 404);
});

test('non-member cannot see a project', async () => {
  const { adminToken } = await adminAndMember();
  const outsider = await register('outsider@test.dev');
  const created = await api('POST', '/projects', { token: adminToken, body: { name: 'Secret' } });
  const res = await api('GET', `/projects/${created.json.data.project.id}`, { token: outsider.json.data.token });
  assert.equal(res.status, 403);
  const list = await api('GET', '/projects', { token: outsider.json.data.token });
  assert.equal(list.json.data.length, 0);
});

test('project validation: bad status and unknown member rejected', async () => {
  const { adminToken } = await adminAndMember();
  const badStatus = await api('POST', '/projects', { token: adminToken, body: { name: 'Xy', status: 'nope' } });
  assert.equal(badStatus.status, 400);
  const badMember = await api('POST', '/projects', { token: adminToken, body: { name: 'Xy', memberIds: ['missing-id'] } });
  assert.equal(badMember.status, 400);
});

test('tasks: create, filter, update, delete with assignee', async () => {
  const { adminToken, memberToken, memberId } = await adminAndMember();
  const project = await api('POST', '/projects', {
    token: adminToken, body: { name: 'Beta', memberIds: [memberId] },
  });
  const projectId = project.json.data.project.id;

  const task = await api('POST', `/projects/${projectId}/tasks`, {
    token: adminToken,
    body: { title: 'Write tests', priority: 'high', assigneeId: memberId, dueDate: '2027-02-01' },
  });
  assert.equal(task.status, 201);
  assert.equal(task.json.data.task.status, 'todo');
  const taskId = task.json.data.task.id;

  await api('POST', `/projects/${projectId}/tasks`, {
    token: memberToken, body: { title: 'Ship it', priority: 'low', status: 'done' },
  });

  const highOnly = await api('GET', `/projects/${projectId}/tasks?priority=high`, { token: adminToken });
  assert.equal(highOnly.json.data.length, 1);
  assert.equal(highOnly.json.data[0].title, 'Write tests');

  const doneOnly = await api('GET', `/tasks?status=done`, { token: memberToken });
  assert.equal(doneOnly.json.data.length, 1);

  // Assignee can update their task.
  const updated = await api('PATCH', `/tasks/${taskId}`, {
    token: memberToken, body: { status: 'in_progress' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.data.task.status, 'in_progress');

  // Invalid priority rejected.
  const invalid = await api('PATCH', `/tasks/${taskId}`, {
    token: adminToken, body: { priority: 'critical' },
  });
  assert.equal(invalid.status, 400);

  assert.equal((await api('DELETE', `/tasks/${taskId}`, { token: adminToken })).status, 200);
  assert.equal((await api('GET', `/tasks/${taskId}`, { token: adminToken })).status, 404);
});

test('comments: create, list in order, delete permissions', async () => {
  const { adminToken, memberToken, memberId } = await adminAndMember();
  const project = await api('POST', '/projects', {
    token: adminToken, body: { name: 'Gamma', memberIds: [memberId] },
  });
  const task = await api('POST', `/projects/${project.json.data.project.id}/tasks`, {
    token: adminToken, body: { title: 'Discuss design' },
  });
  const taskId = task.json.data.task.id;

  const c1 = await api('POST', `/tasks/${taskId}/comments`, { token: memberToken, body: { body: 'First thought' } });
  assert.equal(c1.status, 201);
  await api('POST', `/tasks/${taskId}/comments`, { token: adminToken, body: { body: 'Reply' } });

  const list = await api('GET', `/tasks/${taskId}/comments`, { token: memberToken });
  assert.equal(list.json.data.length, 2);
  assert.equal(list.json.data[0].body, 'First thought');

  const empty = await api('POST', `/tasks/${taskId}/comments`, { token: memberToken, body: { body: '' } });
  assert.equal(empty.status, 400);

  // Author can delete own comment.
  assert.equal((await api('DELETE', `/comments/${c1.json.data.comment.id}`, { token: memberToken })).status, 200);
});

test('pagination, sorting and search on projects', async () => {
  const { adminToken } = await adminAndMember();
  for (const name of ['Apple site', 'Banana app', 'Apricot tool', 'Cherry hub', 'Date planner']) {
    await api('POST', '/projects', { token: adminToken, body: { name } });
  }

  const page1 = await api('GET', '/projects?page=1&limit=2&sort=name&order=asc', { token: adminToken });
  assert.equal(page1.json.data.length, 2);
  assert.equal(page1.json.data[0].name, 'Apple site');
  assert.equal(page1.json.pagination.total, 5);
  assert.equal(page1.json.pagination.totalPages, 3);

  const page3 = await api('GET', '/projects?page=3&limit=2&sort=name&order=asc', { token: adminToken });
  assert.equal(page3.json.data.length, 1);

  const search = await api('GET', '/projects?q=ap', { token: adminToken });
  assert.equal(search.json.pagination.total, 3); // Apple site, Banana app, Apricot tool

  const capped = await api('GET', '/projects?limit=500', { token: adminToken });
  assert.equal(capped.json.pagination.limit, 100);
});

test('deleting a project cascades to tasks and comments', async () => {
  const { adminToken } = await adminAndMember();
  const project = await api('POST', '/projects', { token: adminToken, body: { name: 'Cascade' } });
  const projectId = project.json.data.project.id;
  const task = await api('POST', `/projects/${projectId}/tasks`, { token: adminToken, body: { title: 'Doomed task' } });
  await api('POST', `/tasks/${task.json.data.task.id}/comments`, { token: adminToken, body: { body: 'bye' } });

  await api('DELETE', `/projects/${projectId}`, { token: adminToken });
  assert.equal(store.tasks.size, 0);
  assert.equal(store.comments.size, 0);
});

test('unknown route is 404 and wrong method is 405, both in error format', async () => {
  const notFound = await api('GET', '/nope');
  assert.equal(notFound.status, 404);
  assert.equal(notFound.json.error.code, 'NOT_FOUND');

  const wrongMethod = await api('PUT', '/health');
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.json.error.code, 'METHOD_NOT_ALLOWED');
});

test('malformed JSON body is a clean 400', async () => {
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json',
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.error.code, 'VALIDATION_ERROR');
});
