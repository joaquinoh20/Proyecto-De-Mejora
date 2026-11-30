import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import '../../css/menu.css';

/**
 * Menú por módulos. Cada módulo agrupa submódulos con un mismo propósito:
 *  - Monitoreo con IA: ver el estado y actuar sobre el riesgo.
 *  - Estaciones: administrar las máquinas (red, inventario, pantallas).
 *  - Reportes y registros: consultar lo que pasó.
 *  - Administración: quién entra y qué reglas rigen.
 * Cada submódulo: [ruta, etiqueta, permiso, exacto, prefijos-que-lo-marcan-activo]
 */
export const MODULOS = [
  { id: 'ia', nombre: 'Monitoreo con IA', icono: '◉', base: ['/monitoreo'], raiz: true, hijos: [
    ['/', 'Panel general', 'dashboard.ver', true],
    ['/monitoreo/riesgo', 'Riesgo de falla (ML)', 'dashboard.ver'],
    ['/monitoreo/alertas', 'Alertas tempranas', 'dashboard.ver'],
  ] },
  { id: 'est', nombre: 'Estaciones', icono: '▣', base: ['/estaciones', '/pantallas'], hijos: [
    ['/estaciones/red', 'Arquitectura de red', 'estaciones.ver'],
    ['/estaciones/inventario', 'Inventario de equipos', 'estaciones.ver'],
    ['/pantallas', 'Pantallas en vivo', 'pantallas.ver'],
    ['/estaciones/historial-reportes', 'Historial de reportes', 'reportes.ver'],
    ['/estaciones/nueva', 'Registrar estación', 'estaciones.editar'],
  ] },
  { id: 'rep', nombre: 'Reportes y registros', icono: '▤', base: ['/reportes', '/historial'], hijos: [
    ['/reportes', 'Reporte diario', 'reportes.ver', true],
    ['/historial', 'Historial de movimientos', 'historial.ver'],
  ] },
  { id: 'adm', nombre: 'Administración', icono: '⚙', base: ['/politicas', '/usuarios', '/auditoria'], hijos: [
    ['/politicas', 'Políticas de seguridad', 'politicas.ver'],
    ['/usuarios', 'Usuarios y roles', 'usuarios.gestionar'],
    ['/auditoria', 'Auditoría', 'auditoria.ver'],
  ] },
];

function moduloActivo(ruta) {
  if (ruta === '/') return 'ia';
  return MODULOS.find((m) => m.base.some((b) => ruta === b || ruta.startsWith(b + '/')))?.id;
}

function leerAbiertos() {
  try { return JSON.parse(localStorage.getItem('alfavia_menu') || '[]'); } catch { return []; }
}

export default function Layout({ titulo, children }) {
  const { usuario, puede, salir, cambiarTema } = useAuth();
  const ir = useNavigate();
  const { pathname } = useLocation();
  const activo = moduloActivo(pathname);
  const [abiertos, setAbiertos] = useState(leerAbiertos);

  useEffect(() => { if (titulo) document.title = `${titulo} · CCB Monitoreo`; }, [titulo]);
  useEffect(() => {
    if (activo && !abiertos.includes(activo)) setAbiertos((a) => [...a, activo]);
  }, [activo]); // eslint-disable-line react-hooks/exhaustive-deps

  function alternar(id) {
    setAbiertos((a) => {
      const n = a.includes(id) ? a.filter((x) => x !== id) : [...a, id];
      try { localStorage.setItem('alfavia_menu', JSON.stringify(n)); } catch { /* sin almacenamiento */ }
      return n;
    });
  }

  const modulos = MODULOS
    .map((m) => ({ ...m, hijos: m.hijos.filter(([, , perm]) => puede(perm)) }))
    .filter((m) => m.hijos.length);
  const actual = modulos.find((m) => m.id === activo);

  return (
    <>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <div className="app">
        <aside className="lado">
          <Link className="marca" to="/"><img src="/img/logo-ccb.png" alt="CCB Constructora" width="104" height="46" /></Link>
          <nav className="menu menu-mod" aria-label="Principal">
            {modulos.map((m) => {
              const abierto = abiertos.includes(m.id) || m.id === activo;
              return (
                <div key={m.id} className={`mod${m.id === activo ? ' mod-activo' : ''}`}>
                  <button type="button" className="mod-cab" aria-expanded={abierto} aria-controls={`mod-${m.id}`} onClick={() => alternar(m.id)}>
                    <span className="mod-ico" aria-hidden="true">{m.icono}</span>
                    <span className="mod-nom">{m.nombre}</span>
                    <span className="mod-fl" aria-hidden="true">{abierto ? '▾' : '▸'}</span>
                  </button>
                  {abierto && (
                    <div className="mod-sub" id={`mod-${m.id}`}>
                      {m.hijos.map(([ruta, et, , exacto]) => (
                        <NavLink key={ruta} to={ruta} end={!!exacto} className={({ isActive }) => (isActive ? 'activo' : undefined)}>{et}</NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="lado-pie">
            <div className="tema" role="group" aria-label="Apariencia">
              {[['auto', 'Auto'], ['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([t, et]) => (
                <button key={t} type="button" aria-pressed={usuario.tema === t} onClick={() => cambiarTema(t)}>{et}</button>
              ))}
            </div>
            <div className="yo"><strong>{usuario.nombre_completo}</strong><span>{usuario.rol}</span></div>
            <Link className="enlace-lado" to="/cuenta">Mi cuenta</Link>
            <button className="enlace-lado" type="button" onClick={async () => { await salir(); ir('/login'); }}>Cerrar sesión</button>
          </div>
        </aside>
        <main className="principal" id="contenido">
          {actual && (
            <p className="migas">{actual.nombre}</p>
          )}
          {titulo && <header className="encabezado"><h1>{titulo}</h1></header>}
          {actual && actual.hijos.length > 1 && (
            <nav className="pestanas" aria-label={`Submódulos de ${actual.nombre}`}>
              {actual.hijos.map(([ruta, et, , exacto]) => (
                <NavLink key={ruta} to={ruta} end={!!exacto} aria-current={undefined}
                  className={({ isActive }) => (isActive ? 'sub-activa' : undefined)}>{et}</NavLink>
              ))}
            </nav>
          )}
          {children}
        </main>
      </div>
    </>
  );
}
