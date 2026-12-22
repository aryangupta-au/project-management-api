'use strict';

const { ApiError } = require('../utils/errors');
const { sendJson } = require('../utils/http');

/**
 * Central error handler — every failure leaves the API in one shape:
 *   { "error": { "code": "...", "message": "...", "details": [...] } }
 */
function handleError(res, err) {
  if (err instanceof ApiError) {
    const error = { code: err.code, message: err.message };
    if (err.details) error.details = err.details;
    return sendJson(res, err.status, { error });
  }
  console.error('Unhandled error:', err);
  return sendJson(res, 500, {
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
}

module.exports = { handleError };
