import type { ApiClient } from './api';
import type {
  ActionName,
  Actions,
  ApiResponse,
  Asistente,
  CheckInParams,
  Config,
  DoorSaleInput,
  Persona,
  QueuedAction,
  Rol,
} from './types';

export const MOCK_TOKENS = { admin: 'demo-admin', puerta: 'demo-puerta' } as const;

export const MOCK_CONFIG: Config = {
  nombre_evento: 'Tocada de prueba',
  slug: 'tocada-de-prueba',
  fecha: '2027-01-23',
  hora_puertas: '20:00',
  local: 'El Galpón Imaginario',
  direccion: 'Jr. Ficticio 123, Trujillo',
  maps_url: 'https://maps.google.com/?q=Trujillo',
  flyer_url: '',
  tipo_evento: 'concierto',
  mostrar_horario: true,
  lineup: [
    { nombre: 'Los Apagones', hora: '21:00' },
    { nombre: 'Niebla Norteña', hora: '22:15' },
    { nombre: 'Cable Pelado', hora: '23:30' },
  ],
  tramos: [
    { nombre: 'Preventa 1', precio: 15, hasta: '2027-01-10', stock: 50 },
    { nombre: 'Preventa 2', precio: 20, hasta: '2027-01-22', stock: 80 },
  ],
  precio_puerta: 25,
  yape_numero: '900000000',
  yape_titular: 'Organizador Demo',
  plin_numero: '900000000',
  qr_pago_url: '',
  whatsapp_org: '51900000000',
  campos_requeridos: ['nombres', 'dni', 'telefono'],
  pedir_captura: true,
  permite_menores: true,
  faq: [
    { p: '¿Puedo pagar en la puerta?', r: 'Sí, a S/ 25 mientras haya sitio.' },
    { p: '¿Entran menores?', r: 'Sí, con un adulto responsable.' },
  ],
  normas: 'Trae tu DNI. No se permite el ingreso con botellas.',
  aviso: 'Cambiamos la hora de puertas a las 8:00 p. m.',
  mostrar_stock: false,
};

const NOMBRES = [
  'María Fernanda', 'José', 'Lucía', 'Iñaki', 'Ángel', 'Camila', 'Renzo', 'Sofía',
  'Joaquín', 'Valeria', 'Martín', 'Ximena', 'Diego', 'Nicolás', 'Andrea', 'César',
  'Daniela', 'Rubén', 'Fiorella', 'Sebastián',
];
const APELLIDOS = [
  'Muñoz', 'Quispe', 'Ramírez', 'Peña', 'Chávez', 'Gutiérrez', 'Flores', 'Ordóñez',
  'Vásquez', 'Castañeda', 'Huamán', 'Núñez', 'Rojas',
];

/**
 * 40 deterministic, fictitious rows (index is 0-based):
 *   0–23  validated, not checked in (20–23 are complimentary)
 *  24–29  validated, already checked in
 *  30–36  pending
 *  37–39  rejected
 * Rows 5 and 6 are minors; rows 8, 9 and 10 share a group.
 */
export function seedAsistentes(): Asistente[] {
  return Array.from({ length: 40 }, (_, i) => {
    const estado = i < 30 ? 'validada' : i < 37 ? 'pendiente' : 'rechazada';
    const cortesia = i >= 20 && i < 24;
    const menor = i === 5 || i === 6;
    const ingreso = i >= 24 && i < 30;
    return {
      id: `demo${String(i + 1).padStart(2, '0')}x7Kp9Qm2Rt`,
      creado_at: new Date(Date.UTC(2027, 0, 5, 15, i)).toISOString(),
      nombres: `${NOMBRES[i % NOMBRES.length]} ${APELLIDOS[i % APELLIDOS.length]}`,
      dni: String(i + 1).padStart(8, '0'),
      edad: menor ? 16 : 19 + (i % 15),
      adulto_responsable: menor ? 'Rosa Demo' : '',
      telefono: `9000000${String(i + 1).padStart(2, '0')}`,
      tipo: cortesia ? 'cortesia' : 'preventa',
      tramo: cortesia ? '' : i < 15 ? 'Preventa 1' : 'Preventa 2',
      monto: cortesia ? 0 : i < 15 ? 15 : 20,
      metodo: cortesia ? '-' : i % 2 ? 'plin' : 'yape',
      codigo_operacion: cortesia ? '' : String(100000 + i),
      captura_url: '',
      grupo_id: i >= 8 && i <= 10 ? 'grupo-demo' : '',
      estado,
      validada_at: estado === 'validada' ? '2027-01-12T18:00:00.000Z' : '',
      validada_por: estado === 'validada' ? 'admin' : '',
      check_in_at: ingreso ? new Date(Date.UTC(2027, 0, 24, 3, i - 10)).toISOString() : '',
      check_in_por: ingreso ? 'puerta' : '',
      notas: '',
    };
  });
}

class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const ROLES: Record<ActionName, readonly Rol[] | 'public'> = {
  getEvent: 'public',
  register: 'public',
  getTicket: 'public',
  listPending: ['admin'],
  validate: ['admin'],
  reject: ['admin'],
  syncList: ['admin', 'puerta'],
  checkIn: ['admin', 'puerta'],
  doorSale: ['admin', 'puerta'],
  batch: ['admin', 'puerta'],
};

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function shortName(nombres: string): string {
  const parts = nombres.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : undefined;
  return last ? `${parts[0]} ${last[0]}.` : (parts[0] ?? '');
}

function emptyRow(): Asistente {
  return {
    id: randomId(), creado_at: new Date().toISOString(), nombres: '', dni: '', edad: null,
    adulto_responsable: '', telefono: '', tipo: 'preventa', tramo: '', monto: 0, metodo: '-',
    codigo_operacion: '', captura_url: '', grupo_id: '', estado: 'pendiente',
    validada_at: '', validada_por: '', check_in_at: '', check_in_por: '', notas: '',
  };
}

function eventTime(at: string | undefined): string {
  return at && !Number.isNaN(Date.parse(at)) ? at : new Date().toISOString();
}

type MockStorage = Pick<Storage, 'getItem' | 'setItem'>;
const STORAGE_KEY = 'eventito:mock:v1';

/** Pass `storage` to keep the mock's data across page reloads. */
export function createMockClient(
  config: Config = MOCK_CONFIG,
  storage?: MockStorage,
): ApiClient {
  const saved = storage?.getItem(STORAGE_KEY);
  const state: { rows: Asistente[]; processed: Record<string, ApiResponse<unknown>> } = saved
    ? JSON.parse(saved)
    : { rows: seedAsistentes(), processed: {} };
  const { rows, processed } = state;

  /** Replays the stored result when a client_id arrives a second time. */
  function once<T>(clientId: string | undefined, fn: () => T): T {
    if (!clientId) return fn();
    const prev = processed[clientId] as ApiResponse<T> | undefined;
    if (prev) {
      if (prev.ok) return structuredClone(prev.data);
      throw new ApiError(prev.error.code, prev.error.message);
    }
    const res = run(fn);
    processed[clientId] = structuredClone(res);
    if (!res.ok) throw new ApiError(res.error.code, res.error.message);
    return res.data;
  }

  function byId(id: string): Asistente {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new ApiError('NOT_FOUND', 'No encontramos esa entrada.');
    return row;
  }

  function validatePersona(p: Persona) {
    for (const campo of config.campos_requeridos) {
      if (p[campo] === undefined || String(p[campo]).trim() === '') {
        throw new ApiError('INVALID', `Falta completar: ${campo}.`);
      }
    }
    if (p.dni && !/^\d{8}$/.test(p.dni)) {
      throw new ApiError('INVALID', 'El DNI debe tener 8 números.');
    }
    if (p.edad !== undefined && p.edad < 18) {
      if (!config.permite_menores) throw new ApiError('INVALID', 'El evento es solo para mayores.');
      if (!p.adulto_responsable?.trim()) {
        throw new ApiError('INVALID', 'Indica quién es el adulto responsable.');
      }
    }
  }

  function checkIn(target: CheckInParams, rol: Rol) {
    let row: Asistente;
    if ('id' in target) {
      row = byId(target.id);
    } else {
      const matches = rows.filter((r) => r.dni === target.dni);
      const found = matches.find((r) => r.estado === 'validada') ?? matches[0];
      if (!found) throw new ApiError('NOT_FOUND', 'No encontramos ese DNI en la lista.');
      row = found;
    }
    if (row.estado === 'pendiente') throw new ApiError('PENDING', 'Esta entrada está pendiente de validar.');
    if (row.estado === 'rechazada') throw new ApiError('REJECTED', 'Esta entrada no es válida.');
    if (row.check_in_at) return { ok: false, ya_ingreso_at: row.check_in_at };
    row.check_in_at = eventTime(target.at);
    row.check_in_por = rol;
    return { ok: true };
  }

  function doorSale(input: DoorSaleInput, rol: Rol): Asistente {
    if (!input.nombres?.trim()) throw new ApiError('INVALID', 'Escribe el nombre.');
    if (input.dni && !/^\d{8}$/.test(input.dni)) {
      throw new ApiError('INVALID', 'El DNI debe tener 8 números.');
    }
    if (!Number.isFinite(input.monto) || input.monto < 0) {
      throw new ApiError('INVALID', 'Revisa el monto.');
    }
    const now = eventTime(input.at);
    const row: Asistente = {
      ...emptyRow(),
      nombres: input.nombres.trim(), dni: input.dni ?? '', monto: input.monto, metodo: input.metodo,
      tipo: 'puerta', estado: 'validada',
      validada_at: now, validada_por: rol, check_in_at: now, check_in_por: rol,
    };
    rows.push(row);
    return { ...row };
  }

  function review(id: string, estado: 'validada' | 'rechazada', rol: Rol): Asistente {
    const row = byId(id);
    row.estado = estado;
    row.validada_at = new Date().toISOString();
    row.validada_por = rol;
    return { ...row };
  }

  function publicEvent(): Actions['getEvent']['data'] {
    const tramos = config.tramos.map(({ stock, ...t }) =>
      config.mostrar_stock ? { ...t, stock } : t,
    );
    return structuredClone({ ...config, tramos });
  }

  type Handlers = {
    [A in ActionName]: (params: Actions[A]['params'], rol: Rol) => Actions[A]['data'];
  };

  const handlers: Handlers = {
    getEvent: publicEvent,
    register: (p) => {
      if (p.website) throw new ApiError('SPAM', 'No pudimos procesar el registro.');
      if (!p.personas?.length) throw new ApiError('INVALID', 'Agrega al menos una persona.');
      p.personas.forEach(validatePersona);
      const gratis = config.tramos.length === 0;
      const tramo = config.tramos.find((t) => t.nombre === p.tramo);
      if (!gratis && !tramo) throw new ApiError('INVALID', 'Elige un tipo de entrada.');
      const grupo_id = p.personas.length > 1 ? randomId() : '';
      const created = p.personas.map((persona): Asistente => ({
        ...emptyRow(),
        ...persona,
        grupo_id,
        tipo: gratis ? 'gratis' : 'preventa',
        tramo: tramo?.nombre ?? '',
        monto: tramo?.precio ?? 0,
        metodo: gratis ? '-' : (p.metodo ?? 'otro'),
        codigo_operacion: p.codigo_operacion ?? '',
        estado: gratis ? 'validada' : 'pendiente',
      }));
      rows.push(...created);
      return { ids: created.map((r) => r.id), estado: gratis ? 'validada' : 'pendiente' };
    },
    getTicket: ({ id }) => {
      const row = byId(id);
      return {
        evento: config.nombre_evento,
        nombre_corto: shortName(row.nombres),
        estado: row.estado,
        check_in: row.check_in_at,
      };
    },
    listPending: () => rows.filter((r) => r.estado === 'pendiente').map((r) => ({ ...r })),
    validate: ({ id }, rol) => review(id, 'validada', rol),
    reject: ({ id }, rol) => review(id, 'rechazada', rol),
    syncList: () => ({
      rows: rows.map(({ id, nombres, dni, estado, tipo, check_in_at }) => ({
        id, nombres, dni, estado, tipo, check_in_at,
      })),
      serverTime: new Date().toISOString(),
    }),
    checkIn: (p, rol) => once(p.client_id, () => checkIn(p, rol)),
    doorSale: (p, rol) => once(p.client_id, () => doorSale(p, rol)),
    batch: ({ actions }, rol) =>
      actions.map((a: QueuedAction) =>
        run(() =>
          once<unknown>(a.client_id, () => (a.action === 'checkIn' ? checkIn(a, rol) : doorSale(a, rol))),
        ),
      ),
  };

  function run<T>(fn: () => T): ApiResponse<T> {
    try {
      return { ok: true, data: fn() };
    } catch (e) {
      if (e instanceof ApiError) return { ok: false, error: { code: e.code, message: e.message } };
      throw e;
    }
  }

  return {
    async call(action, params, token) {
      const response = run(() => {
        const allowed = ROLES[action];
        const rol: Rol | undefined =
          token === MOCK_TOKENS.admin ? 'admin' : token === MOCK_TOKENS.puerta ? 'puerta' : undefined;
        if (allowed !== 'public' && (!rol || !allowed.includes(rol))) {
          throw new ApiError('UNAUTHORIZED', 'No tienes permiso para hacer esto.');
        }
        const handler = handlers[action] as (
          p: typeof params,
          r: Rol,
        ) => Actions[typeof action]['data'];
        return handler(params, rol ?? 'puerta');
      });
      storage?.setItem(STORAGE_KEY, JSON.stringify(state));
      return response;
    },
  };
}
