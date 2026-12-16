import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiClient } from './api';
import { MOCK_CONFIG, MOCK_TOKENS, createMockClient, seedAsistentes } from './api.mock';

const { admin, puerta } = MOCK_TOKENS;
const seed = seedAsistentes();
const at = '2027-01-24T03:14:00.000Z';

describe('mock API', () => {
  let api: ApiClient;
  beforeEach(() => {
    api = createMockClient();
  });

  it('seeds 40 rows with unique ids of 16+ characters', () => {
    expect(seed).toHaveLength(40);
    expect(new Set(seed.map((r) => r.id)).size).toBe(40);
    expect(seed.every((r) => r.id.length >= 16)).toBe(true);
  });

  it('hides stock by default', async () => {
    const res = await api.call('getEvent', {});
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data.tramos?.every((t) => !('stock' in t))).toBe(true);
  });

  it('returns a ticket without DNI and with a short name', async () => {
    const res = await api.call('getTicket', { id: seed[1]!.id });
    expect(res).toEqual({
      ok: true,
      data: { evento: MOCK_CONFIG.nombre_evento, nombre_corto: 'José Q.', estado: 'validada', check_in: '' },
    });
  });

  it('restricts admin actions', async () => {
    for (const token of [undefined, puerta]) {
      expect(await api.call('listPending', {}, token)).toMatchObject({
        ok: false,
        error: { code: 'UNAUTHORIZED' },
      });
    }
    expect(await api.call('listPending', {}, admin)).toMatchObject({ ok: true });
  });

  it('checks in once, then reports the original time', async () => {
    const id = seed[0]!.id;
    expect(await api.call('checkIn', { id }, puerta)).toEqual({ ok: true, data: { ok: true } });
    const again = await api.call('checkIn', { id }, puerta);
    expect(again).toMatchObject({ ok: true, data: { ok: false, ya_ingreso_at: expect.any(String) } });
    expect(await api.call('checkIn', { id }, puerta)).toEqual(again);
  });

  it('refuses pending and rejected tickets', async () => {
    expect(await api.call('checkIn', { id: seed[30]!.id }, puerta)).toMatchObject({
      error: { code: 'PENDING' },
    });
    expect(await api.call('checkIn', { dni: seed[37]!.dni }, puerta)).toMatchObject({
      error: { code: 'REJECTED' },
    });
  });

  it('creates a door sale that is validated and checked in', async () => {
    const res = await api.call('doorSale', { nombres: 'Ana', monto: 25, metodo: 'efectivo' }, puerta);
    expect(res).toMatchObject({
      ok: true,
      data: { tipo: 'puerta', estado: 'validada', check_in_at: expect.any(String) },
    });
  });

  it('applies a batch in order and reports each result', async () => {
    const id = seed[0]!.id;
    const res = await api.call(
      'batch',
      {
        actions: [
          { action: 'checkIn', id, client_id: 'a', at },
          { action: 'checkIn', id, client_id: 'b', at },
          { action: 'checkIn', id: 'nope', client_id: 'c', at },
        ],
      },
      puerta,
    );
    expect(res).toMatchObject({
      ok: true,
      data: [
        { ok: true, data: { ok: true } },
        { ok: true, data: { ok: false } },
        { ok: false, error: { code: 'NOT_FOUND' } },
      ],
    });
  });

  it('does not duplicate a door sale retried with the same client_id', async () => {
    const sale = { nombres: 'Ana', monto: 25, metodo: 'efectivo', client_id: 's1', at } as const;
    const first = await api.call('doorSale', sale, puerta);
    expect(await api.call('doorSale', sale, puerta)).toEqual(first);
    const list = await api.call('syncList', {}, puerta);
    if (!list.ok) throw new Error(list.error.message);
    expect(list.data.rows).toHaveLength(41);
  });

  it('records the time the action happened, not the time it arrived', async () => {
    const id = seed[0]!.id;
    await api.call('checkIn', { id, client_id: 'k1', at }, puerta);
    expect(await api.call('getTicket', { id })).toMatchObject({ data: { check_in: at } });
  });

  it('keeps its data across clients that share a storage', async () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    const id = seed[0]!.id;
    await createMockClient(MOCK_CONFIG, storage).call('checkIn', { id, client_id: 'k1', at }, puerta);
    expect(await createMockClient(MOCK_CONFIG, storage).call('getTicket', { id })).toMatchObject({
      data: { check_in: at },
    });
  });

  it('registers a group as pending with a shared grupo_id', async () => {
    const personas = [
      { nombres: 'Uno Demo', dni: '99999991', telefono: '900000000' },
      { nombres: 'Dos Demo', dni: '99999992', telefono: '900000000' },
    ];
    expect(await api.call('register', { personas, tramo: 'Preventa 1' })).toMatchObject({
      ok: true,
      data: { estado: 'pendiente' },
    });
    const pending = await api.call('listPending', {}, admin);
    if (!pending.ok) throw new Error(pending.error.message);
    const added = pending.data.slice(-2);
    expect(added[0]!.grupo_id).not.toBe('');
    expect(added[0]!.grupo_id).toBe(added[1]!.grupo_id);
  });

  it('validates required fields, minors and the honeypot', async () => {
    const tramo = 'Preventa 1';
    const ok = { nombres: 'Uno Demo', dni: '99999991', telefono: '900000000' };
    expect(await api.call('register', { tramo, personas: [{ nombres: 'Uno' }] })).toMatchObject({
      error: { code: 'INVALID' },
    });
    expect(await api.call('register', { tramo, personas: [{ ...ok, edad: 15 }] })).toMatchObject({
      error: { code: 'INVALID' },
    });
    expect(await api.call('register', { tramo, personas: [ok], website: 'spam' })).toMatchObject({
      error: { code: 'SPAM' },
    });
  });
});
