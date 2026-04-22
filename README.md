# 🏥 FarmaRed — Sistema de Gestión Farmacéutica

Sistema multi-sucursal con failover automático Neon → Local.

---

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────────────┐
│                   CLIENTE (Browser)                  │
│          Bootstrap + CSS Variables + Vanilla JS      │
└────────────────────┬────────────────────────────────┘
                     │ HTTP / REST API
┌────────────────────▼────────────────────────────────┐
│              EXPRESS SERVER (Node.js)                │
│         JWT Auth · Roles · Multi-sucursal            │
└──────┬─────────────────────────────────┬────────────┘
       │                                 │
┌──────▼──────┐  Escritura           ┌───▼──────────┐
│ Neon Cancún │  simultánea en       │ Neon Playa   │
│  (Primario) │  3 BDs               │  (Primario)  │
└──────┬──────┘                      └──────┬───────┘
       │   Failover si cae                  │
┌──────▼────────────────────────────────────▼───────┐
│          PostgreSQL LOCAL (Mirror / Failover)      │
│              + tabla sync_queue                    │
└───────────────────────────────────────────────────┘
```

---

## ⚙️ Instalación

### 1. Clonar y configurar

```bash
cd farmacia-app
npm install
cp .env.example .env
# Editar .env con tus credenciales
```

### 2. Preparar BD Local

```bash
# Crear la base de datos
psql -U postgres -c "CREATE DATABASE farmacia_mirror;"

# Crear tablas
psql -U postgres -d farmacia_mirror -f db/schema_local.sql
```

### 3. Agregar columna `sucursal` a las BDs de Neon

Ejecutar en **cada BD de Neon** (Cancún y Playa del Carmen):

```sql
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sucursal VARCHAR(20) 
  CHECK (sucursal IN ('cancun', 'playa', 'todas'));
```

### 4. Crear usuario admin inicial

```bash
node db/seed.js
```

Credenciales por defecto:
- **Email:** admin@farmacia.com  
- **Password:** Admin123!

### 5. Iniciar servidor

```bash
npm run dev    # Desarrollo con nodemon
npm start      # Producción
```

Abrir: http://localhost:3000

---

## 🔐 Roles y Permisos

| Acción | Usuario | Admin |
|--------|---------|-------|
| Ver dashboard | ✅ (su sucursal) | ✅ (todas) |
| Consultar inventario | ✅ | ✅ |
| Editar/crear medicamentos | ✅ | ✅ |
| Editar stock en inventario | ❌ | ✅ |
| Agregar items al inventario | ❌ | ✅ |
| Eliminar medicamentos | ❌ | ✅ |
| Registrar ventas | ✅ | ✅ |
| Consultar ventas | ✅ | ✅ |
| Crear/editar clientes | ✅ | ✅ |
| Ver reportes | ✅ | ✅ |
| Gestionar servicios | ❌ | ✅ |
| Gestionar usuarios | ❌ | ✅ |
| Panel sistema/sync | ❌ | ✅ |
| Cambiar de sucursal | ❌ | ✅ |

---

## 🔄 Sincronización Neon ↔ Local

### Flujo normal (Neon disponible)
Cada operación de escritura se ejecuta en:
1. BD Local (siempre primero)
2. Neon de la sucursal correspondiente

### Failover (Neon caído)
1. El sistema detecta la caída automáticamente
2. La operación se guarda en `sync_queue` (BD local)
3. El indicador en el sidebar cambia a **Offline**

### Recuperación (Neon vuelve)
1. El health check detecta que Neon volvió (cada ~1 min)
2. Se procesan las operaciones de `sync_queue` en orden cronológico
3. El indicador vuelve a **Online**

---

## 📁 Estructura del Proyecto

```
farmacia-app/
├── server.js                    # Entry point
├── nodemon.json                 # Config nodemon
├── .env.example                 # Variables de entorno
├── package.json
│
├── config/
│   ├── database.js              # Pools, failover, multiWrite
│   └── syncQueue.js             # Cola de sincronización
│
├── controllers/
│   ├── authController.js        # Login, usuarios
│   ├── medicamentosController.js
│   ├── inventarioController.js
│   └── dashboardController.js  # Dashboard + reportes
│
├── middleware/
│   └── auth.js                  # JWT + roles + sucursal
│
├── routes/
│   └── index.js                 # Todas las rutas
│
├── db/
│   ├── schema_local.sql         # DDL para BD local
│   └── seed.js                  # Admin inicial
│
└── public/                      # Frontend
    ├── index.html
    ├── css/
    │   └── variables.css        # Variables globales + estilos
    └── js/
        └── app.js               # SPA frontend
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

### Medicamentos — `/:sucursal` = `cancun` \| `playa`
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
| GET | /api/dashboard/:sucursal/resumen | Todos |
| GET | /api/dashboard/:sucursal/reportes/ventas | Todos |
