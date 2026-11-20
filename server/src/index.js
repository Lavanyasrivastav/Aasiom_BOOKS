import { createApp } from './app.js';
import { config } from './config.js';

const { app, db, services } = createApp();

const server = app.listen(config.port, () => {
  console.log(`\n  Aasiom Books running at  http://localhost:${config.port}\n  Database: ${config.dbFile}\n`);
});

// background job: keep recurring invoices/expenses current even when nobody is signed in
const run = () => { try { const n = services.recurring.runForAll(); if (n) console.log(`[recurring] created ${n} document(s)`); } catch (e) { console.error('[recurring]', e); } };
run();
setInterval(run, 6 * 60 * 60 * 1000).unref();

function shutdown() { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(1), 5000).unref(); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
