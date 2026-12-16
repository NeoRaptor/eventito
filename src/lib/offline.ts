/**
 * Local-first store for the door app: a snapshot of the list plus a queue of actions
 * that haven't reached the server yet. Every read goes through localStorage, so a
 * reload (or Android killing the tab) loses nothing.
 */
import type { ApiClient } from './api';
import type { Config, DoorSaleInput, QueuedAction, SyncRow } from './types';

export type DoorConfig = Pick<Config, 'nombre_evento' | 'precio_puerta' | 'campos_requeridos'>;

export interface Conflict {
  client_id: string;
  at: string;
  nombres: string;
  message: string;
}

interface State {
  rows: SyncRow[];
  /** Server time of the last successful download; empty = never downloaded. */
  syncedAt: string;
  queue: QueuedAction[];
  conflicts: Conflict[];
  config: DoorConfig | null;
}

export type SyncResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

type StoreStorage = Pick<Storage, 'getItem' | 'setItem'>;

const BATCH_SIZE = 50;

function applyAction(rows: SyncRow[], a: QueuedAction): SyncRow[] {
  if (a.action === 'checkIn') {
    return rows.map((r) => (r.id === a.id && !r.check_in_at ? { ...r, check_in_at: a.at } : r));
  }
  return [
    ...rows,
    {
      id: a.client_id,
      nombres: a.nombres,
      dni: a.dni ?? '',
      estado: 'validada',
      tipo: 'puerta',
      check_in_at: a.at,
    },
  ];
}

export function createDoorStore(
  slug: string,
  storage: StoreStorage,
  newId: () => string = () => crypto.randomUUID(),
  now: () => Date = () => new Date(),
) {
  const key = `eventito:door:v1:${slug}`;
  let inFlight: Promise<SyncResult> | null = null;

  function read(): State {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : { rows: [], syncedAt: '', queue: [], conflicts: [], config: null };
  }

  function write(state: State) {
    storage.setItem(key, JSON.stringify(state));
  }

  function enqueue(action: QueuedAction) {
    const state = read();
    state.queue.push(action);
    write(state);
  }

  async function runSync(api: ApiClient, token: string): Promise<SyncResult> {
    for (;;) {
      const batch = read().queue.slice(0, BATCH_SIZE);
      if (batch.length === 0) break;

      const res = await api.call('batch', { actions: batch }, token);
      if (!res.ok) return { ok: false, ...res.error };
      if (res.data.length !== batch.length) {
        return { ok: false, code: 'BAD_RESPONSE', message: 'La respuesta llegó incompleta.' };
      }

      // Re-read: the person at the door may have queued more while we waited.
      const state = read();
      batch.forEach((action, i) => {
        const result = res.data[i]!;
        const name =
          action.action === 'doorSale'
            ? action.nombres
            : (state.rows.find((r) => r.id === action.id)?.nombres ?? 'Entrada');
        const conflict = (message: string) =>
          state.conflicts.push({ client_id: action.client_id, at: action.at, nombres: name, message });

        if (!result.ok) {
          conflict(result.error.message);
        } else if (action.action === 'checkIn') {
          const data = result.data as { ok: boolean; ya_ingreso_at?: string };
          if (!data.ok) conflict('Esta entrada ya figuraba como ingresada.');
        }
        // Fold accepted actions into the snapshot now, in case the download below fails.
        if (result.ok) state.rows = applyAction(state.rows, action);
      });
      const sent = new Set(batch.map((a) => a.client_id));
      state.queue = state.queue.filter((a) => !sent.has(a.client_id));
      write(state);
    }

    const [list, event] = await Promise.all([
      api.call('syncList', {}, token),
      api.call('getEvent', {}),
    ]);
    if (!list.ok) return { ok: false, ...list.error };

    const state = read();
    state.rows = list.data.rows;
    state.syncedAt = list.data.serverTime;
    if (event.ok) {
      state.config = {
        nombre_evento: event.data.nombre_evento ?? '',
        precio_puerta: event.data.precio_puerta ?? 0,
        campos_requeridos: event.data.campos_requeridos ?? ['nombres'],
      };
    }
    write(state);
    return { ok: true };
  }

  return {
    /** The list as the door should see it: snapshot + everything still queued. */
    rows(): SyncRow[] {
      const state = read();
      return state.queue.reduce(applyAction, state.rows);
    },
    config: () => read().config,
    syncedAt: () => read().syncedAt,
    pending: () => read().queue.length,
    conflicts: () => read().conflicts,

    dismissConflict(clientId: string) {
      const state = read();
      state.conflicts = state.conflicts.filter((c) => c.client_id !== clientId);
      write(state);
    },

    checkIn(id: string) {
      enqueue({ action: 'checkIn', id, client_id: newId(), at: now().toISOString() });
    },

    doorSale(input: Omit<DoorSaleInput, 'client_id' | 'at'>) {
      enqueue({ action: 'doorSale', ...input, client_id: newId(), at: now().toISOString() });
    },

    /** Uploads the queue in order, then downloads the list. Concurrent calls share one run. */
    sync(api: ApiClient, token: string): Promise<SyncResult> {
      inFlight ??= runSync(api, token)
        .catch((): SyncResult => ({
          ok: false,
          code: 'UNEXPECTED',
          message: 'No pudimos sincronizar. Lo intentaremos de nuevo.',
        }))
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    },
  };
}

export type DoorStore = ReturnType<typeof createDoorStore>;
