<?php
declare(strict_types=1);

namespace App\Servicios;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB as Laravel;

/**
 * Órdenes remotas para el agente (por ahora, apagar el equipo).
 * Una sola orden pendiente por estación: se entrega una vez en el siguiente latido y queda marcada.
 */
final class Comandos
{
    private static function tabla(): void
    {
        Cache::remember('alfavia_tabla_comandos', 3600, function () {
            Laravel::statement("CREATE TABLE IF NOT EXISTS estacion_comandos (
                estacion_id  integer PRIMARY KEY REFERENCES estaciones(id) ON DELETE CASCADE,
                tipo         text NOT NULL,
                creado_por   integer,
                creado_en    timestamptz NOT NULL DEFAULT now(),
                entregado_en timestamptz)");
            return true;
        });
    }

    /** Deja una orden pendiente para la estación (reemplaza cualquier orden anterior sin entregar). */
    public static function solicitar(int $estacionId, string $tipo, ?int $usuarioId): void
    {
        self::tabla();
        Db::ejecutar(
            'INSERT INTO estacion_comandos (estacion_id, tipo, creado_por, creado_en, entregado_en)
             VALUES (:e, :t, :u, now(), NULL)
             ON CONFLICT (estacion_id) DO UPDATE SET tipo = :t2, creado_por = :u2, creado_en = now(), entregado_en = NULL',
            ['e' => $estacionId, 't' => $tipo, 'u' => $usuarioId, 't2' => $tipo, 'u2' => $usuarioId]
        );
    }

    /** Quita la orden pendiente de esa estación, si aún no se entregó. */
    public static function cancelar(int $estacionId): bool
    {
        self::tabla();
        return Db::ejecutar('DELETE FROM estacion_comandos WHERE estacion_id = :e AND entregado_en IS NULL', ['e' => $estacionId]) > 0;
    }

    /** La orden pendiente de esa estación (null si no hay, o ya se entregó). */
    public static function pendiente(int $estacionId): ?string
    {
        self::tabla();
        $f = Db::fila('SELECT tipo FROM estacion_comandos WHERE estacion_id = :e AND entregado_en IS NULL', ['e' => $estacionId]);
        return $f['tipo'] ?? null;
    }

    /** Para que el panel muestre «apagado pendiente» aunque aún no se haya entregado al agente. */
    public static function estado(int $estacionId): ?array
    {
        self::tabla();
        $f = Db::fila('SELECT tipo, entregado_en FROM estacion_comandos WHERE estacion_id = :e', ['e' => $estacionId]);
        return $f ? ['tipo' => $f['tipo'], 'entregado' => $f['entregado_en'] !== null] : null;
    }

    /** Marca la orden como entregada (se incluyó en la respuesta del latido); no se repite. */
    public static function marcarEntregado(int $estacionId): void
    {
        Db::ejecutar('UPDATE estacion_comandos SET entregado_en = now() WHERE estacion_id = :e AND entregado_en IS NULL', ['e' => $estacionId]);
    }
}
