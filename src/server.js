'use strict';

const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

async function start() {
  if (process.env.SEED_DEMO === 'true') {
    await require('./seed').seedDemoData();
  }
  const server = createApp();
  server.listen(PORT, HOST, () => {
    console.log(`Project Management API listening on http://${HOST}:${PORT}`);
    console.log(`Health check: http://${HOST}:${PORT}/health`);
  });
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start:', err);
    process.exit(1);
  });
}

module.exports = { start };
