// db/sync-initial.js
// Sincronización inicial: copia TODO desde Neon → Local con columna sucursal
// Ejecutar: node db/sync-initial.js
// ADVERTENCIA: borra y reemplaza todos los datos en la BD local

const { LOCAL_DB, NEON_CANCUN_URL, NEON_PDC_URL } = require('../config/env');
const { Pool } = require('pg');

const cancunPool = new Pool({ connectionString: NEON_CANCUN_URL, ssl: { rejectUnauthorized: false } });
const playaPool  = new Pool({ connectionString: NEON_PDC_URL,    ssl: { rejectUnauthorized: false } });
const localPool  = new Pool(LOCAL_DB);

// Tablas que tienen columna sucursal en local
const TABLAS_CON_SUCURSAL = new Set([
  'medicamentos', 'servicios', 'clientes',
  'inventario', 'ventas', 'venta_detalles',
]);

// Tablas en orden (respeta foreign keys)
const TABLAS = [
  'medicamentos',
  'servicios',
  'clientes',
  'usuarios',
  'inventario',
  'ventas',
  'venta_detalles',
];

async function copiarTabla(neonPool, sucursal, tabla) {
  const { rows } = await neonPool.query(`SELECT * FROM ${tabla}`);

  if (rows.length === 0) {
    console.log(`   ⚪ ${tabla}: vacía en Neon ${sucursal}, se omite`);
    return 0;
  }

  let insertados = 0;
  for (const neonRow of rows) {
    const row = { ...neonRow };
    // Inyectar columna sucursal si la tabla la tiene en local
    if (TABLAS_CON_SUCURSAL.has(tabla)) {
      row.sucursal = sucursal;
    }

    const columnas     = Object.keys(row);
    const colStr       = columnas.map(c => `"${c}"`).join(', ');
    const placeholders = columnas.map((_, i) => `$${i + 1}`).join(', ');
    const valores      = columnas.map(c => row[c]);

    try {
      await localPool.query(
        `INSERT INTO ${tabla} (${colStr}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
        valores
      );
      insertados++;
    } catch (err) {
      console.warn(`   ⚠️  Fila omitida en ${tabla} (${sucursal}): ${err.message}`);
    }
  }

  console.log(`   ✅ ${tabla}: ${insertados}/${rows.length} registros copiados`);
  return insertados;
}

async function limpiarLocal() {
  console.log('\n🗑️  Limpiando BD local (orden inverso de FK)...');
  const inversas = [...TABLAS].reverse();
  for (const tabla of inversas) {
    await localPool.query(`TRUNCATE TABLE ${tabla} CASCADE`);
    console.log(`   🗑️  ${tabla} limpiada`);
  }
  await localPool.query(`TRUNCATE TABLE sync_queue`);
  console.log(`   🗑️  sync_queue limpiada`);
}

async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log('  SINCRONIZACIÓN INICIAL: Neon → Local Mirror      ');
  console.log('═══════════════════════════════════════════════════');

  try {
    console.log('\n🔌 Verificando conexiones...');
    await cancunPool.query('SELECT 1');
    console.log('   ✅ Neon Cancún conectado');
    await playaPool.query('SELECT 1');
    console.log('   ✅ Neon Playa del Carmen conectado');
    await localPool.query('SELECT 1');
    console.log('   ✅ PostgreSQL local conectado');

    await limpiarLocal();

    console.log('\n🔵 Copiando desde Neon CANCÚN...');
    for (const tabla of TABLAS) {
      await copiarTabla(cancunPool, 'cancun', tabla);
    }

    console.log('\n🟠 Copiando desde Neon PLAYA DEL CARMEN...');
    for (const tabla of TABLAS) {
      await copiarTabla(playaPool, 'playa', tabla);
    }

    // Verificación final
    console.log('\n📊 Resumen en BD local:');
    for (const tabla of TABLAS) {
      try {
        if (TABLAS_CON_SUCURSAL.has(tabla)) {
          const { rows } = await localPool.query(
            `SELECT sucursal, COUNT(*) FROM ${tabla} GROUP BY sucursal ORDER BY sucursal`
          );
          if (rows.length === 0) {
            console.log(`   ${tabla}: vacía`);
          } else {
            rows.forEach(r => console.log(`   ${tabla} [${r.sucursal}]: ${r.count} registros`));
          }
        } else {
          const { rows } = await localPool.query(`SELECT COUNT(*) FROM ${tabla}`);
          console.log(`   ${tabla}: ${rows[0].count} registros`);
        }
      } catch {}
    }

    console.log('\n═══════════════════════════════════════════════════');
    console.log('  ✅ Sincronización inicial completada              ');
    console.log('═══════════════════════════════════════════════════\n');

  } catch (err) {
    console.error('\n❌ Error durante la sincronización:', err.message);
    process.exit(1);
  } finally {
    await cancunPool.end();
    await playaPool.end();
    await localPool.end();
  }
}

main();