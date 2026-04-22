// controllers/dashboardController.js
const { getPool, isNeonOnline } = require('../config/database');
const { getQueueStatus } = require('../config/syncQueue');

// ── Resumen del dashboard ─────────────────────────────────────────
async function resumen(req, res) {
  const { sucursal } = req;
  try {
    const pool = getPool(sucursal);

    // Total ventas hoy
    const ventasHoy = await pool.query(`
      SELECT COUNT(*) AS total_ventas, COALESCE(SUM(total), 0) AS monto_total
      FROM ventas
      WHERE DATE(fecha_venta) = CURRENT_DATE
    `);

    // Stock bajo (≤10)
    const stockBajo = await pool.query(`
      SELECT COUNT(*) AS cantidad
      FROM inventario
      WHERE stock_actual <= 10
    `);

    // Próximos a vencer (30 días)
    const porVencer = await pool.query(`
      SELECT COUNT(*) AS cantidad
      FROM inventario
      WHERE fecha_vencimiento IS NOT NULL
        AND fecha_vencimiento <= CURRENT_DATE + INTERVAL '30 days'
    `);

    // Total medicamentos
    const totalMeds = await pool.query('SELECT COUNT(*) AS cantidad FROM medicamentos');

    res.json({
      sucursal,
      neon_online: isNeonOnline(sucursal),
      ventas_hoy: {
        total: parseInt(ventasHoy.rows[0].total_ventas),
        monto: parseFloat(ventasHoy.rows[0].monto_total),
      },
      alertas: {
        stock_bajo: parseInt(stockBajo.rows[0].cantidad),
        por_vencer: parseInt(porVencer.rows[0].cantidad),
      },
      medicamentos: parseInt(totalMeds.rows[0].cantidad),
    });
  } catch (err) {
    console.error('[Dashboard]', err);
    res.status(500).json({ error: 'Error al obtener resumen' });
  }
}

// ── Reporte de ventas por periodo (Usuario + Admin) ───────────────
async function reporteVentas(req, res) {
  const { sucursal } = req;
  const { desde, hasta } = req.query;

  const fechaDesde = desde || new Date(new Date().setDate(1)).toISOString().split('T')[0];
  const fechaHasta = hasta || new Date().toISOString().split('T')[0];

  try {
    const pool = getPool(sucursal);
    const { rows } = await pool.query(`
      SELECT 
        DATE(v.fecha_venta) AS fecha,
        COUNT(v.venta_id)   AS num_ventas,
        SUM(v.total)        AS total_dia
      FROM ventas v
      WHERE DATE(v.fecha_venta) BETWEEN $1 AND $2
      GROUP BY DATE(v.fecha_venta)
      ORDER BY fecha ASC
    `, [fechaDesde, fechaHasta]);

    const totales = await pool.query(`
      SELECT COUNT(*) AS total_ventas, COALESCE(SUM(total), 0) AS monto_total
      FROM ventas
      WHERE DATE(fecha_venta) BETWEEN $1 AND $2
    `, [fechaDesde, fechaHasta]);

    res.json({
      sucursal,
      periodo: { desde: fechaDesde, hasta: fechaHasta },
      resumen: totales.rows[0],
      detalle: rows,
    });
  } catch (err) {
    res.status(500).json({ error: 'Error al generar reporte' });
  }
}

// ── Estado del sistema (Admin) ─────────────────────────────────────
async function estadoSistema(req, res) {
  try {
    const queueStatus = await getQueueStatus();
    res.json({
      neon: {
        cancun: isNeonOnline('cancun'),
        playa: isNeonOnline('playa'),
      },
      sync_queue: queueStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener estado del sistema' });
  }
}

module.exports = { resumen, reporteVentas, estadoSistema };
