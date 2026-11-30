-- =====================================================================
-- AlfaVía · Paso a datos reales
-- 1) Crea la tabla del rendimiento en vivo.
-- 2) Borra SOLO los datos de demostración (las 25 estaciones PC-001..PC-025 de ejemplo, su historial,
--    sus componentes, los proveedores ficticios y los usuarios de prueba @alfavia.example).
--    NO borra: tu usuario, roles, permisos, políticas, pisos ni las máquinas que agregaste tú.
-- Ejecutar UNA vez en pgAdmin sobre la base Alfavia_monitoreo.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS estacion_rendimiento (
    estacion_id    integer PRIMARY KEY REFERENCES estaciones(id) ON DELETE CASCADE,
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    rendimiento    jsonb NOT NULL DEFAULT '{}'::jsonb,
    hardware       jsonb
);

-- Estaciones de demostración: las que tienen el token de ejemplo «demo-token-<codigo>»
CREATE TEMP TABLE _demo ON COMMIT DROP AS
SELECT id FROM estaciones
 WHERE agente_token_hash = encode(sha256(('demo-token-' || codigo_activo)::bytea), 'hex');

DELETE FROM resumenes_ia WHERE estacion_id IN (SELECT id FROM _demo) OR tipo IN ('ingreso', 'reporte');
DELETE FROM componentes  WHERE estacion_id IN (SELECT id FROM _demo);
DELETE FROM estaciones   WHERE id IN (SELECT id FROM _demo);   -- el resto se borra en cascada (telemetría, fallas, alertas...)

-- Registros que no dependen de una estación y eran de la demostración
DELETE FROM alertas WHERE estacion_id IS NULL AND tipo <> 'seguridad';
DELETE FROM proveedores p
 WHERE p.ruc LIKE '2099999900%' AND NOT EXISTS (SELECT 1 FROM estaciones e WHERE e.proveedor_id = p.id)
   AND NOT EXISTS (SELECT 1 FROM componentes c WHERE c.proveedor_id = p.id);
DELETE FROM usuarios WHERE correo LIKE '%@alfavia.example'
   AND EXISTS (SELECT 1 FROM usuarios WHERE correo IS NULL OR correo NOT LIKE '%@alfavia.example')   -- solo si ya existe tu propio usuario
   AND usuario IN ('carlos.mendoza#alfavia', 'lucia.torres#alfavia', 'diego.quispe#alfavia', 'admin', 'jmonitoreo', 'isistemas');

COMMIT;

-- Comprobación: debe quedar en 0 (o solo las máquinas que tú agregaste)
SELECT count(*) AS estaciones_restantes FROM estaciones;
