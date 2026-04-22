// controllers/inventarioController.js
const { getPool, multiWrite } = require('../config/database');

// ── Listar inventario ─────────────────────────────────────────────
async function listar(req, res) {
  const { sucursal } = req;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT i.inventario_id, i.stock_actual, i.fecha_vencimiento,
             m.medicamento_id, m.nombre_comercial, m.codigo_barras, m.precio_venta
      FROM inventario i
      JOIN medicamentos m ON i.medicamento_id = m.medicamento_id
      ORDER BY m.nombre_comercial
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener inventario' });
  }
}

// ── Medicamentos con stock bajo (alerta) ──────────────────────────
async function alertasStock(req, res) {
  const { sucursal } = req;
  const minimo = parseInt(req.query.minimo) || 10;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT i.inventario_id, i.stock_actual, i.fecha_vencimiento,
             m.nombre_comercial, m.codigo_barras
      FROM inventario i
      JOIN medicamentos m ON i.medicamento_id = m.medicamento_id
      WHERE i.stock_actual <= $1
      ORDER BY i.stock_actual ASC
    `, [minimo]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener alertas' });
  }
}

// ── Medicamentos próximos a vencer ────────────────────────────────
async function proximosAVencer(req, res) {
  const { sucursal } = req;
  const dias = parseInt(req.query.dias) || 30;
  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT i.inventario_id, i.stock_actual, i.fecha_vencimiento,
             m.nombre_comercial,
             (i.fecha_vencimiento - CURRENT_DATE) AS dias_restantes
      FROM inventario i
      JOIN medicamentos m ON i.medicamento_id = m.medicamento_id
      WHERE i.fecha_vencimiento IS NOT NULL
        AND i.fecha_vencimiento <= CURRENT_DATE + INTERVAL '1 day' * $1
      ORDER BY i.fecha_vencimiento ASC
    `, [dias]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener vencimientos' });
  }
}

// ── Actualizar stock (solo Admin) ─────────────────────────────────
async function actualizarStock(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  const { stock_actual, fecha_vencimiento } = req.body;

  if (stock_actual === undefined) {
    return res.status(400).json({ error: 'stock_actual es requerido' });
  }

  try {
    const query = `
      UPDATE inventario
      SET stock_actual = $1,
          fecha_vencimiento = COALESCE($2, fecha_vencimiento)
      WHERE inventario_id = $3
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [stock_actual, fecha_vencimiento || null, id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Registro no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar stock' });
  }
}

// ── Agregar medicamento al inventario (solo Admin) ─────────────────
async function agregarAlInventario(req, res) {
  const { sucursal } = req;
  const { medicamento_id, stock_actual, fecha_vencimiento } = req.body;

  if (!medicamento_id || stock_actual === undefined) {
    return res.status(400).json({ error: 'medicamento_id y stock_actual son requeridos' });
  }

  try {
    const query = `
      INSERT INTO inventario (medicamento_id, stock_actual, fecha_vencimiento)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const result = await multiWrite(sucursal, query, [medicamento_id, stock_actual, fecha_vencimiento || null]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al agregar al inventario' });
  }
}

module.exports = { listar, alertasStock, proximosAVencer, actualizarStock, agregarAlInventario };
