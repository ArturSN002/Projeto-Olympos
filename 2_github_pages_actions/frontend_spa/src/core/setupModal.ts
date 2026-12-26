/**
 * Modal Simplificado de Configuração do Supabase (Chave Pública Única).
 * Versão 5.9.0 — Projeto Olympos
 */
import { fetchWithTimeout } from './fetchTimeout';
import { closeModal, openModal } from './modalManager';

const FALLBACK_SUPABASE_URL = 'https://rbwizevjvbvjwtbwwyif.supabase.co';

function getElements() {
  return {
    modal: document.getElementById('supabaseSetupModal'),
    form: document.getElementById('supabaseSetupForm'),
    inputUrl: document.getElementById('setupSupabaseUrl') as HTMLInputElement | null,
    inputKey: document.getElementById('setupSupabaseAnonKey') as HTMLInputElement | null,
    detectedBadge: document.getElementById('setupModalDetectedInfo'),
    btnTest: document.getElementById('testSupabaseConnectionBtn'),
    btnClose: document.getElementById('closeSetupModalBtn'),
    feedback: document.getElementById('setupModalFeedback')
  };
}

function escapeHtmlLocal(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeUrl(rawUrl: string): string {
  return String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1(\/.*)?$/i, '');
}

function extrairUrlLocalDaChave(rawKey: string): string | null {
  if (window.OlymposSupabase && typeof window.OlymposSupabase.extrairUrlSupabaseDaChave === 'function') {
    return window.OlymposSupabase.extrairUrlSupabaseDaChave(rawKey);
  }
  const k = String(rawKey || '').trim();
  const parts = k.split('.');
  if (parts.length !== 3) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const payload = JSON.parse(atob(b64));
    if (payload && typeof payload.ref === 'string' && /^[a-z0-9]{15,35}$/i.test(payload.ref.trim())) {
      return 'https://' + payload.ref.trim().toLowerCase() + '.supabase.co';
    }
    if (payload && typeof payload.iss === 'string' && payload.iss.startsWith('https://')) {
      return normalizeUrl(payload.iss);
    }
  } catch {
    // ignore malformed JWT
  }
  return null;
}

export function resolverUrlAutomatica(rawKey: string): string {
  const derived = extrairUrlLocalDaChave(rawKey);
  if (derived) return derived;
  let saved = '';
  try {
    saved = normalizeUrl(localStorage.getItem('olympos_supabase_url') || '');
  } catch {
    saved = '';
  }
  if (saved && saved.startsWith('https://')) return saved;
  if (window.OlymposSupabase && window.OlymposSupabase.DEFAULT_PUBLIC_SUPABASE_URL) {
    return window.OlymposSupabase.DEFAULT_PUBLIC_SUPABASE_URL;
  }
  return FALLBACK_SUPABASE_URL;
}

function atualizarIndicadorProjetoDetectado(rawKey: string): void {
  const el = getElements();
  const keyTrim = String(rawKey || '').trim();
  const derived = extrairUrlLocalDaChave(keyTrim);
  const resolved = resolverUrlAutomatica(keyTrim);

  if (el.inputUrl) {
    el.inputUrl.value = resolved;
  }

  if (!el.detectedBadge) return;

  if (!keyTrim) {
    el.detectedBadge.innerHTML =
      (window.OlymposIcons ? window.OlymposIcons.ui('lock') : '') +
      ' Endpoint Supabase e Gateway GAS serão detectados automaticamente a partir da chave pública.';
    return;
  }

  if (derived) {
    const host = escapeHtmlLocal(derived.replace(/^https:\/\//i, ''));
    el.detectedBadge.innerHTML =
      (window.OlymposIcons ? window.OlymposIcons.ui('check') : '') +
      ' Projeto detectado automaticamente no token JWT: ' +
      host +
      ' • Gateway GAS vinculado automaticamente.';
  } else if (keyTrim.startsWith('sb_publishable_') && keyTrim.length > 20) {
    const hostFallback = escapeHtmlLocal(resolved.replace(/^https:\/\//i, ''));
    el.detectedBadge.innerHTML =
      (window.OlymposIcons ? window.OlymposIcons.ui('check') : '') +
      ' Chave publicável reconhecida • Endpoint canônico ativo (' +
      hostFallback +
      ') • Gateway GAS automático.';
  } else {
    el.detectedBadge.innerHTML =
      (window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle') : '') +
      ' Informe uma chave pública JWT (eyJ...) ou sb_publishable_* válida do Supabase.';
  }
}

export async function abrirModal(): Promise<void> {
  if (!document.getElementById('supabaseSetupModal') && window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('setup');
  }
  bindEvents();
  const el = getElements();
  if (!el.modal) return;

  let savedKey = '';
  try {
    savedKey = localStorage.getItem('olympos_supabase_anon_key') || '';
  } catch {
    savedKey = '';
  }
  if (el.inputKey) {
    el.inputKey.value = savedKey;
  }
  atualizarIndicadorProjetoDetectado(savedKey);

  if (el.feedback) {
    el.feedback.style.display = 'none';
    el.feedback.textContent = '';
  }

  openModal(el.modal);
  window.setTimeout(() => {
    el.inputKey?.focus?.();
  }, 0);
}

export function fecharModal(): void {
  const el = getElements();
  if (el.modal) {
    closeModal(el.modal);
  }
}

function exibirFeedback(mensagem: string, tipo: 'sucesso' | 'aviso' | 'erro'): void {
  const el = getElements();
  if (!el.feedback) return;

  el.feedback.style.display = 'block';
  el.feedback.textContent = mensagem;

  if (tipo === 'sucesso') {
    el.feedback.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
    el.feedback.style.color = '#10b981';
    el.feedback.style.border = '1px solid rgba(16, 185, 129, 0.3)';
  } else if (tipo === 'aviso') {
    el.feedback.style.backgroundColor = 'rgba(245, 158, 11, 0.15)';
    el.feedback.style.color = '#f59e0b';
    el.feedback.style.border = '1px solid rgba(245, 158, 11, 0.3)';
  } else {
    el.feedback.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
    el.feedback.style.color = '#ef4444';
    el.feedback.style.border = '1px solid rgba(239, 68, 68, 0.3)';
  }
}

export async function testarConexao(): Promise<void> {
  const el = getElements();
  const key = (el.inputKey ? el.inputKey.value : '').trim();

  if (!key || key.length < 20) {
    exibirFeedback('Informe uma Chave Pública (Anon Key) válida do Supabase.', 'erro');
    return;
  }

  const url = resolverUrlAutomatica(key);
  if (el.inputUrl) {
    el.inputUrl.value = url;
  }

  exibirFeedback('Testando conectividade automática com ' + url.replace(/^https:\/\//i, '') + '...', 'aviso');

  try {
    const endpoint = url.replace(/\/$/, '') + '/rest/v1/';
    const response = await fetchWithTimeout(endpoint, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key
      }
    }, 12_000);

    if (response.ok || response.status === 200 || response.status === 404 || response.status === 401) {
      if (response.status === 401) {
        exibirFeedback('O projeto respondeu, mas a Chave Pública informada foi recusada (HTTP 401). Verifique a chave.', 'erro');
      } else {
        exibirFeedback('Conexão estabelecida com sucesso usando apenas a Chave Pública! (Status ' + response.status + ')', 'sucesso');
      }
    } else {
      exibirFeedback('Resposta inesperada da instância Supabase: HTTP ' + response.status, 'aviso');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[OlymposSetupModal] Erro ao testar conexão:', err);
    exibirFeedback('Falha de rede ao conectar à instância derivada: ' + msg, 'erro');
  }
}

export function salvarConfiguracao(e?: Event): void {
  if (e && e.preventDefault) e.preventDefault();
  const el = getElements();

  const key = (el.inputKey ? el.inputKey.value : '').trim();
  if (!key || key.length < 20) {
    exibirFeedback('A Chave Pública do Supabase informada é inválida.', 'erro');
    return;
  }

  const url = resolverUrlAutomatica(key);
  if (el.inputUrl) {
    el.inputUrl.value = url;
  }

  try {
    localStorage.setItem('olympos_supabase_url', url);
    localStorage.setItem('olympos_supabase_anon_key', key);

    if (window.OlymposApi && window.OlymposApi.DEFAULT_API_URL) {
      localStorage.setItem('olympos_api_url', window.OlymposApi.DEFAULT_API_URL);
    }

    if (window.OlymposSupabase && typeof window.OlymposSupabase.init === 'function') {
      window.OlymposSupabase.init(true);
    }

    exibirFeedback('Chave Pública validada e instância configurada automaticamente!', 'sucesso');

    setTimeout(() => {
      fecharModal();
      if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
        window.OlymposApp.showToast('Chave Pública salva! Endpoint Supabase e Gateway GAS vinculados automaticamente.', 'success');
      }
    }, 700);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    exibirFeedback('Erro ao salvar no localStorage: ' + msg, 'erro');
  }
}

function bindEvents(): void {
  const el = getElements();

  if (el.btnClose && el.btnClose.dataset.setupBound !== '1') {
    el.btnClose.dataset.setupBound = '1';
    el.btnClose.addEventListener('click', fecharModal);
  }
  if (el.btnTest && el.btnTest.dataset.setupBound !== '1') {
    el.btnTest.dataset.setupBound = '1';
    el.btnTest.addEventListener('click', () => {
      void testarConexao();
    });
  }
  if (el.form && el.form.dataset.setupBound !== '1') {
    el.form.dataset.setupBound = '1';
    el.form.addEventListener('submit', salvarConfiguracao);
  }
  if (el.inputKey && el.inputKey.dataset.setupBound !== '1') {
    el.inputKey.dataset.setupBound = '1';
    el.inputKey.addEventListener('input', () => {
      atualizarIndicadorProjetoDetectado(el.inputKey ? el.inputKey.value : '');
    });
  }

  const btnOpenFromLogin = document.getElementById('openSetupModalFromLoginBtn');
  if (btnOpenFromLogin && btnOpenFromLogin.dataset.setupBound !== '1') {
    btnOpenFromLogin.dataset.setupBound = '1';
    btnOpenFromLogin.addEventListener('click', () => {
      void abrirModal();
    });
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
}

export const OlymposSetupModal = {
  abrirModal,
  fecharModal,
  testarConexao,
  salvarConfiguracao,
  resolverUrlAutomatica
};

if (typeof window !== 'undefined') {
  window.OlymposSetupModal = OlymposSetupModal;
}

export default OlymposSetupModal;
