'use strict';

const crypto = require('node:crypto');

/**
 * Salted password hashing with scrypt (Node built-in).
 * Each password gets its own random 16-byte salt; verification uses a
 * constant-time comparison.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const actual = Buffer.from(crypto.scryptSync(password, salt, 64).toString('hex'));
  const expected = Buffer.from(expectedHash);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** Opaque bearer token: 32 random bytes, hex encoded. */
function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

const newId = () => crypto.randomUUID();

module.exports = { hashPassword, verifyPassword, generateToken, newId };
