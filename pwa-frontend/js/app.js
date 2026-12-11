import { CONFIG, METODOS_PAGO, BOTONES_RAPIDOS } from './config.js';
import { guardarVenta, ventasPendientes, todasLasVentas } from './db.js';
import { sincronizarVentas, obtenerResumen, pagarFiado, validarPin, despertarBackend } from './api.js';
import { cargarCatalogo } from './catalogo.js';

const $ = (sel) => document.querySelector(sel);
const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const hora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' });

let productos = [];
let masVendidos = []; // producto_id ordenados por unidades vendidas en este dispositivo
const carrito = new Map(); // producto_id -> cantidad
const MAX_RESULTADOS = 40;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 2500);
}

// ---------- Pestañas ----------
document.querySelectorAll('[data-tab]').forEach((btn) =>
  btn.addEventListener('click', () => mostrarTab(btn.dataset.tab))
);

function mostrarTab(nombre) {
  if (nombre !== 'resumen') bloquearResumen();
  else if (!resumenAbierto) return pedirPin();
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === nombre));
  document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== `panel-${nombre}`));
  if (nombre === 'ventas') pintarVentas();
  if (nombre === 'resumen') pintarResumen();
}

// ---------- Vender ----------
const porId = (id) => productos.find((p) => p.producto_id === id);

function buscar(q) {
  // También por proveedor: el catálogo usa nombres genéricos ("Papas Saladas") y la marca va aparte.
  return productos.filter(
    (p) => p.nombre.toLowerCase().includes(q) || p.proveedor.toLowerCase().includes(q) || p.codigo_barras.includes(q)
  );
}

// Sin búsqueda: botones rápidos con lo más vendido (o los primeros del catálogo).
function botonesRapidos() {
  const top = masVendidos.map(porId).filter(Boolean);
  for (const p of productos) {
    if (top.length >= BOTONES_RAPIDOS) break;
    if (!top.includes(p)) top.push(p);
  }
  return top.slice(0, BOTONES_RAPIDOS);
}

async function calcularMasVendidos() {
  const unidades = new Map();
  for (const v of await todasLasVentas())
    for (const i of v.items) unidades.set(i.producto_id, (unidades.get(i.producto_id) ?? 0) + i.cantidad);
  masVendidos = [...unidades].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function pintarProductos() {
  const q = $('#buscar').value.trim().toLowerCase();
  const encontrados = q ? buscar(q) : null;
  const lista = encontrados ? encontrados.slice(0, MAX_RESULTADOS) : botonesRapidos();
  $('#ayuda-productos').textContent = !productos.length
    ? 'Cargando catálogo…'
    : encontrados
      ? `${encontrados.length} resultado${encontrados.length === 1 ? '' : 's'}${encontrados.length > MAX_RESULTADOS ? ` (se muestran ${MAX_RESULTADOS})` : ''}`
      : `${masVendidos.length ? 'Más vendidos' : 'Productos'} · busca entre ${productos.length}`;
  $('#productos').innerHTML =
    lista
      .map((p) => {
        const n = carrito.get(p.producto_id);
        return `<button class="producto" data-id="${p.producto_id}" ${n ? 'data-en-carrito' : ''}>
          <span>${esc(p.nombre)}</span>
          <span class="precio num">${dinero.format(p.precio_venta)}</span>
          ${n ? `<span class="badge num" aria-label="${n} en el carrito">${n}</span>` : ''}
        </button>`;
      })
      .join('') || '<p class="vacio" style="grid-column:1/-1">Sin resultados</p>';
}

$('#buscar').addEventListener('input', pintarProductos);
$('#buscar').addEventListener('keydown', (e) => {
  // Un lector de código de barras escribe el código y manda Enter.
  if (e.key !== 'Enter') return;
  const q = e.target.value.trim();
  if (!q) return;
  // Código exacto, o si la búsqueda deja un solo producto.
  const unico = buscar(q.toLowerCase());
  const p = productos.find((x) => x.codigo_barras === q) ?? (unico.length === 1 ? unico[0] : null);
  if (!p) toast('No se encontró ese producto');
  else {
    agregar(p.producto_id, 1);
    e.target.value = '';
    pintarProductos();
  }
});
$('#productos').addEventListener('click', (e) => {
  const btn = e.target.closest('.producto');
  if (btn) agregar(Number(btn.dataset.id), 1);
});

function agregar(id, delta) {
  const n = (carrito.get(id) ?? 0) + delta;
  if (n <= 0) carrito.delete(id);
  else carrito.set(id, n);
  pintarCarrito();
  pintarProductos();
}

function itemsCarrito() {
  return [...carrito].flatMap(([producto_id, cantidad]) => {
    const p = porId(producto_id);
    return p ? [{ producto_id, cantidad, precio_venta: p.precio_venta, nombre: p.nombre }] : [];
  });
}

function pintarCarrito() {
  const items = itemsCarrito();
  $('#carrito').innerHTML =
    items
      .map(
        (i) => `<li>
          <span class="nombre">${esc(i.nombre)}</span>
          <span class="stepper">
            <button data-id="${i.producto_id}" data-d="-1" aria-label="Quitar uno">−</button>
            <b class="num">${i.cantidad}</b>
            <button data-id="${i.producto_id}" data-d="1" aria-label="Agregar uno">+</button>
          </span>
          <span class="sub num">${dinero.format(i.cantidad * i.precio_venta)}</span>
        </li>`
      )
      .join('') || '<li class="vacio">Toca un producto para agregarlo</li>';
  const total = items.reduce((s, i) => s + i.cantidad * i.precio_venta, 0);
  $('#total').textContent = dinero.format(total);
  $('#cobrar').disabled = items.length === 0;
}

$('#carrito').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-id]');
  if (b) agregar(Number(b.dataset.id), Number(b.dataset.d));
});

$('#metodo').innerHTML = METODOS_PAGO.map((m) => `<option value="${m.valor}">${esc(m.etiqueta)}</option>`).join('');
const etiquetaMetodo = (valor) => METODOS_PAGO.find((m) => m.valor === valor)?.etiqueta ?? valor;

// Fiado: aparece un input rápido para el nombre, con sugerencias de clientes anteriores.
$('#metodo').addEventListener('change', async () => {
  const fiado = $('#metodo').value === 'fiado';
  $('#fiado-cliente').hidden = !fiado;
  if (!fiado) return;
  const nombres = new Set((await todasLasVentas()).map((v) => v.cliente_nombre).filter(Boolean));
  $('#clientes').innerHTML = [...nombres].map((n) => `<option value="${esc(n)}"></option>`).join('');
  $('#cliente').focus();
});

$('#cobrar').addEventListener('click', async () => {
  const items = itemsCarrito();
  if (!items.length) return;
  const metodo_pago = $('#metodo').value;
  const cliente_nombre = $('#cliente').value.trim().replace(/\s+/g, ' ');
  if (metodo_pago === 'fiado' && !cliente_nombre) {
    toast('Escribe a quién se le fía');
    $('#cliente').focus();
    return;
  }
  $('#cobrar').disabled = true;
  try {
    // guardarVenta genera el client_tx_id con crypto.randomUUID() y la deja como pendiente.
    const venta = await guardarVenta({ tienda_id: CONFIG.TIENDA_ID, metodo_pago, items, cliente_nombre });
    carrito.clear();
    $('#cliente').value = '';
    $('#metodo').value = 'efectivo';
    $('#fiado-cliente').hidden = true;
    await calcularMasVendidos();
    pintarCarrito();
    pintarProductos();
    toast(`Venta guardada: ${dinero.format(venta.total)}${venta.cliente_nombre ? ` (fiado a ${venta.cliente_nombre})` : ''}`);
    await actualizarEstado();
    syncVentas();
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar la venta');
    pintarCarrito();
  }
});

// ---------- Ventas guardadas ----------
async function pintarVentas() {
  const ventas = (await todasLasVentas()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  $('#lista-ventas').innerHTML =
    ventas
      .map(
        (v) => `<li class="fila">
          <div class="texto">
            <span class="titulo num">${dinero.format(v.total)}</span>
            <span class="meta">${hora.format(new Date(v.fecha))} · ${esc(etiquetaMetodo(v.metodo_pago))}${v.cliente_nombre ? ` a ${esc(v.cliente_nombre)}` : ''} · ${v.items.reduce((s, i) => s + i.cantidad, 0)}&nbsp;art.</span>
          </div>
          <span class="chip ${v.sincronizada ? 'ok' : 'pend'}">${v.sincronizada ? 'Enviada' : 'Pendiente'}</span>
        </li>`
      )
      .join('') || '<li class="vacio">Aún no hay ventas</li>';
}

// ---------- Resumen ----------
async function pintarResumen() {
  const cont = $('#resumen');
  cont.innerHTML = '<p class="vacio">Cargando…</p>';
  // Si tarda, casi seguro es Render despertando.
  const lento = setTimeout(() => {
    if (cont.querySelector('.vacio')) cont.innerHTML = '<p class="vacio">Despertando el servidor, puede tardar hasta 1 minuto…</p>';
  }, 4000);
  try {
    const { datos, actualizado, desdeCache } = await obtenerResumen();
    clearTimeout(lento);
    const fila = (titulo, meta, valor) => `<li class="fila">
        <div class="texto"><span class="titulo">${esc(titulo)}</span><span class="meta">${meta}</span></div>
        <span class="valor num">${valor}</span>
      </li>`;
    cont.innerHTML = `
      ${desdeCache ? `<p class="aviso">Sin conexión. Datos del ${hora.format(new Date(actualizado))}</p>` : ''}
      <div class="kpis">
        <div class="kpi hero"><small>Ventas hoy</small><b class="num">${dinero.format(datos.ventas_hoy ?? 0)}</b></div>
        <div class="kpi"><small>Efectivo en caja</small><b class="num">${dinero.format(datos.efectivo_caja ?? 0)}</b></div>
        <div class="kpi"><small>Pagos digitales</small><b class="num">${dinero.format(datos.pagos_digitales ?? 0)}</b></div>
      </div>
      <div class="section-head"><h2>Stock bajo</h2></div>
      <ul class="lista">${
        (datos.stock_bajo ?? [])
          .map((s) => fila(s.nombre, `Quedan ${s.stock_actual}`, `Pedir ${s.sugerencia_pedir}`))
          .join('') || '<li class="vacio">Todo bien, no falta nada</li>'
      }</ul>
      <div class="section-head"><h2>Fiados pendientes</h2></div>
      <ul class="lista">${
        (datos.fiados_pendientes ?? [])
          .map((f) => filaFiado(f, desdeCache))
          .join('') || '<li class="vacio">Nadie debe</li>'
      }</ul>`;
  } catch {
    clearTimeout(lento);
    cont.innerHTML = '<p class="vacio">No hay conexión y todavía no hay un resumen guardado.</p>';
  }
}
$('#recargar-resumen').addEventListener('click', pintarResumen);

function filaFiado(f, desdeCache) {
  const dias = Number(f.dias ?? 0);
  // Sin id no hay a quién mandarle el PATCH; sin red no se puede cobrar.
  const puedeCobrar = f.id != null && !desdeCache;
  return `<li class="fila">
      <div class="texto">
        <span class="titulo">${esc(f.cliente)}</span>
        <span class="meta">Hace ${dias} ${dias === 1 ? 'día' : 'días'}</span>
      </div>
      <div class="derecha">
        <span class="valor num">${dinero.format(f.total_deuda ?? 0)}</span>
        ${puedeCobrar
          ? `<button class="btn-pagar" data-fiado="${esc(f.id)}" data-cliente="${esc(f.cliente)}" data-monto="${Number(f.total_deuda ?? 0)}">Cobrar / Pagado</button>`
          : ''}
      </div>
    </li>`;
}

// PATCH /api/fiados/{id}/pagar
$('#resumen').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-fiado]');
  if (!b) return;
  if (!confirm(`¿${b.dataset.cliente} ya pagó ${dinero.format(Number(b.dataset.monto))}?`)) return;
  b.disabled = true;
  try {
    await pagarFiado(b.dataset.fiado);
    toast(`Fiado de ${b.dataset.cliente} liquidado`);
    pintarResumen();
  } catch (err) {
    console.error(err);
    toast(navigator.onLine ? 'No se pudo marcar como pagado' : 'Necesitas conexión para cobrar un fiado');
    b.disabled = false;
  }
});

// ---------- PIN del resumen ----------
// Oculta el dinero de la caja a quien esté del otro lado del mostrador.
// Se vuelve a pedir al salir de la pestaña, al minimizar la app o tras 2 min sin tocar nada.
const PIN_INACTIVIDAD_MS = 2 * 60_000;
let resumenAbierto = false;
let timerPin;

function pedirPin() {
  $('#pin-input').value = '';
  $('#pin-error').hidden = true;
  $('#pin').showModal();
  $('#pin-input').focus();
}

function bloquearResumen() {
  resumenAbierto = false;
  clearTimeout(timerPin);
  $('#resumen').innerHTML = '';
}

function reiniciarTimerPin() {
  if (!resumenAbierto) return;
  clearTimeout(timerPin);
  timerPin = setTimeout(() => mostrarTab('vender'), PIN_INACTIVIDAD_MS);
}

let validandoPin = false;
$('#pin-form').addEventListener('submit', async (e) => {
  if (e.submitter?.value === 'cancelar') return; // cierra el dialog sin abrir el resumen
  e.preventDefault();
  if (validandoPin) return;
  const pin = $('#pin-input').value;
  if (pin.length !== 4) return;
  // POST /api/auth/pin (sin red se valida contra el último PIN aceptado, ver api.js).
  validandoPin = true;
  $('#pin-input').disabled = true;
  let ok = false;
  try {
    ok = await validarPin(pin);
  } finally {
    validandoPin = false;
    $('#pin-input').disabled = false;
  }
  if (!ok) {
    $('#pin-error').hidden = false;
    $('#pin-input').value = '';
    $('#pin-input').focus();
    return;
  }
  $('#pin').close();
  resumenAbierto = true;
  reiniciarTimerPin();
  mostrarTab('resumen');
});
$('#pin-input').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  $('#pin-error').hidden = true;
  if (e.target.value.length === 4) $('#pin-form').requestSubmit();
});
['pointerdown', 'keydown', 'scroll'].forEach((ev) => document.addEventListener(ev, reiniciarTimerPin, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && resumenAbierto) mostrarTab('vender');
});

// ---------- Estado y sincronización ----------
async function actualizarEstado() {
  const n = (await ventasPendientes()).length;
  $('#estado-red').textContent = navigator.onLine ? 'En línea' : 'Sin conexión';
  $('#sync').textContent = n ? `Enviar (${n})` : 'Enviar';
  $('#estado').dataset.red = navigator.onLine ? 'on' : 'off';
  $('#pendientes').textContent = n ? `${n} por enviar` : 'Todo enviado';
  $('#sync').disabled = n === 0;
}

async function syncVentas({ avisar = false } = {}) {
  if (!navigator.onLine) {
    if (avisar) toast('Sin conexión. Se enviará al volver la red');
    return;
  }
  try {
    const n = await sincronizarVentas();
    if (n || avisar) toast(n ? `${n} venta(s) enviadas` : 'No había nada pendiente');
  } catch (err) {
    console.warn('Sync falló, se reintentará:', err);
    if (avisar) toast('No se pudo enviar. Se reintentará');
  }
  await actualizarEstado();
  if (!$('#panel-ventas').hidden) pintarVentas();
}

// Botón "Enviar (N)" + envío automático al volver la red.
$('#sync').addEventListener('click', () => syncVentas({ avisar: true }));
window.addEventListener('online', syncVentas);
window.addEventListener('offline', actualizarEstado);
setInterval(() => syncVentas(), CONFIG.SYNC_INTERVAL_MS);

// ---------- Arranque ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW no registrado', e));
}
pintarProductos();
pintarCarrito();
if (navigator.onLine) despertarBackend();
actualizarEstado().then(() => syncVentas());

Promise.all([cargarCatalogo(alActualizarCatalogo), calcularMasVendidos()])
  .then(([lista]) => alActualizarCatalogo(lista))
  .catch((err) => {
    console.error(err);
    $('#ayuda-productos').textContent = 'No se pudo cargar el catálogo. Conéctate a internet una vez para descargarlo.';
  });

function alActualizarCatalogo(lista) {
  productos = lista;
  pintarProductos();
  pintarCarrito();
}
