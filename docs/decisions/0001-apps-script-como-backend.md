# 0001 — Apps Script como backend

**Origen:** ✅ Evidencia

## Contexto
Los organizadores rechazan las ticketeras por la comisión (4/4) y su fuente de verdad ya es una hoja de cálculo o una lista (4/4).

## Opciones
1. Backend propio con base de datos: tiene costo y nos haría custodios de datos personales.
2. BaaS (Supabase, Firebase): capa gratis, pero los datos saldrían de las manos del organizador.
3. Google Apps Script ligado a la Sheet del organizador: $0 y los datos se quedan en su cuenta.

## Decisión
Opción 3: un proyecto Apps Script por organizador. Aceptamos latencia de 1–3 s, CORS limitado a *simple requests* y un setup manual por organizador.

## Evidencia
Hallazgos de entrevistas en `CLAUDE.md`, sección 1.
