require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pinoHttp = require('pino-http');
const requestId = require('./middleware/requestId');
const { requireAuth } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { pool } = require('./config/db');
const { getRedisConnection } = require('./config/redis');

const authRoutes = require('./routes/auth.routes');
const contactsRoutes = require('./routes/contacts.routes');
const companiesRoutes = require('./routes/companies.routes');
const leadsRoutes = require('./routes/leads.routes');
const pipelinesRoutes = require('./routes/pipelines.routes');
const opportunitiesRoutes = require('./routes/opportunities.routes');
const activitiesRoutes = require('./routes/activities.routes');
const importsRoutes = require('./routes/imports.routes');
const automationRoutes = require('./routes/automation.routes');
const webhooksRoutes = require('./routes/webhooks.routes');

function createApp() {
  const app = express();
  app.use(requestId);
  app.use(pinoHttp({ customProps: () => ({}), autoLogging: process.env.NODE_ENV !== 'test', level: process.env.NODE_ENV === 'test' ? 'silent' : 'info' }));
  app.use(cors());
  // Capture the raw request body so webhook signature verification can HMAC
  // the exact bytes the sender signed, rather than a re-serialized (and
  // potentially differently-ordered) copy of the parsed JSON.
  app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf; } }));

  // Health/readiness: liveness never touches dependencies; readiness does.
  app.get('/healthz', (req, res) => res.json({ status: 'ok' }));
  app.get('/readyz', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      await getRedisConnection().ping();
      res.json({ status: 'ready' });
    } catch (err) {
      res.status(503).json({ status: 'not_ready', error: err.message });
    }
  });

  // Public (signature-verified) routes.
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/webhooks', webhooksRoutes);

  // Authenticated routes.
  app.use('/api/v1/contacts', requireAuth, contactsRoutes);
  app.use('/api/v1/companies', requireAuth, companiesRoutes);
  app.use('/api/v1/leads', requireAuth, leadsRoutes);
  app.use('/api/v1/pipelines', requireAuth, pipelinesRoutes);
  app.use('/api/v1/opportunities', requireAuth, opportunitiesRoutes);
  app.use('/api/v1/activities', requireAuth, activitiesRoutes);
  app.use('/api/v1/imports', requireAuth, importsRoutes);
  app.use('/api/v1/automation', requireAuth, automationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
