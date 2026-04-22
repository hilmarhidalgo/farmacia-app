// controllers/serviciosController.js
const { getPool, multiWrite } = require('../config/database');

async function listar(req, res) {
  try {
    const pool = getPool(req.sucursal);
    const { rows } = await pool.query('SELECT * FROM servicios ORDER BY nombre_servicio');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener servicios' });
  }
}

async function crear(req, res) {
  const { nombre_servicio, costo } = req.body;
  if (!nombre_servicio || !costo) {
    return res.status(400).json({ error: 'nombre_servicio y costo son requeridos' });
  }
  try {
    const result = await multiWrite(
      req.sucursal,
      'INSERT INTO servicios (nombre_servicio, costo) VALUES ($1, $2) RETURNING *',
      [nombre_servicio, costo]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al crear servicio' });
  }
}

async function editar(req, res) {
  const { nombre_servicio, costo } = req.body;
  const { id } = req.params;
  try {
    const result = await multiWrite(
      req.sucursal,
      `UPDATE servicios SET
         nombre_servicio = COALESCE($1, nombre_servicio),
         costo           = COALESCE($2, costo)
       WHERE servicio_id = $3 RETURNING *`,
      [nombre_servicio || null, costo || null, id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Servicio no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al editar servicio' });
  }
}

async function eliminar(req, res) {
  const { id } = req.params;
  try {
    const result = await multiWrite(
      req.sucursal,
      'DELETE FROM servicios WHERE servicio_id = $1 RETURNING servicio_id',
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Servicio no encontrado' });
    res.json({ message: 'Servicio eliminado' });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar servicio' });
  }
}

module.exports = { listar, crear, editar, eliminar };
