'use strict';

const taskService = require('../services/taskService');
const { validate } = require('../middleware/validation');
const { sendData, sendList } = require('../utils/http');
const { parseListQuery } = require('../utils/pagination');

const createSchema = {
  title: { required: true, minLength: 2, maxLength: 160 },
  description: { maxLength: 4000 },
  status: { enum: taskService.TASK_STATUSES },
  priority: { enum: taskService.TASK_PRIORITIES },
  assigneeId: {},
  dueDate: { format: 'date' },
};
const updateSchema = { ...createSchema, title: { minLength: 2, maxLength: 160 } };

async function create(ctx) {
  validate(ctx.body, createSchema);
  const task = await taskService.createTask(ctx.user, ctx.params.projectId, ctx.body);
  sendData(ctx.res, 201, { task });
}

async function list(ctx) {
  const query = parseListQuery(ctx.searchParams, ['createdAt', 'updatedAt', 'title', 'dueDate', 'priority']);
  const { items, pagination } = await taskService.listTasks(ctx.user, query, {
    projectId: ctx.params.projectId || ctx.searchParams.get('projectId') || undefined,
    status: ctx.searchParams.get('status') || undefined,
    priority: ctx.searchParams.get('priority') || undefined,
    assigneeId: ctx.searchParams.get('assigneeId') || undefined,
  });
  sendList(ctx.res, items, pagination);
}

function get(ctx) {
  sendData(ctx.res, 200, { task: taskService.getTask(ctx.user, ctx.params.id) });
}

async function update(ctx) {
  validate(ctx.body, updateSchema);
  sendData(ctx.res, 200, { task: await taskService.updateTask(ctx.user, ctx.params.id, ctx.body) });
}

async function remove(ctx) {
  await taskService.deleteTask(ctx.user, ctx.params.id);
  sendData(ctx.res, 200, { message: 'Task deleted' });
}

module.exports = { create, list, get, update, remove };
