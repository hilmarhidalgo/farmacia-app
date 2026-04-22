// public/js/app.js
// FarmaRed — Frontend SPA

// ── Estado global ──────────────────────────────────────────────────
const STATE = {
  token:       null,
  usuario:     null,
  sucursal:    null,
  currentPage: null,
  _ventaMeds:  '',
  _ventaSrvs:  '',
};

// ── Cache de datos por módulo ──────────────────────────────────────
const CACHE = {
  medicamentos: [],
  inventario:   [],
  clientes:     [],
  servicios:    [],
  ventas:       [],
};

// ── API Helper ─────────────────────────────────────────────────────
async function api(method, endpoint, body = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (STATE.token) opts.headers['Authorization'] = `Bearer ${STATE.token}`;
  if (body) opts.body = JSON.stringify(body);

  const res  = await fetch(`/api${endpoint}`, opts);
  const data = await res.json();

  if (res.status === 401 && STATE.token) {
    handleLogout();
    showToast('Tu sesión expiró. Inicia sesión de nuevo.', 'warning');
    throw new Error('Sesión expirada');
  }
  if (!res.ok) throw new Error(data.error || 'Error en la solicitud');
  return data;
}

// ── Utilidades de escape ───────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escAttr(str) { return String(str).replace(/"/g, '&quot;'); }

// ── Auth ───────────────────────────────────────────────────────────
async function handleLogin() {
  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const sucursal = document.getElementById('loginSucursal').value;
  const errEl    = document.getElementById('loginError');
  errEl.style.display = 'none';

  if (!email || !password) {
    errEl.textContent = 'Completa todos los campos.';
    errEl.style.display = 'flex';
    return;
  }
  try {
    document.getElementById('loginBtn').disabled = true;
    const data = await api('POST', '/auth/login', { email, password, sucursal });
    STATE.token    = data.token;
    STATE.usuario  = data.usuario;
    STATE.sucursal = data.usuario.sucursal === 'todas' ? (sucursal || 'cancun') : data.usuario.sucursal;
    document.getElementById('loginPage').style.display = 'none';
    document.getElementById('appShell').style.display  = 'block';
    initApp();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'flex';
  } finally {
    document.getElementById('loginBtn').disabled = false;
  }
}

function handleLogout() {
  STATE.token = null; STATE.usuario = null; STATE.sucursal = null;
  document.getElementById('appShell').style.display  = 'none';
  document.getElementById('loginPage').style.display = 'flex';
  document.getElementById('loginPassword').value = '';
}

// ── Inicializar App ────────────────────────────────────────────────
function initApp() {
  const { usuario, sucursal } = STATE;
  const badge = document.getElementById('sucursalBadge');
  badge.textContent = sucursal === 'cancun' ? '🔵 Cancún' : '🟠 Playa del Carmen';
  badge.className   = `sidebar-sucursal ${sucursal}`;
  document.getElementById('userInfo').textContent =
    `${usuario.email} · ${usuario.rol === 'admin' ? '👑 Admin' : 'Usuario'}`;
  document.getElementById('adminNav').style.display =
    usuario.rol === 'admin' ? 'block' : 'none';
  showPage('dashboard');
  pollNeonStatus();
}

// ── Navegación ─────────────────────────────────────────────────────
const PAGE_TITLES = {
  dashboard: 'Dashboard', ventas: 'Ventas', clientes: 'Clientes',
  medicamentos: 'Medicamentos', inventario: 'Inventario', servicios: 'Servicios',
  reportes: 'Reportes de Ventas', usuarios: 'Gestión de Usuarios', sistema: 'Sistema & Sincronización',
};

function showPage(page) {
  STATE.currentPage = page;
  document.getElementById('pageTitle').textContent = PAGE_TITLES[page] || page;
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('onclick')?.includes(`'${page}'`));
  });
  const pages = { dashboard, ventas, clientes, medicamentos, inventario, servicios, reportes, usuarios, sistema };
  if (pages[page]) pages[page]();
}

// ── DASHBOARD ──────────────────────────────────────────────────────
async function dashboard() {
  const content = document.getElementById('pageContent');
  content.innerHTML = `<div class="text-muted" style="padding:2rem">Cargando resumen...</div>`;
  try {
    const data = await api('GET', `/dashboard/${STATE.sucursal}/resumen`);
    content.innerHTML = `
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="stat-card success">
            <div class="stat-icon"><i class="bi bi-cash-coin"></i></div>
            <div class="stat-label">Ventas Hoy</div>
            <div class="stat-value text-mono">$${parseFloat(data.ventas_hoy.monto).toLocaleString('es-MX',{minimumFractionDigits:2})}</div>
            <small class="text-muted">${data.ventas_hoy.total} transacciones</small>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="stat-card info">
            <div class="stat-icon"><i class="bi bi-capsule"></i></div>
            <div class="stat-label">Medicamentos</div>
            <div class="stat-value">${data.medicamentos}</div>
            <small class="text-muted">En catálogo</small>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="stat-card warning">
            <div class="stat-icon"><i class="bi bi-exclamation-triangle"></i></div>
            <div class="stat-label">Stock Bajo</div>
            <div class="stat-value">${data.alertas.stock_bajo}</div>
            <small class="text-muted">≤ 10 unidades</small>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="stat-card danger">
            <div class="stat-icon"><i class="bi bi-calendar-x"></i></div>
            <div class="stat-label">Por Vencer</div>
            <div class="stat-value">${data.alertas.por_vencer}</div>
            <small class="text-muted">Próximos 30 días</small>
          </div>
        </div>
      </div>
      <div class="row g-3">
        <div class="col-md-6">
          <div class="card-fm">
            <div class="d-flex align-center justify-between mb-md">
              <h6 class="fw-600">Alertas de Stock</h6>
              <button class="btn-fm btn-ghost btn-sm" onclick="showPage('inventario')">Ver inventario</button>
            </div>
            <div id="alertasStockList">Cargando...</div>
          </div>
        </div>
        <div class="col-md-6">
          <div class="card-fm">
            <div class="d-flex align-center justify-between mb-md">
              <h6 class="fw-600">Próximos a Vencer</h6>
              <button class="btn-fm btn-ghost btn-sm" onclick="showPage('inventario')">Ver inventario</button>
            </div>
            <div id="vencimientoList">Cargando...</div>
          </div>
        </div>
      </div>`;
    loadAlertasStock();
    loadVencimientos();
  } catch (err) {
    content.innerHTML = `<div class="alert-fm alert-danger"><i class="bi bi-exclamation-circle"></i> ${err.message}</div>`;
  }
}

async function loadAlertasStock() {
  try {
    const rows = await api('GET', `/inventario/${STATE.sucursal}/alertas/stock?minimo=10`);
    const el = document.getElementById('alertasStockList');
    if (!el) return;
    if (!rows.length) { el.innerHTML = `<p class="text-muted" style="font-size:var(--font-size-sm)">Sin alertas de stock ✅</p>`; return; }
    el.innerHTML = `<table class="table-fm"><thead><tr><th>Medicamento</th><th>Stock</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${escHtml(r.nombre_comercial)}</td><td><span class="badge-fm badge-danger">${r.stock_actual}</span></td></tr>`).join('')}
    </tbody></table>`;
  } catch {}
}

async function loadVencimientos() {
  try {
    const rows = await api('GET', `/inventario/${STATE.sucursal}/alertas/vencimiento?dias=30`);
    const el = document.getElementById('vencimientoList');
    if (!el) return;
    if (!rows.length) { el.innerHTML = `<p class="text-muted" style="font-size:var(--font-size-sm)">Sin vencimientos próximos ✅</p>`; return; }
    el.innerHTML = `<table class="table-fm"><thead><tr><th>Medicamento</th><th>Vence en</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${escHtml(r.nombre_comercial)}</td><td><span class="badge-fm badge-warning">${r.dias_restantes} días</span></td></tr>`).join('')}
    </tbody></table>`;
  } catch {}
}

// ── MEDICAMENTOS ───────────────────────────────────────────────────
async function medicamentos() {
  const content = document.getElementById('pageContent');
  content.innerHTML = `<div class="text-muted">Cargando...</div>`;
  try {
    CACHE.medicamentos = await api('GET', `/medicamentos/${STATE.sucursal}`);
    const canDelete = STATE.usuario.rol === 'admin';
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Catálogo de Medicamentos</h6>
          <button class="btn-fm btn-primary btn-sm" onclick="openMedForm(null)"><i class="bi bi-plus-lg"></i> Nuevo</button>
        </div>
        <div style="overflow-x:auto">
          <table class="table-fm">
            <thead><tr><th>Nombre Comercial</th><th>Código de Barras</th><th>Precio Venta</th><th>Acciones</th></tr></thead>
            <tbody>
              ${CACHE.medicamentos.length === 0
                ? '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:2rem">Sin medicamentos registrados</td></tr>'
                : CACHE.medicamentos.map((m, i) => `<tr>
                    <td class="fw-600">${escHtml(m.nombre_comercial)}</td>
                    <td class="text-mono" style="font-size:var(--font-size-xs)">${escHtml(m.codigo_barras || '—')}</td>
                    <td class="text-mono">$${parseFloat(m.precio_venta).toFixed(2)}</td>
                    <td>
                      <button class="btn-fm btn-ghost btn-sm" onclick="openMedForm(${i})"><i class="bi bi-pencil"></i></button>
                      ${canDelete ? `<button class="btn-fm btn-danger btn-sm ms-1" onclick="deleteMed(${i})"><i class="bi bi-trash"></i></button>` : ''}
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) {
    content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`;
  }
}

function openMedForm(index) {
  const m = index !== null ? CACHE.medicamentos[index] : null;
  const isEdit = !!m;
  openModal(isEdit ? 'Editar Medicamento' : 'Nuevo Medicamento', `
    <div class="form-group">
      <label class="form-label">Nombre Comercial *</label>
      <input type="text" id="mNombre" class="form-control" value="${isEdit ? escAttr(m.nombre_comercial) : ''}" placeholder="Ej: Paracetamol 500mg" />
    </div>
    <div class="form-group">
      <label class="form-label">Código de Barras</label>
      <input type="text" id="mCodigo" class="form-control" value="${isEdit ? escAttr(m.codigo_barras || '') : ''}" placeholder="Opcional" />
    </div>
    <div class="form-group">
      <label class="form-label">Precio de Venta *</label>
      <input type="number" id="mPrecio" class="form-control" value="${isEdit ? m.precio_venta : ''}" step="0.01" min="0" placeholder="0.00" />
    </div>`,
    [
      { label: 'Cancelar', class: 'btn-ghost', action: 'closeModal()' },
      { label: isEdit ? 'Guardar cambios' : 'Crear', class: 'btn-primary', action: `saveMed(${index})` },
    ]
  );
}

async function saveMed(index) {
  const m = index !== null ? CACHE.medicamentos[index] : null;
  const body = {
    nombre_comercial: document.getElementById('mNombre').value.trim(),
    codigo_barras:    document.getElementById('mCodigo').value.trim() || null,
    precio_venta:     parseFloat(document.getElementById('mPrecio').value),
  };
  if (!body.nombre_comercial || isNaN(body.precio_venta)) { showToast('Nombre y precio son requeridos.', 'warning'); return; }
  try {
    if (m) await api('PUT',  `/medicamentos/${STATE.sucursal}/${m.medicamento_id}`, body);
    else   await api('POST', `/medicamentos/${STATE.sucursal}`, body);
    closeModal();
    showToast(m ? 'Medicamento actualizado.' : 'Medicamento creado.', 'success');
    medicamentos();
  } catch (err) { showToast(err.message, 'danger'); }
}

async function deleteMed(index) {
  const m = CACHE.medicamentos[index];
  if (!m) return;
  if (!confirm(`¿Eliminar "${m.nombre_comercial}"? Esta acción no se puede deshacer.`)) return;
  try {
    await api('DELETE', `/medicamentos/${STATE.sucursal}/${m.medicamento_id}`);
    showToast('Medicamento eliminado.', 'success');
    medicamentos();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── INVENTARIO ─────────────────────────────────────────────────────
async function inventario() {
  STATE.currentPage = 'inventario';
  document.getElementById('pageTitle').textContent = PAGE_TITLES.inventario;
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('onclick')?.includes("'inventario'"));
  });
  const content = document.getElementById('pageContent');
  content.innerHTML = `<div class="text-muted">Cargando...</div>`;
  try {
    CACHE.inventario = await api('GET', `/inventario/${STATE.sucursal}`);
    const isAdmin = STATE.usuario.rol === 'admin';
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Inventario</h6>
          ${isAdmin ? `<button class="btn-fm btn-primary btn-sm" onclick="openInvForm()"><i class="bi bi-plus-lg"></i> Agregar al inventario</button>` : ''}
        </div>
        <div style="overflow-x:auto">
          <table class="table-fm">
            <thead><tr>
              <th>Medicamento</th><th>Stock</th><th>Vencimiento</th><th>Estado</th>
              ${isAdmin ? '<th>Acciones</th>' : ''}
            </tr></thead>
            <tbody>
              ${CACHE.inventario.length === 0
                ? '<tr><td colspan="5" class="text-muted" style="text-align:center;padding:2rem">Sin registros en inventario</td></tr>'
                : CACHE.inventario.map((r, i) => {
                    const hoy = new Date();
                    const venc = r.fecha_vencimiento ? new Date(r.fecha_vencimiento) : null;
                    const diasVenc = venc ? Math.ceil((venc - hoy) / 86400000) : null;
                    const stockBadge = r.stock_actual <= 5 ? 'badge-danger' : r.stock_actual <= 10 ? 'badge-warning' : 'badge-success';
                    const vencBadge  = !venc ? '' : diasVenc < 0 ? 'badge-danger' : diasVenc <= 30 ? 'badge-warning' : 'badge-success';
                    const estadoTxt  = r.stock_actual <= 5 ? 'Crítico' : r.stock_actual <= 10 ? 'Bajo' : 'Normal';
                    const estadoCls  = r.stock_actual <= 5 ? 'badge-danger' : r.stock_actual <= 10 ? 'badge-warning' : 'badge-success';
                    return `<tr>
                      <td class="fw-600">${escHtml(r.nombre_comercial)}</td>
                      <td><span class="badge-fm ${stockBadge}">${r.stock_actual}</span></td>
                      <td>${venc ? `<span class="badge-fm ${vencBadge}">${venc.toLocaleDateString('es-MX')}</span>` : '—'}</td>
                      <td><span class="badge-fm ${estadoCls}">${estadoTxt}</span></td>
                      ${isAdmin ? `<td><button class="btn-fm btn-ghost btn-sm" onclick="openStockEdit(${i})"><i class="bi bi-pencil"></i> Editar</button></td>` : ''}
                    </tr>`;
                  }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) {
    content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`;
  }
}

function openStockEdit(index) {
  const r = CACHE.inventario[index];
  if (!r) return;
  const fechaVal = r.fecha_vencimiento ? new Date(r.fecha_vencimiento).toISOString().split('T')[0] : '';
  openModal('Actualizar Stock', `
    <div class="form-group">
      <label class="form-label">Medicamento</label>
      <p class="fw-600 mb-md">${escHtml(r.nombre_comercial)}</p>
    </div>
    <div class="form-group">
      <label class="form-label">Stock Actual *</label>
      <input type="number" id="sStock" class="form-control" value="${r.stock_actual}" min="0" />
    </div>
    <div class="form-group">
      <label class="form-label">Fecha de Vencimiento</label>
      <input type="date" id="sVenc" class="form-control" value="${fechaVal}" />
    </div>`,
    [
      { label: 'Cancelar', class: 'btn-ghost',   action: 'closeModal()' },
      { label: 'Guardar',  class: 'btn-primary', action: `saveStock(${index})` },
    ]
  );
}

async function saveStock(index) {
  const r = CACHE.inventario[index];
  if (!r) return;
  try {
    await api('PUT', `/inventario/${STATE.sucursal}/${r.inventario_id}`, {
      stock_actual:      parseInt(document.getElementById('sStock').value),
      fecha_vencimiento: document.getElementById('sVenc').value || null,
    });
    closeModal();
    showToast('Stock actualizado.', 'success');
    inventario();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── Agregar al inventario — desplegable con medicamentos reales ────
async function openInvForm() {
  let opciones = '<option value="">Selecciona un medicamento...</option>';
  try {
    const meds = await api('GET', `/medicamentos/${STATE.sucursal}`);
    if (meds.length === 0) {
      opciones = '<option value="">No hay medicamentos en catálogo</option>';
    } else {
      opciones += meds.map(m =>
        `<option value="${m.medicamento_id}">${escHtml(m.nombre_comercial)}${m.codigo_barras ? ' — ' + escHtml(m.codigo_barras) : ''}</option>`
      ).join('');
    }
  } catch { opciones = '<option value="">Error al cargar medicamentos</option>'; }

  openModal('Agregar al Inventario', `
    <div class="form-group">
      <label class="form-label">Medicamento *</label>
      <select id="iMedId" class="form-control">${opciones}</select>
    </div>
    <div class="form-group">
      <label class="form-label">Stock Inicial *</label>
      <input type="number" id="iStock" class="form-control" min="0" value="0" />
    </div>
    <div class="form-group">
      <label class="form-label">Fecha de Vencimiento</label>
      <input type="date" id="iVenc" class="form-control" />
    </div>`,
    [
      { label: 'Cancelar', class: 'btn-ghost',   action: 'closeModal()' },
      { label: 'Agregar',  class: 'btn-primary', action: 'saveInv()' },
    ]
  );
}

async function saveInv() {
  const medId = document.getElementById('iMedId').value;
  const stock = parseInt(document.getElementById('iStock').value);
  if (!medId || isNaN(stock)) { showToast('Selecciona un medicamento e ingresa el stock.', 'warning'); return; }
  try {
    await api('POST', `/inventario/${STATE.sucursal}`, {
      medicamento_id:    medId,
      stock_actual:      stock,
      fecha_vencimiento: document.getElementById('iVenc').value || null,
    });
    closeModal();
    showToast('Agregado al inventario.', 'success');
    inventario();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── CLIENTES ───────────────────────────────────────────────────────
async function clientes() {
  const content = document.getElementById('pageContent');
  content.innerHTML = '<div class="text-muted">Cargando...</div>';
  try {
    CACHE.clientes = await api('GET', `/clientes/${STATE.sucursal}`);
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Clientes Registrados</h6>
          <button class="btn-fm btn-primary btn-sm" onclick="openClienteForm(null)"><i class="bi bi-person-plus"></i> Nuevo cliente</button>
        </div>
        <div style="overflow-x:auto">
          <table class="table-fm">
            <thead><tr><th>Nombre</th><th>Identificación</th><th>Puntos</th><th>Acciones</th></tr></thead>
            <tbody>
              ${CACHE.clientes.length === 0
                ? '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:2rem">Sin clientes registrados</td></tr>'
                : CACHE.clientes.map((c, i) => `<tr>
                    <td class="fw-600">${escHtml(c.nombre || '—')}</td>
                    <td class="text-mono">${escHtml(c.identificacion || '—')}</td>
                    <td><span class="badge-fm badge-success">⭐ ${c.puntos_lealtad}</span></td>
                    <td><button class="btn-fm btn-ghost btn-sm" onclick="openClienteForm(${i})"><i class="bi bi-pencil"></i></button></td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) { content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

function openClienteForm(index) {
  const c = index !== null ? CACHE.clientes[index] : null;
  const isEdit = !!c;
  openModal(isEdit ? 'Editar Cliente' : 'Nuevo Cliente', `
    <div class="form-group">
      <label class="form-label">Nombre</label>
      <input type="text" id="cNombre" class="form-control" value="${isEdit ? escAttr(c.nombre || '') : ''}" placeholder="Nombre completo" />
    </div>
    <div class="form-group">
      <label class="form-label">Identificación</label>
      <input type="text" id="cIdent" class="form-control" value="${isEdit ? escAttr(c.identificacion || '') : ''}" placeholder="RFC / CURP / Pasaporte" />
    </div>`,
    [
      { label: 'Cancelar', class: 'btn-ghost', action: 'closeModal()' },
      { label: isEdit ? 'Guardar' : 'Crear cliente', class: 'btn-primary', action: `saveCliente(${index})` },
    ]
  );
}

async function saveCliente(index) {
  const c = index !== null ? CACHE.clientes[index] : null;
  const body = {
    nombre:         document.getElementById('cNombre').value.trim() || null,
    identificacion: document.getElementById('cIdent').value.trim()  || null,
  };
  try {
    if (c) await api('PUT',  `/clientes/${STATE.sucursal}/${c.cliente_id}`, body);
    else   await api('POST', `/clientes/${STATE.sucursal}`, body);
    closeModal();
    showToast(c ? 'Cliente actualizado.' : 'Cliente creado.', 'success');
    clientes();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── SERVICIOS (Admin) ──────────────────────────────────────────────
async function servicios() {
  if (STATE.usuario.rol !== 'admin') return showPage('dashboard');
  const content = document.getElementById('pageContent');
  content.innerHTML = '<div class="text-muted">Cargando servicios...</div>';
  try {
    CACHE.servicios = await api('GET', `/servicios/${STATE.sucursal}`);
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Catálogo de Servicios</h6>
          <button class="btn-fm btn-primary btn-sm" onclick="openServicioForm(null)"><i class="bi bi-plus-lg"></i> Nuevo servicio</button>
        </div>
        <div style="overflow-x:auto">
          <table class="table-fm">
            <thead><tr><th>Nombre del Servicio</th><th>Costo</th><th>Acciones</th></tr></thead>
            <tbody>
              ${CACHE.servicios.length === 0
                ? '<tr><td colspan="3" class="text-muted" style="text-align:center;padding:2rem">Sin servicios registrados</td></tr>'
                : CACHE.servicios.map((s, i) => `<tr>
                    <td class="fw-600">${escHtml(s.nombre_servicio)}</td>
                    <td class="text-mono">$${parseFloat(s.costo).toFixed(2)}</td>
                    <td>
                      <button class="btn-fm btn-ghost btn-sm" onclick="openServicioForm(${i})"><i class="bi bi-pencil"></i></button>
                      <button class="btn-fm btn-danger btn-sm ms-1" onclick="deleteServicio(${i})"><i class="bi bi-trash"></i></button>
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) { content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

function openServicioForm(index) {
  const s = index !== null ? CACHE.servicios[index] : null;
  const isEdit = !!s;
  openModal(isEdit ? 'Editar Servicio' : 'Nuevo Servicio', `
    <div class="form-group">
      <label class="form-label">Nombre del Servicio *</label>
      <input type="text" id="sNombre" class="form-control" value="${isEdit ? escAttr(s.nombre_servicio) : ''}" placeholder="Ej: Medición de presión arterial" />
    </div>
    <div class="form-group">
      <label class="form-label">Costo *</label>
      <input type="number" id="sCosto" class="form-control" value="${isEdit ? s.costo : ''}" step="0.01" min="0" placeholder="0.00" />
    </div>`,
    [
      { label: 'Cancelar', class: 'btn-ghost', action: 'closeModal()' },
      { label: isEdit ? 'Guardar' : 'Crear servicio', class: 'btn-primary', action: `saveServicio(${index})` },
    ]
  );
}

async function saveServicio(index) {
  const s = index !== null ? CACHE.servicios[index] : null;
  const body = {
    nombre_servicio: document.getElementById('sNombre').value.trim(),
    costo:           parseFloat(document.getElementById('sCosto').value),
  };
  if (!body.nombre_servicio || isNaN(body.costo)) { showToast('Completa todos los campos requeridos.', 'warning'); return; }
  try {
    if (s) await api('PUT',  `/servicios/${STATE.sucursal}/${s.servicio_id}`, body);
    else   await api('POST', `/servicios/${STATE.sucursal}`, body);
    closeModal();
    showToast(s ? 'Servicio actualizado.' : 'Servicio creado.', 'success');
    servicios();
  } catch (err) { showToast(err.message, 'danger'); }
}

async function deleteServicio(index) {
  const s = CACHE.servicios[index];
  if (!s) return;
  if (!confirm(`¿Eliminar "${s.nombre_servicio}"? Esta acción no se puede deshacer.`)) return;
  try {
    await api('DELETE', `/servicios/${STATE.sucursal}/${s.servicio_id}`);
    showToast('Servicio eliminado.', 'success');
    servicios();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── VENTAS ─────────────────────────────────────────────────────────
async function ventas() {
  const content = document.getElementById('pageContent');
  content.innerHTML = '<div class="text-muted">Cargando ventas...</div>';
  try {
    CACHE.ventas = await api('GET', `/ventas/${STATE.sucursal}?limite=30`);
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Ventas Recientes</h6>
          <button class="btn-fm btn-primary btn-sm" onclick="openVentaForm()"><i class="bi bi-plus-lg"></i> Nueva venta</button>
        </div>
        <div style="overflow-x:auto">
          <table class="table-fm">
            <thead><tr><th>Fecha</th><th>Cliente</th><th>Usuario</th><th>Total</th><th>Acción</th></tr></thead>
            <tbody>
              ${CACHE.ventas.length === 0
                ? '<tr><td colspan="5" class="text-muted" style="text-align:center;padding:2rem">Sin ventas registradas</td></tr>'
                : CACHE.ventas.map((v, i) => `<tr>
                    <td>${new Date(v.fecha_venta).toLocaleString('es-MX')}</td>
                    <td>${escHtml(v.cliente_nombre || '—')}</td>
                    <td style="font-size:var(--font-size-xs)">${escHtml(v.usuario_email)}</td>
                    <td class="text-mono fw-600">$${parseFloat(v.total).toFixed(2)}</td>
                    <td><button class="btn-fm btn-ghost btn-sm" onclick="verDetalleVenta(${i})"><i class="bi bi-eye"></i></button></td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) { content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

async function verDetalleVenta(index) {
  const v = CACHE.ventas[index];
  if (!v) return;
  try {
    const data = await api('GET', `/ventas/${STATE.sucursal}/${v.venta_id}`);
    openModal('Detalle de Venta', `
      <div class="mb-md"><small class="text-muted">Fecha:</small><span class="fw-600 ms-2">${new Date(data.fecha_venta).toLocaleString('es-MX')}</span></div>
      <div class="mb-md"><small class="text-muted">Cliente:</small><span class="ms-2">${escHtml(data.cliente_nombre || 'Sin cliente')}</span></div>
      <table class="table-fm">
        <thead><tr><th>Tipo</th><th>Item</th><th>Cantidad</th><th>Subtotal</th></tr></thead>
        <tbody>
          ${data.items.map(i => `<tr>
            <td><span class="badge-fm ${i.tipo_item === 'medicamento' ? 'badge-info' : 'badge-success'}">${i.tipo_item}</span></td>
            <td class="text-mono" style="font-size:var(--font-size-xs)">${i.item_id}</td>
            <td>${i.cantidad}</td>
            <td class="text-mono">$${parseFloat(i.subtotal).toFixed(2)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div class="d-flex justify-between mt-md fw-600"><span>Total</span><span class="text-mono">$${parseFloat(data.total).toFixed(2)}</span></div>`,
      [{ label: 'Cerrar', class: 'btn-ghost', action: 'closeModal()' }]
    );
  } catch (err) { showToast(err.message, 'danger'); }
}

// Nueva venta — desplegables con datos reales
async function openVentaForm() {
  openModal('Nueva Venta', `<div class="text-muted" style="padding:1rem">Cargando datos...</div>`, []);

  let medOpts = '<option value="">Selecciona un medicamento...</option>';
  let srvOpts = '<option value="">Selecciona un servicio...</option>';
  let cliOpts = '<option value="">Sin cliente</option>';

  try {
    const [meds, srvs, cls] = await Promise.all([
      api('GET', `/medicamentos/${STATE.sucursal}`),
      api('GET', `/servicios/${STATE.sucursal}`),
      api('GET', `/clientes/${STATE.sucursal}`),
    ]);
    medOpts += meds.map(m => `<option value="${m.medicamento_id}">${escHtml(m.nombre_comercial)} — $${parseFloat(m.precio_venta).toFixed(2)}</option>`).join('');
    srvOpts += srvs.map(s => `<option value="${s.servicio_id}">${escHtml(s.nombre_servicio)} — $${parseFloat(s.costo).toFixed(2)}</option>`).join('');
    cliOpts += cls.map(c  => `<option value="${c.cliente_id}">${escHtml(c.nombre || c.identificacion || '—')}</option>`).join('');
  } catch (err) {
    showToast('Error al cargar datos para la venta.', 'danger');
    closeModal();
    return;
  }

  STATE._ventaMeds = medOpts;
  STATE._ventaSrvs = srvOpts;

  document.getElementById('modalBody').innerHTML = `
    <div class="form-group">
      <label class="form-label">Cliente (opcional)</label>
      <select id="vClienteId" class="form-control">${cliOpts}</select>
    </div>
    <hr style="border-color:var(--color-border);margin:var(--spacing-md) 0">
    <h6 class="fw-600 mb-md">Items</h6>
    <div id="ventaItems">${buildItemRow()}</div>
    <button class="btn-fm btn-outline btn-sm mt-2" onclick="addItem()">
      <i class="bi bi-plus-lg"></i> Agregar item
    </button>`;

  document.getElementById('modalFooter').innerHTML = `
    <button class="btn-fm btn-ghost" onclick="closeModal()">Cancelar</button>
    <button class="btn-fm btn-primary" onclick="saveVenta()">Registrar venta</button>`;
}

function buildItemRow() {
  return `
    <div class="row g-2 mb-2 venta-item">
      <div class="col-5">
        <select class="form-control" name="item_id">${STATE._ventaMeds}</select>
      </div>
      <div class="col-3">
        <select class="form-control" name="tipo_item" onchange="onTipoItemChange(this)">
          <option value="medicamento">Medicamento</option>
          <option value="servicio">Servicio</option>
        </select>
      </div>
      <div class="col-3">
        <input type="number" class="form-control" name="cantidad" placeholder="Cant." min="1" value="1" />
      </div>
      <div class="col-1 d-flex align-center">
        <button class="btn-fm btn-danger btn-sm" onclick="removeItem(this)"><i class="bi bi-x"></i></button>
      </div>
    </div>`;
}

function onTipoItemChange(selectTipo) {
  const row     = selectTipo.closest('.venta-item');
  const itemSel = row.querySelector('[name=item_id]');
  itemSel.innerHTML = selectTipo.value === 'medicamento' ? STATE._ventaMeds : STATE._ventaSrvs;
}

function addItem() {
  const container = document.getElementById('ventaItems');
  const div       = document.createElement('div');
  div.innerHTML   = buildItemRow();
  container.appendChild(div.firstElementChild);
}

function removeItem(btn) {
  if (document.querySelectorAll('.venta-item').length > 1)
    btn.closest('.venta-item').remove();
}

async function saveVenta() {
  const clienteId = document.getElementById('vClienteId').value;
  const itemEls   = document.querySelectorAll('.venta-item');
  const items     = [];

  for (const el of itemEls) {
    const item_id   = el.querySelector('[name=item_id]').value;
    const tipo_item = el.querySelector('[name=tipo_item]').value;
    const cantidad  = parseInt(el.querySelector('[name=cantidad]').value);
    if (!item_id || !cantidad) { showToast('Selecciona un item y cantidad en cada fila.', 'warning'); return; }
    items.push({ item_id, tipo_item, cantidad });
  }

  try {
    const result = await api('POST', `/ventas/${STATE.sucursal}`, {
      cliente_id: clienteId || null,
      items,
    });
    closeModal();
    showToast(`Venta registrada — Total: $${parseFloat(result.total).toFixed(2)}`, 'success');
    ventas();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── REPORTES ───────────────────────────────────────────────────────
async function reportes() {
  const content   = document.getElementById('pageContent');
  const hoy       = new Date();
  const primerDia = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString().split('T')[0];
  const hoyStr    = hoy.toISOString().split('T')[0];
  content.innerHTML = `
    <div class="card-fm mb-3">
      <div class="d-flex align-center gap-sm flex-wrap">
        <div class="form-group mb-0">
          <label class="form-label">Desde</label>
          <input type="date" id="rDesde" class="form-control" value="${primerDia}" />
        </div>
        <div class="form-group mb-0">
          <label class="form-label">Hasta</label>
          <input type="date" id="rHasta" class="form-control" value="${hoyStr}" />
        </div>
        <div style="align-self:flex-end">
          <button class="btn-fm btn-primary" onclick="loadReporte()"><i class="bi bi-search"></i> Consultar</button>
        </div>
      </div>
    </div>
    <div id="reporteResult"></div>`;
  loadReporte();
}

async function loadReporte() {
  const desde = document.getElementById('rDesde').value;
  const hasta = document.getElementById('rHasta').value;
  const el    = document.getElementById('reporteResult');
  el.innerHTML = '<div class="text-muted">Cargando reporte...</div>';
  try {
    const data = await api('GET', `/dashboard/${STATE.sucursal}/reportes/ventas?desde=${desde}&hasta=${hasta}`);
    el.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-sm-6">
          <div class="stat-card success">
            <div class="stat-icon"><i class="bi bi-receipt"></i></div>
            <div class="stat-label">Total Ventas</div>
            <div class="stat-value">${data.resumen.total_ventas}</div>
          </div>
        </div>
        <div class="col-sm-6">
          <div class="stat-card info">
            <div class="stat-icon"><i class="bi bi-cash-stack"></i></div>
            <div class="stat-label">Monto Total</div>
            <div class="stat-value text-mono">$${parseFloat(data.resumen.monto_total).toLocaleString('es-MX',{minimumFractionDigits:2})}</div>
          </div>
        </div>
      </div>
      <div class="card-fm">
        <h6 class="fw-600 mb-md">Detalle por día</h6>
        <table class="table-fm">
          <thead><tr><th>Fecha</th><th>Nº Ventas</th><th>Total del día</th></tr></thead>
          <tbody>
            ${data.detalle.length === 0
              ? '<tr><td colspan="3" class="text-muted" style="text-align:center;padding:1.5rem">Sin ventas en el período</td></tr>'
              : data.detalle.map(d => `<tr>
                  <td>${new Date(d.fecha).toLocaleDateString('es-MX')}</td>
                  <td>${d.num_ventas}</td>
                  <td class="text-mono">$${parseFloat(d.total_dia).toFixed(2)}</td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { el.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

// ── USUARIOS (Admin) ───────────────────────────────────────────────
async function usuarios() {
  if (STATE.usuario.rol !== 'admin') return showPage('dashboard');
  const content = document.getElementById('pageContent');
  content.innerHTML = '<div class="text-muted">Cargando...</div>';
  try {
    const rows = await api('GET', '/auth/usuarios');
    content.innerHTML = `
      <div class="card-fm">
        <div class="d-flex align-center justify-between mb-md">
          <h6 class="fw-600">Usuarios del sistema</h6>
          <button class="btn-fm btn-primary btn-sm" onclick="openUserForm()"><i class="bi bi-person-plus"></i> Nuevo usuario</button>
        </div>
        <table class="table-fm">
          <thead><tr><th>Email</th><th>Rol</th><th>Sucursal</th></tr></thead>
          <tbody>
            ${rows.map(u => `<tr>
              <td>${escHtml(u.email)}</td>
              <td><span class="badge-fm ${u.rol === 'admin' ? 'badge-admin' : 'badge-info'}">${u.rol}</span></td>
              <td>${u.sucursal || '—'}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

function openUserForm() {
  openModal('Nuevo Usuario', `
    <div class="form-group">
      <label class="form-label">Email *</label>
      <input type="email" id="uEmail" class="form-control" placeholder="usuario@farmacia.com" />
    </div>
    <div class="form-group">
      <label class="form-label">Contraseña *</label>
      <input type="password" id="uPass" class="form-control" placeholder="Mínimo 6 caracteres" />
    </div>
    <div class="form-group">
      <label class="form-label">Rol *</label>
      <select id="uRol" class="form-control">
        <option value="usuario">Usuario</option>
        <option value="admin">Admin</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Sucursal *</label>
      <select id="uSucursal" class="form-control">
        <option value="cancun">Cancún</option>
        <option value="playa">Playa del Carmen</option>
        <option value="todas">Todas (solo admin)</option>
      </select>
    </div>`,
    [
      { label: 'Cancelar',      class: 'btn-ghost',   action: 'closeModal()' },
      { label: 'Crear usuario', class: 'btn-primary', action: 'saveUser()' },
    ]
  );
}

async function saveUser() {
  const email    = document.getElementById('uEmail').value.trim();
  const password = document.getElementById('uPass').value;
  const rol      = document.getElementById('uRol').value;
  const sucursal = document.getElementById('uSucursal').value;
  if (!email || !password) { showToast('Email y contraseña son requeridos.', 'warning'); return; }
  try {
    await api('POST', '/auth/usuarios', { email, password, rol, sucursal });
    closeModal();
    showToast('Usuario creado.', 'success');
    usuarios();
  } catch (err) { showToast(err.message, 'danger'); }
}

// ── SISTEMA / SYNC (Admin) ─────────────────────────────────────────
async function sistema() {
  if (STATE.usuario.rol !== 'admin') return showPage('dashboard');
  const content = document.getElementById('pageContent');
  content.innerHTML = '<div class="text-muted">Cargando estado del sistema...</div>';
  try {
    const data = await api('GET', '/dashboard/sistema/estado');
    const { neon, sync_queue } = data;
    content.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-md-6">
          <div class="card-fm">
            <h6 class="fw-600 mb-md">Estado de conexiones Neon</h6>
            <div class="d-flex align-center justify-between py-2" style="border-bottom:1px solid var(--color-border)">
              <span>🔵 Cancún</span>
              <span class="neon-status">
                <span class="neon-dot ${neon.cancun ? 'online' : 'offline'}"></span>
                <span style="color:${neon.cancun ? 'var(--color-success)' : 'var(--color-danger)'}">
                  ${neon.cancun ? 'Online' : 'Offline — usando BD local'}
                </span>
              </span>
            </div>
            <div class="d-flex align-center justify-between py-2">
              <span>🟠 Playa del Carmen</span>
              <span class="neon-status">
                <span class="neon-dot ${neon.playa ? 'online' : 'offline'}"></span>
                <span style="color:${neon.playa ? 'var(--color-success)' : 'var(--color-danger)'}">
                  ${neon.playa ? 'Online' : 'Offline — usando BD local'}
                </span>
              </span>
            </div>
            <small class="text-muted mt-2 d-block">Actualizado: ${new Date(data.timestamp).toLocaleTimeString('es-MX')}</small>
          </div>
        </div>
        <div class="col-md-6">
          <div class="card-fm">
            <h6 class="fw-600 mb-md">Cola de Sincronización</h6>
            ${sync_queue.length === 0
              ? '<p class="text-muted">No hay operaciones en cola ✅</p>'
              : sync_queue.map(q => `
                  <div class="mb-2">
                    <div class="d-flex align-center justify-between">
                      <strong>${q.sucursal === 'cancun' ? '🔵 Cancún' : '🟠 Playa'}</strong>
                      <span class="badge-fm badge-warning">${q.pendientes} pendientes</span>
                    </div>
                    <small class="text-muted">${q.procesadas} procesadas · ${q.con_error} con error</small>
                  </div>`).join('')
            }
          </div>
        </div>
      </div>
      <div class="card-fm">
        <h6 class="fw-600 mb-md">Cambiar sucursal activa</h6>
        <div class="d-flex gap-sm">
          <button class="btn-fm ${STATE.sucursal === 'cancun' ? 'btn-primary' : 'btn-outline'}" onclick="switchSucursal('cancun')">🔵 Cancún</button>
          <button class="btn-fm ${STATE.sucursal === 'playa'  ? 'btn-primary' : 'btn-outline'}" onclick="switchSucursal('playa')">🟠 Playa del Carmen</button>
        </div>
        <small class="text-muted mt-2 d-block">Sucursal actual: <strong>${STATE.sucursal}</strong></small>
      </div>`;
  } catch (err) { content.innerHTML = `<div class="alert-fm alert-danger">${err.message}</div>`; }
}

function switchSucursal(suc) {
  STATE.sucursal = suc;
  const badge = document.getElementById('sucursalBadge');
  badge.textContent = suc === 'cancun' ? '🔵 Cancún' : '🟠 Playa del Carmen';
  badge.className   = `sidebar-sucursal ${suc}`;
  sistema();
}

// ── Poll estado Neon ───────────────────────────────────────────────
async function pollNeonStatus() {
  try {
    const data  = await api('GET', '/dashboard/sistema/estado');
    const online = data.neon[STATE.sucursal];
    const dot   = document.getElementById('neonDot');
    const label = document.getElementById('neonLabel');
    if (dot)   dot.className     = `neon-dot ${online ? 'online' : 'offline'}`;
    if (label) label.textContent = online ? 'Online' : 'Offline';
  } catch {}
  setTimeout(pollNeonStatus, 30000);
}

// ── Toast notifications ────────────────────────────────────────────
function showToast(message, type = 'info') {
  const icons = {
    success: 'bi-check-circle-fill', warning: 'bi-exclamation-triangle-fill',
    danger:  'bi-x-circle-fill',     info:    'bi-info-circle-fill',
  };
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast-fm ${type}`;
  toast.innerHTML = `<i class="bi ${icons[type] || icons.info}" style="flex-shrink:0"></i><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0'; toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'all 300ms ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ── Modal helper ───────────────────────────────────────────────────
function openModal(title, bodyHTML, buttons = []) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML    = bodyHTML;
  document.getElementById('modalFooter').innerHTML  = buttons.map(b =>
    `<button class="btn-fm ${b.class}" onclick="${b.action}">${b.label}</button>`
  ).join('');
  document.getElementById('globalModal').classList.add('open');
}

function closeModal() {
  document.getElementById('globalModal').classList.remove('open');
}

document.getElementById('globalModal').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});

// ── Sidebar toggle ─────────────────────────────────────────────────
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ── Enter en login ─────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.getElementById('loginPage').style.display !== 'none') {
    handleLogin();
  }
});