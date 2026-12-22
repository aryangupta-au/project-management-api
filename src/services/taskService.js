'use strict';

const { store } = require('../models/store');
const { newId } = require('../utils/password');
const { notFound, forbidden, badRequest } = require('../utils/errors');
const { applyListQuery } = require('../utils/pagination');
const projectService = require('./projectService');
const { cache, invalidate, buildListCacheKey, TASK_LIST_PREFIX } = require('../cache');

/** @typedef {import('../types').Task} Task */

const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'done'];
const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

function getTaskOr404(taskId) {
  const task = store.tasks.findById(taskId);
  if (!task) throw notFound('Task');
  return task;
}

function assertProjectAccess(user, projectId) {
  const project = projectService.getProjectOr404(projectId);
  if (!projectService.canAccess(user, project)) {
    throw forbidden('You are not a member of this project');
  }
  return project;
}

function assertAssigneeExists(assigneeId) {
  if (assigneeId && !store.users.findById(assigneeId)) {
    throw badRequest(`Assignee user not found: ${assigneeId}`);
  }
}

async function createTask(user, projectId, input) {
  assertProjectAccess(user, projectId);
  assertAssigneeExists(input.assigneeId);
  const now = new Date().toISOString();
  const task = store.tasks.insert({
    id: newId(),
    projectId,
    title: input.title.trim(),
    description: input.description || '',
    status: input.status || 'todo',
    priority: input.priority || 'medium',
    assigneeId: input.assigneeId || null,
    dueDate: input.dueDate || null,
    createdBy: user.id,
    createdAt: now,
    updatedAt: now,
  });
  await invalidate(TASK_LIST_PREFIX);
  return task;
}

/**
 * List tasks visible to the caller, cached per user + query + filters.
 * Access checks run before the cache lookup when a projectId is given,
 * so a non-member still gets 403 rather than a cached empty list.
 *
 * @returns {Promise<import('../types').PaginatedResult<Task>>}
 */
async function listTasks(user, query, filters = {}) {
  if (filters.projectId) assertProjectAccess(user, filters.projectId);
  const key = buildListCacheKey('tasks:list', user, query, filters);
  const cached = await cache.get(key);
  if (cached) return cached;
  const result = queryTasks(user, query, filters);
  await cache.set(key, result);
  return result;
}

function queryTasks(user, query, filters = {}) {
  let tasks;
  if (filters.projectId) {
    assertProjectAccess(user, filters.projectId);
    tasks = store.tasks.findWhere((t) => t.projectId === filters.projectId);
  } else {
    // Across all projects the caller can see.
    const visibleProjectIds = new Set(
      store.projects.findWhere((p) => projectService.canAccess(user, p)).map((p) => p.id),
    );
    tasks = store.tasks.findWhere((t) => visibleProjectIds.has(t.projectId));
  }
  if (filters.status) tasks = tasks.filter((t) => t.status === filters.status);
  if (filters.priority) tasks = tasks.filter((t) => t.priority === filters.priority);
  if (filters.assigneeId) tasks = tasks.filter((t) => t.assigneeId === filters.assigneeId);
  return applyListQuery(tasks, query, ['title', 'description']);
}

function getTask(user, taskId) {
  const task = getTaskOr404(taskId);
  assertProjectAccess(user, task.projectId);
  return task;
}

async function updateTask(user, taskId, patch) {
  const task = getTaskOr404(taskId);
  const project = assertProjectAccess(user, task.projectId);
  const mayEdit =
    user.role === 'admin' ||
    project.ownerId === user.id ||
    task.createdBy === user.id ||
    task.assigneeId === user.id;
  if (!mayEdit) throw forbidden('Only the creator, assignee, project owner or an admin can update this task');
  assertAssigneeExists(patch.assigneeId);
  const allowed = {};
  for (const field of ['title', 'description', 'status', 'priority', 'assigneeId', 'dueDate']) {
    if (patch[field] !== undefined) allowed[field] = patch[field];
  }
  if (allowed.title) allowed.title = allowed.title.trim();
  const updated = store.tasks.update(taskId, { ...allowed, updatedAt: new Date().toISOString() });
  await invalidate(TASK_LIST_PREFIX);
  return updated;
}

async function deleteTask(user, taskId) {
  const task = getTaskOr404(taskId);
  const project = assertProjectAccess(user, task.projectId);
  const mayDelete =
    user.role === 'admin' || project.ownerId === user.id || task.createdBy === user.id;
  if (!mayDelete) throw forbidden('Only the creator, project owner or an admin can delete this task');
  for (const comment of store.comments.findWhere((c) => c.taskId === taskId)) {
    store.comments.delete(comment.id);
  }
  store.tasks.delete(taskId);
  await invalidate(TASK_LIST_PREFIX);
}

module.exports = {
  TASK_STATUSES, TASK_PRIORITIES, getTaskOr404,
  createTask, listTasks, getTask, updateTask, deleteTask,
};
