'use strict';

const { badRequest } = require('../utils/errors');

/**
 * Tiny declarative validator.
 * Schema: { field: { required, type:'string', minLength, maxLength,
 *                    enum:[...], format:'email'|'date', isArray } }
 * Collects ALL problems and throws one 400 with a details array, so API
 * consumers can fix everything in one round-trip.
 */
function validate(body, schema) {
  const details = [];
  for (const [field, rules] of Object.entries(schema)) {
    const value = body[field];
    const present = value !== undefined && value !== null && value !== '';

    if (rules.required && !present) {
      details.push({ field, message: `${field} is required` });
      continue;
    }
    if (!present) continue;

    if (rules.isArray) {
      if (!Array.isArray(value)) details.push({ field, message: `${field} must be an array` });
      continue;
    }
    if (typeof value !== 'string') {
      details.push({ field, message: `${field} must be a string` });
      continue;
    }
    if (rules.minLength && value.trim().length < rules.minLength) {
      details.push({ field, message: `${field} must be at least ${rules.minLength} characters` });
    }
    if (rules.maxLength && value.length > rules.maxLength) {
      details.push({ field, message: `${field} must be at most ${rules.maxLength} characters` });
    }
    if (rules.enum && !rules.enum.includes(value)) {
      details.push({ field, message: `${field} must be one of: ${rules.enum.join(', ')}` });
    }
    if (rules.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      details.push({ field, message: `${field} must be a valid email address` });
    }
    if (rules.format === 'date' && Number.isNaN(Date.parse(value))) {
      details.push({ field, message: `${field} must be a valid date (ISO 8601)` });
    }
  }
  if (details.length) throw badRequest('Validation failed', details);
  return body;
}

module.exports = { validate };
