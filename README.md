# 🏥 FarmaRed — Sistema de Gestión Farmacéutica

Sistema multi-sucursal con failover automático Neon → Local PostgreSQL.

---

## 🏗️ Arquitectura

```
┌──────────────────────────────────────────────────────────┐
│                    CLIENTE (Browser)                      │
│           Bootstrap 5 + CSS Variables + Vanilla JS        │
└─────────────────────┬────────────────────────────────────┘
                      │ HTTP / REST API (JWT)
┌─────────────────────▼────────────────────────────────────┐
│               EXPRESS SERVER (Node.js)                    │
│          JWT Auth · Roles · Multi-sucursal                │
│                  config/database.js                       │
│        (multiWrite · getPool · failover · proxy)          │
└───────┬──────────────────────────────────┬───────────────┘
        │                                  │
┌───────▼───────┐                  ┌───────▼───────┐
│  Neon Cancún  │                  │  Neon Playa   │
│  (Principal)  │                  │  (Principal)  │
│  uuid_ossp    │                  │  uuid_ossp    │
└───────┬───────┘                  └───────┬───────┘
        │  Neon genera UUID                │
        │  App espeja en local             │
┌───────▼──────────────────────────────────▼───────┐
│         PostgreSQL LOCAL (Mirror / Failover)      │
│   columna sucursal en cada tabla para separar     │
│   datos de Cancún y Playa en una sola BD          │
│              + tabla sync_queue                   │
└───────────────────────────────────────────────────┘
```

### Flujo de escritura

```
Controller → multiWrite(sucursal, query, params)
                │
          ¿Neon online?
          /           \
        SÍ             NO
        │               │
   Escribe en       Escribe en local
   Neon (genera     Encola en sync_queue
   UUID)
        │
   Espeja en local
   con UUID de Neon
   + columna sucursal
```

---

## ⚙️ Instalación

### 1. Requisitos previos

- Node.js 18+
- PostgreSQL 14+
- pgAdmin (opcional, recomendado)
- Cuenta en [neon.tech](https://neon.tech) (gratuita)

### 2. Clonar e instalar dependencias

```bash
git clone https://github.com/tu-usuario/farmacia-app.git
cd farmacia-app
npm install
```

### 3. Configurar variables de entorno

```bash
cp .env.example .env
# Editar .env con tus credenciales
```

Variables requeridas:

```env
PORT=3000
NODE_ENV=development

JWT_SECRET=tu_clave_secreta_muy_segura
JWT_EXPIRES_IN=8h

LOCAL_DB_HOST=localhost
LOCAL_DB_PORT=5432
LOCAL_DB_NAME=farmacia_mirror
LOCAL_DB_USER=postgres
LOCAL_DB_PASSWORD=tu_password_local

NEON_CANCUN_URL=postgresql://user:pass@ep-xxx.aws.neon.tech/db?sslmode=require
NEON_PDC_URL=postgresql://user:pass@ep-xxx.aws.neon.tech/db?sslmode=require

SYNC_CHECK_INTERVAL=60000
```

### 4. Preparar las BDs de Neon

En el **SQL Editor** de cada proyecto de Neon (Cancún y Playa), ejecutar:

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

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
    cliente_id     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre         VARCHAR(150),
    identificacion VARCHAR(20) UNIQUE,
    puntos_lealtad INT DEFAULT 0
);
CREATE TABLE IF NOT EXISTS usuarios (
    usuario_id    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email         VARCHAR(100) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    rol           VARCHAR(20) CHECK (rol IN ('admin', 'usuario')),
    sucursal      VARCHAR(20) CHECK (sucursal IN ('cancun', 'playa', 'todas'))
);
CREATE TABLE IF NOT EXISTS inventario (
    inventario_id     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    medicamento_id    UUID REFERENCES medicamentos(medicamento_id),
    stock_actual      INT NOT NULL,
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
```

### 5. Preparar la BD local (mirror)

```bash
# Opción A — desde terminal
psql -U postgres -c "CREATE DATABASE farmacia_mirror;"
psql -U postgres -d farmacia_mirror -f db/schema_local.sql

# Opción B — desde pgAdmin
# 1. Clic derecho en Databases → Create → Database → farmacia_mirror
# 2. Clic derecho en farmacia_mirror → Query Tool
# 3. Abrir db/schema_local.sql y ejecutar con F5
```

### 6. Crear usuario admin inicial

```bash
node db/seed.js
```

Resultado esperado:

```
✅ [Local Mirror] Admin creado correctamente
✅ [Neon Cancún] Admin creado correctamente
✅ [Neon Playa del Carmen] Admin creado correctamente
```

Credenciales por defecto:
- **Email:** `admin@farmacia.com`
- **Password:** `Admin123!`

### 7. Sincronización inicial (primer uso)

Si ya tienes datos en Neon y necesitas copiarlos a local:

```bash
node db/sync-initial.js
```

Esto limpia la BD local y copia todos los registros de ambas sucursales inyectando la columna `sucursal` correspondiente.

### 8. Iniciar servidor

```bash
npm run dev    # Desarrollo con nodemon (reinicio automático)
npm start      # Producción
```

Abrir: **http://localhost:3000**

---

## 🔐 Roles y Permisos

| Acción | Usuario | Admin |
|--------|---------|-------|
| Ver dashboard | ✅ su sucursal | ✅ todas |
| Consultar inventario | ✅ | ✅ |
| Crear / editar medicamentos | ✅ | ✅ |
| Editar stock en inventario | ❌ | ✅ |
| Agregar items al inventario | ❌ | ✅ |
| Eliminar medicamentos | ❌ | ✅ |
| Registrar ventas | ✅ | ✅ |
| Consultar ventas | ✅ | ✅ |
| Crear / editar clientes | ✅ | ✅ |
| Ver reportes | ✅ | ✅ |
| Gestionar servicios | ❌ | ✅ |
| Gestionar usuarios | ❌ | ✅ |
| Panel sistema / sync | ❌ | ✅ |
| Cambiar de sucursal | ❌ | ✅ |

---

## 🔄 Sincronización Neon ↔ Local

### Flujo normal (Neon disponible)

1. La app escribe en **Neon primero** — Neon genera el UUID con `uuid_generate_v4()`
2. Neon devuelve el registro completo con `RETURNING *`
3. La app toma ese resultado y lo inserta en local con el **mismo UUID** + columna `sucursal`
4. El cliente recibe la respuesta inmediatamente (el espejo es asíncrono)

### Failover (Neon caído)

1. El health check detecta la caída (intervalo configurable, por defecto 60 s)
2. Las escrituras se redirigen a la BD local
3. Cada operación se encola en `sync_queue` con la query y parámetros originales
4. El indicador en el sidebar cambia a **Offline** (rojo)
5. Las lecturas usan un proxy que inyecta automáticamente `WHERE sucursal = $N`

### Recuperación (Neon vuelve)

1. El health check detecta que Neon respondió
2. Se dispara `processSyncQueue()` automáticamente
3. Las operaciones pendientes se ejecutan en Neon en orden cronológico
4. El indicador vuelve a **Online** (verde)

> También puedes disparar la sincronización manualmente desde **Sistema / Sync** en el panel de administración, sin necesidad de reiniciar el servidor.

---

## 📁 Estructura del Proyecto

```
farmacia-app/
├── server.js                    # Entry point — arranca Express e inicializa sync_queue
├── nodemon.json                 # Archivos vigilados en desarrollo
├── .env.example                 # Plantilla de variables de entorno
├── package.json
│
├── config/
│   ├── env.js                   # Carga y valida el .env (único punto de carga)
│   ├── database.js              # Pools, failover, multiWrite, proxy local
│   └── syncQueue.js             # Cola de sincronización Neon ↔ local
│
├── controllers/
│   ├── authController.js        # Login, crear usuarios, cambiar contraseña
│   ├── medicamentosController.js
│   ├── inventarioController.js  # Stock, alertas, vencimientos
│   ├── clientesController.js    # CRUD + top puntos de lealtad
│   ├── ventasController.js      # Registrar ventas, detalle, descuento stock
│   ├── serviciosController.js
│   └── dashboardController.js   # Resumen, reportes, estado del sistema
│
├── middleware/
│   └── auth.js                  # verifyToken · requireAdmin · requireSucursal
│
├── routes/
│   └── index.js                 # Todas las rutas con sus middlewares
│
├── db/
│   ├── schema_local.sql         # DDL completo para BD local (con columna sucursal)
│   ├── seed.js                  # Crea admin inicial en las 3 BDs
│   └── sync-initial.js          # Copia datos de Neon → local (primera vez)
│
└── public/                      # Frontend SPA
    ├── index.html
    ├── css/
    │   └── variables.css        # Variables globales CSS + estilos
    └── js/
        └── app.js               # Lógica de la SPA (módulos, CRUD, ventas)
```

---

## 🌐 Endpoints API

### Auth

| Método | Ruta | Acceso |
|--------|------|--------|
| POST | /api/auth/login | Público |
| GET | /api/auth/usuarios | Admin |
| POST | /api/auth/usuarios | Admin |
| PUT | /api/auth/password | Autenticado |

### Medicamentos — `:sucursal` = `cancun` \| `playa`

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/medicamentos/:sucursal | Todos |
| GET | /api/medicamentos/:sucursal/:id | Todos |
| POST | /api/medicamentos/:sucursal | Todos |
| PUT | /api/medicamentos/:sucursal/:id | Todos |
| DELETE | /api/medicamentos/:sucursal/:id | Admin |

### Inventario

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/inventario/:sucursal/alertas/stock | Todos |
| GET | /api/inventario/:sucursal/alertas/vencimiento | Todos |
| GET | /api/inventario/:sucursal | Todos |
| POST | /api/inventario/:sucursal | Admin |
| PUT | /api/inventario/:sucursal/:id | Admin |

### Ventas

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/ventas/:sucursal | Todos |
| GET | /api/ventas/:sucursal/:id | Todos |
| POST | /api/ventas/:sucursal | Todos |

### Clientes

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/clientes/:sucursal/top-puntos | Todos |
| GET | /api/clientes/:sucursal | Todos |
| GET | /api/clientes/:sucursal/:id | Todos |
| POST | /api/clientes/:sucursal | Todos |
| PUT | /api/clientes/:sucursal/:id | Todos |

### Servicios

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/servicios/:sucursal | Todos |
| POST | /api/servicios/:sucursal | Admin |
| PUT | /api/servicios/:sucursal/:id | Admin |
| DELETE | /api/servicios/:sucursal/:id | Admin |

### Dashboard

| Método | Ruta | Acceso |
|--------|------|--------|
| GET | /api/dashboard/sistema/estado | Admin |
| POST | /api/dashboard/sistema/sync/:sucursal | Admin |
| GET | /api/dashboard/:sucursal/resumen | Todos |
| GET | /api/dashboard/:sucursal/reportes/ventas | Todos |

---

## 🛡️ Seguridad

- Las contraseñas se almacenan con hash **bcrypt** (10 rounds)
- Autenticación con **JWT** — el rol y la sucursal viajan dentro del token
- El archivo `.env` nunca debe subirse al repositorio
- Asegurarse de que `.gitignore` contenga:

```
node_modules/
.env
```