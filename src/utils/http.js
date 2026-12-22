'use strict';

const { badRequest } = require('./errors');

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

/** Read and JSON-parse a request body. Empty body resolves to {}. */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(badRequest('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          return reject(badRequest('Request body must be a JSON object'));
        }
        resolve(parsed);
      } catch {
        reject(badRequest('Request body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const sendData = (res, status, data) => sendJson(res, status, { data });

function sendList(res, items, pagination) {
  sendJson(res, 200, { data: items, pagination });
}

module.exports = { readJsonBody, sendJson, sendData, sendList };
