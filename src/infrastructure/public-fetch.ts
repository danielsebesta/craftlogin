import { readBoundedResponseBody } from '../mojang/bounded-body.js';
import { WorkBudget, WorkBudgetExceededError } from './work-budget.js';

const REQUEST_WINDOW_MS = 60_000;
// A browser asks for every face of an administrator list at once, and none may be cached yet.
const WAITING_REQUESTS = 64;
// A caller deadline that passed this soon after the request left the queue was used
// up by waiting, which says nothing about the upstream.
const MEANINGFUL_ATTEMPT_MS = 2_000;

export interface PublicFetchOptions {
  /** Ceiling per upstream origin, so anonymous traffic cannot use up a shared upstream quota. */
  readonly requestsPerMinute?: number;
}

interface ProviderState {
  readonly budget: WorkBudget;
  retryAt: number;
  windowCount: number;
  windowStartedAt: number;
}

/** Public, credential-free assets only. Deduplication never touches token-bearing traffic. */
export function createPublicFetch(
  fetchImplementation: typeof fetch = fetch,
  options: PublicFetchOptions = {},
): typeof fetch {
  const requestsPerMinute = options.requestsPerMinute ?? Number.POSITIVE_INFINITY;
  const providers = new Map<string, ProviderState>();
  interface BufferedResponse {
    body: Uint8Array | null;
    init: ResponseInit;
  }
  const pending = new Map<string, Promise<BufferedResponse>>();
  return async (input, init): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (init?.method !== undefined && init.method !== 'GET')
      throw new TypeError('Public GET required');
    let provider = providers.get(url.origin);
    if (provider === undefined) {
      if (providers.size >= 16) throw new WorkBudgetExceededError('Upstream budget exhausted');
      provider = {
        budget: new WorkBudget(8, WAITING_REQUESTS),
        retryAt: 0,
        windowCount: 0,
        windowStartedAt: 0,
      };
      providers.set(url.origin, provider);
    }
    if (provider.retryAt > Date.now()) throw new WorkBudgetExceededError('Upstream cooling down');
    const key = url.href;
    const existing = pending.get(key);
    if (existing !== undefined) {
      const result = await existing;
      return new Response(result.body, result.init);
    }
    const state = provider;
    admitToWindow(state, requestsPerMinute);
    const operation = state.budget.run(async (): Promise<BufferedResponse> => {
      const startedAt = Date.now();
      try {
        const response = await fetchImplementation(input, {
          ...init,
          redirect: 'error',
          signal:
            init?.signal === undefined || init.signal === null
              ? AbortSignal.timeout(5000)
              : AbortSignal.any([init.signal, AbortSignal.timeout(5000)]),
        });
        if (response.status === 429 || response.status >= 500) state.retryAt = Date.now() + 5000;
        const body = await readBoundedResponseBody(response, 2 * 1024 * 1024, 'Public upstream');
        return {
          body: [204, 205, 304].includes(response.status) ? null : new Uint8Array(body),
          init: {
            headers: response.headers,
            status: response.status,
            statusText: response.statusText,
          },
        };
      } catch (error: unknown) {
        if (init?.signal?.aborted !== true || Date.now() - startedAt >= MEANINGFUL_ATTEMPT_MS) {
          state.retryAt = Date.now() + 5000;
        }
        throw error;
      }
    });
    pending.set(key, operation);
    try {
      const result = await operation;
      return new Response(result.body, result.init);
    } finally {
      pending.delete(key);
    }
  };
}

function admitToWindow(state: ProviderState, limit: number): void {
  const now = Date.now();
  if (now - state.windowStartedAt >= REQUEST_WINDOW_MS) {
    state.windowStartedAt = now;
    state.windowCount = 0;
  }
  if (state.windowCount >= limit) {
    throw new WorkBudgetExceededError('Upstream request allowance exhausted');
  }
  state.windowCount += 1;
}
