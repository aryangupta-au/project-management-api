'use strict';

const { store } = require('../models/store');
const { newId } = require('../utils/password');
const { notFound, forbidden } = require('../utils/errors');
const { applyListQuery } = require('../utils/pagination');
const taskService = require('./taskService');

function createComment(user, taskId, { body }) {
  taskService.getTask(user, taskId); // 404 / 403 if task not visible to caller
  const now = new Date().toISOString();
  return store.comments.insert({
    id: newId(),
    taskId,
    authorId: user.id,
    body: body.trim(),
    createdAt: now,
    updatedAt: now,
  });
}

function listComments(user, taskId, query) {
  taskService.getTask(user, taskId);
  const comments = store.comments.findWhere((c) => c.taskId === taskId);
  return applyListQuery(comments, query, ['body']);
}

function deleteComment(user, commentId) {
  const comment = store.comments.findById(commentId);
  if (!comment) throw notFound('Comment');
  if (user.role !== 'admin' && comment.authorId !== user.id) {
    throw forbidden('Only the comment author or an admin can delete this comment');
  }
  store.comments.delete(commentId);
}

module.exports = { createComment, listComments, deleteComment };
