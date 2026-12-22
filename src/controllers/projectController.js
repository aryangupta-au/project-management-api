'use strict';

const projectService = require('../services/projectService');
const { validate } = require('../middleware/validation');
const { sendData, sendList } = require('../utils/http');
const { parseListQuery } = require('../utils/pagination');

const createSchema = {
  name: { required: true, minLength: 2, maxLength: 120 },
  description: { maxLength: 2000 },
  status: { enum: projectService.PROJECT_STATUSES },
  memberIds: { isArray: true },
};
const updateSchema = {
  name: { minLength: 2, maxLength: 120 },
  description: { maxLength: 2000 },
  status: { enum: projectService.PROJECT_STATUSES },
  memberIds: { isArray: true },
};

async function create(ctx) {
  validate(ctx.body, createSchema);
  sendData(ctx.res, 201, { project: await projectService.createProject(ctx.user, ctx.body) });
}

async function list(ctx) {
  const query = parseListQuery(ctx.searchParams, ['createdAt', 'updatedAt', 'name']);
  const { items, pagination } = await projectService.listProjects(ctx.user, query, {
    status: ctx.searchParams.get('status') || undefined,
  });
  sendList(ctx.res, items, pagination);
}

function get(ctx) {
  sendData(ctx.res, 200, { project: projectService.getProject(ctx.user, ctx.params.id) });
}

async function update(ctx) {
  validate(ctx.body, updateSchema);
  sendData(ctx.res, 200, { project: await projectService.updateProject(ctx.user, ctx.params.id, ctx.body) });
}

async function remove(ctx) {
  await projectService.deleteProject(ctx.user, ctx.params.id);
  sendData(ctx.res, 200, { message: 'Project deleted' });
}

module.exports = { create, list, get, update, remove };
