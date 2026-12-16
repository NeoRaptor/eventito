import type { ActionName, Actions, ApiResponse } from './types';

export interface ApiClient {
  call<A extends ActionName>(
    action: A,
    params: Actions[A]['params'],
    token?: string,
  ): Promise<ApiResponse<Actions[A]['data']>>;
}

export function createHttpClient(apiUrl: string): ApiClient {
  return {
    async call(action, params, token) {
      try {
        // Apps Script only tolerates CORS "simple requests": text/plain, no custom headers.
        const res = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ ...params, action, token }),
          redirect: 'follow',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch {
        return {
          ok: false,
          error: { code: 'NETWORK', message: 'No pudimos conectarnos. Revisa tu señal.' },
        };
      }
    },
  };
}

export async function getApi(apiUrl: string): Promise<ApiClient> {
  if (import.meta.env.PUBLIC_API_MOCK === '1') {
    const { createMockClient } = await import('./api.mock');
    const mock = createMockClient(undefined, globalThis.localStorage);
    return {
      // The mock never touches the network, so it has to fake being offline.
      call: (action, params, token) =>
        globalThis.navigator?.onLine === false
          ? Promise.resolve({
              ok: false,
              error: { code: 'NETWORK', message: 'No pudimos conectarnos. Revisa tu señal.' },
            })
          : mock.call(action, params, token),
    };
  }
  return createHttpClient(apiUrl);
}
