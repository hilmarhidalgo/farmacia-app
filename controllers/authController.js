// controllers/authController.js
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { JWT_SECRET, JWT_EXPIRES_IN, LOCAL_DB } = require('../config/env');
const { getPool, multiWrite } = require('../config/database');

// ── Login ─────────────────────────────────────────────────────────
async function login(req, res) {
  const { email, password, sucursal } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email y contraseña requeridos' });
  }

  try {
    // Buscar usuario en BD local (siempre disponible)
    const localPool = new Pool(LOCAL_DB);
    const { rows } = await localPool.query(
      'SELECT * FROM usuarios WHERE email = $1',
      [email]
    );
    await localPool.end();

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const user = rows[0];
    const validPassword = await bcrypt.compare(password, user.password_hash);

    if (!validPassword) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    // Admin: puede elegir sucursal; Usuario: usa su sucursal asignada
    let activeSucursal = user.sucursal;
    if (user.rol === 'admin' && sucursal) {
      activeSucursal = sucursal;
    }

    const token = jwt.sign(
      {
        usuario_id: user.usuario_id,
        email: user.email,
        rol: user.rol,
        sucursal: activeSucursal,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.json({
      token,
      usuario: {
        usuario_id: user.usuario_id,
        email: user.email,
        rol: user.rol,
        sucursal: activeSucursal,
      },
    });
  } catch (err) {
    console.error('[Auth] Error en login:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// ── Crear usuario (solo Admin) ────────────────────────────────────
async function crearUsuario(req, res) {
  const { email, password, rol, sucursal } = req.body;

  if (!email || !password || !rol || !sucursal) {
    return res.status(400).json({ error: 'Todos los campos son requeridos' });
  }

  if (!['admin', 'usuario'].includes(rol)) {
    return res.status(400).json({ error: 'Rol inválido' });
  }

  if (!['cancun', 'playa', 'todas'].includes(sucursal)) {
    return res.status(400).json({ error: 'Sucursal inválida' });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const query = `
      INSERT INTO usuarios (email, password_hash, rol, sucursal)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `;

    // Escribir en ambas sucursales y local
    for (const suc of ['cancun', 'playa']) {
      await multiWrite(suc, query, [email, hash, rol, sucursal]);
    }

    res.status(201).json({ message: 'Usuario creado exitosamente' });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'El email ya existe' });
    }
    console.error('[Auth] Error creando usuario:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// ── Listar usuarios (solo Admin) ──────────────────────────────────
async function listarUsuarios(req, res) {
  try {
    const localPool = new Pool(LOCAL_DB);
    const { rows } = await localPool.query(
      'SELECT usuario_id, email, rol, sucursal FROM usuarios ORDER BY email'
    );
    await localPool.end();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener usuarios' });
  }
}

// ── Cambiar contraseña ────────────────────────────────────────────
async function cambiarPassword(req, res) {
  const { password_actual, password_nuevo } = req.body;
  const { usuario_id } = req.user;

  try {
    const localPool = new Pool(LOCAL_DB);
    const { rows } = await localPool.query(
      'SELECT password_hash FROM usuarios WHERE usuario_id = $1',
      [usuario_id]
    );
    await localPool.end();

    if (!rows.length) return res.status(404).json({ error: 'Usuario no encontrado' });

    const valid = await bcrypt.compare(password_actual, rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Contraseña actual incorrecta' });

    const newHash = await bcrypt.hash(password_nuevo, 10);
    const query = 'UPDATE usuarios SET password_hash = $1 WHERE usuario_id = $2';

    for (const suc of ['cancun', 'playa']) {
      await multiWrite(suc, query, [newHash, usuario_id]);
    }

    res.json({ message: 'Contraseña actualizada correctamente' });
  } catch (err) {
    res.status(500).json({ error: 'Error al cambiar contraseña' });
  }
}

module.exports = { login, crearUsuario, listarUsuarios, cambiarPassword };
