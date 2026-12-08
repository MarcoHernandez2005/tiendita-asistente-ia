import { CONFIG, METODOS_PAGO, PRODUCTOS_DEMO } from './config.js';
import { guardarVenta, ventasPendientes, todasLasVentas } from './db.js';
import { sincronizarVentas, obtenerResumen } from './api.js';

const $ = (sel) => document.querySelector(sel);
const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const hora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' });

const productos = PRODUCTOS_DEMO;
const carrito = new Map(); // producto_id -> cantidad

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
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === nombre));
  document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== `panel-${nombre}`));
  if (nombre === 'ventas') pintarVentas();
  if (nombre === 'resumen') pintarResumen();
}

// ---------- Vender ----------
function pintarProductos() {
  const q = $('#buscar').value.trim().toLowerCase();
  const lista = productos.filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.codigo_barras?.includes(q));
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
  const p = productos.find((x) => x.codigo_barras === e.target.value.trim());
  if (p) {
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
  return [...carrito].map(([producto_id, cantidad]) => {
    const p = productos.find((x) => x.producto_id === producto_id);
    return { producto_id, cantidad, precio_venta: p.precio_venta, nombre: p.nombre };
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

$('#metodo').innerHTML = METODOS_PAGO.map((m) => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('');

$('#cobrar').addEventListener('click', async () => {
  const items = itemsCarrito();
  if (!items.length) return;
  $('#cobrar').disabled = true;
  try {
    const venta = await guardarVenta({ tienda_id: CONFIG.TIENDA_ID, metodo_pago: $('#metodo').value, items });
    carrito.clear();
    pintarCarrito();
    toast(`Venta guardada: ${dinero.format(venta.total)}`);
    await actualizarEstado();
    intentarSync();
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
            <span class="meta">${hora.format(new Date(v.fecha))} · ${esc(v.metodo_pago)} · ${v.items.reduce((s, i) => s + i.cantidad, 0)}&nbsp;art.</span>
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
  try {
    const { datos, actualizado, desdeCache } = await obtenerResumen();
    const fila = (titulo, meta, valor) => `<li class="fila">
        <div class="texto"><span class="titulo">${esc(titulo)}</span><span class="meta">${meta}</span></div>
        <span class="valor num">${valor}</span>
      </li>`;
    cont.innerHTML = `
      ${desdeCache ? `<p class="aviso">Sin conexión. Datos del ${hora.format(new Date(actualizado))}</p>` : ''}
      <div class="kpis">
        <div class="kpi hero"><small>Ventas hoy</small><b class="num">${dinero.format(datos.ventas_hoy)}</b></div>
        <div class="kpi"><small>Efectivo en caja</small><b class="num">${dinero.format(datos.efectivo_caja)}</b></div>
        <div class="kpi"><small>Pagos digitales</small><b class="num">${dinero.format(datos.pagos_digitales)}</b></div>
      </div>
      <div class="section-head"><h2>Stock bajo</h2></div>
      <ul class="lista">${
        datos.stock_bajo
          .map((s) => fila(s.nombre, `Quedan ${s.stock_actual}`, `Pedir ${s.sugerencia_pedir}`))
          .join('') || '<li class="vacio">Todo bien, no falta nada</li>'
      }</ul>
      <div class="section-head"><h2>Fiados pendientes</h2></div>
      <ul class="lista">${
        datos.fiados_pendientes
          .map((f) => fila(f.cliente, `Hace ${f.dias} ${f.dias === 1 ? 'día' : 'días'}`, dinero.format(f.total_deuda)))
          .join('') || '<li class="vacio">Nadie debe</li>'
      }</ul>`;
  } catch {
    cont.innerHTML = '<p class="vacio">No hay conexión y todavía no hay un resumen guardado.</p>';
  }
}
$('#recargar-resumen').addEventListener('click', pintarResumen);

// ---------- Estado y sincronización ----------
async function actualizarEstado() {
  const n = (await ventasPendientes()).length;
  $('#estado-red').textContent = navigator.onLine ? 'En línea' : 'Sin conexión';
  $('#sync').textContent = n ? `Enviar (${n})` : 'Enviar';
  $('#estado').dataset.red = navigator.onLine ? 'on' : 'off';
  $('#pendientes').textContent = n ? `${n} por enviar` : 'Todo enviado';
  $('#sync').disabled = n === 0;
}

async function intentarSync({ avisar = false } = {}) {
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

$('#sync').addEventListener('click', () => intentarSync({ avisar: true }));
window.addEventListener('online', () => intentarSync());
window.addEventListener('offline', actualizarEstado);
setInterval(() => intentarSync(), CONFIG.SYNC_INTERVAL_MS);

// ---------- Arranque ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW no registrado', e));
}
pintarProductos();
pintarCarrito();
actualizarEstado().then(() => intentarSync());
