import { describe, expect, it } from 'vitest';
import { seedAsistentes } from './api.mock';
import { checkSale, formatTime, judge, parseQr, search } from './door';

const rows = seedAsistentes();

describe('parseQr', () => {
  it.each([
    ['abc123', 'abc123'],
    ['  abc123\n', 'abc123'],
    ['https://x.github.io/eventito/t#abc123', 'abc123'],
    ['https://x.github.io/eventito/t/#abc123', 'abc123'],
  ])('%j → %s', (input, expected) => {
    expect(parseQr(input)).toBe(expected);
  });
});

describe('judge', () => {
  it.each([
    [0, 'ok'],
    [24, 'used'],
    [30, 'pending'],
    [37, 'rejected'],
  ])('row %i is %s', (i, kind) => {
    expect(judge(rows[i]).kind).toBe(kind);
  });

  it('is unknown without a row', () => {
    expect(judge(undefined).kind).toBe('unknown');
  });
});

describe('search', () => {
  it('ignores accents and case', () => {
    expect(search(rows, 'MUNOZ').length).toBeGreaterThan(0);
    expect(search(rows, 'munoz')).toEqual(search(rows, 'Muñoz'));
  });

  it('matches words in any order', () => {
    expect(search(rows, 'quispe jose').map((r) => r.nombres)).toContain('José Quispe');
  });

  it('matches a DNI by prefix', () => {
    expect(search(rows, '00000003').map((r) => r.id)).toEqual([rows[2]!.id]);
  });

  it('returns nothing for an empty query', () => {
    expect(search(rows, '   ')).toEqual([]);
  });
});

describe('formatTime', () => {
  it('shows Lima time in 24h', () => {
    expect(formatTime('2027-01-24T03:14:00.000Z')).toBe('22:14');
  });
});

describe('checkSale', () => {
  const form = { nombres: ' Ana  Pérez ', dni: '12345678', monto: '25' };

  it('cleans up a valid sale', () => {
    expect(checkSale(form, ['dni'])).toEqual({
      ok: true,
      value: { nombres: 'Ana Pérez', dni: '12345678', monto: 25 },
    });
  });

  it('only requires the DNI when the config says so', () => {
    expect(checkSale({ ...form, dni: '' }, ['dni'])).toMatchObject({ ok: false, field: 'dni' });
    expect(checkSale({ ...form, dni: '' }, ['nombres']).ok).toBe(true);
  });

  it.each([
    [{ nombres: '  ' }, 'nombres'],
    [{ dni: '123' }, 'dni'],
    [{ monto: '' }, 'monto'],
    [{ monto: '-5' }, 'monto'],
    [{ monto: 'abc' }, 'monto'],
  ])('rejects %j', (patch, field) => {
    expect(checkSale({ ...form, ...patch }, [])).toMatchObject({ ok: false, field });
  });

  it('accepts a decimal comma', () => {
    expect(checkSale({ ...form, monto: '12,50' }, [])).toMatchObject({ value: { monto: 12.5 } });
  });
});
