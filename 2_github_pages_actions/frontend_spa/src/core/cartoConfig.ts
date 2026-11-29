/**
 * Hub Olympos V5.9 — Configuração Oficial da Integração Cartográfica CARTO (CARTO_API_KEY)
 */
export interface OlymposCartoApi {
  getApiKey: () => string;
  setApiKey: (key: string) => string;
  hasApiKey: () => boolean;
  getStyleUrl: (isDark: boolean) => string;
  getRasterTileUrl: (isDark: boolean) => string;
  transformRequest: (url: string) => { url: string };
}

const STORAGE_KEY = 'olympos_carto_api_key';
const CANONICAL_FALLBACK_KEY = 'cb1_59be_1_e706175c142a6271abaac593';

if (typeof window !== 'undefined') {
  window.OLYMPOS_CARTO_CONFIG = window.OLYMPOS_CARTO_CONFIG || {
    apiKey: CANONICAL_FALLBACK_KEY
  };
}

function getApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = (localStorage.getItem(STORAGE_KEY) || '').trim();
      if (saved) return saved;
    }
  } catch {
    // ignore storage errors
  }

  if (typeof window !== 'undefined') {
    if (typeof window.__OLYMPOS_CARTO_API_KEY__ === 'string' && window.__OLYMPOS_CARTO_API_KEY__.trim()) {
      return window.__OLYMPOS_CARTO_API_KEY__.trim();
    }
    if (typeof window.CARTO_API_KEY === 'string' && window.CARTO_API_KEY.trim()) {
      return window.CARTO_API_KEY.trim();
    }
    if (window.OLYMPOS_CARTO_CONFIG && typeof window.OLYMPOS_CARTO_CONFIG.apiKey === 'string' && window.OLYMPOS_CARTO_CONFIG.apiKey.trim()) {
      return window.OLYMPOS_CARTO_CONFIG.apiKey.trim();
    }
  }
  return CANONICAL_FALLBACK_KEY;
}

function setApiKey(key: string): string {
  const clean = String(key || '').trim();
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) {
        localStorage.setItem(STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.OLYMPOS_CARTO_CONFIG) {
    window.OLYMPOS_CARTO_CONFIG.apiKey = clean || CANONICAL_FALLBACK_KEY;
  }
  return clean || CANONICAL_FALLBACK_KEY;
}

function hasApiKey(): boolean {
  return Boolean(getApiKey());
}

function appendKeyParam(url: string): string {
  const key = getApiKey();
  if (!key) return url;
  if (url.indexOf('key=') !== -1) {
    if (url.indexOf('api_key=') === -1) {
      const sep = url.indexOf('?') === -1 ? '?' : '&';
      return url + sep + 'api_key=' + encodeURIComponent(key);
    }
    return url;
  }
  const sep = url.indexOf('?') === -1 ? '?' : '&';
  if (url.indexOf('api_key=') !== -1) {
    return url + sep + 'key=' + encodeURIComponent(key);
  }
  return url + sep + 'key=' + encodeURIComponent(key) + '&api_key=' + encodeURIComponent(key);
}

function getStyleUrl(isDark: boolean): string {
  const base = isDark
    ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
    : 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
  return appendKeyParam(base);
}

function getRasterTileUrl(isDark: boolean): string {
  const base = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  return appendKeyParam(base);
}

function transformRequest(url: string): { url: string } {
  const key = getApiKey();
  if (key && typeof url === 'string' && (url.indexOf('cartocdn.com') !== -1 || url.indexOf('carto.com') !== -1)) {
    const targetUrl = url.indexOf('key=') === -1 ? appendKeyParam(url) : url;
    return { url: targetUrl };
  }
  return { url };
}

export const OlymposCarto: OlymposCartoApi = {
  getApiKey,
  setApiKey,
  hasApiKey,
  getStyleUrl,
  getRasterTileUrl,
  transformRequest
};

if (typeof window !== 'undefined') {
  window.OlymposCarto = OlymposCarto;
}

export default OlymposCarto;
