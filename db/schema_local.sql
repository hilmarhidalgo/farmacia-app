-- =============================================
--  farmacia_mirror — BD Local (Espejo)
--  Ejecutar en PostgreSQL local ANTES de arrancar la app
-- =============================================

-- Crear la base de datos (ejecutar como superusuario)
-- CREATE DATABASE farmacia_mirror;

-- Conectarse a farmacia_mirror y ejecutar lo siguiente:

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Tablas principales (idénticas a Neon) ─────────────────────────

CREATE TABLE IF NOT EXISTS medicamentos (
    medicamento_id   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_barras    VARCHAR(50) UNIQUE,
    nombre_comercial VARCHAR(100) NOT NULL,
    precio_venta     DECIMAL(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS servicios (
    servicio_id     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre_servicio VARCHAR(100) NOT NULL,
    costo           DECIMAL(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS clientes (
    cliente_id      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre          VARCHAR(150),
    identificacion  VARCHAR(20) UNIQUE,
    puntos_lealtad  INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS usuarios (
    usuario_id    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email         VARCHAR(100) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    rol           VARCHAR(20) CHECK (rol IN ('admin', 'usuario')),
    sucursal      VARCHAR(20) CHECK (sucursal IN ('cancun', 'playa', 'todas'))
);

CREATE TABLE IF NOT EXISTS inventario (
    inventario_id    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    medicamento_id   UUID REFERENCES medicamentos(medicamento_id),
    stock_actual     INT NOT NULL,
    fecha_vencimiento DATE
);

CREATE TABLE IF NOT EXISTS ventas (
    venta_id    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cliente_id  UUID REFERENCES clientes(cliente_id),
    usuario_id  UUID REFERENCES usuarios(usuario_id),
    fecha_venta TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    total       DECIMAL(10, 2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS venta_detalles (
    detalle_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    venta_id   UUID REFERENCES ventas(venta_id),
    item_id    UUID,
    tipo_item  VARCHAR(20) CHECK (tipo_item IN ('medicamento', 'servicio')),
    cantidad   INT NOT NULL,
    subtotal   DECIMAL(10, 2) NOT NULL
);

-- ── Cola de sincronización (solo en local) ────────────────────────

CREATE TABLE IF NOT EXISTS sync_queue (
    queue_id     SERIAL PRIMARY KEY,
    sucursal     VARCHAR(20) NOT NULL,
    query_text   TEXT NOT NULL,
    params       JSONB,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed    BOOLEAN DEFAULT FALSE,
    processed_at TIMESTAMP,
    error_msg    TEXT
);

-- ── Columna sucursal en usuarios (Neon también debe tenerla) ──────
-- Ejecutar también en cada BD de Neon:
-- ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sucursal VARCHAR(20) 
--   CHECK (sucursal IN ('cancun', 'playa', 'todas'));

-- ── Usuario admin inicial (password: Admin123!) ───────────────────
-- El hash se genera con bcrypt rounds=10
-- Ejecutar desde la app con: node db/seed.js
