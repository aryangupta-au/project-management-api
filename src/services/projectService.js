'use strict';

const { store } = require('../models/store');
const { newId } = require('../utils/password');
const { notFound, forbidden, badRequest } = require('../utils/errors');
const { applyListQuery } = require('../utils/pagination');

const PROJECT_STATUSES = ['active', 'on_hold', 'completed', 'archived'];

const canAccess = (user, project) =>
  user.role === 'admin' ||
  project.ownerId === user.id ||
  project.memberIds.includes(user.id);

const canManage = (user, project) => user.role === 'admin' || project.ownerId === user.id;

function getProjectOr404(projectId) {
  const project = store.projects.findById(projectId);
  if (!project) throw notFound('Project');
  return project;
}

function assertMemberIdsExist(memberIds = []) {
  for (const id of memberIds) {
    if (!store.users.findById(id)) throw badRequest(`Member user not found: ${id}`);
  }
}

function createProject(user, { name, description = '', status = 'active', memberIds = [] }) {
  assertMemberIdsExist(memberIds);
  const now = new Date().toISOString();
  return store.projects.insert({
    id: newId(),
    name: name.trim(),
    description,
    status,
    ownerId: user.id,
    memberIds: [...new Set(memberIds.filter((id) => id !== user.id))],
    createdAt: now,
    updatedAt: now,
  });
}

function listProjects(user, query, filters = {}) {
  let projects = store.projects.findWhere((p) => canAccess(user, p));
  if (filters.status) projects = projects.filter((p) => p.status === filters.status);
  return applyListQuery(projects, query, ['name', 'description']);
}

function getProject(user, projectId) {
  const project = getProjectOr404(projectId);
  if (!canAccess(user, project)) throw forbidden('You are not a member of this project');
  return project;
}

function updateProject(user, projectId, patch) {
  const project = getProjectOr404(projectId);
  if (!canManage(user, project)) throw forbidden('Only the project owner or an admin can update this project');
  if (patch.memberIds) assertMemberIdsExist(patch.memberIds);
  const allowed = {};
  for (const field of ['name', 'description', 'status', 'memberIds']) {
    if (patch[field] !== undefined) allowed[field] = patch[field];
  }
  if (allowed.name) allowed.name = allowed.name.trim();
  return store.projects.update(projectId, { ...allowed, updatedAt: new Date().toISOString() });
}

function deleteProject(user, projectId) {
  const project = getProjectOr404(projectId);
  if (!canManage(user, project)) throw forbidden('Only the project owner or an admin can delete this project');
  // Cascade: remove the project's tasks and their comments.
  for (const task of store.tasks.findWhere((t) => t.projectId === projectId)) {
    for (const comment of store.comments.findWhere((c) => c.taskId === task.id)) {
      store.comments.delete(comment.id);
    }
    store.tasks.delete(task.id);
  }
  store.projects.delete(projectId);
}

module.exports = {
  PROJECT_STATUSES, canAccess, canManage, getProjectOr404,
  createProject, listProjects, getProject, updateProject, deleteProject,
};
