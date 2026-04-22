// config/database.js
// Neon = BD principal
// PostgreSQL local = espejo fiel de Neon con columna sucursal por tabla

const { Pool } = require('pg');
const { LOCAL_DB, NEON_CANCUN_URL, NEON_PDC_URL, SYNC_CHECK_INTERVAL } = require('./env');

// ── Pools de conexión ──────────────────────────────────────────────
const pools = {
  cancun: {
    neon:       new Pool({ connectionString: NEON_CANCUN_URL, ssl: { rejectUnauthorized: false } }),
    local:      new Pool(LOCAL_DB),
    neonOnline: true,
    name:       'cancun',
  },
  playa: {
    neon:       new Pool({ connectionString: NEON_PDC_URL, ssl: { rejectUnauthorized: false } }),
    local:      new Pool(LOCAL_DB),
    neonOnline: true,
    name:       'playa',
  },
};

// Pool local dedicado para sync_queue
const mirrorPool = new Pool(LOCAL_DB);

// Tablas que tienen columna sucursal en el espejo local
const TABLAS_CON_SUCURSAL = new Set([
  'medicamentos', 'servicios', 'clientes',
  'inventario', 'ventas', 'venta_detalles',
]);

// Palabras reservadas SQL que NO son alias de tabla
const SQL_KEYWORDS = new Set([
  'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL',
  'ON', 'GROUP', 'ORDER', 'BY', 'HAVING', 'LIMIT', 'OFFSET',
  'UNION', 'EXCEPT', 'INTERSECT', 'AS', 'AND', 'OR', 'NOT',
  'SELECT', 'FROM', 'INSERT', 'UPDATE', 'DELETE', 'SET',
]);

// ── Health check periódico de Neon ─────────────────────────────────
async function checkNeonHealth(sucursal) {
  const pool = pools[sucursal];
  try {
    await pool.neon.query('SELECT 1');
    if (!pool.neonOnline) {
      console.log(`[DB] ✅ Neon ${sucursal} recuperado. Iniciando sincronización...`);
      pool.neonOnline = true;
      const { processSyncQueue } = require('./syncQueue');
      processSyncQueue(sucursal).catch(console.error);
    }
  } catch {
    if (pool.neonOnline) {
      console.warn(`[DB] ⚠️  Neon ${sucursal} caído. Usando BD local como failover.`);
      pool.neonOnline = false;
    }
  }
}

setInterval(() => checkNeonHealth('cancun'), SYNC_CHECK_INTERVAL);
setInterval(() => checkNeonHealth('playa'),  SYNC_CHECK_INTERVAL);

// ── Inyectar filtro de sucursal en SELECT ──────────────────────────
function injectSucursalFilter(queryText, params, sucursal) {
  const q = queryText.trim().toUpperCase();
  if (!q.startsWith('SELECT')) return { query: queryText, params };

  // Extraer tabla y alias del FROM
  // Soporta: FROM tabla, FROM tabla alias, FROM tabla AS alias
  const fromMatch = queryText.match(/FROM\s+(\w+)(?:\s+(?:AS\s+)?(\w+))?/i);
  if (!fromMatch) return { query: queryText, params };

  const tabla = fromMatch[1].toLowerCase();

  // Validar que el alias capturado no sea una palabra reservada SQL
  const rawAlias = fromMatch[2] ? fromMatch[2].toUpperCase() : null;
  const alias    = rawAlias && !SQL_KEYWORDS.has(rawAlias)
    ? fromMatch[2].toLowerCase()
    : null;

  if (!TABLAS_CON_SUCURSAL.has(tabla)) return { query: queryText, params };

  // Usar alias si es válido, si no usar nombre de tabla
  const prefix        = alias || tabla;
  const sucursalParam = params.length + 1;
  const filtro        = `${prefix}.sucursal = $${sucursalParam}`;

  // Si ya tiene WHERE → agregar al inicio del WHERE
  if (/WHERE\s+/i.test(queryText)) {
    const newQuery = queryText.replace(/WHERE\s+/i, `WHERE ${filtro} AND `);
    return { query: newQuery, params: [...params, sucursal] };
  }

  // Si tiene GROUP BY / ORDER BY / LIMIT sin WHERE → insertar antes
  const insertBefore = /\s+(GROUP BY|ORDER BY|LIMIT|HAVING)/i.exec(queryText);
  if (insertBefore) {
    const pos      = insertBefore.index;
    const newQuery = queryText.slice(0, pos) + ` WHERE ${filtro}` + queryText.slice(pos);
    return { query: newQuery, params: [...params, sucursal] };
  }

  // Sin cláusulas adicionales → agregar al final
  return {
    query:  `${queryText} WHERE ${filtro}`,
    params: [...params, sucursal],
  };
}

// ── Proxy de pool local con filtro de sucursal ─────────────────────
function createLocalProxy(localPool, sucursal) {
  return {
    query: async (queryText, params = []) => {
      const filtered = injectSucursalFilter(queryText, params, sucursal);
      return localPool.query(filtered.query, filtered.params);
    },
  };
}

// ── Obtener pool activo para LECTURA ───────────────────────────────
function getPool(sucursal) {
  const pool = pools[sucursal];
  if (!pool) throw new Error(`Sucursal desconocida: ${sucursal}`);
  if (pool.neonOnline) return pool.neon;
  return createLocalProxy(pool.local, sucursal);
}

function getLocalPool() {
  return mirrorPool;
}

function isNeonOnline(sucursal) {
  return pools[sucursal]?.neonOnline ?? false;
}

// ── Helpers de query ───────────────────────────────────────────────
function detectQueryType(queryText) {
  const q = queryText.trim().toUpperCase();
  if (q.startsWith('INSERT')) return 'INSERT';
  if (q.startsWith('UPDATE')) return 'UPDATE';
  if (q.startsWith('DELETE')) return 'DELETE';
  return 'OTHER';
}

function extractTable(queryText) {
  const match = queryText.match(/(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(\w+)/i);
  return match ? match[1].toLowerCase() : null;
}

// ── Construir INSERT espejo ────────────────────────────────────────
function buildMirrorInsert(queryText, neonRow, sucursal) {
  const tabla = extractTable(queryText);
  if (!tabla) throw new Error('No se pudo extraer la tabla del INSERT');

  const row = { ...neonRow };
  if (TABLAS_CON_SUCURSAL.has(tabla)) {
    row.sucursal = sucursal;
  }

  const columnas     = Object.keys(row);
  const colStr       = columnas.map(c => `"${c}"`).join(', ');
  const placeholders = columnas.map((_, i) => `$${i + 1}`).join(', ');
  const valores      = columnas.map(c => row[c]);

  return {
    query:  `INSERT INTO ${tabla} (${colStr}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
    params: valores,
  };
}

// ── Construir UPDATE/DELETE espejo ─────────────────────────────────
function buildMirrorWrite(queryText, params, sucursal, neonRows) {
  const tabla     = extractTable(queryText);
  const queryType = detectQueryType(queryText);

  if (!tabla || !TABLAS_CON_SUCURSAL.has(tabla)) {
    return { query: queryText, params };
  }

  // DELETE: usar ID real devuelto por Neon con RETURNING
  if (queryType === 'DELETE') {
    if (neonRows && neonRows.length > 0) {
      const pkCol   = Object.keys(neonRows[0])[0];
      const pkValue = neonRows[0][pkCol];
      return {
        query:  `DELETE FROM ${tabla} WHERE ${pkCol} = $1 AND sucursal = $2`,
        params: [pkValue, sucursal],
      };
    }
    const sucursalParam = params.length + 1;
    const newQuery = queryText.replace(
      /WHERE\s+/i,
      `WHERE sucursal = $${sucursalParam} AND `
    );
    return { query: newQuery, params: [...params, sucursal] };
  }

  // UPDATE: agregar AND sucursal = $N al WHERE
  if (queryType === 'UPDATE') {
    const sucursalParam = params.length + 1;
    const newQuery = queryText.replace(
      /WHERE\s+/i,
      `WHERE sucursal = $${sucursalParam} AND `
    );
    return { query: newQuery, params: [...params, sucursal] };
  }

  return { query: queryText, params };
}

// ── multiWrite ─────────────────────────────────────────────────────
async function multiWrite(sucursal, queryText, params = []) {
  const pool      = pools[sucursal];
  const queryType = detectQueryType(queryText);

  // ── CASO 1: Neon disponible ────────────────────────────────────
  if (pool.neonOnline) {
    let neonResult;

    try {
      neonResult = await pool.neon.query(queryText, params);
    } catch (err) {
      console.warn(`[DB] Neon ${sucursal} falló en escritura:`, err.message);
      pool.neonOnline = false;
      const mirror      = buildMirrorWrite(queryText, params, sucursal);
      const localResult = await pool.local.query(mirror.query, mirror.params);
      const { enqueue } = require('./syncQueue');
      await enqueue(sucursal, queryText, params);
      return localResult;
    }

    // Replicar en espejo local (no bloquea la respuesta al cliente)
    setImmediate(async () => {
      try {
        if (queryType === 'INSERT' && neonResult.rows?.length > 0) {
          for (const row of neonResult.rows) {
            const mirror = buildMirrorInsert(queryText, row, sucursal);
            await pool.local.query(mirror.query, mirror.params);
          }
        } else {
          const mirror = buildMirrorWrite(queryText, params, sucursal, neonResult.rows);
          const result = await pool.local.query(mirror.query, mirror.params);
          if (result.rowCount === 0) {
            console.warn(`[DB] ⚠️  Mirror local ${sucursal}: ${queryType} no afectó ninguna fila.`);
          }
        }
        console.log(`[DB] ✅ Mirror local ${sucursal} sincronizado (${queryType})`);
      } catch (err) {
        console.warn(`[DB] ⚠️  Mirror local ${sucursal} falló (${queryType}):`, err.message);
      }
    });

    return neonResult;
  }

  // ── CASO 2: Neon offline → failover a local ───────────────────
  console.log(`[DB] Neon ${sucursal} offline — escribiendo en local y encolando`);
  const mirror      = buildMirrorWrite(queryText, params, sucursal);
  const localResult = await pool.local.query(mirror.query, mirror.params);
  const { enqueue } = require('./syncQueue');
  await enqueue(sucursal, queryText, params);
  return localResult;
}

module.exports = { getPool, getLocalPool, isNeonOnline, multiWrite, pools };