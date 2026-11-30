// Cálculo del orden de la red: un switch por piso. El piso de los servidores (el 3.°) tiene dos zonas:
// «Servidores» y «Computadoras». Los demás pisos tienen una sola zona de computadoras.
export const CELL_W = 150;
export const CELL_H = 186;
export const MAX_COLS = 4;        // computadoras por fila
export const MAX_COLS_SRV = 3;    // servidores por fila
export const PAD = 22;
export const GAP = 34;
export const MARGEN = 30;
export const Y = { nube: 44, router: 124, core: 206, busCore: 272, cajaTop: 296, switchPiso: 372, busGrupos: 424, grupoTop: 440, pcsSimple: 462, pcsGrupo: 530 };

const porCodigo = (a, b) => String(a.codigo_activo).localeCompare(String(b.codigo_activo), 'es', { numeric: true });
const ES_SERVIDOR = /(^|[^a-z])(srv|serv|servidor|server)/i;
export const esServidor = (e) => ES_SERVIDOR.test(`${e.codigo_activo ?? ''} ${e.nombre_host ?? ''}`);
export const VIRTUAL = { id: 'srv-alfavia', virtual: true, codigo_activo: 'Servidor AlfaVía', nombre_host: 'Sistema de monitoreo', estado: 'en_linea' };

function armar(items, topPrimeraFila, cols, cx) {
  const nodos = [], buses = [];
  const filas = Math.ceil(items.length / cols);
  for (let r = 0; r < filas; r++) {
    const fila = items.slice(r * cols, (r + 1) * cols);
    const ini = cx - (fila.length * CELL_W) / 2;
    const top = topPrimeraFila + r * CELL_H;
    const ns = fila.map((e, i) => ({ e, x: ini + (i + 0.5) * CELL_W, y: top }));
    nodos.push(...ns);
    buses.push({ y: top - 26, x1: ns[0].x, x2: ns[ns.length - 1].x });
  }
  return { nodos, buses, filas, hasta: buses.length ? buses[buses.length - 1].y : null, fin: topPrimeraFila + Math.max(filas, 1) * CELL_H - 24 };
}

export function calcular(estaciones, ubicaciones) {
  const pisos = ubicaciones.map((u) => ({ id: u.id, nombre: u.nombre, equipos: [] }));
  const porNombre = new Map(pisos.map((p) => [p.nombre, p]));
  const sinPiso = { id: 0, nombre: 'Sin piso', equipos: [] };
  for (const e of estaciones) (porNombre.get(e.ubicacion) ?? sinPiso).equipos.push(e);
  if (sinPiso.equipos.length) pisos.push(sinPiso);
  // Piso de servidores: el que se llama «3» / «tercer»; si no existe, el último piso
  const piso3 = pisos.find((p) => /(^|\D)3(\D|$)|tercer/i.test(p.nombre)) ?? pisos[pisos.length - 1];

  let x = MARGEN;
  let maxFin = Y.pcsSimple + 60;
  for (const p of pisos) {
    p.equipos.sort(porCodigo);
    p.enLinea = p.equipos.filter((e) => e.estado === 'en_linea').length;
    p.esServidores = p === piso3;
    p.x = x;
    p.grupos = [];
    if (!p.esServidores) {
      const cols = Math.min(MAX_COLS, Math.max(2, p.equipos.length));
      p.w = Math.max(340, cols * CELL_W + PAD * 2);
      p.cx = x + p.w / 2;
      const g = armar(p.equipos, Y.pcsSimple, cols, p.cx);
      p.grupos.push({ id: 'pc', titulo: null, ...g, desde: Y.switchPiso + 18, cx: p.cx });
      maxFin = Math.max(maxFin, g.fin);
    } else {
      const srv = [VIRTUAL, ...p.equipos.filter(esServidor)];
      const pcs = p.equipos.filter((e) => !esServidor(e));
      const cs = Math.min(MAX_COLS_SRV, Math.max(2, srv.length));
      const cp = Math.min(MAX_COLS, Math.max(2, pcs.length));
      const ws = cs * CELL_W + PAD * 2, wp = cp * CELL_W + PAD * 2;
      p.w = ws + wp + GAP + PAD * 2;
      p.cx = x + p.w / 2;
      const xs = x + PAD, xp = xs + ws + GAP;
      for (const [id, titulo, items, cols, gx, gw] of [['srv', 'Servidores', srv, cs, xs, ws], ['pc', 'Computadoras', pcs, cp, xp, wp]]) {
        const cx = gx + gw / 2;
        const g = armar(items, Y.pcsGrupo, cols, cx);
        p.grupos.push({ id, titulo, ...g, desde: Y.busGrupos, cx, frame: { x: gx, y: Y.grupoTop, w: gw, h: g.fin + 14 - Y.grupoTop } });
        maxFin = Math.max(maxFin, g.fin + 14);
      }
    }
    x += p.w + GAP;
  }

  const contenido = x - GAP + MARGEN;
  const W = Math.max(900, contenido);
  const desp = (W - contenido) / 2;
  for (const p of pisos) {
    p.x += desp; p.cx += desp; p.alto = maxFin + 18 - Y.cajaTop;
    for (const g of p.grupos) {
      g.cx += desp; g.nodos.forEach((n) => { n.x += desp; }); g.buses.forEach((b) => { b.x1 += desp; b.x2 += desp; });
      if (g.frame) g.frame.x += desp;
    }
  }
  return { pisos, W, H: maxFin + 18 + 16, cx: W / 2 };
}
