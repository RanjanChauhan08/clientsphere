const { createApp } = require('./app');
const { pool } = require('./config/db');
const { getRedisConnection } = require('./config/redis');

const app = createApp();
const port = process.env.PORT || 4000;
const server = app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`[backend] ClientSphere API listening on :${port}`);
});

// Graceful shutdown: stop accepting new connections, then close DB/Redis.
async function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`[backend] received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await pool.end().catch(() => {});
    await getRedisConnection().quit().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = server;
