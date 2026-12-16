import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiClient } from './api';
import { MOCK_TOKENS, createMockClient, seedAsistentes } from './api.mock';
import { judge } from './door';
import { createDoorStore, type DoorStore } from './offline';

const token = MOCK_TOKENS.puerta;
const seed = seedAsistentes();
const id = seed[0]!.id;
const at = '2027-01-24T03:14:00.000Z';

function memory() {
  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
  };
}

const offline: ApiClient = {
  call: async () => ({ ok: false, error: { code: 'NETWORK', message: 'Sin señal' } }),
};

describe('door store', () => {
  let api: ApiClient;
  let storage: ReturnType<typeof memory>;
  let store: DoorStore;
  let n: number;
  const open = () => createDoorStore('demo', storage, () => `c${++n}`, () => new Date(at));
  const find = (s: DoorStore, rowId: string) => s.rows().find((r) => r.id === rowId);

  beforeEach(async () => {
    n = 0;
    api = createMockClient();
    storage = memory();
    store = open();
    expect(await store.sync(api, token)).toEqual({ ok: true });
  });

  it('downloads the list and the door config', () => {
    expect(store.rows()).toHaveLength(40);
    expect(store.config()?.precio_puerta).toBe(25);
  });

  it('turns a second scan amber before anything is uploaded', () => {
    expect(judge(find(store, id)).kind).toBe('ok');
    store.checkIn(id);
    expect(judge(find(store, id))).toMatchObject({ kind: 'used', row: { check_in_at: at } });
  });

  it('keeps the queue and the list across a reload', () => {
    store.checkIn(id);
    store.doorSale({ nombres: 'Ana', monto: 25, metodo: 'efectivo' });
    const reopened = open();
    expect(reopened.pending()).toBe(2);
    expect(reopened.rows()).toHaveLength(41);
    expect(find(reopened, id)?.check_in_at).toBe(at);
  });

  it('keeps everything queued while there is no signal', async () => {
    store.checkIn(id);
    expect(await store.sync(offline, token)).toMatchObject({ ok: false, code: 'NETWORK' });
    expect(store.pending()).toBe(1);
  });

  it('uploads with the original time once the signal is back', async () => {
    store.checkIn(id);
    expect(await store.sync(api, token)).toEqual({ ok: true });
    expect(store.pending()).toBe(0);
    expect(await api.call('getTicket', { id })).toMatchObject({ data: { check_in: at } });
  });

  it('does not duplicate a sale when the response is lost', async () => {
    store.doorSale({ nombres: 'Ana', monto: 25, metodo: 'yape' });
    const lossy: ApiClient = {
      call: async (action, params, t) => {
        await api.call(action, params, t);
        return offline.call(action, params, t);
      },
    };
    await store.sync(lossy, token);
    expect(store.pending()).toBe(1);
    await store.sync(api, token);
    expect(store.rows().filter((r) => r.nombres === 'Ana')).toHaveLength(1);
    expect(store.conflicts()).toEqual([]);
  });

  it('does not raise a false conflict when a check-in response is lost', async () => {
    store.checkIn(id);
    const queued = JSON.parse(storage.getItem('eventito:door:v1:demo')!).queue;
    await api.call('batch', { actions: queued }, token);
    await store.sync(api, token);
    expect(store.conflicts()).toEqual([]);
  });

  it('reports a conflict when someone else checked the person in first', async () => {
    store.checkIn(id);
    await api.call('checkIn', { id }, token);
    await store.sync(api, token);
    expect(store.pending()).toBe(0);
    expect(store.conflicts()).toMatchObject([{ nombres: seed[0]!.nombres }]);
    store.dismissConflict(store.conflicts()[0]!.client_id);
    expect(store.conflicts()).toEqual([]);
  });

  it('keeps accepted actions visible if the upload works but the download fails', async () => {
    store.checkIn(id);
    const uploadOnly: ApiClient = {
      call: (action, params, t) =>
        action === 'batch' ? api.call(action, params, t) : offline.call(action, params, t),
    };
    expect(await store.sync(uploadOnly, token)).toMatchObject({ ok: false });
    expect(store.pending()).toBe(0);
    expect(find(store, id)?.check_in_at).toBe(at);
  });

  it('keeps actions queued while a sync is already running', async () => {
    store.checkIn(id);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const slow: ApiClient = {
      call: async (action, params, t) => {
        if (action === 'batch' && first) {
          first = false;
          await gate;
        }
        return api.call(action, params, t);
      },
    };
    const running = store.sync(slow, token);
    store.checkIn(seed[1]!.id);
    release();
    expect(await running).toEqual({ ok: true });
    expect(store.pending()).toBe(0);
    expect(find(store, seed[1]!.id)?.check_in_at).toBe(at);
  });

  it('keeps the queue when the token is no longer valid', async () => {
    store.checkIn(id);
    expect(await store.sync(api, 'wrong')).toMatchObject({ ok: false, code: 'UNAUTHORIZED' });
    expect(store.pending()).toBe(1);
  });
});
