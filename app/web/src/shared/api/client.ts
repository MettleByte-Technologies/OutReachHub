export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

type UnauthorizedHandler = () => void;

let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthHandler?: boolean;
}

function resolveApiUrl(path: string): string {
  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  return apiBase && path.startsWith('/') ? `${apiBase}${path}` : path;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, skipAuthHandler = false, ...rest } = options;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const computedHeaders = new Headers(headers);

  if (!isFormData && body !== undefined && !computedHeaders.has('Content-Type')) {
    computedHeaders.set('Content-Type', 'application/json');
  }

  const response = await fetch(resolveApiUrl(path), {
    ...rest,
    credentials: 'include',
    headers: computedHeaders,
    body:
      body === undefined
        ? undefined
        : isFormData
          ? (body as FormData)
          : JSON.stringify(body),
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : await response.text().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && !skipAuthHandler && onUnauthorized) {
      onUnauthorized();
    }

    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) ||
      (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
        ? data.message
        : null) ||
      `Request failed (${response.status})`;

    throw new ApiError(response.status, message, data);
  }

  return data as T;
}

export const apiClient = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),
  download: async (
    path: string,
    options: RequestOptions & { method?: 'GET' | 'POST' } = {}
  ): Promise<{ blob: Blob; filename: string | null }> => {
    const { body, headers, skipAuthHandler = false, method = 'GET', ...rest } = options;
    const computedHeaders = new Headers(headers);
    if (body !== undefined && !computedHeaders.has('Content-Type')) {
      computedHeaders.set('Content-Type', 'application/json');
    }

    const response = await fetch(resolveApiUrl(path), {
      ...rest,
      method,
      credentials: 'include',
      headers: computedHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (!response.ok) {
      if (response.status === 401 && !skipAuthHandler && onUnauthorized) {
        onUnauthorized();
      }
      const data = await response.json().catch(() => null);
      const message =
        (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : null) || `Download failed (${response.status})`;
      throw new ApiError(response.status, message, data);
    }

    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
    const filename = match ? decodeURIComponent(match[1]) : null;
    const blob = await response.blob();
    return { blob, filename };
  },
};
