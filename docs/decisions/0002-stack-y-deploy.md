# 0002 — Astro 7 estático en GitHub Pages

**Origen:** 💡 Supuesto del PO

## Contexto
Necesitamos hosting de costo $0, HTTPS para la cámara, poco JS para datos móviles y meta tags OG propios por evento (los links se comparten por WhatsApp e Instagram).

## Opciones
1. SPA: simple, pero sin OG por evento en el HTML inicial.
2. Astro 5: corre en Node 22.11, pero empezaría el proyecto dos versiones mayores atrás.
3. Astro 7: versión actual; requiere Node 22.23.4 o superior.

## Decisión
Astro 7 con output estático, Tailwind 4 y deploy a GitHub Pages con Actions bajo `/eventito`. Mientras no exista el backend (M2), el build publicado usa el mock de API.

## Evidencia
Principios 1 y 3 de `CLAUDE.md`, sección 2.
