// controllers/clientesController.js
const { getPool, multiWrite } = require('../config/database');

// ── Listar clientes ───────────────────────────────────────────────
async function listar(req, res) {
  const { sucursal } = req;
  const { q } = req.query; // búsqueda opcional
  try {
    const pool = getPool(sucursal);
    let query  = 'SELECT * FROM clientes';
    let params = [];
    if (q) {
      query += ' WHERE nombre ILIKE $1 OR identificacion ILIKE $1';
      params = [`%${q}%`];
    }
    query += ' ORDER BY nombre';
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener clientes' });
  }
}

// ── Obtener por ID ────────────────────────────────────────────────
async function obtenerPorId(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(
      'SELECT * FROM clientes WHERE cliente_id = $1', [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener cliente' });
  }
}

// ── Crear cliente ─────────────────────────────────────────────────
async function crear(req, res) {
  const { sucursal } = req;
  const { nombre, identificacion } = req.body;
  try {
    const query = `
      INSERT INTO clientes (nombre, identificacion)
      VALUES ($1, $2)
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [nombre || null, identificacion || null]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Identificación ya registrada' });
    res.status(500).json({ error: 'Error al crear cliente' });
  }
}

// ── Editar cliente ────────────────────────────────────────────────
async function editar(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  const { nombre, identificacion } = req.body;
  try {
    const query = `
      UPDATE clientes
      SET nombre         = COALESCE($1, nombre),
          identificacion = COALESCE($2, identificacion)
      WHERE cliente_id = $3
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [nombre || null, identificacion || null, id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al editar cliente' });
  }
}

// ── Top clientes por puntos (reporte) ─────────────────────────────
async function topPuntos(req, res) {
  const { sucursal } = req;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT cliente_id, nombre, identificacion, puntos_lealtad
      FROM clientes
      ORDER BY puntos_lealtad DESC
      LIMIT 20
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener ranking' });
  }
}

module.exports = { listar, obtenerPorId, crear, editar, topPuntos };
