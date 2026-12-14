const SERVER_URL_KEY = 'mpms_remote_server_url';

let memoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function getConfiguredServerUrl(): string {
  try {
    return (localStorage.getItem(SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setConfiguredServerUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) {
      localStorage.setItem(SERVER_URL_KEY, clean);
    } else {
      localStorage.removeItem(SERVER_URL_KEY);
    }
  } catch {
    // ignore
  }
}

export function resolveApiUrl(path: string): string {
  const custom = getConfiguredServerUrl();
  if (custom) return `${custom}${path}`;
  return path;
}

export function isServerModeAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  if (getConfiguredServerUrl()) return true;
  const proto = window.location.protocol;
  return proto === 'http:' || proto === 'https:';
}

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  error?: string;
}

export async function apiRequest<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<ApiResult<T>> {
  if (!isServerModeAvailable()) {
    return {
      ok: false,
      status: 0,
      data: {} as T,
      error: 'Không có kết nối máy chủ.',
    };
  }

  const headers: Record<string, string> = {
    'X-Requested-With': 'MPMS',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryAccessToken) {
    headers.Authorization = `Bearer ${memoryAccessToken}`;
  }

  try {
    const res = await fetch(resolveApiUrl(path), {
      ...options,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });

    if (res.status === 401 && retryOn401 && !path.startsWith('/api/auth/')) {
      const refreshed = await attemptTokenRefresh();
      if (refreshed) {
        return apiRequest<T>(path, options, false);
      }
    }

    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = {};
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json as T,
        error: typeof json.error === 'string' ? json.error : `Lỗi máy chủ (${res.status})`,
      };
    }

    return { ok: true, status: res.status, data: json as T };
  } catch {
    return {
      ok: false,
      status: 0,
      data: {} as T,
      error: 'Mất kết nối tới máy chủ. Ứng dụng đang hoạt động ngoại tuyến.',
    };
  }
}

export async function attemptTokenRefresh(): Promise<boolean> {
  try {
    const res = await fetch(resolveApiUrl('/api/auth/refresh'), {
      method: 'POST',
      headers: { 'X-Requested-With': 'MPMS' },
      credentials: 'include',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean; accessToken?: string };
    if (data.ok && data.accessToken) {
      memoryAccessToken = data.accessToken;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
