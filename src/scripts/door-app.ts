import type { Html5Qrcode } from 'html5-qrcode';
import { getApi, type ApiClient } from '../lib/api';
import { checkSale, formatTime, judge, parseQr, search, sortByName, type Verdict } from '../lib/door';
import { createDoorStore, type DoorStore } from '../lib/offline';
import type { DoorSaleInput, SyncRow } from '../lib/types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const app = $('app');
const apis: Record<string, string> = JSON.parse(app.dataset.apis!);
const mock = app.dataset.mock === '1';
const SESSION_KEY = 'eventito:door:session';

interface Session {
  slug: string;
  token: string;
}

function loadSession(): Session | null {
  // The token arrives in the hash (never sent to a server), is stored, and leaves the URL.
  const hash = new URLSearchParams(location.hash.slice(1));
  const slug = hash.get('e');
  const token = hash.get('k');
  if (slug && token && Object.hasOwn(apis, slug)) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ slug, token }));
  }
  if (location.hash) history.replaceState(null, '', location.pathname);
  const saved = localStorage.getItem(SESSION_KEY);
  const session: Session | null = saved ? JSON.parse(saved) : null;
  return session && Object.hasOwn(apis, session.slug) ? session : null;
}

type View = 'nosession' | 'home' | 'scan' | 'search' | 'confirm' | 'sale' | 'conflicts';
let view: View = 'home';

function render(next: View) {
  view = next;
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((el) => {
    el.hidden = el.dataset.view !== next;
  });
  hideVerdict();
  if (next === 'scan') void startScanner();
  else void stopScanner();
}

if (mock) {
  // "Reiniciar datos demo" in another tab: drop the mock state this tab holds in memory.
  window.addEventListener('storage', (event) => {
    if (event.key === 'eventito:mock:v1' && event.newValue === null) location.reload();
  });
}

window.addEventListener('hashchange', () => {
  // A new door link opened in this same tab.
  if (location.hash.includes('k=')) location.reload();
});

const session = loadSession();
if (!session) {
  render('nosession');
  document.getElementById('demo')?.addEventListener('click', () => {
    if (!mock) return;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ slug: 'tocada-de-prueba', token: 'demo-puerta' }));
    location.reload();
  });
} else {
  void start(session);
}

// --- Scanner -----------------------------------------------------------------

let scanner: Html5Qrcode | null = null;
let scannerJob: Promise<void> = Promise.resolve();
let onScan: (text: string) => void = () => {};

function startScanner() {
  scannerJob = scannerJob.then(async () => {
    if (scanner || view !== 'scan') return;
    const message = $('scan-message');
    message.textContent = 'Abriendo la cámara…';
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      const instance = new Html5Qrcode('reader', {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      });
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10 },
        (text) => onScan(text),
        undefined,
      );
      scanner = instance;
      message.textContent = '';
    } catch {
      message.textContent =
        'No pudimos abrir la cámara. Revisa que le hayas dado permiso, o busca por DNI o nombre.';
    }
  });
  return scannerJob;
}

function stopScanner() {
  scannerJob = scannerJob.then(async () => {
    if (!scanner || view === 'scan') return;
    const instance = scanner;
    scanner = null;
    try {
      await instance.stop();
      instance.clear();
    } catch {
      // Already stopped.
    }
  });
  return scannerJob;
}

// --- Verdict overlay ---------------------------------------------------------

const TONES = {
  green: { classes: ['bg-green-700', 'text-white'], vibrate: [120] },
  amber: { classes: ['bg-amber-400', 'text-black'], vibrate: [120, 90, 120] },
  red: { classes: ['bg-red-700', 'text-white'], vibrate: [500] },
};

interface VerdictScreen {
  tone: keyof typeof TONES;
  icon: string;
  title: string;
  detail?: string;
  name?: string;
  dni?: string;
}

let afterVerdict: () => void = () => {};

function showVerdict(screen: VerdictScreen, next: () => void) {
  const el = $('verdict');
  for (const tone of Object.values(TONES)) el.classList.remove(...tone.classes);
  el.classList.add(...TONES[screen.tone].classes);
  $('verdict-icon').textContent = screen.icon;
  $('verdict-title').textContent = screen.title;
  $('verdict-detail').textContent = screen.detail ?? '';
  $('verdict-name').textContent = screen.name ?? '';
  $('verdict-dni').textContent = screen.dni ? `DNI ${screen.dni}` : '';
  $('verdict-next').textContent = view === 'scan' ? 'Siguiente' : 'Listo';
  afterVerdict = next;
  el.hidden = false;
  $('verdict-next').focus();
  navigator.vibrate?.(TONES[screen.tone].vibrate);
}

function hideVerdict() {
  $('verdict').hidden = true;
}

$('verdict-next').addEventListener('click', () => {
  hideVerdict();
  afterVerdict();
});

function describe(verdict: Verdict, syncedAt: string): VerdictScreen {
  if (verdict.kind === 'unknown') {
    return {
      tone: 'red',
      icon: '❌',
      title: 'No está en tu lista',
      detail: syncedAt
        ? `Lista actualizada a las ${formatTime(syncedAt)}`
        : 'Todavía no se descargó la lista',
    };
  }
  const who = { name: verdict.row.nombres, dni: verdict.row.dni };
  switch (verdict.kind) {
    case 'ok':
      return { tone: 'green', icon: '✅', title: 'Puede pasar', ...who };
    case 'used':
      return {
        tone: 'amber',
        icon: '⚠️',
        title: 'Ya ingresó',
        detail: `a las ${formatTime(verdict.row.check_in_at)}`,
        ...who,
      };
    case 'pending':
      return { tone: 'red', icon: '❌', title: 'Pendiente', detail: 'El pago aún no está validado', ...who };
    case 'rejected':
      return { tone: 'red', icon: '❌', title: 'No válida', detail: 'El organizador la rechazó', ...who };
  }
}

// --- App ---------------------------------------------------------------------

async function start({ slug, token }: Session) {
  const store: DoorStore = createDoorStore(slug, localStorage);
  const api: ApiClient = await getApi(apis[slug]!);
  let syncing = false;
  let problem: { code: string; message: string } | null = null;

  function refresh() {
    const rows = store.rows();
    const valid = rows.filter((r) => r.estado === 'validada');
    $('count').textContent = `${valid.filter((r) => r.check_in_at).length}/${valid.length}`;
    $('event-name').textContent = store.config()?.nombre_evento || 'Puerta';
    $('never-synced').hidden = !!store.syncedAt();

    const conflicts = store.conflicts();
    const open = $('conflicts-open');
    open.hidden = conflicts.length === 0;
    open.textContent = `⚠️ ${conflicts.length} por revisar`;
    renderConflicts();

    const pending = store.pending();
    const queued = pending === 1 ? '1 pendiente de sincronizar' : `${pending} pendientes de sincronizar`;
    let text = pending ? queued : 'Todo al día';
    let dot = pending ? 'bg-amber-400' : 'bg-green-500';
    if (!navigator.onLine || problem?.code === 'NETWORK') {
      text = pending ? `Sin señal · ${queued}` : 'Sin señal';
      dot = 'bg-red-500';
    } else if (problem?.code === 'UNAUTHORIZED') {
      text = 'Este link ya no funciona. Pídele otro al organizador.';
      dot = 'bg-red-500';
    } else if (problem) {
      text = problem.message;
      dot = 'bg-red-500';
    } else if (syncing) {
      text = 'Actualizando…';
    }
    $('status').hidden = false;
    $('status-text').textContent = text;
    $('status-dot').className = `size-3 shrink-0 rounded-full ${dot}`;
  }

  async function sync() {
    if (!navigator.onLine) return refresh();
    syncing = true;
    refresh();
    const result = await store.sync(api, token);
    syncing = false;
    problem = result.ok ? null : result;
    refresh();
    if (view === 'search') renderResults();
  }

  /** Saves locally first; only says "done" if the phone really kept it. */
  function persist(write: () => void): boolean {
    try {
      write();
      return true;
    } catch {
      showVerdict(
        {
          tone: 'red',
          icon: '❌',
          title: 'No se guardó',
          detail: 'Este celular no pudo guardar el dato. Anótalo en la lista impresa.',
        },
        () => {},
      );
      return false;
    }
  }

  // Navigation: one history entry above home, so Android's back button returns to home.
  function go(next: View) {
    if (view === 'home') history.pushState(null, '');
    render(next);
    refresh();
  }
  function home() {
    history.back();
  }
  window.addEventListener('popstate', () => {
    render('home');
    refresh();
  });
  document.querySelectorAll<HTMLElement>('[data-back]').forEach((el) => el.addEventListener('click', home));
  document.querySelectorAll<HTMLElement>('[data-go]').forEach((el) =>
    el.addEventListener('click', () => {
      const next = el.dataset.go as View;
      if (next === 'search') resetSearch();
      if (next === 'sale') resetSale();
      go(next);
    }),
  );

  // Scanning
  let busy = false;
  let last = { id: '', until: 0 };

  onScan = (text) => {
    if (busy || view !== 'scan' || !$('verdict').hidden) return;
    const id = parseQr(text);
    // The same QR is usually still in front of the camera right after "Siguiente".
    if (id === last.id && Date.now() < last.until) {
      last.until = Date.now() + 2500;
      return;
    }
    busy = true;
    void handleScan(id).finally(() => {
      busy = false;
    });
  };

  async function handleScan(id: string) {
    let verdict = judge(store.rows().find((r) => r.id === id));
    if (verdict.kind === 'unknown' || verdict.kind === 'pending') {
      // It may have been validated since the last download; ask before saying no.
      if (navigator.onLine) {
        $('scan-message').textContent = 'Revisando…';
        await Promise.race([sync(), new Promise((r) => setTimeout(r, 4000))]);
        $('scan-message').textContent = '';
        verdict = judge(store.rows().find((r) => r.id === id));
      }
    }
    if (view !== 'scan') return;
    if (verdict.kind === 'ok' && !persist(() => store.checkIn(id))) return;
    last = { id, until: Infinity };
    showVerdict(describe(verdict, store.syncedAt()), () => {
      last.until = Date.now() + 2500;
    });
    if (verdict.kind === 'ok') {
      refresh();
      void sync();
    }
  }

  // Search
  const query = $<HTMLInputElement>('query');

  function setMode(digits: boolean) {
    query.value = '';
    query.inputMode = digits ? 'none' : 'text';
    $('query-label').textContent = digits ? 'DNI' : 'Nombre o apellido';
    $('keypad').hidden = !digits;
    $('to-digits').hidden = digits;
    renderResults();
    if (!digits) query.focus();
  }
  function resetSearch() {
    setMode(true);
  }

  function renderResults() {
    const list = $('results');
    list.replaceChildren();
    const found = search(store.rows(), query.value);
    if (query.value.trim() && found.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'py-3 text-zinc-300';
      empty.textContent = 'No hay nadie con ese dato en tu lista.';
      list.append(empty);
    }
    for (const row of found) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        'flex min-h-16 w-full flex-col justify-center rounded-xl bg-zinc-900 px-4 py-2 text-left active:bg-zinc-700';
      const name = document.createElement('span');
      name.className = 'font-semibold';
      name.textContent = row.nombres;
      const detail = document.createElement('span');
      detail.className = 'text-base text-zinc-300';
      detail.textContent = [row.dni && `DNI ${row.dni}`, label(row)].filter(Boolean).join(' · ');
      button.append(name, detail);
      button.addEventListener('click', () => pick(row.id));
      item.append(button);
      list.append(item);
    }
  }

  function label(row: SyncRow): string {
    const verdict = judge(row);
    switch (verdict.kind) {
      case 'used':
        return `⚠️ Ya ingresó ${formatTime(row.check_in_at)}`;
      case 'pending':
        return '❌ Pendiente';
      case 'rejected':
        return '❌ No válida';
      default:
        return '✅ Por ingresar';
    }
  }

  query.addEventListener('input', renderResults);
  $('to-letters').addEventListener('click', () => setMode(false));
  $('to-digits').addEventListener('click', () => setMode(true));
  $('backspace').addEventListener('click', () => {
    query.value = query.value.slice(0, -1);
    renderResults();
  });
  document.querySelectorAll<HTMLElement>('[data-digit]').forEach((el) =>
    el.addEventListener('click', () => {
      if (query.value.length >= 8) return;
      query.value += el.dataset.digit;
      renderResults();
    }),
  );

  let picked = '';
  function pick(id: string) {
    const verdict = judge(store.rows().find((r) => r.id === id));
    if (verdict.kind !== 'ok') return showVerdict(describe(verdict, store.syncedAt()), () => {});
    picked = id;
    $('confirm-name').textContent = verdict.row.nombres;
    $('confirm-detail').textContent = verdict.row.dni ? `DNI ${verdict.row.dni}` : '';
    go('confirm');
  }

  $('confirm-ok').addEventListener('click', () => {
    if (!$('verdict').hidden) return;
    // Judge again: the list may have changed while this screen was open.
    const verdict = judge(store.rows().find((r) => r.id === picked));
    if (verdict.kind === 'ok' && !persist(() => store.checkIn(picked))) return;
    showVerdict(describe(verdict, store.syncedAt()), home);
    if (verdict.kind === 'ok') {
      refresh();
      void sync();
    }
  });

  // Door sale
  const form = $<HTMLFormElement>('sale');
  const fields = {
    nombres: form.elements.namedItem('nombres') as HTMLInputElement,
    dni: form.elements.namedItem('dni') as HTMLInputElement,
    monto: form.elements.namedItem('monto') as HTMLInputElement,
  };
  const required = () => store.config()?.campos_requeridos ?? ['nombres'];

  function resetSale() {
    form.reset();
    const price = store.config()?.precio_puerta;
    fields.monto.value = price ? String(price) : '';
    $('sale-error').hidden = true;
    $('dni-label').textContent = required().includes('dni') ? 'DNI' : 'DNI (opcional)';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!$('verdict').hidden) return;
    const method = (event.submitter as HTMLButtonElement | null)?.value;
    const check = checkSale(
      { nombres: fields.nombres.value, dni: fields.dni.value, monto: fields.monto.value },
      required(),
    );
    const error = $('sale-error');
    if (!check.ok) {
      error.textContent = check.message;
      error.hidden = false;
      fields[check.field].focus();
      return;
    }
    if (!method) return;
    error.hidden = true;
    const sale = { ...check.value, metodo: method as DoorSaleInput['metodo'] };
    if (!persist(() => store.doorSale(sale))) return;
    (document.activeElement as HTMLElement | null)?.blur();
    showVerdict(
      { tone: 'green', icon: '✅', title: 'Venta registrada', detail: 'Puede pasar', name: sale.nombres, dni: sale.dni },
      home,
    );
    refresh();
    void sync();
  });
  // Enter on the keyboard must not pick a payment method on the person's behalf.
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  });

  // Conflicts
  $('conflicts-open').addEventListener('click', () => go('conflicts'));

  function renderConflicts() {
    const list = $('conflicts');
    list.replaceChildren();
    for (const conflict of store.conflicts()) {
      const item = document.createElement('li');
      item.className = 'space-y-2 rounded-2xl bg-zinc-900 p-4';
      const name = document.createElement('p');
      name.className = 'font-semibold';
      name.textContent = `${conflict.nombres} · ${formatTime(conflict.at)}`;
      const message = document.createElement('p');
      message.className = 'text-zinc-300';
      message.textContent = conflict.message;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'min-h-12 w-full rounded-xl bg-zinc-800';
      button.textContent = 'Ya lo revisé';
      button.addEventListener('click', () => {
        store.dismissConflict(conflict.client_id);
        refresh();
      });
      item.append(name, message, button);
      list.append(item);
    }
  }

  // Printing
  function buildPrint() {
    const root = $('print');
    root.replaceChildren();
    const title = document.createElement('h1');
    title.className = 'text-lg font-bold';
    title.textContent = `${store.config()?.nombre_evento || 'Lista'} · Lista de puerta`;
    const note = document.createElement('p');
    note.className = 'mb-3';
    note.textContent = `Impresa a las ${formatTime(new Date().toISOString())}. Con hora = ya ingresó.`;
    const table = document.createElement('table');
    table.className = 'w-full border-collapse';
    const head = table.createTHead().insertRow();
    for (const text of ['Ingreso', 'Nombre', 'DNI', 'Tipo']) {
      const th = document.createElement('th');
      th.className = 'border border-black px-2 py-1 text-left';
      th.textContent = text;
      head.append(th);
    }
    const body = table.createTBody();
    for (const row of sortByName(store.rows().filter((r) => r.estado === 'validada'))) {
      const tr = body.insertRow();
      tr.className = 'break-inside-avoid';
      const cells = [row.check_in_at ? formatTime(row.check_in_at) : '☐', row.nombres, row.dni, row.tipo];
      for (const text of cells) {
        const td = tr.insertCell();
        td.className = 'border border-black px-2 py-1';
        td.textContent = text;
      }
    }
    root.append(title, note, table);
  }
  window.addEventListener('beforeprint', buildPrint);
  $('print-btn').addEventListener('click', () => {
    buildPrint();
    window.print();
  });

  // Sync triggers
  $('sync-btn').addEventListener('click', () => void sync());
  window.addEventListener('online', () => {
    problem = null;
    void sync();
  });
  window.addEventListener('offline', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void sync();
  });
  setInterval(() => {
    if (!document.hidden) void sync();
  }, 30_000);

  render('home');
  refresh();
  void sync();

  // Load the scanner code while we still have signal.
  void import('html5-qrcode');

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    void navigator.serviceWorker.register(`${base}/puerta/sw.js`);
    void navigator.serviceWorker.ready.then(() => {
      $('offline-ready').hidden = false;
    });
  }
}
