import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Cargando } from '../ui.jsx';

function formatoTamano(b) {
  if (b === null || b === undefined) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = b;
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i > 0 && n < 10 ? 1 : 0)} ${u[i]}`;
}

function unirRuta(base, nombre) {
  if (!base) return nombre; // nombre ya viene como "C:\\"
  return base.replace(/\\$/, '') + '\\' + nombre;
}

/**
 * Inventario de archivos de la PC: solo nombre, tipo, tamaño y fecha.
 * No hay forma de abrir, ver ni descargar el contenido de ningún archivo.
 */
export default function ArchivosDisco({ id }) {
  const [ruta, setRuta] = useState('');
  const [cargando, setCargando] = useState(true);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const temporizador = useRef(null);
  const vivo = useRef(true);

  function sondear(rutaPedida, intentos) {
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(async () => {
      if (!vivo.current) return;
      const x = await api(`/estaciones/${id}/listado`, { actividad: false });
      const l = x.listado;
      if (l && l.ruta === rutaPedida && l.listo) {
        setCargando(false);
        if (l.error) { setError(l.error); setItems(null); } else { setItems(l.items || []); setError(null); }
      } else if (intentos < 14) {
        sondear(rutaPedida, intentos + 1);
      } else {
        setCargando(false);
        setError('La PC no respondió a tiempo. Puedes intentarlo de nuevo.');
      }
    }, 1500);
  }

  async function pedir(r) {
    setRuta(r);
    setCargando(true);
    setItems(null);
    setError(null);
    const x = await api(`/estaciones/${id}/listado`, { datos: { ruta: r } });
    if (!x.ok) { setCargando(false); setError(x.error || 'No se pudo pedir el listado.'); return; }
    sondear(r, 0);
  }

  useEffect(() => {
    vivo.current = true;
    pedir('');
    return () => { vivo.current = false; clearTimeout(temporizador.current); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const partes = ruta ? ruta.replace(/\\$/, '').split('\\').filter(Boolean) : [];

  return (
    <section className="panel mt" aria-labelledby="t-archivos">
      <h2 id="t-archivos">Archivos del disco</h2>
      <p className="t2 peq">Solo nombre, tipo, tamaño y fecha de modificación. No se abre, no se ve ni se descarga el contenido de ningún archivo.</p>
      <div className="fila-btn">
        <button className="btn peq" type="button" onClick={() => pedir('')} disabled={!ruta}>Unidades</button>
        {partes.map((p, i) => (
          <button key={i} className="btn peq" type="button" onClick={() => pedir(partes.slice(0, i + 1).join('\\') + '\\')} disabled={i === partes.length - 1}>
            {p}
          </button>
        ))}
      </div>
      {cargando && <Cargando />}
      {error && <p className="vacio">{error}</p>}
      {items && (
        <div className="tw mt">
          <table>
            <thead><tr><th>Nombre</th><th>Tipo</th><th>Tamaño</th><th>Modificado</th></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.nombre}>
                  <td>
                    {it.tipo === 'carpeta' || it.tipo === 'unidad'
                      ? <button className="btn peq" type="button" onClick={() => pedir(unirRuta(ruta, it.nombre))}>📁 {it.nombre}</button>
                      : <span>📄 {it.nombre}</span>}
                  </td>
                  <td>{it.tipo}</td>
                  <td>{formatoTamano(it.tamano)}</td>
                  <td>{it.modificado ?? '—'}</td>
                </tr>
              ))}
              {!items.length && <tr><td colSpan={4} className="vacio">Carpeta vacía.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
