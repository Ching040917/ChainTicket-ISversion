// A return target is a route inside this site, never an external URL or another login.
export function safeAccountReturn(value: unknown): string {
  const fallback = '/marketplace';
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'https://return.invalid');
    if (url.origin !== 'https://return.invalid' || url.pathname.startsWith('//') || /^\/login\/?$/i.test(url.pathname)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch { return fallback; }
}
