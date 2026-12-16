# 0004 — `client_id` y `at` en las acciones de puerta

**Origen:** 💡 Supuesto del PO

## Contexto
Las acciones de puerta se encolan y pueden subir horas después. Además, la señal puede caerse después de que el servidor procesó una acción y antes de que llegue la respuesta, y entonces el celular reintenta.

## Opciones
1. Enviar solo los datos de la acción: un reintento duplica ventas y el ingreso queda con la hora en que volvió la señal.
2. Deduplicar en el servidor por nombre o DNI: falla con homónimos y con ventas sin DNI.
3. Que el celular genere un `client_id` por acción y envíe la hora real en `at`.

## Decisión
Opción 3. El backend (M2) debe:
- recordar el resultado de cada `client_id` y devolver ese mismo resultado si llega otra vez;
- usar `at` como `check_in_at` (y `validada_at` en ventas de puerta) cuando sea una fecha válida.

## Evidencia
Principio 4 de `CLAUDE.md`. Cubierto por tests en `src/lib/offline.test.ts`.
