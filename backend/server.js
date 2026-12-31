require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./src/middlewares/errorHandler');
const { corsOptions, rateLimit, securityHeaders } = require('./src/middlewares/security');
const { normalizeQuery, validateBody } = require('./src/utils/query');
const prisma = require('./src/utils/prisma');
const { validateRuntime } = require('./src/utils/runtime');
const app = express();
let draining = false;
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1 || hops > 10) throw new Error('TRUST_PROXY_HOPS inválido');
  app.set('trust proxy', hops);
}
app.disable('x-powered-by');
app.use(securityHeaders, cors(corsOptions()), express.json({ limit: '64kb' }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/ready', async (_req, res) => {
  if (draining) return res.status(503).json({ status: 'unavailable' });
  let timer;
  try {
    await Promise.race([prisma.user.findFirst({ select: { id: true, authVersion: true } }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 4000); })]);
    res.json({ status: 'ready' });
  } catch { res.status(503).json({ status: 'unavailable' }); }
  finally { clearTimeout(timer); }
});
app.use('/api', rateLimit({ max: 600, windowMs: 60000 }), normalizeQuery, validateBody);
for (const [path, file] of Object.entries({ auth:'auth', categories:'categories', transactions:'transactions', dashboard:'dashboard', partnerships:'partnerships', accounts:'accounts', 'shared-accounts':'sharedAccounts', transfers:'transfers', analysis:'analysis', planning:'planning', investments:'investment', ai:'ai' })) app.use('/api/' + path, require('./src/routes/' + file));
app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(errorHandler);
function start() {
  return app.listen(validateRuntime(process.env), '0.0.0.0');
}
if (require.main === module) {
  const server = start();
  function shutdown() {
    if (draining) return;
    draining = true;
    // Finish in-flight ledger writes before disconnecting the connection pool.
    const deadline = setTimeout(() => process.exit(1), 30000);
    deadline.unref();
    server.close(async error => {
      try { await prisma.$disconnect(); }
      catch { process.exitCode = 1; }
      if (error) process.exitCode = 1;
      clearTimeout(deadline);
    });
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
module.exports = { app, start };
