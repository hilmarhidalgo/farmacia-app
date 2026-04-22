// controllers/medicamentosController.js
const { getPool, multiWrite } = require('../config/database');

// ── Listar medicamentos ───────────────────────────────────────────
async function listar(req, res) {
  const { sucursal } = req;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(
      'SELECT * FROM medicamentos ORDER BY nombre_comercial'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener medicamentos' });
  }
}

// ── Obtener por ID ────────────────────────────────────────────────
async function obtenerPorId(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(
      'SELECT * FROM medicamentos WHERE medicamento_id = $1',
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Medicamento no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener medicamento' });
  }
}

// ── Crear medicamento (Admin + Usuario) ───────────────────────────
async function crear(req, res) {
  const { sucursal } = req;
  const { codigo_barras, nombre_comercial, precio_venta } = req.body;

  if (!nombre_comercial || !precio_venta) {
    return res.status(400).json({ error: 'nombre_comercial y precio_venta son requeridos' });
  }

  try {
    const query = `
      INSERT INTO medicamentos (codigo_barras, nombre_comercial, precio_venta)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [codigo_barras, nombre_comercial, precio_venta]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Código de barras duplicado' });
    res.status(500).json({ error: 'Error al crear medicamento' });
  }
}

// ── Editar medicamento (Admin + Usuario) ──────────────────────────
async function editar(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  const { codigo_barras, nombre_comercial, precio_venta } = req.body;

  try {
    const query = `
      UPDATE medicamentos
      SET codigo_barras = COALESCE($1, codigo_barras),
          nombre_comercial = COALESCE($2, nombre_comercial),
          precio_venta = COALESCE($3, precio_venta)
      WHERE medicamento_id = $4
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [codigo_barras, nombre_comercial, precio_venta, id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Medicamento no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al editar medicamento' });
  }
}

// ── Eliminar (solo Admin) ─────────────────────────────────────────
async function eliminar(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  try {
    const result = await multiWrite(
      sucursal,
      'DELETE FROM medicamentos WHERE medicamento_id = $1 RETURNING medicamento_id',
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Medicamento no encontrado' });
    res.json({ message: 'Medicamento eliminado' });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar medicamento' });
  }
}

module.exports = { listar, obtenerPorId, crear, editar, eliminar };
