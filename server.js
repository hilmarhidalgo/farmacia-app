// server.js
// IMPORTANTE: config/env.js debe ser el PRIMER import — carga el .env
// y valida que todas las variables críticas existan.
const { PORT, NODE_ENV } = require('./config/env');

const express = require('express');
const cors    = require('cors');
const path    = require('path');

const routes = require('./routes/index');
const { initSyncQueue } = require('./config/syncQueue');

const app  = express();
// PORT y NODE_ENV ya vienen de config/env.js

// ── Middleware global ─────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Archivos estáticos (frontend) ─────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── API Routes ────────────────────────────────────────────────────
app.use('/api', routes);

// ── Servir SPA para cualquier ruta no-API ─────────────────────────
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

// ── Error handler global ──────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Error]', err.stack);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ── Arrancar servidor ─────────────────────────────────────────────
async function start() {
  try {
    await initSyncQueue();

    // Procesar cola pendiente al arrancar (por si el servidor se reinició durante un failover)
    const { processSyncQueue } = require('./config/syncQueue');
    const { pools } = require('./config/database');

    for (const sucursal of ['cancun', 'playa']) {
      try {
        await pools[sucursal].neon.query('SELECT 1');
        console.log(`[Startup] Neon ${sucursal} disponible — procesando cola pendiente...`);
        processSyncQueue(sucursal).catch(console.error);
      } catch {
        console.log(`[Startup] Neon ${sucursal} no disponible al arrancar — cola pendiente esperará.`);
      }
    }

    app.listen(PORT, () => {
      console.log(`
╔══════════════════════════════════════╗
║   🏥  FARMACIA APP — Servidor listo   ║
║   Puerto: ${PORT}                       ║
║   Env:    ${NODE_ENV}                  ║
╚══════════════════════════════════════╝
      `);
    });
  } catch (err) {
    console.error('Error al iniciar el servidor:', err);
    process.exit(1);
  }
}

start();
