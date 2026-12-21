const env = require('./config/env'); // validates environment first (fails fast)
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');

let server;

const start = async () => {
  try {
    await connectDB();
    server = app.listen(env.port, () => {
      console.log(`FixIt API running in ${env.nodeEnv} mode on port ${env.port}`);
      console.log(`Health check: http://localhost:${env.port}/api/v1/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

const shutdown = async (signal, exitCode = 0) => {
  console.log(`\n${signal} received, shutting down...`);
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectDB();
  process.exit(exitCode);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
  shutdown('unhandledRejection', 1);
});

start();
