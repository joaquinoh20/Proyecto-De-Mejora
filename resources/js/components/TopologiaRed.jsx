import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CELL_W, Y, calcular } from './topologia.js';

const C = {
  fondo: '#f3f6fa', trazo: '#64748b', texto: '#1f2a37', suave: '#586579', caja: '#c3cfde',
  ok: '#2fb344', off: '#d7191f', mant: '#e0a100', baja: '#9aa0a6', switch: '#2563eb', router: '#0f766e', server: '#475569',
};
const ESTADO = {
  en_linea: [C.ok, 'En línea'], sin_conexion: [C.off, 'Sin conexión'], mantenimiento: [C.mant, 'Mantenimiento'], baja: [C.baja, 'De baja'],
};
const corto = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

const fmt = (b) => (b < 1024 ? `${Math.round(b)} B/s` : b < 1048576 ? `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB/s` : `${(b / 1048576).toFixed(1)} MB/s`);
const nivel = (bps) => (bps < 1024 ? 0 : bps < 20480 ? 1 : bps < 204800 ? 2 : bps < 2097152 ? 3 : 4);   // 0 = en reposo … 4 = mucho tráfico
const VELOC = [45, 95, 135, 185, 245];     // px por segundo
const PAQUETES = [0, 1, 1, 2, 3];
const NARANJA = '#f97316', AZUL = '#2563eb';
const largo = (pts) => pts.reduce((a, q, i) => (i ? a + Math.abs(q[0] - pts[i - 1][0]) + Math.abs(q[1] - pts[i - 1][1]) : 0), 0);
const trazo = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');

/** Puntos que recorre un dato entre un equipo y el switch de su piso. */
function rutaNodo(p, g, n) {
  const bus = g.buses.find((b) => Math.abs(b.y - (n.y - 26)) < 1);
  const pts = [[n.x, n.y - 6], [n.x, bus.y], [g.cx, bus.y]];
  if (g.frame) pts.push([g.cx, Y.busGrupos], [p.cx, Y.busGrupos]);
  pts.push([p.cx, Y.switchPiso + 18]);
  return pts.filter((q, i) => i === 0 || q[0] !== pts[i - 1][0] || q[1] !== pts[i - 1][1]);
}

/** Paquetes que viajan por una ruta. «adelante» sigue el orden de los puntos; si no, va al revés. */
function Paquetes({ pts, bps, color, adelante, latido }) {
  let lv = nivel(bps);
  let cuantos = PAQUETES[lv];
  let vel = VELOC[lv];
  if (cuantos === 0 && latido) { cuantos = 1; vel = VELOC[0]; }
  if (cuantos === 0) return null;
  const ruta = adelante ? pts : [...pts].reverse();
  const d = trazo(ruta);
  const dur = Math.max(0.8, largo(pts) / vel).toFixed(1);
  return Array.from({ length: cuantos }, (_, i) => (
    <circle key={i} r={lv >= 3 ? 5.2 : 4.4} fill={color} stroke="#fff" strokeWidth="1.2">
      <animateMotion dur={`${dur}s`} begin={`-${((i * dur) / cuantos + (adelante ? 0 : dur / 3)).toFixed(2)}s`} repeatCount="indefinite" path={d} />
    </circle>
  ));
}

function Switch({ x, y, w = 96 }) {
  return (
    <g>
      <rect x={x - w / 2} y={y - 18} width={w} height="36" rx="5" fill={C.switch} stroke="#1e3a8a" strokeWidth="1.2" />
      {Array.from({ length: 8 }, (_, i) => <rect key={i} x={x - w / 2 + 9 + i * ((w - 26) / 7)} y={y + 3} width="7" height="8" rx="1" fill="#e0ecff" />)}
      <path d={`M${x - 16},${y - 7} h32 m-7,-5 l7,5 l-7,5`} stroke="#fff" strokeWidth="1.8" fill="none" />
    </g>
  );
}

function Router({ x, y }) {
  return (
    <g>
      <circle cx={x} cy={y} r="24" fill={C.router} stroke="#134e4a" strokeWidth="1.2" />
      <path d={`M${x - 14},${y - 4} h28 m-7,-5 l7,5 l-7,5 M${x + 14},${y + 7} h-28 m7,-5 l-7,5 l7,5`} stroke="#fff" strokeWidth="2" fill="none" />
    </g>
  );
}

function Nube({ x, y }) {
  return <path d={`M${x - 38},${y + 14} a17,17 0 0 1 6,-31 a23,23 0 0 1 43,-6 a18,18 0 0 1 20,34 z`} fill="#e2e8f0" stroke={C.trazo} strokeWidth="1.2" />;
}

/** Torre de servidor (coordenadas locales: centrada en x=0, arriba en y=0). */
function IconoServidor({ color, encendido }) {
  return (
    <g>
      {[0, 14, 28].map((d) => (
        <g key={d}>
          <rect x="-22" y={d} width="44" height="12" rx="2" fill={encendido ? C.server : '#cbd5e1'} stroke="#1e293b" strokeWidth="1.2" />
          <rect x="-17" y={d + 4} width="16" height="3.5" fill="#94a3b8" />
          <circle cx="15" cy={d + 6} r="2.4" fill={d === 0 ? color : encendido ? '#7dd3fc' : '#94a3b8'} />
        </g>
      ))}
      <rect x="-16" y="42" width="32" height="3" rx="1" fill="#475569" />
    </g>
  );
}

function IconoPc({ encendido }) {
  return (
    <g>
      <rect x="-22" y="0" width="44" height="30" rx="3" fill={encendido ? '#cfe8ff' : '#e5e7eb'} stroke="#334155" strokeWidth="1.4" />
      <rect x="-18" y="4" width="36" height="22" fill={encendido ? '#7cc0ff' : '#cbd5e1'} />
      <rect x="-4" y="30" width="8" height="5" fill="#475569" />
      <rect x="-14" y="35" width="28" height="3" rx="1" fill="#475569" />
    </g>
  );
}

function Nodo({ n, servidor, onAbrir, vivo, anim, totales }) {
  const { e } = n;
  const [color, texto] = ESTADO[e.estado] ?? ESTADO.sin_conexion;
  const riesgo = e.nivel === 'critico' ? C.off : e.nivel === 'atencion' ? C.mant : null;
  const x = n.x, t = n.y;
  const enc = e.estado === 'en_linea';
  const k = 1.5;
  const tip = e.virtual
    ? 'Servidor AlfaVía\nAquí corre el sistema web, la base de datos y el servicio de IA.'
    : [`${e.codigo_activo} · ${e.nombre_host}`, `${e.marca ?? ''} ${e.modelo ?? ''}`.trim(), `${e.cpu_modelo ?? 'CPU sin datos'}`,
      `${e.ram_gb ?? '—'} GB RAM · ${e.disco_gb ?? '—'} GB disco`, `Estado: ${texto}`,
      e.prob_falla !== null && e.prob_falla !== undefined ? `Riesgo de falla (7 d): ${Math.round(e.prob_falla * 100)} %` : null, 'Clic para abrir la ficha'].filter(Boolean).join('\n');
  const interactivo = !e.virtual;
  const h = servidor ? 70 : 62;
  return (
    <g className={interactivo ? 'nodo-pc' : undefined} role={interactivo ? 'link' : 'img'} tabIndex={interactivo ? 0 : undefined}
      aria-label={interactivo ? `${e.codigo_activo}, ${texto}. Abrir ficha` : 'Servidor AlfaVía'} style={{ cursor: interactivo ? 'pointer' : 'default' }}
      onClick={interactivo ? () => onAbrir(e.id) : undefined}
      onKeyDown={interactivo ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onAbrir(e.id); } } : undefined}>
      <title>{tip}</title>
      <rect className="foco" x={x - CELL_W / 2 + 8} y={t - 14} width={CELL_W - 16} height={h + 80} rx="9" fill="transparent" stroke="transparent" strokeWidth="2" />
      {riesgo && <rect x={x - 38} y={t - 6} width="76" height={h + 6} rx="8" fill="none" stroke={riesgo} strokeWidth="2.4" strokeDasharray="4 3" />}
      <g transform={`translate(${x},${t}) scale(${k})`}>{servidor ? <IconoServidor color={color} encendido={enc} /> : <IconoPc encendido={enc} />}</g>
      {anim && enc && (
        <circle cx={x + 30} cy={t + (servidor ? 58 : 48)} r="5" fill="none" stroke={color} strokeWidth="2">
          <animate attributeName="r" values="5;14" dur="1.8s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
        </circle>
      )}
      <circle cx={x + 30} cy={t + (servidor ? 58 : 48)} r="5" fill={color} stroke="#fff" strokeWidth="1.5">
        {anim && e.estado === 'sin_conexion' && <animate attributeName="opacity" values="1;0.25;1" dur="1.6s" repeatCount="indefinite" />}
      </circle>
      {riesgo && <text x={x - 36} y={t + 14} fontSize="18" fontWeight="800" fill={riesgo} stroke="#fff" strokeWidth="0.6">!</text>}
      <text x={x} y={t + h + 22} textAnchor="middle" fontSize="15" fontWeight="700" fill={C.texto}>{corto(e.codigo_activo, 18)}</text>
      <text x={x} y={t + h + 39} textAnchor="middle" fontSize="12" fill={C.suave}>{corto(e.nombre_host, 22)}</text>
      <text x={x} y={t + h + 55} textAnchor="middle" fontSize="12" fontWeight="600" fill={color}>{texto}</text>
      {e.virtual && totales && <text x={x} y={t + h + 71} textAnchor="middle" fontSize="11" fill={C.suave}>{totales.n} {totales.n === 1 ? 'agente' : 'agentes'} · ↓{fmt(totales.sube)}</text>}
      {!e.virtual && vivo?.en_vivo && (
        <>
          <text x={x} y={t + h + 71} textAnchor="middle" fontSize="11" fill={C.suave}>CPU {Math.round(vivo.cpu ?? 0)} % · RAM {Math.round(vivo.ram ?? 0)} %</text>
          <text x={x} y={t + h + 86} textAnchor="middle" fontSize="11" fontWeight="600"><tspan fill={NARANJA}>↑{fmt(vivo.sube)}</tspan> <tspan fill={AZUL}>↓{fmt(vivo.baja)}</tspan></text>
        </>
      )}
    </g>
  );
}

/** Arquitectura de red estilo Packet Tracer: Internet → router → switch principal → un switch por piso.
 *  El 3.er piso agrupa los servidores y, aparte, las computadoras. */
export default function TopologiaRed({ estaciones, ubicaciones, vivo }) {
  const ir = useNavigate();
  const r = useMemo(() => calcular(estaciones ?? [], ubicaciones ?? []), [estaciones, ubicaciones]);
  const { pisos, W, H, cx } = r;
  const caja = useRef(null);
  const [ancho, setAncho] = useState(0);
  const [zoom, setZoom] = useState(null);                // null = ajustar al ancho
  const [anim, setAnim] = useState(() => { try { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } });
  const viv = vivo ?? {};
  const suma = (lista, k) => lista.reduce((a, e) => a + (viv[e.id]?.en_vivo ? viv[e.id][k] || 0 : 0), 0);
  const todas = (estaciones ?? []).filter((e) => e.estado === 'en_linea');
  const totSube = suma(todas, 'sube'), totBaja = suma(todas, 'baja');
  const nAgentes = todas.filter((e) => viv[e.id]?.en_vivo).length;
  useEffect(() => {
    if (!caja.current || typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(([x]) => setAncho(x.contentRect.width));
    o.observe(caja.current);
    return () => o.disconnect();
  }, []);
  const ajuste = ancho ? Math.min(1.1, Math.max(0.4, (ancho - 2) / W)) : 1;
  const z = zoom ?? ajuste;
  const paso = (d) => setZoom(Math.min(1.6, Math.max(0.35, +(z + d).toFixed(2))));
  const linea = { stroke: C.trazo, strokeWidth: 2.4, fill: 'none' };
  const primero = pisos[0]?.cx, ultimo = pisos[pisos.length - 1]?.cx;
  const nTotal = (estaciones ?? []).length;

  return (
    <div style={{ border: '1px solid #cbd5e1', borderRadius: 10, overflow: 'hidden', background: C.fondo }}>
      <style>{`
        .nodo-pc:hover .foco, .nodo-pc:focus-visible .foco { fill: rgba(37,99,235,.08); stroke: #2563eb; }
        .nodo-pc:focus { outline: none; }
        .flujo { stroke-dasharray: 6 6; animation: flujo 1.2s linear infinite; }
        @keyframes flujo { to { stroke-dashoffset: -12; } }
        @media (prefers-reduced-motion: reduce) { .flujo { animation: none; } }
      `}</style>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', background: '#fff', borderBottom: '1px solid #cbd5e1', color: C.texto, fontSize: 13 }}>
        <strong style={{ marginRight: 'auto' }}>{nTotal} {nTotal === 1 ? 'equipo' : 'equipos'} en {pisos.length} {pisos.length === 1 ? 'piso' : 'pisos'}</strong>
        <button className="btn peq" type="button" aria-pressed={anim} onClick={() => setAnim(!anim)}>{anim ? 'Animación: sí' : 'Animación: no'}</button>
        <button className="btn peq" type="button" onClick={() => paso(-0.1)} aria-label="Alejar">−</button>
        <span style={{ minWidth: 44, textAlign: 'center' }}>{Math.round(z * 100)} %</span>
        <button className="btn peq" type="button" onClick={() => paso(0.1)} aria-label="Acercar">+</button>
        <button className="btn peq" type="button" onClick={() => setZoom(null)}>Ajustar</button>
        <button className="btn peq" type="button" onClick={() => setZoom(1)}>100 %</button>
      </div>
      <div ref={caja} style={{ overflow: 'auto', maxHeight: '78vh' }}>
        <svg width={W * z} height={H * z} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Arquitectura de red por pisos" style={{ display: 'block' }}>
          <rect width={W} height={H} fill={C.fondo} />

          {/* Núcleo de la red */}
          <line x1={cx} y1={Y.nube + 16} x2={cx} y2={Y.router - 24} {...linea} />
          <line x1={cx} y1={Y.router + 24} x2={cx} y2={Y.core - 18} {...linea} />
          <Nube x={cx} y={Y.nube} /><text x={cx + 56} y={Y.nube + 5} fontSize="14" fill={C.suave}>Internet</text>
          <Router x={cx} y={Y.router} /><text x={cx + 38} y={Y.router + 5} fontSize="14" fill={C.suave}>Router</text>
          <Switch x={cx} y={Y.core} w={120} /><text x={cx + 74} y={Y.core + 5} fontSize="14" fill={C.suave}>Switch principal</text>
          {pisos.length > 0 && (
            <>
              <line x1={cx} y1={Y.core + 18} x2={cx} y2={Y.busCore} {...linea} />
              <line x1={primero} y1={Y.busCore} x2={ultimo} y2={Y.busCore} {...linea} />
            </>
          )}

          {anim && (
            <g pointerEvents="none">
              <Paquetes pts={[[cx, Y.core - 18], [cx, Y.router + 24]]} bps={totSube} color={NARANJA} adelante={false} latido={todas.length > 0} />
              <Paquetes pts={[[cx, Y.core - 18], [cx, Y.router + 24]]} bps={totBaja} color={AZUL} adelante latido={false} />
              <Paquetes pts={[[cx, Y.router - 24], [cx, Y.nube + 16]]} bps={totSube} color={NARANJA} adelante={false} latido={todas.length > 0} />
              <Paquetes pts={[[cx, Y.router - 24], [cx, Y.nube + 16]]} bps={totBaja} color={AZUL} adelante latido={false} />
            </g>
          )}
          {pisos.map((p) => (
            <g key={p.id}>
              <line x1={p.cx} y1={Y.busCore} x2={p.cx} y2={Y.switchPiso - 18} {...linea} />
              <rect x={p.x} y={Y.cajaTop} width={p.w} height={p.alto} rx="12" fill="#fff" fillOpacity="0.55" stroke={C.caja} strokeWidth="2" strokeDasharray="8 5" />
              <text x={p.x + 18} y={Y.cajaTop + 26} fontSize="19" fontWeight="700" fill={C.texto}>{p.nombre}{p.esServidores ? ' · Servidores' : ''}</text>
              <text x={p.x + 18} y={Y.cajaTop + 46} fontSize="12" fill={C.suave}>{p.equipos.length} {p.equipos.length === 1 ? 'equipo' : 'equipos'} · {p.enLinea} en línea</text>
              {anim && (() => {
                const sEn = p.equipos.filter((e) => e.estado === 'en_linea');
                const tr = [[p.cx, Y.switchPiso - 18], [p.cx, Y.busCore], [cx, Y.busCore], [cx, Y.core + 18]];
                const u = suma(sEn, 'sube'), dn = suma(sEn, 'baja');
                return (
                  <g pointerEvents="none">
                    <Paquetes pts={tr} bps={u} color={NARANJA} adelante={false} latido={sEn.length > 0} />
                    <Paquetes pts={tr} bps={dn} color={AZUL} adelante latido={false} />
                  </g>
                );
              })()}
              <Switch x={p.cx} y={Y.switchPiso} />
              <text x={p.cx + 62} y={Y.switchPiso + 5} fontSize="13" fill={C.suave}>Switch · {corto(p.nombre, 14)}</text>

              {p.grupos.length > 1 && (
                <>
                  <line x1={p.cx} y1={Y.switchPiso + 18} x2={p.cx} y2={Y.busGrupos} {...linea} />
                  <line x1={p.grupos[0].cx} y1={Y.busGrupos} x2={p.grupos[p.grupos.length - 1].cx} y2={Y.busGrupos} {...linea} />
                </>
              )}

              {p.grupos.map((g) => (
                <g key={g.id}>
                  {g.frame && (
                    <>
                      <rect x={g.frame.x} y={g.frame.y} width={g.frame.w} height={g.frame.h} rx="10" fill={g.id === 'srv' ? '#eef2f7' : '#f8fafc'} stroke={C.caja} strokeWidth="1.6" />
                      <text x={g.frame.x + 14} y={g.frame.y + 24} fontSize="15" fontWeight="700" fill={C.texto}>{g.titulo}</text>
                      <line x1={g.cx} y1={Y.busGrupos} x2={g.cx} y2={g.frame.y} {...linea} />
                    </>
                  )}
                  {g.nodos.length === 0 && !g.frame && <text x={p.cx} y={Y.pcsSimple + 24} textAnchor="middle" fontSize="14" fill={C.suave}>Sin equipos en este piso</text>}
                  {g.nodos.length === 0 && g.frame && <text x={g.cx} y={Y.pcsGrupo + 24} textAnchor="middle" fontSize="13" fill={C.suave}>Sin computadoras</text>}
                  {g.hasta !== null && <line x1={g.cx} y1={g.frame ? g.frame.y : g.desde} x2={g.cx} y2={g.hasta} {...linea} />}
                  {g.buses.map((b, i) => <line key={i} x1={b.x1} y1={b.y} x2={b.x2} y2={b.y} {...linea} />)}
                  {g.nodos.map((n) => {
                    const on = n.e.estado === 'en_linea';
                    const col = (ESTADO[n.e.estado] ?? ESTADO.sin_conexion)[0];
                    const carga = on && viv[n.e.id]?.en_vivo ? nivel((viv[n.e.id].sube || 0) + (viv[n.e.id].baja || 0)) : 0;
                    return <line key={`l${n.e.id}`} className={on && anim ? 'flujo' : undefined} x1={n.x} y1={n.y - 26} x2={n.x} y2={n.y - 6}
                      stroke={col} strokeWidth={2.4 + carga * 0.7} strokeDasharray={on ? undefined : '4 4'} />;
                  })}
                  {anim && (
                    <g pointerEvents="none">
                      {g.nodos.map((n) => {
                        if (n.e.estado !== 'en_linea') return null;
                        const pts = rutaNodo(p, g, n);
                        const v = viv[n.e.id];
                        if (n.e.virtual) {
                          return [
                            <Paquetes key={`s${n.e.id}`} pts={pts} bps={totBaja} color={AZUL} adelante latido={false} />,
                            <Paquetes key={`r${n.e.id}`} pts={pts} bps={totSube} color={NARANJA} adelante={false} latido={nAgentes > 0} />,
                          ];
                        }
                        return [
                          <Paquetes key={`u${n.e.id}`} pts={pts} bps={v?.en_vivo ? v.sube : 0} color={NARANJA} adelante latido />,
                          <Paquetes key={`d${n.e.id}`} pts={pts} bps={v?.en_vivo ? v.baja : 0} color={AZUL} adelante={false} latido={false} />,
                        ];
                      })}
                    </g>
                  )}
                  {g.nodos.map((n) => <Nodo key={n.e.id} n={n} servidor={g.id === 'srv'} anim={anim} vivo={viv[n.e.id]}
                    totales={n.e.virtual ? { n: nAgentes, sube: totSube } : null} onAbrir={(id) => ir(`/estaciones/${id}`)} />)}
                </g>
              ))}
            </g>
          ))}
        </svg>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', padding: '8px 14px', borderTop: '1px solid #cbd5e1', fontSize: 12, color: C.texto, background: '#fff' }}>
        {Object.values(ESTADO).map(([c, t]) => <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: c }} />{t}</span>)}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: NARANJA }} />Datos que envía cada PC</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: AZUL }} />Datos que recibe</span>
        <span style={{ color: C.mant, fontWeight: 600 }}>! Riesgo de falla según el modelo (borde punteado)</span>
        <span style={{ color: C.suave }}>Clic en un equipo para abrir su ficha · más tráfico = más paquetes y más rápidos · se actualiza cada 3 s</span>
      </div>
    </div>
  );
}
