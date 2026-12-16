export type TipoEvento = 'concierto' | 'fiesta' | 'otro';
export type CampoRequerido = 'nombres' | 'dni' | 'edad' | 'telefono';
export type TipoEntrada = 'preventa' | 'puerta' | 'cortesia' | 'gratis';
export type Metodo = 'yape' | 'plin' | 'efectivo' | 'otro' | '-';
export type Estado = 'pendiente' | 'validada' | 'rechazada';
export type Rol = 'admin' | 'puerta';

export interface Tramo {
  nombre: string;
  precio: number;
  hasta: string;
  stock?: number;
}

/** Tab `Config` of the organizer's sheet. */
export interface Config {
  nombre_evento: string;
  slug: string;
  fecha: string;
  hora_puertas: string;
  local: string;
  direccion: string;
  maps_url: string;
  flyer_url: string;
  tipo_evento: TipoEvento;
  mostrar_horario: boolean;
  lineup: { nombre: string; hora?: string }[];
  tramos: Tramo[];
  precio_puerta: number;
  yape_numero: string;
  yape_titular: string;
  plin_numero: string;
  qr_pago_url: string;
  whatsapp_org: string;
  campos_requeridos: CampoRequerido[];
  pedir_captura: boolean;
  permite_menores: boolean;
  faq: { p: string; r: string }[];
  normas: string;
  aviso: string;
  mostrar_stock: boolean;
}

/** One row of the `Asistentes` tab. Empty string means "no value". */
export interface Asistente {
  id: string;
  creado_at: string;
  nombres: string;
  dni: string;
  edad: number | null;
  adulto_responsable: string;
  telefono: string;
  tipo: TipoEntrada;
  tramo: string;
  monto: number;
  metodo: Metodo;
  codigo_operacion: string;
  captura_url: string;
  grupo_id: string;
  estado: Estado;
  validada_at: string;
  validada_por: string;
  check_in_at: string;
  check_in_por: string;
  notas: string;
}

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

export interface Persona {
  nombres: string;
  dni?: string;
  edad?: number;
  adulto_responsable?: string;
  telefono?: string;
}

/**
 * Sent with every door write. `client_id` makes retries idempotent and `at` is when
 * the action really happened, which may be long before it reaches the server.
 */
export interface ClientMeta {
  client_id: string;
  at: string;
}

export type CheckInTarget = { id: string } | { dni: string };
export type CheckInParams = CheckInTarget & Partial<ClientMeta>;

export interface DoorSaleInput extends Partial<ClientMeta> {
  nombres: string;
  dni?: string;
  monto: number;
  metodo: Exclude<Metodo, '-'>;
}

export type QueuedAction =
  | ({ action: 'checkIn'; id: string } & ClientMeta)
  | ({ action: 'doorSale' } & DoorSaleInput & ClientMeta);

export type SyncRow = Pick<
  Asistente,
  'id' | 'nombres' | 'dni' | 'estado' | 'tipo' | 'check_in_at'
>;

/** Request params and response data for each action. */
export interface Actions {
  getEvent: { params: object; data: Partial<Config> & { stock?: Record<string, number> } };
  register: {
    params: {
      personas: Persona[];
      tramo?: string;
      metodo?: Metodo;
      codigo_operacion?: string;
      captura_base64?: string;
      /** Honeypot: humans leave it empty. */
      website?: string;
    };
    data: { ids: string[]; estado: Estado };
  };
  getTicket: {
    params: { id: string };
    data: { evento: string; nombre_corto: string; estado: Estado; check_in: string };
  };
  listPending: { params: object; data: Asistente[] };
  validate: { params: { id: string }; data: Asistente };
  reject: { params: { id: string }; data: Asistente };
  syncList: { params: object; data: { rows: SyncRow[]; serverTime: string } };
  checkIn: { params: CheckInParams; data: { ok: boolean; ya_ingreso_at?: string } };
  doorSale: { params: DoorSaleInput; data: Asistente };
  batch: { params: { actions: QueuedAction[] }; data: ApiResponse<unknown>[] };
}

export type ActionName = keyof Actions;
