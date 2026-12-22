'use strict';

const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

if (process.env.SEED_DEMO === 'true') {
  require('./seed').seedDemoData();
}

const server = createApp();
server.listen(PORT, HOST, () => {
  console.log(`Task Manager API listening on http://${HOST}:${PORT}`);
  console.log(`Health check: http://${HOST}:${PORT}/health`);
});
