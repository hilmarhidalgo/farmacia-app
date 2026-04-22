// db/seed.js
// Crea el usuario admin inicial en todas las BDs
const { LOCAL_DB, NEON_CANCUN_URL, NEON_PDC_URL } = require('../config/env');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

const PASSWORD = 'Admin123!';

const connections = [
  { name: 'Local Mirror',          pool: new Pool(LOCAL_DB) },
  { name: 'Neon Cancún',           pool: new Pool({ connectionString: NEON_CANCUN_URL, ssl: { rejectUnauthorized: false } }) },
  { name: 'Neon Playa del Carmen', pool: new Pool({ connectionString: NEON_PDC_URL,    ssl: { rejectUnauthorized: false } }) },
];

async function seed() {
  const hash = await bcrypt.hash(PASSWORD, 10);

  for (const conn of connections) {
    try {
      // Asegurar columna sucursal en usuarios
      await conn.pool.query(`
        ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sucursal VARCHAR(20) 
        CHECK (sucursal IN ('cancun', 'playa', 'todas'))
      `);

      await conn.pool.query(`
        INSERT INTO usuarios (email, password_hash, rol, sucursal)
        VALUES ($1, $2, 'admin', 'todas')
        ON CONFLICT (email) DO NOTHING
      `, ['admin@farmacia.com', hash]);

      console.log(`✅ [${conn.name}] Admin creado correctamente`);
    } catch (err) {
      console.error(`✘ [${conn.name}] Error:`, err.message);
    } finally {
      await conn.pool.end();
    }
  }
}

seed();
