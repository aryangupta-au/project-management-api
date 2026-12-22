'use strict';

const auth = require('../controllers/authController');
const projects = require('../controllers/projectController');
const tasks = require('../controllers/taskController');
const comments = require('../controllers/commentController');
const { sendData } = require('../utils/http');
const { store } = require('../models/store');
const { cache } = require('../cache');

/**
 * Route table. `auth: true` routes run the bearer-token middleware before
 * the controller. Patterns use `:param` segments.
 */
const routes = [
  { method: 'GET', pattern: '/health', auth: false, handler: (ctx) =>
      sendData(ctx.res, 200, {
        status: 'ok',
        uptimeSeconds: Math.round(process.uptime()),
        counts: {
          users: store.users.size,
          projects: store.projects.size,
          tasks: store.tasks.size,
          comments: store.comments.size,
        },
        cache: { mode: cache.mode, ...cache.stats() },
      }) },
  { method: 'GET', pattern: '/', auth: false, handler: (ctx) =>
      sendData(ctx.res, 200, { name: 'Project Management API', version: '2.0.0', docs: 'See README.md and openapi.yaml' }) },

  // Auth & users
  { method: 'POST', pattern: '/auth/register', auth: false, handler: auth.register },
  { method: 'POST', pattern: '/auth/login', auth: false, handler: auth.login },
  { method: 'POST', pattern: '/auth/logout', auth: true, handler: auth.logout },
  { method: 'GET', pattern: '/users/me', auth: true, handler: auth.me },
  { method: 'GET', pattern: '/users', auth: true, handler: auth.listUsers },
  { method: 'PATCH', pattern: '/users/:id/role', auth: true, handler: auth.setUserRole },

  // Projects
  { method: 'POST', pattern: '/projects', auth: true, handler: projects.create },
  { method: 'GET', pattern: '/projects', auth: true, handler: projects.list },
  { method: 'GET', pattern: '/projects/:id', auth: true, handler: projects.get },
  { method: 'PATCH', pattern: '/projects/:id', auth: true, handler: projects.update },
  { method: 'DELETE', pattern: '/projects/:id', auth: true, handler: projects.remove },

  // Tasks (nested under projects for create/list; flat for item operations)
  { method: 'POST', pattern: '/projects/:projectId/tasks', auth: true, handler: tasks.create },
  { method: 'GET', pattern: '/projects/:projectId/tasks', auth: true, handler: tasks.list },
  { method: 'GET', pattern: '/tasks', auth: true, handler: tasks.list },
  { method: 'GET', pattern: '/tasks/:id', auth: true, handler: tasks.get },
  { method: 'PATCH', pattern: '/tasks/:id', auth: true, handler: tasks.update },
  { method: 'DELETE', pattern: '/tasks/:id', auth: true, handler: tasks.remove },

  // Comments
  { method: 'POST', pattern: '/tasks/:taskId/comments', auth: true, handler: comments.create },
  { method: 'GET', pattern: '/tasks/:taskId/comments', auth: true, handler: comments.list },
  { method: 'DELETE', pattern: '/comments/:id', auth: true, handler: comments.remove },
];

module.exports = { routes };
