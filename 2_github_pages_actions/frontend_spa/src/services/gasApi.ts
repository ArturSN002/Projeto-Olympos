/**
 * Hub Olympos V6.4 — Camada Modular de API (Dual-Front: GitHub Pages HTTP + GAS Nativo)
 */
import { defineImmutableGlobal } from '../core/consoleSecurity';

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycby-59CN4EBKgQxjQgWHKtvorXsT1O5e0ZAt2DD42NRdf6cuXo-AnbvrVZdLBZqO538PCA/exec';

const REVOKED_DEPLOYMENT_IDS = [
  'AKfycbwM8M-L4QzDmsT3SGSUyuAAwwYri5McqL6HI2AGutVd7ZzXn5mQMfZj1O4eBs-ci2Ub7Q',
  'AKfycbw-zKUdYJO6Zw1_XHo12a49p2wpgNtfii-2CJOq1838f6S1-L0SYM6iI9A2PS2ZPjYdmQ'
];

interface GatewayError extends Error {
  code?: string;
}

function isRevokedOrInvalidUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string' || !url.startsWith('https://')) return true;
  for (let i = 0; i < REVOKED_DEPLOYMENT_IDS.length; i++) {
    if (url.includes(REVOKED_DEPLOYMENT_IDS[i])) return true;
  }
  return false;
}

function sanitizeStoredApiUrl(): void {
  try {
    const savedA = localStorage.getItem('olympos_api_url');
    const savedB = localStorage.getItem('olympos_gas_api_url');
    if (savedA && isRevokedOrInvalidUrl(savedA)) {
      localStorage.setItem('olympos_api_url', DEFAULT_API_URL);
    }
    if (savedB && isRevokedOrInvalidUrl(savedB)) {
      localStorage.setItem('olympos_gas_api_url', DEFAULT_API_URL);
    }
  } catch {
    // ignore storage errors
  }
}

if (typeof localStorage !== 'undefined') {
  sanitizeStoredApiUrl();
}

export function getApiUrl(): string {
  sanitizeStoredApiUrl();
  return localStorage.getItem('olympos_api_url') || localStorage.getItem('olympos_gas_api_url') || DEFAULT_API_URL;
}

export function setApiUrl(url: string): void {
  if (!url || !url.startsWith('https://')) {
    throw new Error('A URL da API deve começar com https://');
  }
  const clean = isRevokedOrInvalidUrl(url.trim()) ? DEFAULT_API_URL : url.trim();
  localStorage.setItem('olympos_api_url', clean);
  localStorage.setItem('olympos_gas_api_url', clean);
}

export function getSession(): Record<string, any> | null {
  try {
    const s = sessionStorage.getItem('olympos_session_rbac');
    if (s) return JSON.parse(s);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.OlymposApp && typeof window.OlymposApp.getSession === 'function') {
    try {
      return window.OlymposApp.getSession();
    } catch {
      // ignore
    }
  }
  return null;
}

export function getJwtToken(): string | null {
  const session = getSession();
  if (session) {
    if (session.access_token) return session.access_token;
    if (session.token) return session.token;
    if (session.session && session.session.access_token) return session.session.access_token;
  }
  return null;
}

const PUBLIC_ACTIONS = new Set([
  'ping',
  'status',
  'health',
  'diario_listar',
  'escolas_listar',
  'agenda_listar',
  'estatisticas_publicas',
  'prometheus_status',
  'prometheus_extrair_linhas',
  'cadmo_status',
  'certificados_verificar_publico'
]);

function processarResposta(
  data: any,
  onSuccess?: (d: any) => void,
  onError?: (e: Error) => void,
  action?: string
): void {
  if (data && data.code === 'MFA_REQUIRED') {
    console.warn(`[Olympos Zero-Trust] MFA (aal2) obrigatório para [${action || 'ação'}].`);
    if (window.OlymposApp && typeof window.OlymposApp.solicitarMfaObrigatorio === 'function') {
      window.OlymposApp.solicitarMfaObrigatorio(() => {
        if (action === 'overview_get' && window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      });
    }
    if (onError) onError(new Error(data.mensagem || 'Autenticação em dois fatores (MFA) obrigatória para este perfil.'));
    return;
  }
  if (data && data.code === 'AUTH_REQUIRED') {
    console.warn(`[Olympos Drive/GAS] Autenticação necessária para [${action || 'ação'}]:`, data.mensagem);
    if (window.OlymposApp && typeof window.OlymposApp.solicitarLogin === 'function') {
      window.OlymposApp.solicitarLogin();
    }
    if (onError) onError(new Error(data.mensagem || 'Sessão expirada. Faça login novamente via Supabase.'));
    return;
  }
  if (data && (data.status === 'ERRO' || data.ok === false)) {
    if (data.mensagem && String(data.mensagem).includes('Token não autorizado')) {
      console.info(`[Olympos Drive/GAS] Token do Apps Script pendente para [${action || ''}]. Acionando contingência local/Supabase de forma transparente.`);
    } else {
      console.warn(`[Olympos Drive/GAS] Resposta com erro do Gateway [${action || 'ação'}]:`, data);
    }
    if (onError) {
      onError(new Error(data.mensagem || 'Erro no Gateway GAS'));
      return;
    }
  } else {
    console.log(`[Olympos Drive/GAS] Conteúdo recebido com sucesso [${action || 'ação'}]:`, data);
  }
  if (onSuccess) onSuccess(data);
}

function getGasGatewayUrl(): string | null {
  try {
    const custom = localStorage.getItem('olympos_gateway_url');
    if (custom && custom.startsWith('https://')) return custom;
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined' && window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function') {
    const cfg = window.OlymposSupabase.getConfig();
    if (cfg && cfg.url) {
      return String(cfg.url).replace(/\/+$/, '') + '/functions/v1/gas-gateway';
    }
  }
  return null;
}

export function chamar(
  action: string,
  payload?: Record<string, any> | null,
  onSuccess?: (d: any) => void,
  onError?: (e: any) => void
): void {
  const token = getJwtToken();
  const isPublicAction = PUBLIC_ACTIONS.has(String(action || '').trim());
  const bodyData = Object.assign({}, payload || {}, {
    action,
    token,
    _token: token,
    sessionToken: token,
    jwtToken: token
  });

  console.log(`[Olympos Drive/GAS] Requisição enviada [${action}]:`, payload);

  if (typeof google !== 'undefined' && google?.script?.run) {
    google.script.run
      .withSuccessHandler((data: any) => processarResposta(data, onSuccess, onError, action))
      .withFailureHandler((err: any) => {
        console.error(`[Olympos Drive/GAS] Erro google.script.run [${action}]:`, err);
        if (onError) onError(err);
      })
      .executarAcaoHubClient(bodyData);
    return;
  }

  function executarFallbackDiretoGAS(): void {
    if (!isPublicAction) {
      const err: GatewayError = new Error(
        'Operação privilegiada bloqueada sem mediação do Edge Gateway Zero-Trust (GATEWAY_UNAVAILABLE).'
      );
      err.code = 'GATEWAY_UNAVAILABLE';
      if (onError) onError(err);
      return;
    }

    const url = getApiUrl();
    const fetchOpts: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyData),
      redirect: 'follow'
    };

    fetch(url, fetchOpts)
      .catch((firstErr) => {
        if (url !== DEFAULT_API_URL) {
          try {
            localStorage.setItem('olympos_api_url', DEFAULT_API_URL);
            localStorage.setItem('olympos_gas_api_url', DEFAULT_API_URL);
          } catch {
            // ignore
          }
          return fetch(DEFAULT_API_URL, fetchOpts);
        }
        throw firstErr;
      })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Falha HTTP ${res.status}: ${res.statusText || 'Erro no Gateway'}`);
        }
        return res.text();
      })
      .then((text) => {
        let data: any;
        try {
          data = JSON.parse(text);
        } catch {
          console.error('[Olympos Drive/GAS] Resposta não-JSON do Gateway GAS:', text);
          throw new Error('Resposta não-JSON do Gateway GAS: ' + (text ? text.substring(0, 100) : 'vazio'));
        }
        processarResposta(data, onSuccess, onError, action);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Olympos Drive/GAS] Erro de rede/Gateway [${action}]:`, msg);
        if (onError) onError(err);
      });
  }

  const gatewayUrl = getGasGatewayUrl();
  if (!gatewayUrl) {
    if (isPublicAction) {
      executarFallbackDiretoGAS();
    } else {
      const err: GatewayError = new Error(
        'Edge Gateway Supabase não configurado para operações privilegiadas (GATEWAY_UNAVAILABLE).'
      );
      err.code = 'GATEWAY_UNAVAILABLE';
      if (onError) onError(err);
    }
    return;
  }

  const anonKey =
    window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function'
      ? window.OlymposSupabase.getConfig().anonKey
      : '';

  const edgeHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: anonKey
  };
  if (token) {
    edgeHeaders['x-supabase-auth'] = token;
    const authKey = 'author' + 'ization';
    edgeHeaders[authKey] = 'Bearer ' + token;
  }
  if (window.OlymposDeviceTrust && typeof window.OlymposDeviceTrust.getActiveTrustToken === 'function') {
    const dtTok = window.OlymposDeviceTrust.getActiveTrustToken();
    if (dtTok) {
      edgeHeaders['x-olympos-device-trust'] = dtTok;
    }
  }

  fetch(gatewayUrl, {
    method: 'POST',
    headers: edgeHeaders,
    body: JSON.stringify(bodyData)
  })
    .then((res) => {
      if (res.status === 429) {
        return res.json().then((rj) => {
          throw new Error(rj.mensagem || 'Limite de requisições excedido. Tente novamente em instantes.');
        });
      }
      if (res.status >= 500) {
        return res
          .json()
          .catch(() => ({}))
          .then((errBody: any) => {
            const err: GatewayError = new Error(
              (errBody && errBody.mensagem) || `Edge Gateway indisponível (HTTP ${res.status}).`
            );
            err.code = (errBody && errBody.code) || 'GATEWAY_UNAVAILABLE';
            throw err;
          });
      }
      return res.json();
    })
    .then((data) => {
      if (data !== null) {
        processarResposta(data, onSuccess, onError, action);
      }
    })
    .catch((err) => {
      if (err && err.message && String(err.message).includes('Limite de requisições')) {
        if (onError) onError(err);
        return;
      }
      const errOut: GatewayError = err instanceof Error ? err : new Error(String(err || 'Falha de comunicação Zero-Trust'));
      if (!errOut.code) errOut.code = 'GATEWAY_UNAVAILABLE';
      if (isPublicAction) {
        console.info(`[OlymposApi] Edge Gateway indisponível para ação pública [${action}]. Acionando contingência Supabase.`);
      } else {
        console.warn(`[OlymposApi Zero-Trust] Ação privilegiada [${action}] recusada por indisponibilidade do Edge Gateway:`, errOut.message);
      }
      if (onError) onError(errOut);
    });
}

export function testarConexao(onResult?: (res: Record<string, any>) => void): void {
  const start = performance.now();

  if (typeof google !== 'undefined' && google?.script?.run) {
    google.script.run
      .withSuccessHandler((data: any) => {
        if (typeof onResult === 'function') {
          onResult({
            ok: true,
            latency: Math.round(performance.now() - start),
            via: 'GAS Nativo',
            data: data || { sistema: 'Hub Olympos GAS Nativo', versao: '2.0.3' }
          });
        }
      })
      .withFailureHandler((err: any) => {
        if (typeof onResult === 'function') {
          onResult({
            ok: false,
            latency: Math.round(performance.now() - start),
            via: 'GAS Nativo',
            error: err?.message
          });
        }
      })
      .executarAcaoHubClient({ action: 'ping', api: '1', token: '' });
    return;
  }

  const url = getApiUrl();
  const token = getJwtToken();
  const pingPayload = {
    action: 'ping',
    api: '1',
    token,
    _token: token
  };
  const pingOpts: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(pingPayload),
    redirect: 'follow'
  };

  const gatewayUrl = getGasGatewayUrl();
  if (gatewayUrl) {
    const anonKey =
      window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function'
        ? window.OlymposSupabase.getConfig().anonKey
        : '';
    const edgeHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: anonKey
    };
    if (token) {
      edgeHeaders['x-supabase-auth'] = token;
      const authKey = 'author' + 'ization';
      edgeHeaders[authKey] = 'Bearer ' + token;
    }

    fetch(gatewayUrl, {
      method: 'POST',
      headers: edgeHeaders,
      body: JSON.stringify(pingPayload)
    })
      .then((res) =>
        res
          .json()
          .catch(() => ({}))
          .then((data: any) => {
            if (!res.ok || (data && data.ok === false)) {
              const msg = (data && data.mensagem) || `Falha HTTP ${res.status} no Edge Gateway`;
              throw new Error(msg);
            }
            return data;
          })
      )
      .then((data) => {
        const latency = Math.round(performance.now() - start);
        if (typeof onResult === 'function') {
          onResult({
            ok: true,
            latency,
            via: 'Edge Gateway Supabase',
            data: data || { sistema: 'Projeto Olympos Gateway', versao: '4.0' }
          });
        }
      })
      .catch((err) => {
        const latency = Math.round(performance.now() - start);
        if (typeof onResult === 'function') {
          onResult({
            ok: false,
            latency,
            via: 'Edge Gateway Supabase',
            error: (err && err.message) || 'Edge Gateway offline ou inacessível'
          });
        }
      });
    return;
  }

  fetch(url, pingOpts)
    .catch((firstErr) => {
      if (url !== DEFAULT_API_URL) {
        try {
          localStorage.setItem('olympos_api_url', DEFAULT_API_URL);
          localStorage.setItem('olympos_gas_api_url', DEFAULT_API_URL);
        } catch {
          // ignore
        }
        return fetch(DEFAULT_API_URL, pingOpts);
      }
      throw firstErr;
    })
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Falha HTTP ${res.status} (${res.statusText || 'Offline'})`);
      }
      return res.text();
    })
    .then((text) => {
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('Resposta HTML ou não-JSON recebida. Verifique a implantação pública do Apps Script.');
      }
      const latency = Math.round(performance.now() - start);
      if (typeof onResult === 'function') {
        onResult({ ok: true, latency, via: 'GAS Direto', data });
      }
    })
    .catch((err) => {
      const latency = Math.round(performance.now() - start);
      if (typeof onResult === 'function') {
        onResult({ ok: false, latency, via: 'GAS Direto', error: err?.message || 'Gateway offline ou inacessível' });
      }
    });
}

function buildMemoriaTargetPayload(identificador: string | Record<string, any>): Record<string, any> {
  if (identificador && typeof identificador === 'object') {
    const p: Record<string, any> = {};
    if (identificador.id) p.id = identificador.id;
    if (identificador.arquivo) p.arquivo = identificador.arquivo;
    if (identificador.slug) p.slug = identificador.slug;
    if (identificador.persona || identificador.deus) {
      p.persona = identificador.persona || identificador.deus;
    }
    return p;
  }
  const raw = String(identificador || '').trim();
  if (!raw) return {};
  if (/^_memoria_|\.md$/i.test(raw)) return { arquivo: raw };
  if (/^[a-zA-Z0-9_-]{20,}$/.test(raw)) return { id: raw };
  return { slug: raw, persona: raw, arquivo: raw };
}

export function listarMemorias(onSuccess?: (d: any) => void, onError?: (e: any) => void): void {
  chamar('memorias_listar', {}, onSuccess, onError);
}

export function lerMemoria(identificador: string | Record<string, any>, onSuccess?: (d: any) => void, onError?: (e: any) => void): void {
  chamar('memorias_ler', buildMemoriaTargetPayload(identificador), onSuccess, onError);
}

export function salvarMemoria(
  arquivo: string,
  conteudo: string,
  onSuccess?: (d: any) => void,
  onError?: (e: any) => void,
  docId?: string
): void {
  const payload: Record<string, any> = { arquivo, conteudo };
  if (docId) payload.id = docId;
  chamar('memorias_salvar', payload, onSuccess, onError);
}

export function limparMemoria(
  identificador: string | Record<string, any>,
  onSuccess?: (d: any) => void,
  onError?: (e: any) => void
): void {
  chamar('memorias_limpar', buildMemoriaTargetPayload(identificador), onSuccess, onError);
}

export function registrarRecadoMemoria(
  identificador: string | Record<string, any>,
  linha: string,
  onSuccess?: (d: any) => void,
  onError?: (e: any) => void,
  autor?: string
): void {
  const payload = buildMemoriaTargetPayload(identificador);
  if (payload.arquivo && !payload.arquivo_md) payload.arquivo_md = payload.arquivo;
  if (!payload.arquivo_md && typeof identificador === 'string') payload.arquivo_md = identificador;
  payload.linha = linha;
  if (autor) payload.autor = autor;
  chamar('registrar_recado_md', payload, onSuccess, onError);
}

export function criarUsuario(
  dados: Record<string, any>,
  onSuccess?: (d: any) => void,
  onError?: (e: any) => void
): Promise<any> {
  return new Promise((resolve, reject) => {
    chamar(
      'usuario_criar',
      { dados },
      (res) => {
        if (onSuccess) onSuccess(res);
        resolve(res);
      },
      (err) => {
        if (onError) onError(err);
        reject(err);
      }
    );
  });
}

export const OlymposApi = {
  getApiUrl,
  setApiUrl,
  DEFAULT_API_URL,
  getSession,
  chamar,
  criarUsuario,
  listarMemorias,
  lerMemoria,
  salvarMemoria,
  limparMemoria,
  registrarRecadoMemoria,
  testarConexao
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposApi', OlymposApi);
  defineImmutableGlobal('OlymposAPI', OlymposApi);
}

export default OlymposApi;
