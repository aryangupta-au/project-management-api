'use strict';

const commentService = require('../services/commentService');
const { validate } = require('../middleware/validation');
const { sendData, sendList } = require('../utils/http');
const { parseListQuery } = require('../utils/pagination');

function create(ctx) {
  validate(ctx.body, { body: { required: true, minLength: 1, maxLength: 2000 } });
  const comment = commentService.createComment(ctx.user, ctx.params.taskId, ctx.body);
  sendData(ctx.res, 201, { comment });
}

function list(ctx) {
  const query = parseListQuery(ctx.searchParams, ['createdAt'], 'createdAt');
  query.order = ctx.searchParams.get('order') === 'desc' ? 'desc' : 'asc';
  const { items, pagination } = commentService.listComments(ctx.user, ctx.params.taskId, query);
  sendList(ctx.res, items, pagination);
}

function remove(ctx) {
  commentService.deleteComment(ctx.user, ctx.params.id);
  sendData(ctx.res, 200, { message: 'Comment deleted' });
}

module.exports = { create, list, remove };
