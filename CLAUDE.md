# even.tito — CLAUDE.md

> Una página por evento + lista de asistentes + control de puerta, para tocadas y fiestas independientes en Perú.
> Gratis, open source, sin comisiones. Los datos viven en la hoja de cálculo del organizador.

Este archivo es la fuente de verdad del proyecto para Claude Code. Léelo completo antes de cada tarea.

---

## 1. Contexto y evidencia

Proyecto de portafolio de Eber Alegria (Product/UI-UX Designer, PO del proyecto). Basado en 4–5 entrevistas a organizadores de Trujillo, Chiclayo y Lima (nov 2026). Hallazgos que justifican el alcance:

| Hallazgo | Evidencia |
|---|---|
| Rechazan ticketeras por comisión | 4/4 |
| Su fuente de verdad es una hoja de cálculo o lista | 4/4 |
| La venta manual por DM/WhatsApp (QR, captura, anotar) desgasta | 4/4 |
| Les preguntan info que ya está publicada | 4/4 |
| La puerta se controla con lista impresa o celular | 4/4 |
| Fraude con capturas | 1/4, leve → no sobre-diseñar seguridad |
| Horario público necesario | 2/4 → debe ser opcional |
| Varias personas necesitan la lista (puerta, seguridad, inversionista) | 1/4, fuerte |
| No quieren exponer números de venta | 1/4, fuerte → métricas privadas |

## 2. Principios de diseño (no negociables)

1. **Costo $0 para todos.** Sin servidores pagados, sin pasarela de pagos, sin comisiones.
2. **Los datos son del organizador.** Viven en *su* Google Sheet y *su* Drive. Este repo nunca guarda datos personales (DNI, nombres, teléfonos).
3. **Mobile-first, datos móviles.** Diseñar a 360px. Página pública con menos de 100 KB de JS.
4. **Funciona sin señal en la puerta.** La app de puerta descarga la lista y sincroniza después.
5. **Apoyar a la persona en la puerta, no reemplazarla.** Acciones de 1–2 toques, texto grande y alto contraste.
6. **Todo configurable.** "Cada organizador es un mundo": horario, tramos, campos requeridos y FAQ son opcionales.
7. **Nunca reemplazar su red de seguridad.** Siempre se puede imprimir la lista.

## 3. Alcance

### MVP (dentro)
- **Página pública del evento:** flyer, fecha, hora de puertas, local + botón de Maps, lineup y horario (opcional), precios por tramos (opcional), FAQ y normas, aviso de cambios, botón de compra/registro, agregar al calendario (.ics), compartir.
- **Registro / preventa:** formulario → instrucciones de pago Yape/Plin (número, titular, QR, monto exacto, copiar) → código de operación + captura opcional → fila en la hoja con estado `pendiente`. Evento gratuito = registro sin pago.
- **Panel del organizador:** lista de pendientes, validar o rechazar, botón "Enviar entrada por WhatsApp" (link `wa.me` con mensaje prellenado y link de la entrada).
- **Entrada digital:** página con QR único (ID aleatorio), nombre, evento y estado. Guardar como imagen.
- **App de puerta:**
  - Escanear QR con la cámara → ✅ verde / ⚠️ "ya ingresó a las 22:14" / ❌ no válida o pendiente.
  - Buscar por DNI o nombre (teclado numérico grande) → marcar ingreso.
  - **+ Venta en puerta** en menos de 10 s: nombre, DNI (según config), monto, método (Yape/Plin/efectivo).
  - Modo sin señal: cola local de acciones + sincronización.
  - Imprimir lista.

### Fuera del MVP (backlog, no implementar)
Pasarela de pago, facturación/boletas, generador de posts para IG, agenda de la escena, perfil de organizador con varios eventos, convocatoria de artistas, métricas avanzadas, multi-dispositivo en puerta sin señal (en el MVP: 1 dispositivo de puerta recomendado).

## 4. Arquitectura

```
┌──────────────────────────┐        fetch (text/plain JSON)       ┌─────────────────────────────┐
│  GitHub Pages (estático) │  ─────────────────────────────────▶  │ Google Apps Script (web app)│
│  Astro + Tailwind        │                                       │ ligado a la Sheet del org.  │
│  /e/[slug]  página evento│  ◀─────────────────────────────────  │  doGet / doPost → acciones  │
│  /e/[slug]/registro      │                                       └──────────────┬──────────────┘
│  /t#<ticketId>  entrada  │                                                      │
│  /admin#k=<token>        │                                       ┌──────────────▼──────────────┐
│  /puerta#k=<token>       │                                       │ Google Sheet del organizador│
└──────────────────────────┘                                       │ tabs: Config, Asistentes,   │
                                                                   │ Log  + carpeta Drive capturas│
                                                                   └─────────────────────────────┘
```

- **Frontend:** Astro (output estático) + Tailwind + TypeScript. Islas de cliente solo donde hace falta (formulario, admin, puerta, entrada). Sin framework pesado: vanilla TS o Preact si se justifica.
- **Rutas de eventos:** generadas en build desde `events.json` (`slug`, `apiUrl`, datos para OG/preview). Así cada evento tiene **meta tags OG propios**, clave porque los links se comparten por WhatsApp e Instagram.
- **Datos dinámicos** (precios, aviso, lineup): se leen de la API en el cliente, con los datos del build como fallback.
- **Backend:** un proyecto Apps Script **por organizador**, ligado a una copia de la Sheet plantilla (`/apps-script`). Desplegado como Web App ("Ejecutar como: yo", "Acceso: cualquiera").
- **Deploy:** GitHub Actions → GitHub Pages. HTTPS incluido, necesario para la cámara.
- **Librerías:** `html5-qrcode` (escáner), `qrcode` (generar QR), `idb-keyval` o `localStorage` (cola offline). Nada más sin justificarlo.

### Restricciones técnicas de Apps Script (respetar siempre)
- **CORS:** usar solo *simple requests*: `POST` con `Content-Type: text/plain;charset=utf-8` y body JSON como string, sin headers custom. Seguir redirects (`redirect: "follow"`).
- **Concurrencia:** toda escritura dentro de `LockService.getScriptLock()`.
- **Latencia:** 1–3 s por llamada. La UI debe ser optimista y mostrar estados de carga.
- **Capturas:** comprimir en el cliente (JPEG, máx. 1280px, menos de 400 KB), enviar en base64 y guardar en una carpeta de Drive. En la hoja solo va la URL.

## 5. Modelo de datos (Google Sheet plantilla)

### Tab `Config` (clave | valor)
`nombre_evento`, `slug`, `fecha` (ISO), `hora_puertas`, `local`, `direccion`, `maps_url`, `flyer_url`, `tipo_evento` (`concierto` | `fiesta` | `otro`), `mostrar_horario` (bool), `lineup` (JSON: `[{nombre, hora?}]`), `tramos` (JSON: `[{nombre, precio, hasta, stock?}]`; vacío = gratis), `precio_puerta`, `yape_numero`, `yape_titular`, `plin_numero`, `qr_pago_url`, `whatsapp_org`, `campos_requeridos` (JSON: `["nombres","dni","edad","telefono"]`), `pedir_captura` (bool), `permite_menores` (bool → pide adulto responsable), `faq` (JSON: `[{p, r}]`), `normas` (texto), `aviso` (texto; vacío = sin aviso), `mostrar_stock` (bool, default **false**).

### Tab `Asistentes` (una fila = una entrada = una persona)
| columna | tipo | notas |
|---|---|---|
| `id` | string | 16+ caracteres aleatorios (crypto), es el QR |
| `creado_at` | ISO | |
| `nombres` | string | |
| `dni` | string | 8 dígitos; opcional según config |
| `edad` | number | opcional |
| `adulto_responsable` | string | si es menor |
| `telefono` | string | para WhatsApp |
| `tipo` | enum | `preventa` \| `puerta` \| `cortesia` \| `gratis` |
| `tramo` | string | |
| `monto` | number | |
| `metodo` | enum | `yape` \| `plin` \| `efectivo` \| `otro` \| `-` |
| `codigo_operacion` | string | |
| `captura_url` | string | |
| `grupo_id` | string | si una persona registra a varias |
| `estado` | enum | `pendiente` \| `validada` \| `rechazada` |
| `validada_at` / `validada_por` | | |
| `check_in_at` / `check_in_por` | | vacío = no ingresó; el primero en marcar gana |
| `notas` | string | |

### Tab `Log`
Append-only: `at`, `rol`, `accion`, `id`, `detalle`. Sirve para auditar y para el case study.

### Script Properties
`ADMIN_TOKEN`, `PUERTA_TOKEN` (aleatorios, se generan en el setup), `DRIVE_FOLDER_ID`.

## 6. API (Apps Script `doPost`, body `{action, token?, ...}`)

| acción | rol | devuelve | notas |
|---|---|---|---|
| `getEvent` | público | config pública | nunca datos de asistentes; stock solo si `mostrar_stock` |
| `register` | público | `{ids, estado}` | valida campos según config; honeypot anti-spam; acepta N personas (`grupo_id`) |
| `getTicket` | público | `{evento, nombre_corto, estado, check_in}` | por id; **sin DNI**; nombre como "Eber A." |
| `listPending` | admin | filas pendientes | |
| `validate` / `reject` | admin | fila | |
| `syncList` | admin, puerta | `{id, nombres, dni, estado, tipo, check_in_at}[]` + `serverTime` | para el modo offline |
| `checkIn` | puerta | `{ok, ya_ingreso_at?}` | por `id` o `dni`; idempotente |
| `doorSale` | puerta | fila nueva (estado `validada`, `check_in` inmediato) | |
| `batch` | puerta | resultados | aplica la cola offline en orden |

Respuesta estándar: `{ ok: boolean, data?, error?: { code, message } }`. Mensajes de error en español claro.

`checkIn`, `doorSale` y cada acción dentro de `batch` llevan `client_id` (generado en el celular; si se repite, se devuelve el resultado original) y `at` (ISO, hora real de la acción). Ver `docs/decisions/0004`.

**Tokens:** viajan en el *hash* de la URL (`/puerta/#e=<slug>&k=...`, ver `docs/decisions/0005`), así no quedan en logs. El frontend los guarda en `localStorage` y limpia el hash. Admin puede todo; puerta solo `syncList`, `checkIn` y `doorSale`.

## 7. Pantallas y UX

- **Idioma:** español de Perú, tuteo, cercano y sin jerga técnica ("Ya ingresó", no "Ticket redeemed").
- **Accesibilidad:** áreas táctiles de 48px como mínimo, contraste AA, foco visible, labels reales.
- **Página del evento:** jerarquía fecha → lugar → precio/CTA. CTA fijo abajo en móvil. Aviso de cambios como banner arriba si existe.
- **Registro:** 1 pantalla de datos → 1 de pago → confirmación con "Enviar comprobante por WhatsApp" como respaldo. Montos con botón copiar.
- **Puerta:** **modo oscuro por defecto** (locales oscuros), texto de 20px+, feedback de pantalla completa en color (verde/ámbar/rojo) + vibración. Indicador de "Sin señal · 3 pendientes de sincronizar" siempre visible.
- **Entrada:** QR grande, brillo alto, nombre del evento y "Muéstralo en la puerta".
- **Personalización por evento:** color de acento + flyer. Nada más en el MVP.

## 8. Estructura del repo

```
/                  Astro app
  src/pages/       index, e/[slug]/index, e/[slug]/registro, t, admin, puerta
  src/components/
  src/lib/api.ts   cliente de la API (+ mock)
  src/lib/offline.ts
  src/data/events.json
/apps-script/      Code.gs, appsscript.json, SETUP.md (paso a paso con capturas)
/docs/
  decisions/       ADRs: 0001-apps-script-como-backend.md, ...
  research/        resumen anónimo de hallazgos (sin nombres reales)
/.github/workflows/deploy.yml
```

## 9. Desarrollo local

- `PUBLIC_API_MOCK=1` → `src/lib/api.ts` usa un mock en memoria con datos de demo (evento "Tocada de prueba", ~40 asistentes). **Todo el frontend debe poder desarrollarse sin Apps Script.**
- Tests: Vitest para `lib/` (validaciones, cola offline, parseo de config). Agregar tests al tocar lógica.
- Antes de cerrar una tarea: `npm run build` sin errores + revisar a 360px.

## 10. Orden de trabajo (milestones)

1. **M0 – Base:** Astro + Tailwind + TS, deploy a GitHub Pages con Actions, `events.json`, mock de API.
2. **M1 – Puerta (lo más riesgoso):** escáner QR, búsqueda por DNI, venta en puerta, modo offline, imprimir lista. Con mock.
3. **M2 – Backend:** `Code.gs` con todas las acciones + Sheet plantilla + `SETUP.md`. Conectar la puerta a la API real.
4. **M3 – Página del evento** desde config (+ OG tags, .ics, compartir).
5. **M4 – Registro / preventa** + subida de captura.
6. **M5 – Admin:** validar o rechazar + enviar entrada por WhatsApp.
7. **M6 – Entrada digital** con QR.
8. **M7 – Pulido:** a11y, Lighthouse móvil de 90+, README bilingüe, video demo, datos de ejemplo.

Trabajar un milestone a la vez. Al terminar cada uno: resumen corto de lo hecho, decisiones tomadas y qué probar a mano.

## 11. Convenciones

- Código, nombres de variables y commits en **inglés**. Textos de UI y docs de usuario en **español**.
- Commits pequeños, estilo Conventional Commits (`feat(door): offline queue`).
- Si una decisión cambia la arquitectura o el alcance: **preguntar antes** y luego registrarla como ADR en `docs/decisions/`.
- No agregar dependencias sin justificarlas en una línea.
- Nunca commitear datos reales, URLs de Apps Script reales de terceros ni tokens.

## 12. Para el case study

Registrar en `docs/decisions/` cada decisión relevante con: contexto → opciones → decisión → evidencia (link al hallazgo). Etiquetar el origen de cada decisión:
- ✅ **Evidencia:** entrevistas.
- 💡 **Supuesto del PO:** experiencia de Eber como asistente.
- 🧪 **Validado:** test de usabilidad o piloto.
