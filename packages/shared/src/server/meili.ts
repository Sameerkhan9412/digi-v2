/**
 * A small Meilisearch HTTP client (ADR-0020). Meilisearch's API is plain JSON over HTTP, so a
 * thin wrapper on `fetch` is enough and avoids another dependency. The API uses `search` and
 * `multiSearch` with a search-only key; the worker uses the rest with an admin key.
 */

export class MeiliError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'MeiliError';
  }
}

export interface MeiliOptions {
  host: string;
  apiKey?: string;
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface MeiliSearchBody {
  q?: string;
  filter?: string | string[];
  sort?: string[];
  facets?: string[];
  offset?: number;
  limit?: number;
  attributesToRetrieve?: string[];
}

export interface MeiliSearchResult<T = { id: string }> {
  hits: T[];
  estimatedTotalHits?: number;
  totalHits?: number;
  facetDistribution?: Record<string, Record<string, number>>;
}

export interface MeiliTask {
  taskUid: number;
}

export class MeiliClient {
  private readonly host: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: MeiliOptions) {
    this.host = options.host.replace(/\/+$/, '');
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5_000;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.fetchFn(`${this.host}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(this.options.apiKey ? { authorization: `Bearer ${this.options.apiKey}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await response.text();
    const json = text ? (JSON.parse(text) as unknown) : null;
    if (!response.ok) {
      const error = (json ?? {}) as { code?: string; message?: string };
      throw new MeiliError(
        response.status,
        error.code ?? 'unknown',
        error.message ?? `Meilisearch answered ${response.status}`,
      );
    }
    return json as T;
  }

  async health(): Promise<boolean> {
    try {
      const result = await this.request<{ status?: string }>('GET', '/health');
      return result.status === 'available';
    } catch {
      return false;
    }
  }

  search<T = { id: string }>(index: string, body: MeiliSearchBody): Promise<MeiliSearchResult<T>> {
    return this.request('POST', `/indexes/${index}/search`, body);
  }

  /** Several searches in one round trip; results come back in query order. */
  async multiSearch<T = { id: string }>(
    queries: (MeiliSearchBody & { indexUid: string })[],
  ): Promise<MeiliSearchResult<T>[]> {
    const response = await this.request<{ results: MeiliSearchResult<T>[] }>(
      'POST',
      '/multi-search',
      { queries },
    );
    return response.results;
  }

  addDocuments(index: string, documents: object[]): Promise<MeiliTask> {
    return this.request('POST', `/indexes/${index}/documents?primaryKey=id`, documents);
  }

  deleteDocuments(index: string, ids: string[]): Promise<MeiliTask> {
    return this.request('POST', `/indexes/${index}/documents/delete-batch`, ids);
  }

  clear(index: string): Promise<MeiliTask> {
    return this.request('DELETE', `/indexes/${index}/documents`);
  }

  /** Creates the index when missing and applies its settings. Safe to call on every start. */
  async ensureIndex(index: string, settings: object): Promise<void> {
    try {
      await this.request('POST', '/indexes', { uid: index, primaryKey: 'id' });
    } catch (error) {
      // Creation is a queued task, so "already exists" shows up later; a 409 can still occur.
      if (!(error instanceof MeiliError) || error.status !== 409) throw error;
    }
    await this.request('PATCH', `/indexes/${index}/settings`, settings);
  }

  async documentIds(
    index: string,
    offset: number,
    limit: number,
  ): Promise<{ ids: string[]; total: number }> {
    const page = await this.request<{ results: { id: string }[]; total: number }>(
      'GET',
      `/indexes/${index}/documents?fields=id&offset=${offset}&limit=${limit}`,
    );
    return { ids: page.results.map((d) => d.id), total: page.total };
  }

  async waitForTask(taskUid: number, timeoutMs = 30_000): Promise<'succeeded' | 'failed'> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const task = await this.request<{ status: string; error?: { message?: string } }>(
        'GET',
        `/tasks/${taskUid}`,
      );
      if (task.status === 'succeeded') return 'succeeded';
      if (task.status === 'failed' || task.status === 'canceled') return 'failed';
      if (Date.now() > deadline) throw new Error(`Meilisearch task ${taskUid} timed out`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}
