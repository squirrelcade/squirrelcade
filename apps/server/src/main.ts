import { buildApp } from './app.js';

const squirrelcade = await buildApp();
const { app, env } = squirrelcade;

try {
  await app.listen({ host: env.host, port: env.port });
} catch (err) {
  app.log.fatal({ err }, 'Could not start the web server');
  await squirrelcade.close();
  process.exit(1);
}

// An error nothing caught is written to the log first, so a stop is never without its reason.
process.on('unhandledRejection', (err) => app.log.error({ err, context: 'server' }, 'An error in the background was not handled'));
process.on('uncaughtException', (err) => {
  app.log.fatal({ err, context: 'server' }, 'Stopping after an unexpected error');
  // The database is safe to leave as it is (SQLite's journal); a close that hangs mustn't keep the server half alive.
  setTimeout(() => process.exit(1), 5000).unref();
  squirrelcade.close().finally(() => process.exit(1));
});

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    app.log.info({ context: 'startup' }, `Stopping (${signal})`);
    squirrelcade.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
