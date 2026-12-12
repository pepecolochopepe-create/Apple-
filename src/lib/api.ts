export function apiUrl(path: string): string {
  const base = (import.meta.env['VITE_API_BASE_URL'] as string | undefined)?.trim().replace(/\/+$/, '');
  if (!base) return path;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
}

export async function parseJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  const text = await res.text();
  if (!text) return {} as T & { error?: string };
  try {
    return JSON.parse(text) as T & { error?: string };
  } catch {
    if (res.status === 404) {
      return {
        error:
          'Error 404: No hay servidor backend activo en este dominio. Si publicaste en otro dominio, despliega la app completa (Node.js) o vuelve a publicar desde AI Studio.',
      } as T & { error?: string };
    }
    return {
      error: res.ok
        ? 'Formato de respuesta inválido del servidor.'
        : `Error del servidor (${res.status}). Verifica que el servidor backend esté activo en este dominio.`,
    } as T & { error?: string };
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function ownerFetch(
  input: string,
  ownerToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${ownerToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(apiUrl(input), { ...init, headers });
}

