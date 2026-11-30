<?php
declare(strict_types=1);

namespace App\Servicios;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB as Laravel;

/**
 * Inventario de archivos (solo nombre, tipo, tamaño y fecha; nunca el contenido).
 * Se pide una ruta, el agente la lista en su próximo latido y sube el resultado.
 * Una sola solicitud pendiente por estación; se descarta si el agente tarda más de 2 minutos.
 */
final class Listados
{
    private static function tabla(): void
    {
        Cache::remember('alfavia_tabla_listados', 3600, function () {
            Laravel::statement("CREATE TABLE IF NOT EXISTS estacion_listados (
                estacion_id   integer PRIMARY KEY REFERENCES estaciones(id) ON DELETE CASCADE,
                ruta          text NOT NULL,
                solicitado_en timestamptz NOT NULL DEFAULT now(),
                resultado     jsonb,
                error         text,
                resuelto_en   timestamptz)");
            return true;
        });
    }

    public static function solicitar(int $estacionId, string $ruta): void
    {
        self::tabla();
        Db::ejecutar(
            'INSERT INTO estacion_listados (estacion_id, ruta, solicitado_en, resultado, error, resuelto_en)
             VALUES (:e, :r, now(), NULL, NULL, NULL)
             ON CONFLICT (estacion_id) DO UPDATE SET ruta = :r2, solicitado_en = now(), resultado = NULL, error = NULL, resuelto_en = NULL',
            ['e' => $estacionId, 'r' => $ruta, 'r2' => $ruta]
        );
    }

    /** Ruta pendiente de listar (pedida hace menos de 2 minutos y aún sin respuesta del agente). */
    public static function pendiente(int $estacionId): ?string
    {
        self::tabla();
        $f = Db::fila(
            "SELECT ruta FROM estacion_listados
              WHERE estacion_id = :e AND resultado IS NULL AND error IS NULL
                AND solicitado_en > now() - interval '2 minutes'",
            ['e' => $estacionId]
        );
        return $f['ruta'] ?? null;
    }

    /** Guarda lo que mandó el agente, solo si corresponde a la ruta que se le pidió (evita respuestas viejas). */
    public static function guardarResultado(int $estacionId, string $ruta, ?array $items, ?string $error): void
    {
        self::tabla();
        $f = Db::fila('SELECT ruta FROM estacion_listados WHERE estacion_id = :e', ['e' => $estacionId]);
        if (!$f || $f['ruta'] !== $ruta) {
            return;
        }
        Db::ejecutar(
            'UPDATE estacion_listados SET resultado = CAST(:r AS jsonb), error = :er, resuelto_en = now() WHERE estacion_id = :e',
            ['e' => $estacionId, 'r' => $items !== null ? json_encode($items, JSON_UNESCAPED_UNICODE) : null, 'er' => $error]
        );
    }

    public static function estado(int $estacionId): ?array
    {
        self::tabla();
        $f = Db::fila('SELECT ruta, resultado, error FROM estacion_listados WHERE estacion_id = :e', ['e' => $estacionId]);
        if (!$f) {
            return null;
        }
        return [
            'ruta' => $f['ruta'],
            'items' => $f['resultado'] !== null ? json_decode((string) $f['resultado'], true) : null,
            'error' => $f['error'],
            'listo' => $f['resultado'] !== null || $f['error'] !== null,
        ];
    }
}
