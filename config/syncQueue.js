// config/syncQueue.js
// Cola de operaciones pendientes para sincronizar con Neon al recuperarse

const { getLocalPool, pools } = require('./database');

// ── Crear tabla de cola en BD local (si no existe) ────────────────
async function initSyncQueue() {
  const pool = getLocalPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sync_queue (
      queue_id    SERIAL PRIMARY KEY,
      sucursal    VARCHAR(20) NOT NULL,
      query_text  TEXT NOT NULL,
      params      JSONB,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      processed   BOOLEAN DEFAULT FALSE,
      processed_at TIMESTAMP,
      error_msg   TEXT
    );
  `);
  console.log('[SyncQueue] ✅ Tabla sync_queue lista.');
}

// ── Encolar operación pendiente ───────────────────────────────────
async function enqueue(sucursal, queryText, params = []) {
  const pool = getLocalPool();
  await pool.query(
    `INSERT INTO sync_queue (sucursal, query_text, params) VALUES ($1, $2, $3)`,
    [sucursal, queryText, JSON.stringify(params)]
  );
  console.log(`[SyncQueue] 📥 Operación encolada para ${sucursal}`);
}

// ── Procesar cola al recuperar Neon ──────────────────────────────
async function processSyncQueue(sucursal) {
  const localPool = getLocalPool();
  const neonPool = pools[sucursal]?.neon;
  if (!neonPool) return;

  const { rows: pending } = await localPool.query(
    `SELECT * FROM sync_queue 
     WHERE sucursal = $1 AND processed = FALSE 
     ORDER BY created_at ASC`,
    [sucursal]
  );

  if (pending.length === 0) {
    console.log(`[SyncQueue] ✅ No hay operaciones pendientes para ${sucursal}`);
    return;
  }

  console.log(`[SyncQueue] 🔄 Procesando ${pending.length} operaciones para ${sucursal}...`);

  for (const row of pending) {
    try {
      const params = Array.isArray(row.params) ? row.params : JSON.parse(row.params || '[]');
      await neonPool.query(row.query_text, params);
      await localPool.query(
        `UPDATE sync_queue SET processed = TRUE, processed_at = NOW() WHERE queue_id = $1`,
        [row.queue_id]
      );
      console.log(`[SyncQueue] ✔ queue_id=${row.queue_id} sincronizado`);
    } catch (err) {
      console.error(`[SyncQueue] ✘ Error en queue_id=${row.queue_id}:`, err.message);
      await localPool.query(
        `UPDATE sync_queue SET error_msg = $1 WHERE queue_id = $2`,
        [err.message, row.queue_id]
      );
    }
  }

  console.log(`[SyncQueue] ✅ Sincronización de ${sucursal} completada.`);
}

// ── Obtener estado de la cola (para panel admin) ──────────────────
async function getQueueStatus() {
  const pool = getLocalPool();
  const { rows } = await pool.query(`
    SELECT 
      sucursal,
      COUNT(*) FILTER (WHERE processed = FALSE) AS pendientes,
      COUNT(*) FILTER (WHERE processed = TRUE)  AS procesadas,
      COUNT(*) FILTER (WHERE error_msg IS NOT NULL AND processed = FALSE) AS con_error,
      MAX(created_at) AS ultima_operacion
    FROM sync_queue
    GROUP BY sucursal
  `);
  return rows;
}

module.exports = { initSyncQueue, enqueue, processSyncQueue, getQueueStatus };
