// routes/index.js
const express = require('express');
const router = express.Router();

const { verifyToken, requireAdmin, requireSucursal } = require('../middleware/auth');

const authCtrl         = require('../controllers/authController');
const medicamentosCtrl = require('../controllers/medicamentosController');
const inventarioCtrl   = require('../controllers/inventarioController');
const dashboardCtrl    = require('../controllers/dashboardController');
const clientesCtrl     = require('../controllers/clientesController');
const ventasCtrl       = require('../controllers/ventasController');
const serviciosCtrl    = require('../controllers/serviciosController');

// ══════════════════════════════════════════
//  AUTH
// ══════════════════════════════════════════
router.post('/auth/login',    authCtrl.login);
router.get('/auth/usuarios',  verifyToken, requireAdmin, authCtrl.listarUsuarios);
router.post('/auth/usuarios', verifyToken, requireAdmin, authCtrl.crearUsuario);
router.put('/auth/password',  verifyToken, authCtrl.cambiarPassword);

// ══════════════════════════════════════════
//  DASHBOARD  (verToken + sucursal)
// ══════════════════════════════════════════

// IMPORTANTE: ruta fija ANTES de la ruta con parámetro :sucursal
// para evitar que Express interprete "sistema" como una sucursal
router.get('/dashboard/sistema/estado',
  verifyToken, requireAdmin, dashboardCtrl.estadoSistema);

router.get('/dashboard/:sucursal/resumen',
  verifyToken, requireSucursal, dashboardCtrl.resumen);

router.get('/dashboard/:sucursal/reportes/ventas',
  verifyToken, requireSucursal, dashboardCtrl.reporteVentas);

// ══════════════════════════════════════════
//  MEDICAMENTOS  (usuario puede leer y editar)
// ══════════════════════════════════════════
router.get('/medicamentos/:sucursal',
  verifyToken, requireSucursal, medicamentosCtrl.listar);

router.get('/medicamentos/:sucursal/:id',
  verifyToken, requireSucursal, medicamentosCtrl.obtenerPorId);

router.post('/medicamentos/:sucursal',
  verifyToken, requireSucursal, medicamentosCtrl.crear);

router.put('/medicamentos/:sucursal/:id',
  verifyToken, requireSucursal, medicamentosCtrl.editar);

// Eliminar: solo Admin
router.delete('/medicamentos/:sucursal/:id',
  verifyToken, requireSucursal, requireAdmin, medicamentosCtrl.eliminar);

// ══════════════════════════════════════════
//  INVENTARIO
// ══════════════════════════════════════════

// IMPORTANTE: rutas fijas ANTES de /:id para evitar conflictos
router.get('/inventario/:sucursal/alertas/stock',
  verifyToken, requireSucursal, inventarioCtrl.alertasStock);

router.get('/inventario/:sucursal/alertas/vencimiento',
  verifyToken, requireSucursal, inventarioCtrl.proximosAVencer);

// Lectura general
router.get('/inventario/:sucursal',
  verifyToken, requireSucursal, inventarioCtrl.listar);

// Edición de inventario: solo Admin
router.post('/inventario/:sucursal',
  verifyToken, requireSucursal, requireAdmin, inventarioCtrl.agregarAlInventario);

router.put('/inventario/:sucursal/:id',
  verifyToken, requireSucursal, requireAdmin, inventarioCtrl.actualizarStock);

// ══════════════════════════════════════════
//  CLIENTES (todos pueden crear y editar)
// ══════════════════════════════════════════

// IMPORTANTE: rutas fijas ANTES de /:id para evitar conflictos
router.get('/clientes/:sucursal/top-puntos',
  verifyToken, requireSucursal, clientesCtrl.topPuntos);

router.get('/clientes/:sucursal',
  verifyToken, requireSucursal, clientesCtrl.listar);

router.get('/clientes/:sucursal/:id',
  verifyToken, requireSucursal, clientesCtrl.obtenerPorId);

router.post('/clientes/:sucursal',
  verifyToken, requireSucursal, clientesCtrl.crear);

router.put('/clientes/:sucursal/:id',
  verifyToken, requireSucursal, clientesCtrl.editar);

// ══════════════════════════════════════════
//  VENTAS (todos pueden registrar y consultar)
// ══════════════════════════════════════════
router.get('/ventas/:sucursal',
  verifyToken, requireSucursal, ventasCtrl.listar);

router.get('/ventas/:sucursal/:id',
  verifyToken, requireSucursal, ventasCtrl.detalle);

router.post('/ventas/:sucursal',
  verifyToken, requireSucursal, ventasCtrl.registrar);

// ══════════════════════════════════════════
//  SERVICIOS (Admin crea/edita/elimina; todos consultan)
// ══════════════════════════════════════════
router.get('/servicios/:sucursal',
  verifyToken, requireSucursal, serviciosCtrl.listar);

router.post('/servicios/:sucursal',
  verifyToken, requireSucursal, requireAdmin, serviciosCtrl.crear);

router.put('/servicios/:sucursal/:id',
  verifyToken, requireSucursal, requireAdmin, serviciosCtrl.editar);

router.delete('/servicios/:sucursal/:id',
  verifyToken, requireSucursal, requireAdmin, serviciosCtrl.eliminar);

module.exports = router;
