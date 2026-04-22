// config/env.js
// ─────────────────────────────────────────────────────────────────
//  ÚNICO punto de carga del .env en toda la aplicación.
//  Todos los módulos importan sus variables desde aquí.
//  NUNCA llamar require('dotenv').config() en otro archivo.
// ─────────────────────────────────────────────────────────────────
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Validar que las variables críticas existan al arrancar
const REQUIRED = [
  'JWT_SECRET',
  'LOCAL_DB_HOST',
  'LOCAL_DB_PORT',
  'LOCAL_DB_NAME',
  'LOCAL_DB_USER',
  'LOCAL_DB_PASSWORD',
  'NEON_CANCUN_URL',
  'NEON_PDC_URL',
];

const missing = REQUIRED.filter((k) => !process.env[k]);
if (missing.length > 0) {
  console.error('\n❌  Faltan variables de entorno en el .env:');
  missing.forEach((k) => console.error(`     · ${k}`));
  console.error('\n   Copia .env.example → .env y completa los valores.\n');
  process.exit(1);
}

// ── Exportar todo tipado y con defaults claros ────────────────────
module.exports = {
  // Servidor
  PORT:     parseInt(process.env.PORT)  || 3000,
  NODE_ENV: process.env.NODE_ENV        || 'development',

  // JWT
  JWT_SECRET:     process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',

  // BD Local (Mirror / Failover)
  LOCAL_DB: {
    host:     process.env.LOCAL_DB_HOST,
    port:     parseInt(process.env.LOCAL_DB_PORT) || 5432,
    database: process.env.LOCAL_DB_NAME,
    user:     process.env.LOCAL_DB_USER,
    password: process.env.LOCAL_DB_PASSWORD,
  },

  // Neon — Sucursal Cancún
  NEON_CANCUN_URL: process.env.NEON_CANCUN_URL,

  // Neon — Sucursal Playa del Carmen
  NEON_PDC_URL: process.env.NEON_PDC_URL,

  // Sincronización
  SYNC_CHECK_INTERVAL: parseInt(process.env.SYNC_CHECK_INTERVAL) || 60000,
};
