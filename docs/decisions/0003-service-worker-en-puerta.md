# 0003 — Service worker para la app de puerta

**Origen:** 💡 Supuesto del PO

## Contexto
La puerta debe funcionar sin señal. Guardar la lista y la cola en el celular no basta: GitHub Pages necesita red para servir la página, así que una recarga (o Android cerrando la pestaña) dejaría la app sin abrir.

## Opciones
1. Sin service worker: menos piezas, pero la app no reabre sin señal.
2. Workbox o un plugin de PWA: resuelve más de lo que necesitamos y agrega una dependencia.
3. Service worker propio, limitado a `/puerta/`, con la lista de archivos generada en el build.

## Decisión
Opción 3. Estrategia *cache first*: con mala señal, esperar a la red es peor que mostrar la versión anterior. Una versión nueva se descarga en segundo plano y se ve al volver a abrir.

## Evidencia
La puerta se controla con lista impresa o celular (4/4) y el principio 4 de `CLAUDE.md`. Falta validarlo en un evento real.
