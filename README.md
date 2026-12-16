# even.tito

Una página por evento + lista de asistentes + control de puerta, para tocadas y fiestas independientes en Perú. Gratis, open source, sin comisiones.

## Cómo correrlo

Necesitas Node 22.23.4 o superior.

```sh
npm install
npm run dev
```

Abre http://localhost:4321/eventito/. En desarrollo se usa el mock de API (`PUBLIC_API_MOCK=1` en `.env.development`), así que no necesitas Apps Script.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Tests (Vitest) |
| `npm run check` | Revisión de tipos |
| `npm run build` | Build estático en `dist/` |
| `npm run preview` | Sirve el build localmente |

## Probar la app de puerta

- App: http://localhost:4321/eventito/puerta/#e=tocada-de-prueba&k=demo-puerta
- QRs para escanear: http://localhost:4321/eventito/demo-qrs/ (solo existe con `PUBLIC_API_MOCK=1`)

El service worker (abrir sin señal) solo está en el build: `npm run build` con `PUBLIC_API_MOCK=1` y luego `npm run preview`.

## Deploy

Cada push a `main` publica en GitHub Pages con GitHub Actions. La primera vez, activa en el repo: **Settings → Pages → Source: GitHub Actions**.

## Licencia

[MIT](LICENSE)
