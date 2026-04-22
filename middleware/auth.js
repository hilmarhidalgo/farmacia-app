// middleware/auth.js
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');

// ── Verificar JWT ─────────────────────────────────────────────────
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // { usuario_id, email, rol, sucursal }
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Sesión expirada. Por favor inicia sesión de nuevo.' });
    }
    return res.status(403).json({ error: 'Token inválido' });
  }
}

// ── Solo Admin ────────────────────────────────────────────────────
function requireAdmin(req, res, next) {
  if (req.user?.rol !== 'admin') {
    return res.status(403).json({ error: 'Acceso restringido a administradores' });
  }
  next();
}

// ── Verificar acceso a sucursal ───────────────────────────────────
// Admin puede acceder a cualquier sucursal
// Usuario solo puede acceder a su sucursal asignada
function requireSucursal(req, res, next) {
  const sucursal = req.params.sucursal || req.body.sucursal || req.query.sucursal;

  if (!sucursal) {
    return res.status(400).json({ error: 'Sucursal no especificada' });
  }

  if (!['cancun', 'playa'].includes(sucursal)) {
    return res.status(400).json({ error: 'Sucursal inválida. Use: cancun | playa' });
  }

  // Admin tiene acceso total
  if (req.user.rol === 'admin') {
    req.sucursal = sucursal;
    return next();
  }

  // Usuario solo accede a su sucursal
  if (req.user.sucursal !== sucursal) {
    return res.status(403).json({ error: 'No tienes acceso a esta sucursal' });
  }

  req.sucursal = sucursal;
  next();
}

module.exports = { verifyToken, requireAdmin, requireSucursal };
