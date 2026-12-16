const { createApp } = require('./src/app');

const { app, db, config } = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`Vastra Billing Express Backend running at http://${config.host}:${config.port}`);
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
