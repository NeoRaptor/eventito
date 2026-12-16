# 0005 — El link de puerta identifica el evento

**Origen:** 💡 Supuesto del PO

## Contexto
Hay un Apps Script por organizador y su URL está en `events.json`. Con `/puerta#k=<token>` la app no sabe a cuál conectarse.

## Opciones
1. Probar el token contra todas las `apiUrl`: filtra el token a otros organizadores.
2. Poner la `apiUrl` en el link: cualquiera podría armar un link que apunte la app a otro servidor.
3. Poner el `slug` en el hash y resolver la `apiUrl` con `events.json`.

## Decisión
Opción 3: `/puerta/#e=<slug>&k=<token>`. La app guarda ambos en el celular y limpia el hash.

## Evidencia
Arquitectura de `CLAUDE.md`, secciones 4 y 6.
