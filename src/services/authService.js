'use strict';

const { store } = require('../models/store');
const { hashPassword, verifyPassword, generateToken, newId } = require('../utils/password');
const { conflict, unauthorized, notFound } = require('../utils/errors');
const { invalidate, PROJECT_LIST_PREFIX, TASK_LIST_PREFIX } = require('../cache');

const TOKEN_TTL_MS = Number(process.env.TOKEN_TTL_MS) || 24 * 60 * 60 * 1000;
const ROLES = ['admin', 'member'];

function issueToken(userId) {
  const token = generateToken();
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  store.tokens.set(token, { userId, expiresAt });
  return { token, expiresAt: new Date(expiresAt).toISOString() };
}

/**
 * Register a user. The very first account becomes `admin` (bootstrap rule,
 * so a fresh deployment always has someone who can manage roles); everyone
 * after that starts as `member` and can be promoted by an admin.
 */
function register({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = store.users.findWhere((u) => u.email === normalizedEmail)[0];
  if (existing) throw conflict('An account with this email already exists');

  const { salt, hash } = hashPassword(password);
  const user = store.users.insert({
    id: newId(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: hash,
    passwordSalt: salt,
    role: store.users.size === 0 ? 'admin' : 'member',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return { user, ...issueToken(user.id) };
}

function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = store.users.findWhere((u) => u.email === normalizedEmail)[0];
  // Same message for unknown email and wrong password — don't leak which.
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    throw unauthorized('Invalid email or password');
  }
  return { user, ...issueToken(user.id) };
}

function logout(token) {
  store.tokens.delete(token);
}

function listUsers() {
  return store.users.findAll();
}

async function setUserRole(userId, role) {
  const user = store.users.findById(userId);
  if (!user) throw notFound('User');
  const updated = store.users.update(userId, { role, updatedAt: new Date().toISOString() });
  // Role determines list visibility, so cached lists are now stale.
  await invalidate(PROJECT_LIST_PREFIX, TASK_LIST_PREFIX);
  return updated;
}

module.exports = { register, login, logout, listUsers, setUserRole, ROLES };
