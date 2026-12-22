'use strict';

const authService = require('../services/authService');
const { validate } = require('../middleware/validation');
const { requireRole } = require('../middleware/auth');
const { sendData, sendList } = require('../utils/http');
const { publicUser } = require('../models/serializers');
const { parseListQuery, applyListQuery } = require('../utils/pagination');

const registerSchema = {
  name: { required: true, minLength: 2, maxLength: 80 },
  email: { required: true, format: 'email', maxLength: 254 },
  password: { required: true, minLength: 8, maxLength: 128 },
};
const loginSchema = {
  email: { required: true, format: 'email' },
  password: { required: true },
};

function register(ctx) {
  validate(ctx.body, registerSchema);
  const { user, token, expiresAt } = authService.register(ctx.body);
  sendData(ctx.res, 201, { user: publicUser(user), token, tokenExpiresAt: expiresAt });
}

function login(ctx) {
  validate(ctx.body, loginSchema);
  const { user, token, expiresAt } = authService.login(ctx.body);
  sendData(ctx.res, 200, { user: publicUser(user), token, tokenExpiresAt: expiresAt });
}

function logout(ctx) {
  authService.logout(ctx.token);
  sendData(ctx.res, 200, { message: 'Logged out' });
}

function me(ctx) {
  sendData(ctx.res, 200, { user: publicUser(ctx.user) });
}

function listUsers(ctx) {
  requireRole(ctx.user, 'admin');
  const query = parseListQuery(ctx.searchParams, ['createdAt', 'name', 'email']);
  const { items, pagination } = applyListQuery(authService.listUsers(), query, ['name', 'email']);
  sendList(ctx.res, items.map(publicUser), pagination);
}

async function setUserRole(ctx) {
  requireRole(ctx.user, 'admin');
  validate(ctx.body, { role: { required: true, enum: authService.ROLES } });
  const user = await authService.setUserRole(ctx.params.id, ctx.body.role);
  sendData(ctx.res, 200, { user: publicUser(user) });
}

module.exports = { register, login, logout, me, listUsers, setUserRole };
