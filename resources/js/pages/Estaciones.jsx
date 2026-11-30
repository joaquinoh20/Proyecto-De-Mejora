import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import AgregarMaquina from '../components/AgregarMaquina.jsx';
import SincronizarEquipo from '../components/SincronizarEquipo.jsx';
import TopologiaRed from '../components/TopologiaRed.jsx';
import { Cargando, Insignia, etiquetaEstado, etiquetaNivel, useApi } from '../ui.jsx';

const ESTADOS = [['en_linea', 'En línea'], ['sin_conexion', 'Sin conexión'], ['mantenimiento', 'En mantenimiento'], ['baja', 'De baja']];
const CAMPO = { display: 'grid', gap: 4, fontSize: '.8rem' };
const VACIO = { q: '', ubicacion: '', estado: '', proveedor: '' };

export default function Estaciones({ vista = 'red' }) {
  const { puede } = useAuth();
  const [f, setF] = useState(VACIO);
  const [aplicado, setAplicado] = useState(VACIO);
  const [agregando, setAgregando] = useState(false);
  const [sincronizando, setSincronizando] = useState(null);
  const qs = new URLSearchParams(Object.entries(aplicado).filter(([, v]) => v !== '')).toString();
  const { datos: d, recargar } = useApi(`/estaciones${qs ? `?${qs}` : ''}`, { cada: 5000 });
  const { datos: viv } = useApi('/rendimiento-resumen', { cada: 3000, activo: vista === 'red' });
  const cat = useRef({ ubicaciones: [], proveedores: [] });
  if (d) cat.current = { ubicaciones: d.ubicaciones ?? [], proveedores: d.proveedores ?? [] };

  const c = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const lista = d?.estaciones ?? [];

  return (
    <>
      <form className="fila-btn" onSubmit={(e) => { e.preventDefault(); setAplicado(f); }} style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={CAMPO}>Buscar<input type="search" placeholder="Código, host, marca…" {...c('q')} /></label>
        <label style={CAMPO}>Ubicación
          <select {...c('ubicacion')}><option value="">Todas</option>{cat.current.ubicaciones.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></label>
        <label style={CAMPO}>Estado
          <select {...c('estado')}><option value="">Todos</option>{ESTADOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label style={CAMPO}>Proveedor
          <select {...c('proveedor')}><option value="">Todos</option>{cat.current.proveedores.map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}</select></label>
        <button className="btn" type="submit">Filtrar</button>
        {puede('estaciones.editar') && <button className="btn pri" type="button" onClick={() => setAgregando(true)}>Agregar máquina</button>}
              </form>

      <AgregarMaquina abierto={agregando} onCerrar={() => setAgregando(false)} onCreada={(id) => { setAgregando(false); setSincronizando(id); recargar(true); }} />
      <SincronizarEquipo id={sincronizando} onCerrar={() => { setSincronizando(null); recargar(true); }} />

      {!d ? <Cargando /> : vista === 'red' ? (
        <section className="panel mt" aria-label="Arquitectura de red">
          {!lista.length && <p className="vacio">Aún no hay máquinas. Usa «Agregar máquina»: cada una aparecerá aquí, ordenada en el switch de su piso.</p>}
          <TopologiaRed estaciones={lista} ubicaciones={d.ubicaciones} vivo={viv?.estaciones} />
        </section>
      ) : (
        <section className="panel mt">
          <div className="tw"><table>
            <thead><tr><th>Activo</th><th>Host</th><th>Ubicación</th><th>Equipo</th><th>CPU · RAM · Disco</th><th>Proveedor</th><th>Estado</th><th>Riesgo (7 d)</th></tr></thead>
            <tbody>
              {lista.map((e) => {
                const [et, ec] = etiquetaEstado(e.estado);
                const nv = e.nivel ? etiquetaNivel(e.nivel) : null;
                return (
                  <tr key={e.id}>
                    <td><Link to={`/estaciones/${e.id}`}><strong>{e.codigo_activo}</strong></Link></td>
                    <td>{e.nombre_host}</td>
                    <td>{e.ubicacion}</td>
                    <td>{`${e.marca ?? ''} ${e.modelo ?? ''}`.trim() || '—'}</td>
                    <td>{e.cpu_modelo ?? '—'}<br /><span className="t2 peq">{e.ram_gb ?? '—'} GB · {e.disco_gb ?? '—'} GB {e.disco_tipo ?? ''}</span></td>
                    <td>{e.proveedor ?? '—'}</td>
                    <td><Insignia texto={et} clase={ec} /></td>
                    <td>{nv ? <Insignia texto={`${Math.round(e.prob_falla * 100)} % · ${nv[0]}`} clase={nv[1]} /> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </section>
      )}
      <p className="t2 peq">{lista.length} {lista.length === 1 ? 'estación' : 'estaciones'}.</p>
    </>
  );
}
