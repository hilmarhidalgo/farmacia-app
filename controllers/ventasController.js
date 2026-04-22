// controllers/ventasController.js
const { getPool, multiWrite } = require('../config/database');

// ── Registrar venta ───────────────────────────────────────────────
// Body: { cliente_id?, items: [{ item_id, tipo_item, cantidad }] }
async function registrar(req, res) {
  const { sucursal } = req;
  const { cliente_id, items } = req.body;
  const { usuario_id } = req.user;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Se requiere al menos un item en la venta' });
  }

  // Validar tipo_item de cada item
  for (const item of items) {
    if (!['medicamento', 'servicio'].includes(item.tipo_item)) {
      return res.status(400).json({ error: `tipo_item inválido: ${item.tipo_item}` });
    }
    if (!item.item_id || !item.cantidad || item.cantidad <= 0) {
      return res.status(400).json({ error: 'Cada item requiere item_id y cantidad > 0' });
    }
  }

  // Obtener precio de cada item y calcular subtotales
  const pool = getPool(sucursal);
  let total = 0;
  const detalles = [];

  try {
    for (const item of items) {
      let precio = 0;

      if (item.tipo_item === 'medicamento') {
        const { rows } = await pool.query(
          'SELECT precio_venta FROM medicamentos WHERE medicamento_id = $1', [item.item_id]
        );
        if (!rows.length) return res.status(404).json({ error: `Medicamento ${item.item_id} no encontrado` });
        precio = parseFloat(rows[0].precio_venta);

        // Verificar stock suficiente
        const stock = await pool.query(
          'SELECT stock_actual, inventario_id FROM inventario WHERE medicamento_id = $1', [item.item_id]
        );
        if (!stock.rows.length || stock.rows[0].stock_actual < item.cantidad) {
          return res.status(400).json({ error: `Stock insuficiente para medicamento ${item.item_id}` });
        }
        item._inventario_id = stock.rows[0].inventario_id;

      } else {
        const { rows } = await pool.query(
          'SELECT costo FROM servicios WHERE servicio_id = $1', [item.item_id]
        );
        if (!rows.length) return res.status(404).json({ error: `Servicio ${item.item_id} no encontrado` });
        precio = parseFloat(rows[0].costo);
      }

      const subtotal = precio * item.cantidad;
      total += subtotal;
      detalles.push({ ...item, subtotal });
    }

    // Crear venta
    const ventaQuery = `
      INSERT INTO ventas (cliente_id, usuario_id, total)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const ventaResult = await multiWrite(
      sucursal, ventaQuery, [cliente_id || null, usuario_id, total]
    );
    const venta = ventaResult.rows[0];

    // Insertar detalles y descontar stock
    for (const d of detalles) {
      await multiWrite(sucursal,
        `INSERT INTO venta_detalles (venta_id, item_id, tipo_item, cantidad, subtotal)
         VALUES ($1, $2, $3, $4, $5)`,
        [venta.venta_id, d.item_id, d.tipo_item, d.cantidad, d.subtotal]
      );

      // Descontar stock si es medicamento
      if (d.tipo_item === 'medicamento' && d._inventario_id) {
        await multiWrite(sucursal,
          'UPDATE inventario SET stock_actual = stock_actual - $1 WHERE inventario_id = $2',
          [d.cantidad, d._inventario_id]
        );
      }
    }

    // Sumar puntos de lealtad al cliente (1 punto por cada $10)
    if (cliente_id) {
      const puntos = Math.floor(total / 10);
      if (puntos > 0) {
        await multiWrite(sucursal,
          'UPDATE clientes SET puntos_lealtad = puntos_lealtad + $1 WHERE cliente_id = $2',
          [puntos, cliente_id]
        );
      }
    }

    res.status(201).json({
      venta,
      detalles: detalles.map(d => ({ item_id: d.item_id, tipo_item: d.tipo_item, cantidad: d.cantidad, subtotal: d.subtotal })),
      total,
    });

  } catch (err) {
    console.error('[Ventas]', err);
    res.status(500).json({ error: 'Error al registrar venta' });
  }
}

// ── Listar ventas ─────────────────────────────────────────────────
async function listar(req, res) {
  const { sucursal } = req;
  const { desde, hasta, limite = 50 } = req.query;

  let where = '';
  const params = [];

  if (desde && hasta) {
    where = 'WHERE DATE(v.fecha_venta) BETWEEN $1 AND $2';
    params.push(desde, hasta);
  }

  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT v.venta_id, v.fecha_venta, v.total,
             c.nombre AS cliente_nombre,
             u.email  AS usuario_email
      FROM ventas v
      LEFT JOIN clientes c ON v.cliente_id  = c.cliente_id
      LEFT JOIN usuarios u ON v.usuario_id  = u.usuario_id
      ${where}
      ORDER BY v.fecha_venta DESC
      LIMIT $${params.length + 1}
    `, [...params, parseInt(limite)]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener ventas' });
  }
}

// ── Detalle de una venta ──────────────────────────────────────────
async function detalle(req, res) {
  const { sucursal } = req;
  const { id } = req.params;
  try {
    const pool = getPool(sucursal);

    const venta = await pool.query(
      `SELECT v.*, c.nombre AS cliente_nombre, u.email AS usuario_email
       FROM ventas v
       LEFT JOIN clientes c ON v.cliente_id = c.cliente_id
       LEFT JOIN usuarios u ON v.usuario_id = u.usuario_id
       WHERE v.venta_id = $1`, [id]
    );
    if (!venta.rows.length) return res.status(404).json({ error: 'Venta no encontrada' });

    const items = await pool.query(
      'SELECT * FROM venta_detalles WHERE venta_id = $1', [id]
    );

    res.json({ ...venta.rows[0], items: items.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener detalle de venta' });
  }
}

module.exports = { registrar, listar, detalle };
