import { createApp } from './app.js';
import { config } from './config.js';
import { createPgPool } from './db/pg/pool.js';

// Fail fast on misconfiguration (missing JWT_SECRET or DATABASE_URL) before serving traffic.
config.jwtSecret;
if (!config.databaseUrl) throw new Error('DATABASE_URL is required');
const pool = await createPgPool({ connectionString: config.databaseUrl, ssl: config.pgSsl });

const { app, services } = createApp({ pool });

const server = app.listen(config.port, () => {
  console.log(`\n  Aasiom Books running at  http://localhost:${config.port}\n  Database: PostgreSQL\n`);
});

// background job: keep recurring invoices/expenses current even when nobody is signed in
const run = () => services.recurring.runForAll().then((n) => { if (n) console.log(`[recurring] created ${n} document(s)`); }).catch((e) => console.error('[recurring]', e));
run();
setInterval(run, 6 * 60 * 60 * 1000).unref();

function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
