const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');

export const apiBaseUrl = configuredApiBase ?? '';

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

export function apiCredentials(): RequestCredentials {
  return apiBaseUrl ? 'include' : 'same-origin';
}
