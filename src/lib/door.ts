/** Pure decisions for the door app: what a scan means, search, validation, formatting. */
import type { CampoRequerido, SyncRow } from './types';

export type Verdict =
  | { kind: 'ok'; row: SyncRow }
  | { kind: 'used'; row: SyncRow }
  | { kind: 'pending'; row: SyncRow }
  | { kind: 'rejected'; row: SyncRow }
  | { kind: 'unknown' };

/** Accepts a bare ticket id or a ticket link (`.../t#<id>` or `.../t/#<id>`). */
export function parseQr(text: string): string {
  const value = text.trim();
  const match = /\/t\/?#([^#?&/\s]+)$/.exec(value);
  return match ? match[1]! : value;
}

export function judge(row: SyncRow | undefined): Verdict {
  if (!row) return { kind: 'unknown' };
  if (row.estado === 'pendiente') return { kind: 'pending', row };
  if (row.estado === 'rechazada') return { kind: 'rejected', row };
  return row.check_in_at ? { kind: 'used', row } : { kind: 'ok', row };
}

export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function search(rows: SyncRow[], query: string, limit = 20): SyncRow[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(/\s+/);
  const matches = /^\d+$/.test(q)
    ? rows.filter((r) => r.dni.startsWith(q))
    : rows.filter((r) => {
        const name = normalize(r.nombres);
        return words.every((w) => name.includes(w));
      });
  return sortByName(matches).slice(0, limit);
}

export function sortByName(rows: SyncRow[]): SyncRow[] {
  return [...rows].sort((a, b) => a.nombres.localeCompare(b.nombres, 'es'));
}

const timeFormat = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Lima',
});

export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date);
}

export interface SaleForm {
  nombres: string;
  dni: string;
  monto: string;
}

export type SaleCheck =
  | { ok: true; value: { nombres: string; dni?: string; monto: number } }
  | { ok: false; field: keyof SaleForm; message: string };

export function checkSale(form: SaleForm, required: CampoRequerido[]): SaleCheck {
  const nombres = form.nombres.trim().replace(/\s+/g, ' ');
  if (!nombres) return { ok: false, field: 'nombres', message: 'Escribe el nombre.' };
  const dni = form.dni.trim();
  if (!dni && required.includes('dni')) return { ok: false, field: 'dni', message: 'Escribe el DNI.' };
  if (dni && !/^\d{8}$/.test(dni)) return { ok: false, field: 'dni', message: 'El DNI debe tener 8 números.' };
  const raw = form.monto.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return { ok: false, field: 'monto', message: 'Revisa el monto.' };
  return { ok: true, value: { nombres, ...(dni && { dni }), monto: Number(raw) } };
}
