/**
 * Cliente de Inicialização Supabase com Proteção Contra Falhas (Resilience Layer).
 * Versão 5.9.0 — Projeto Olympos (Tipagem Canônica Database)
 */
import type { Database } from '../types/database.types';
import { defineImmutableGlobal, redactSensitiveText } from '../core/consoleSecurity';

export type TypedSupabaseClient = {
  from: <T extends keyof Database['public']['Tables']>(table: T | string) => any;
  rpc: <F extends keyof Database['public']['Functions']>(fn: F | string, args?: Record<string, any>) => Promise<any>;
  auth: any;
  channel?: (...args: any[]) => any;
  removeChannel?: (...args: any[]) => any;
};

let supabaseInstance: TypedSupabaseClient | null = null;
let cachedProfile: Record<string, any> | null = null;
let activeUrl: string | null = null;
let activeKey: string | null = null;

function normalizeSupabaseUrl(rawUrl: string | null | undefined): string {
  return String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1(\/.*)?$/i, '');
}

export const DEFAULT_PUBLIC_SUPABASE_URL = 'https://rbwizevjvbvjwtbwwyif.supabase.co';
const DEFAULT_PUBLIC_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJid2l6ZXZqdmJ2and0Ynd3eWlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0NjA1NDgsImV4cCI6MjEwOTAzNjU0OH0.R5WH_n4EXZqO7x1GMIhH1LV4F5DvYnMMsnsdzoQGjIk';

export function extrairUrlSupabaseDaChave(rawKey: string | null | undefined): string | null {
  const k = String(rawKey || '').trim();
  if (!k) return null;
  const parts = k.split('.');
  if (parts.length !== 3) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) {
      b64 += '=';
    }
    const decoded = atob(b64);
    const payload = JSON.parse(decoded);
    if (payload && typeof payload.ref === 'string' && /^[a-z0-9]{15,35}$/i.test(payload.ref.trim())) {
      return 'https://' + payload.ref.trim().toLowerCase() + '.supabase.co';
    }
    if (payload && typeof payload.iss === 'string' && payload.iss.startsWith('https://') && payload.iss.includes('.supabase.')) {
      return normalizeSupabaseUrl(payload.iss);
    }
  } catch {
    // Chave não é JWT padrão decodificável
  }
  return null;
}

export function getConfig(): { url: string; anonKey: string } {
  let key = '';
  try {
    key = (localStorage.getItem('olympos_supabase_anon_key') || '').trim();
  } catch {
    key = '';
  }
  if (!key) {
    key = DEFAULT_PUBLIC_SUPABASE_ANON_KEY;
    try {
      localStorage.setItem('olympos_supabase_anon_key', DEFAULT_PUBLIC_SUPABASE_ANON_KEY);
    } catch {
      // ignore
    }
  }

  const derivedUrl = extrairUrlSupabaseDaChave(key);
  let rawUrl: string | null = null;
  try {
    rawUrl = localStorage.getItem('olympos_supabase_url');
  } catch {
    rawUrl = null;
  }
  if (derivedUrl) {
    rawUrl = derivedUrl;
    try {
      localStorage.setItem('olympos_supabase_url', derivedUrl);
    } catch {
      // ignore
    }
  } else if (!rawUrl) {
    rawUrl = DEFAULT_PUBLIC_SUPABASE_URL;
    try {
      localStorage.setItem('olympos_supabase_url', DEFAULT_PUBLIC_SUPABASE_URL);
    } catch {
      // ignore
    }
  }

  const cleanUrl = normalizeSupabaseUrl(rawUrl);
  if (rawUrl && cleanUrl && rawUrl !== cleanUrl) {
    try {
      localStorage.setItem('olympos_supabase_url', cleanUrl);
    } catch {
      // ignore
    }
  }

  return { url: cleanUrl, anonKey: key };
}

export function isConfigured(): boolean {
  const cfg = getConfig();
  return Boolean(cfg.url && cfg.anonKey && cfg.url.startsWith('https://') && cfg.anonKey.length > 20);
}

function limparAuthTokensLocais(): void {
  cachedProfile = null;
  try {
    localStorage.removeItem('olympos_session');
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && /^sb-[a-z0-9]+-auth-token$/i.test(k)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem('olympos_rbac_profile_cache');
    sessionStorage.removeItem('olympos_session_rbac');
  } catch {
    // ignore
  }
}

function sanitizarAuthStorageAntesInit(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !/^sb-[a-z0-9]+-auth-token$/i.test(k)) continue;
      const raw = localStorage.getItem(k);
      if (!raw) {
        localStorage.removeItem(k);
        continue;
      }
      try {
        const parsed = JSON.parse(raw);
        const sessObj = parsed && parsed.currentSession ? parsed.currentSession : parsed;
        if (!sessObj || typeof sessObj !== 'object' || !sessObj.refresh_token || !sessObj.access_token) {
          localStorage.removeItem(k);
        }
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export function init(force?: boolean): TypedSupabaseClient | null {
  const cfg = getConfig();

  if (!isConfigured()) {
    console.info('[OlymposSupabase] Inicialização em modo público. Credenciais aguardando Setup Modal.');
    if (window.OlymposSetupModal && typeof window.OlymposSetupModal.abrirModal === 'function') {
      window.OlymposSetupModal.abrirModal();
    } else {
      setTimeout(() => {
        if (window.OlymposSetupModal && typeof window.OlymposSetupModal.abrirModal === 'function') {
          window.OlymposSetupModal.abrirModal();
        }
      }, 500);
    }
    return null;
  }

  if (!window.supabase) {
    console.error('[OlymposSupabase] A biblioteca Supabase JS (@supabase/supabase-js) não foi carregada pelo CDN.');
    return null;
  }

  if (supabaseInstance && !force && activeUrl === cfg.url && activeKey === cfg.anonKey) {
    return supabaseInstance;
  }

  if (supabaseInstance && supabaseInstance.auth && typeof supabaseInstance.auth.stopAutoRefreshToken === 'function') {
    try {
      supabaseInstance.auth.stopAutoRefreshToken();
    } catch {
      // ignore
    }
  }

  try {
    sanitizarAuthStorageAntesInit();
    supabaseInstance = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }) as TypedSupabaseClient;
    activeUrl = cfg.url;
    activeKey = cfg.anonKey;
    console.log('[OlymposSupabase] Cliente Supabase inicializado com sucesso (Singleton).');

    if (supabaseInstance.auth && typeof supabaseInstance.auth.onAuthStateChange === 'function') {
      supabaseInstance.auth.onAuthStateChange((event: string, session: any) => {
        if (event === 'SIGNED_OUT') {
          cachedProfile = null;
          return;
        }
        if (
          (event === 'TOKEN_REFRESHED' || event === 'MFA_CHALLENGE_VERIFIED' || event === 'SIGNED_IN') &&
          session &&
          session.access_token &&
          window.OlymposApp &&
          typeof window.OlymposApp.atualizarTokenSessao === 'function'
        ) {
          window.OlymposApp.atualizarTokenSessao(session.access_token);
        }
      });
    }

    return supabaseInstance;
  } catch (err) {
    console.error('[OlymposSupabase] Erro ao instanciar createClient:', err);
    return null;
  }
}

export function getClient(): TypedSupabaseClient | null {
  if (!supabaseInstance) {
    init();
  }
  return supabaseInstance;
}

export function isRoleMfaMandatory(role?: string | null, setorCodigo?: string | null, cargoSetor?: string | null): boolean {
  if (window.OlymposRbac && typeof window.OlymposRbac.computarRequerMfa === 'function') {
    return window.OlymposRbac.computarRequerMfa(setorCodigo || null, cargoSetor || null, role);
  }
  const r = String(role || '').toUpperCase();
  const s = String(setorCodigo || '').toUpperCase();
  const c = String(cargoSetor || '').toUpperCase();
  if (r === 'MODERADOR' || r === 'ADMIN_GABINETE' || s === 'MODERADOR' || c === 'MODERADOR' || s === 'GABINETE') {
    return true;
  }
  if (c === 'ENCARREGADO' && (s === 'RECURSOS_HUMANOS' || s === 'JURIDICO' || s === 'FINANCEIRO_TESOURARIA')) {
    return true;
  }
  return !s && r === 'JURIDICO';
}

export async function login(email: string, password: string) {
  const client = getClient();
  if (!client) {
    if (window.OlymposSetupModal && typeof window.OlymposSetupModal.abrirModal === 'function') {
      window.OlymposSetupModal.abrirModal();
    }
    throw new Error('Supabase não está configurado. Por favor, configure a URL e a Chave Anônima.');
  }

  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '').trim();

  if (!cleanEmail || !cleanPassword) {
    throw new Error('Informe e-mail e senha para prosseguir.');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password: cleanPassword
  });

  if (error) {
    throw error;
  }

  let profile: Record<string, any> | null = null;
  try {
    const { data: profData, error: profErr } = await client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profErr && profData) {
      profile = profData;
    }
  } catch (eProf) {
    console.warn('[OlymposSupabase] Aviso ao buscar perfil na tabela profiles:', eProf);
  }

  if (!profile) {
    const userMeta = data.user.user_metadata || {};
    const appMeta = data.user.app_metadata || {};
    profile = {
      id: data.user.id,
      email: data.user.email,
      full_name: userMeta.full_name || data.user.email,
      role: appMeta.role || 'RH_COMISSAO',
      department: userMeta.department || 'Secretaria Municipal de Educacao'
    };
  }

  cachedProfile = profile;

  try {
    sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(profile));
    if (!isRoleMfaMandatory(profile.role, profile.setor_codigo, profile.cargo_setor)) {
      sessionStorage.setItem(
        'olympos_session_rbac',
        JSON.stringify({
          user: data.user,
          profile,
          role: profile.role,
          token: data.session ? data.session.access_token : null
        })
      );
    } else {
      sessionStorage.removeItem('olympos_session_rbac');
    }
  } catch (eStorage) {
    console.warn('[OlymposSupabase] Aviso ao persistir RBAC no sessionStorage:', eStorage);
  }

  return {
    user: data.user,
    session: data.session,
    profile
  };
}

export function getCachedProfile(): Record<string, any> | null {
  if (cachedProfile) return cachedProfile;
  try {
    const raw = sessionStorage.getItem('olympos_rbac_profile_cache');
    if (raw) {
      cachedProfile = JSON.parse(raw);
      return cachedProfile;
    }
  } catch (e) {
    console.warn('[OlymposSupabase] Falha ao ler cache RBAC do sessionStorage:', e);
  }
  return null;
}

export async function logout(): Promise<void> {
  const client = getClient();
  try {
    if (client) {
      try {
        await client.auth.signOut();
      } catch (e) {
        console.warn('[OlymposSupabase] Erro ao executar signOut:', e);
      }
    }
  } finally {
    if (client) {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // ignore
      }
    }
    limparAuthTokensLocais();
  }
}

export async function getSession() {
  const client = getClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      console.warn('[OlymposSupabase] Sessão ou refresh token inválido detectado; limpando tokens locais:', error.message || error);
      limparAuthTokensLocais();
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // ignore
      }
      return null;
    }
    return data ? data.session : null;
  } catch {
    limparAuthTokensLocais();
    return null;
  }
}

export async function getJwtToken(): Promise<string | null> {
  const sess = await getSession();
  return sess && sess.access_token ? sess.access_token : null;
}

export async function buscarPublicacoesSemanticas(queryEmbedding: number[] | string, threshold = 0.65, count = 10) {
  const client = getClient();
  if (!client) {
    console.warn('[OlymposSupabase] Cliente não inicializado para busca semântica.');
    return [];
  }

  if (Array.isArray(queryEmbedding) && queryEmbedding.length > 0) {
    try {
      const { data, error } = await client.rpc('match_publicacoes_semanticas', {
        query_embedding: queryEmbedding,
        match_threshold: threshold,
        match_count: count
      });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data;
      }

      if (error) {
        console.warn('[OlymposSupabase] RPC match_publicacoes_semanticas retornou erro. Acionando fallback textual:', error.message);
      } else {
        console.info('[OlymposSupabase] Busca vetorial retornou 0 registros. Executando fallback.');
      }
    } catch (errRpc) {
      console.warn('[OlymposSupabase] Exceção na chamada RPC match_publicacoes_semanticas:', errRpc);
    }
  }

  try {
    let query = client
      .from('publicacoes_diario')
      .select('id, data_publicacao, edicao, titulo, ato_tipo, servidores_envolvidos, conteudo_ner')
      .order('data_publicacao', { ascending: false })
      .limit(count);

    if (typeof queryEmbedding === 'string' && queryEmbedding.trim()) {
      const safeTerm = queryEmbedding.replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (safeTerm) {
        query = query.or(`titulo.ilike.%${safeTerm}%,ato_tipo.ilike.%${safeTerm}%`);
      }
    }

    const { data: textData, error: textErr } = await query;
    if (!textErr && Array.isArray(textData)) {
      return textData.map((item: any) =>
        Object.assign({}, item, {
          similarity: 1.0,
          fallback_textual: true
        })
      );
    }
  } catch (errFallback) {
    console.warn('[OlymposSupabase] Falha ao executar fallback textual:', errFallback);
  }

  return [];
}

export function normalizarCategoriaInstitucional(cat?: string | null, nome?: string | null): string {
  const c = String(cat || '').trim();
  const cLow = c.toLowerCase();
  const nLow = String(nome || '').trim().toLowerCase();

  if (
    c === 'Instituição' ||
    cLow.includes('institui') ||
    cLow.includes('sede') ||
    nLow.includes('smeb sede') ||
    nLow.includes('secretaria') ||
    nLow.includes('ifrn')
  ) {
    return 'Instituição';
  }
  if (
    c === 'Centro de Educação Infantil' ||
    c === 'Educação Infantil' ||
    c === 'Educação Infantil (CEI)' ||
    cLow === 'cei' ||
    cLow === 'cmei' ||
    cLow === 'creche' ||
    /^c\.?e\.?i\.?\b/i.test(nLow) ||
    /^cmei\b/i.test(nLow) ||
    nLow.includes('centro de educação infantil')
  ) {
    return 'Centro de Educação Infantil';
  }
  return 'Escola';
}

export function normalizarEscola(e: any): any {
  if (!e) return e;
  const redeValida = ['Municipal', 'Estadual', 'Federal', 'Privada'].includes(e.rede) ? e.rede : 'Municipal';
  const categoriaInstitucional = normalizarCategoriaInstitucional(e.categoria, e.nome);
  let segmentos: string[] | null = Array.isArray(e.segmentos) && e.segmentos.length > 0 ? e.segmentos : null;
  if (!segmentos) {
    if (categoriaInstitucional === 'Centro de Educação Infantil') {
      segmentos = ['Ed. Infantil'];
    } else if (categoriaInstitucional === 'Instituição') {
      segmentos = ['Sede Administrativa'];
    } else {
      segmentos = ['Ens. Fundamental I', 'Ens. Fundamental II'];
    }
  }

  const zonaValida = e.zona || 'Urbana';
  const isRural = String(zonaValida).toLowerCase().includes('rural');

  let corPadrao = isRural ? '#166534' : '#22C55E';
  if (redeValida === 'Estadual') {
    corPadrao = isRural ? '#EA580C' : '#FACC15';
  } else if (redeValida === 'Federal') {
    corPadrao = isRural ? '#1E40AF' : '#38BDF8';
  } else if (redeValida === 'Privada') {
    corPadrao = isRural ? '#EC4899' : '#EF4444';
  }

  let iconePadrao = 'I';
  const validSegs = (segmentos || []).filter((s) => !s.includes('Sede') && !s.includes('Especial'));
  const nLow = String(e.nome || '').toLowerCase();
  if (nLow.includes('smeb sede') || nLow.includes('cemai')) {
    iconePadrao = '★';
  } else if (validSegs.length > 1) {
    iconePadrao = 'X';
  } else if (validSegs.length === 1) {
    const s = validSegs[0].toLowerCase();
    if (s.includes('infantil') || s.includes('creche') || s.includes('cei')) iconePadrao = 'C';
    else if (s.includes('fundamental i') || s.includes('anos iniciais')) iconePadrao = 'I';
    else if (s.includes('fundamental ii') || s.includes('anos finais')) iconePadrao = 'II';
    else if (s.includes('médio') || s.includes('medio') || s.includes('técnico') || s.includes('tecnico')) iconePadrao = 'M';
  } else if (categoriaInstitucional === 'Centro de Educação Infantil') {
    iconePadrao = 'C';
  } else if (categoriaInstitucional === 'Instituição') {
    iconePadrao = '★';
  }

  return {
    id: e.id,
    nome: e.nome,
    inep: e.inep || '',
    rede: redeValida,
    segmentos,
    categoria: categoriaInstitucional,
    zona: zonaValida,
    bairroDistrito: e.bairroDistrito || e.bairro_distrito || '',
    endereco: e.endereco || '',
    lat: typeof e.lat === 'number' ? e.lat : parseFloat(e.latitude || 0),
    lng: typeof e.lng === 'number' ? e.lng : parseFloat(e.longitude || 0),
    turnos: Array.isArray(e.turnos) ? e.turnos : ['Matutino', 'Vespertino'],
    telefone: e.telefone || '',
    diretor: e.diretor || '',
    cor: e.cor || corPadrao,
    icone: e.icone || iconePadrao,
    status: e.status || 'ATIVA'
  };
}

export async function carregarEscolas(): Promise<any[]> {
  const client = getClient();
  if (!client) return [];
  const sess = await getSession();
  if (!sess) return [];
  try {
    const { data, error } = await client.from('escolas').select('*').order('id');
    if (!error && Array.isArray(data) && data.length > 0) {
      const adaptadas = data.map(normalizarEscola);
      try {
        localStorage.setItem('olympos_escolas_municipais', JSON.stringify(adaptadas));
      } catch {
        // ignore
      }
      return adaptadas;
    }
    if (error) {
      console.error('[Olympos Supabase] Erro ao consultar tabela [escolas]:', error);
    }

    const { data: catDoc, error: catErr } = await client
      .from('catalogos_json')
      .select('conteudo')
      .eq('chave', 'escolas_ceara_mirim')
      .maybeSingle();
    if (!catErr && catDoc && Array.isArray(catDoc.conteudo) && catDoc.conteudo.length > 0) {
      const adaptadasJson = catDoc.conteudo.map(normalizarEscola);
      try {
        localStorage.setItem('olympos_escolas_municipais', JSON.stringify(adaptadasJson));
      } catch {
        // ignore
      }
      return adaptadasJson;
    }
  } catch (err) {
    console.warn('[OlymposSupabase] Falha ao carregar escolas do Supabase. Utilizando cache local:', err);
  }
  try {
    const cached = localStorage.getItem('olympos_escolas_municipais');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizarEscola);
      }
    }
  } catch {
    // ignore
  }
  return (window.BANCO_SEMENTE_ESCOLAS || []).map(normalizarEscola);
}

export async function sincronizarCatalogoEscolasJson(listaEscolas: any[]): Promise<boolean> {
  if (!Array.isArray(listaEscolas)) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;

  const normalizadas = listaEscolas.map(normalizarEscola);
  try {
    const { error } = await client.from('catalogos_json').upsert({
      chave: 'escolas_ceara_mirim',
      descricao: 'Catálogo JSON georreferenciado oficial das Escolas, CEIs e Instituições de Ceará-Mirim/RN',
      versao: 2,
      conteudo: normalizadas
    });
    if (error) {
      console.warn('[OlymposSupabase] Aviso ao atualizar catalogos_json no Supabase:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[OlymposSupabase] Exceção ao sincronizar catalogos_json:', e);
    return false;
  }
}

export async function sincronizarEscola(escola: any): Promise<boolean> {
  if (!escola || !escola.id) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) {
    console.info('[OlymposSupabase] Escola salva localmente (autentique-se no Supabase para sincronizar na nuvem).');
    return false;
  }
  const normalizada = normalizarEscola(escola);
  const payload = {
    id: normalizada.id,
    inep: normalizada.inep || '',
    nome: normalizada.nome,
    rede: normalizada.rede,
    segmentos: normalizada.segmentos,
    categoria: normalizada.categoria,
    zona: normalizada.zona || 'Urbana',
    bairro_distrito: normalizada.bairroDistrito || '',
    endereco: normalizada.endereco || '',
    latitude: parseFloat(normalizada.lat),
    longitude: parseFloat(normalizada.lng),
    turnos: Array.isArray(normalizada.turnos) ? normalizada.turnos : [],
    telefone: normalizada.telefone || '',
    diretor: normalizada.diretor || '',
    cor: normalizada.cor || '#38BDF8',
    icone: normalizada.icone || 'U',
    status: normalizada.status || 'ATIVA'
  };
  try {
    const { error } = await client.from('escolas').upsert(payload);
    if (error) {
      console.warn('[OlymposSupabase] Erro ao sincronizar escola no Supabase:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[OlymposSupabase] Exceção ao sincronizar escola:', e);
    return false;
  }
}

export async function excluirEscola(escolaId: string): Promise<boolean> {
  if (!escolaId) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const { error } = await client.from('escolas').delete().eq('id', escolaId);
    if (error) {
      console.warn('[OlymposSupabase] Erro ao excluir escola no Supabase:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[OlymposSupabase] Exceção ao excluir escola:', e);
    return false;
  }
}

export async function carregarSecretariasParceiras(): Promise<any[] | null> {
  const client = getClient();
  if (client) {
    try {
      const { data, error } = await client.from('secretarias_parceiras').select('*').order('municipio');
      if (!error && Array.isArray(data) && data.length > 0) {
        const adaptadas = data.map((s: any) => ({
          id: s.id,
          nome: s.nome,
          municipio: s.municipio,
          regiao: s.regiao || 'Grande Natal',
          tipo: s.tipo || 'Secretaria Municipal Parceira',
          coords: [s.latitude, s.longitude],
          cor: s.cor || '#10B981',
          icone: s.icone || '🏛️',
          endereco: s.endereco || '',
          contato: s.contato || '',
          ativo: s.ativo !== false
        }));
        try {
          localStorage.setItem('olympos_secretarias_parceiras', JSON.stringify(adaptadas));
        } catch {
          // ignore
        }
        return adaptadas;
      }
    } catch (err) {
      console.warn('[OlymposSupabase] Falha ao carregar secretarias do Supabase:', err);
    }
  }
  try {
    const cached = localStorage.getItem('olympos_secretarias_parceiras');
    if (cached) return JSON.parse(cached);
  } catch {
    // ignore
  }
  return null;
}

export async function sincronizarSecretariaParceira(sec: any): Promise<boolean> {
  if (!sec || !sec.id) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  const coords = Array.isArray(sec.coords) ? sec.coords : [-5.6344, -35.4245];
  const payload = {
    id: sec.id,
    nome: sec.nome,
    municipio: sec.municipio,
    regiao: sec.regiao || 'Grande Natal',
    tipo: sec.tipo || 'Secretaria Municipal Parceira',
    latitude: parseFloat(coords[0]),
    longitude: parseFloat(coords[1]),
    cor: sec.cor || '#10B981',
    icone: sec.icone || '🏛️',
    endereco: sec.endereco || '',
    contato: sec.contato || '',
    ativo: sec.ativo !== false
  };
  try {
    const { error } = await client.from('secretarias_parceiras').upsert(payload);
    return !error;
  } catch {
    return false;
  }
}

export async function excluirSecretariaParceira(id: string): Promise<boolean> {
  if (!id) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const { error } = await client.from('secretarias_parceiras').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function carregarAgendaEventos(ano: number | string): Promise<any[] | null> {
  const anoInt = parseInt(String(ano), 10) || 2026;
  const client = getClient();
  if (client) {
    try {
      const { data, error } = await client.from('calendario_agenda').select('*').eq('ano', anoInt).order('data_inicio');
      if (!error && Array.isArray(data)) {
        return data.map((ev: any) => ({
          id: ev.id,
          ano: ev.ano,
          titulo: ev.titulo,
          dataInicio: ev.data_inicio,
          dataFim: ev.data_fim,
          horario: ev.horario || '',
          setor: ev.setor || 'Gabinete SMEB',
          categoria: ev.categoria || 'agenda_intersetorial',
          descricao: ev.descricao || '',
          local: ev.local || '',
          publicoAlvo: ev.publico_alvo || '',
          letivo: false,
          cor: ev.cor || '#8B5CF6',
          icone: ev.icone || '🗓️',
          isCustom: true,
          status: ev.status || 'PENDENTE',
          concluidoEm: ev.concluido_em || null,
          tipoImpactoOperacional: ev.tipo_impacto_operacional || 'NENHUM',
          cargaHorariaHoras:
            ev.carga_horaria_horas !== null && ev.carga_horaria_horas !== undefined
              ? Number(ev.carga_horaria_horas)
              : null,
          dataRetornoNormal: ev.data_retorno_normal || null,
          codigosInepAfetados: Array.isArray(ev.codigos_inep_afetados)
            ? ev.codigos_inep_afetados.map(String)
            : []
        }));
      }
    } catch (err) {
      console.warn('[OlymposSupabase] Erro ao carregar agenda do Supabase:', err);
    }
  }
  return null;
}

export async function salvarAgendaEvento(evento: any): Promise<boolean> {
  if (!evento || !evento.id) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  const basePayload = {
    id: evento.id,
    ano: parseInt(String(evento.ano), 10) || 2026,
    titulo: evento.titulo,
    data_inicio: evento.dataInicio,
    data_fim: evento.dataFim || evento.dataInicio,
    horario: evento.horario || '',
    setor: evento.setor || 'Gabinete SMEB',
    categoria: evento.categoria || 'agenda_intersetorial',
    descricao: evento.descricao || '',
    local: evento.local || '',
    publico_alvo: evento.publicoAlvo || '',
    letivo: false,
    cor: evento.cor || '#8B5CF6',
    icone: evento.icone || '🗓️',
    status: evento.status || 'PENDENTE',
    concluido_em: evento.concluidoEm || null
  };
  const payload = {
    ...basePayload,
    tipo_impacto_operacional: evento.tipoImpactoOperacional || 'NENHUM',
    carga_horaria_horas:
      evento.cargaHorariaHoras !== null && evento.cargaHorariaHoras !== undefined && Number(evento.cargaHorariaHoras) > 0
        ? Math.round(Number(evento.cargaHorariaHoras) * 10) / 10
        : null,
    data_retorno_normal: evento.dataRetornoNormal || null,
    codigos_inep_afetados: Array.isArray(evento.codigosInepAfetados) ? evento.codigosInepAfetados : []
  };
  try {
    const { error } = await client.from('calendario_agenda').upsert(payload);
    if (!error) return true;
    const code = String((error as any)?.code || '').toUpperCase();
    if (code === '42703' || code === 'PGRST204') {
      const retry = await client.from('calendario_agenda').upsert(basePayload);
      return !retry.error;
    }
    return false;
  } catch {
    return false;
  }
}

export async function atualizarStatusEventoAgenda(eventoId: string, status: string): Promise<boolean> {
  if (!eventoId) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const { error } = await client
      .from('calendario_agenda')
      .update({
        status,
        concluido_em: status === 'CONCLUIDO' ? new Date().toISOString() : null
      })
      .eq('id', eventoId);
    return !error;
  } catch {
    return false;
  }
}

export async function excluirAgendaEvento(eventoId: string): Promise<boolean> {
  if (!eventoId) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const { error } = await client.from('calendario_agenda').delete().eq('id', eventoId);
    return !error;
  } catch {
    return false;
  }
}

export async function carregarNumeracaoGabinete(): Promise<any | null> {
  const client = getClient();
  if (client) {
    try {
      const sess = await getSession();
      if (!sess) return null;
      const { data, error } = await client
        .from('catalogos_json')
        .select('conteudo')
        .eq('chave', 'numeracao_gabinete')
        .maybeSingle();
      if (!error && data && data.conteudo && typeof data.conteudo === 'object') {
        const c = data.conteudo;
        const hasValidOf = Number.isInteger(Number(c.proximoOficio2026)) && Number(c.proximoOficio2026) > 0;
        const hasValidPt = Number.isInteger(Number(c.proximaPortaria2026)) && Number(c.proximaPortaria2026) > 0;
        const isRealApolo =
          Boolean(c.sincronizadoDrive) &&
          c.origem === 'MEMORIA_APOLO' &&
          c.fonteApoloDisponivel !== false &&
          (hasValidOf || hasValidPt);
        const isStaticSeed =
          !c.sincronizadoDrive &&
          c.atualizadoEm === '2026-11-07T14:00:00Z' &&
          Number(c.proximoOficio2026) === 155 &&
          (Number(c.proximaPortaria2026) === 412 || Number(c.proximaPortaria2026) === 163);
        if (isRealApolo && !isStaticSeed) {
          return c;
        }
      }
    } catch (err) {
      console.warn('[Olympos Supabase] Exceção ao consultar numeracao_gabinete:', err);
    }
  }
  return null;
}

export async function sincronizarNumeracaoGabinete(numeracao: Record<string, any>): Promise<boolean> {
  if (!numeracao || typeof numeracao !== 'object') return false;
  if (numeracao.fonteApoloDisponivel === false || numeracao.origem === 'INDISPONIVEL') return false;
  const hasOf = Number.isInteger(Number(numeracao.proximoOficio2026)) && Number(numeracao.proximoOficio2026) > 0;
  const hasPt = Number.isInteger(Number(numeracao.proximaPortaria2026)) && Number(numeracao.proximaPortaria2026) > 0;
  if (!hasOf && !hasPt) return false;

  const client = getClient();
  if (!client) return false;
  try {
    const sess = await getSession();
    if (!sess) return false;
    const conteudo = Object.assign({}, numeracao, {
      origem: 'MEMORIA_APOLO',
      fonteApoloDisponivel: true,
      sincronizadoDrive: true,
      atualizadoEm: new Date().toISOString()
    });
    const { error } = await client.from('catalogos_json').upsert({
      chave: 'numeracao_gabinete',
      conteudo,
      updated_at: new Date().toISOString()
    });
    return !error;
  } catch {
    return false;
  }
}

export async function carregarPublicacoesDiario(): Promise<any[]> {
  const client = getClient();
  if (client) {
    try {
      const todosAtos: any[] = [];
      const batchSize = 500;
      const maxRows = 5000;
      let lastError: any = null;

      for (let from = 0; from < maxRows; from += batchSize) {
        const to = from + batchSize - 1;
        const { data: batch, error: batchError } = await client
          .from('publicacoes_diario')
          .select('*')
          .order('data_publicacao', { ascending: false })
          .range(from, to);

        if (batchError) {
          lastError = batchError;
          break;
        }
        if (!Array.isArray(batch) || batch.length === 0) break;
        todosAtos.push(...batch);
        if (batch.length < batchSize) break;
      }

      if (todosAtos.length > 0) {
        return todosAtos;
      }

      const { data: catData, error: catError } = await client
        .from('catalogos_json')
        .select('conteudo')
        .eq('chave', 'diario_oficial_publicacoes')
        .maybeSingle();
      if (!catError && catData && Array.isArray(catData.conteudo) && catData.conteudo.length > 0) {
        return catData.conteudo;
      }
      if (lastError) {
        console.error('[Olympos Supabase] Erro ao consultar publicacoes_diario:', redactSensitiveText(lastError?.message || 'falha'));
      }
    } catch (err) {
      console.warn('[Olympos Supabase] Exceção ao consultar publicações diário:', err);
    }
  }
  return [];
}

export async function checkMfaStatus() {
  const client = getClient();
  if (!client || !client.auth || !client.auth.mfa) {
    return {
      supported: false,
      currentLevel: 'aal1',
      currentAal: 'aal1',
      nextLevel: 'aal1',
      nextAal: 'aal1',
      factors: [],
      verifiedFactors: [],
      hasEnrolled: false
    };
  }
  try {
    const { data: aalData } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    const { data: factorsData } = await client.auth.mfa.listFactors();

    const factors = (factorsData && (factorsData.all || factorsData.totp)) || [];
    const verifiedTotp = factors.filter((f: any) => f.status === 'verified' && (f.factor_type === 'totp' || f.type === 'totp'));

    const currentLvl = (aalData && aalData.currentLevel) || 'aal1';
    const nextLvl = (aalData && aalData.nextLevel) || (verifiedTotp.length > 0 ? 'aal2' : 'aal1');

    return {
      supported: true,
      currentLevel: currentLvl,
      currentAal: currentLvl,
      nextLevel: nextLvl,
      nextAal: nextLvl,
      factors,
      verifiedFactors: verifiedTotp,
      hasEnrolled: verifiedTotp.length > 0
    };
  } catch (err) {
    console.warn('[OlymposSupabase] Falha ao verificar status MFA:', err);
    return {
      supported: false,
      currentLevel: 'aal1',
      currentAal: 'aal1',
      nextLevel: 'aal1',
      nextAal: 'aal1',
      factors: [],
      verifiedFactors: [],
      hasEnrolled: false
    };
  }
}

export async function enrollMfaTotp(friendlyName?: string) {
  const client = getClient();
  if (!client || !client.auth || !client.auth.mfa) {
    throw new Error('Supabase MFA não suportado no ambiente.');
  }
  const sessionRes = await client.auth.getSession();
  const userEmail = sessionRes?.data?.session?.user?.email || 'Operador';
  const factorName = friendlyName || 'Olympos SMEB (' + userEmail + ')';

  const { data, error } = await client.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'Olympos SMEB',
    friendlyName: factorName
  });

  if (error) throw error;
  return data;
}

export async function challengeAndVerifyMfa(factorId: string, code: string) {
  const client = getClient();
  if (!client || !client.auth || !client.auth.mfa) {
    throw new Error('Supabase MFA indisponível.');
  }

  const cleanCode = String(code || '').trim().replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    throw new Error('O código de autenticação deve possuir exatamente 6 dígitos numéricos.');
  }

  const { data, error } = await client.auth.mfa.challengeAndVerify({ factorId, code: cleanCode });
  if (error) throw error;

  let aal2Token = (data && data.access_token) || (data && data.session && data.session.access_token) || null;
  let liveSession = (data && data.session) || null;
  if (!aal2Token || !liveSession) {
    try {
      const sessRes = await client.auth.getSession();
      if (sessRes?.data?.session) {
        liveSession = sessRes.data.session;
        if (!aal2Token) aal2Token = sessRes.data.session.access_token || null;
      }
    } catch {
      // ignore
    }
  }

  if (aal2Token && window.OlymposApp && typeof window.OlymposApp.atualizarTokenSessao === 'function') {
    window.OlymposApp.atualizarTokenSessao(aal2Token);
  }

  return Object.assign({}, data || {}, {
    access_token: aal2Token,
    session: liveSession || (aal2Token ? { access_token: aal2Token, user: (data && data.user) || null } : null)
  });
}

export async function unenrollMfa(factorId: string) {
  const client = getClient();
  if (!client || !client.auth || !client.auth.mfa) {
    throw new Error('Supabase MFA indisponível.');
  }
  const { data, error } = await client.auth.mfa.unenroll({ factorId });
  if (error) throw error;
  return data;
}

export async function listarPerfisUsuarios() {
  const client = getClient();
  if (client) {
    try {
      const { data, error } = await client.from('profiles').select('*').order('full_name', { ascending: true });
      if (!error && Array.isArray(data)) return data;
    } catch (err) {
      console.warn('[OlymposSupabase] Exceção ao listar perfis:', err);
    }
  }
  try {
    const cached = localStorage.getItem('olympos_usuarios_perfis_cache');
    if (cached) return JSON.parse(cached);
  } catch {
    // ignore
  }
  return null;
}

export async function atualizarPerfilUsuario(id: string, dados: Record<string, any>): Promise<boolean> {
  if (!id || !dados) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const payload: Record<string, any> = {
      full_name: dados.full_name || dados.nome,
      role: dados.role,
      department: dados.department || dados.departamento,
      updated_at: new Date().toISOString()
    };
    if (dados.setor_codigo !== undefined) payload.setor_codigo = dados.setor_codigo;
    if (dados.cargo_setor !== undefined) payload.cargo_setor = dados.cargo_setor;
    if (dados.ativo !== undefined) payload.ativo = Boolean(dados.ativo);

    const { error } = await client.from('profiles').update(payload).eq('id', id);
    if (error) {
      if (error.code === '42703') {
        const { error: legacyErr } = await client
          .from('profiles')
          .update({
            full_name: payload.full_name,
            role: payload.role,
            department: payload.department,
            updated_at: payload.updated_at
          })
          .eq('id', id);
        if (!legacyErr) return true;
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function atualizarPerfilProprio(dados?: Record<string, any>) {
  const opts = dados || {};
  const cleanName = String(opts.full_name !== undefined ? opts.full_name : opts.nome || '').trim();
  const cleanDept = String(opts.department !== undefined ? opts.department : opts.departamento || '').trim();

  if (!cleanName) throw new Error('O nome completo é obrigatório.');

  const client = getClient();
  if (!client) throw new Error('Cliente Supabase não inicializado.');

  const sess = await getSession();
  if (!sess || !sess.user || !sess.user.id) {
    return {
      ok: false,
      noSupabaseSession: true,
      full_name: cleanName,
      department: cleanDept
    };
  }

  const updatePayload = {
    full_name: cleanName,
    department: cleanDept,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await client
    .from('profiles')
    .update(updatePayload)
    .eq('id', sess.user.id)
    .select('*')
    .maybeSingle();

  if (error) throw error;

  try {
    if (client.auth && typeof client.auth.updateUser === 'function') {
      await client.auth.updateUser({
        data: { full_name: cleanName, department: cleanDept }
      });
    }
  } catch (eAuth) {
    console.warn('[OlymposSupabase] Aviso ao sincronizar user_metadata:', eAuth);
  }

  const mergedProfile = Object.assign({}, cachedProfile || getCachedProfile() || {}, data || {}, {
    id: sess.user.id,
    email: (data && data.email) || sess.user.email,
    full_name: cleanName,
    department: cleanDept
  });
  cachedProfile = mergedProfile;

  try {
    sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(mergedProfile));
  } catch {
    // ignore
  }

  return { ok: true, profile: mergedProfile };
}

export async function excluirPerfilUsuario(id: string): Promise<boolean> {
  if (!id) return false;
  const client = getClient();
  if (!client) return false;
  const sess = await getSession();
  if (!sess) return false;
  try {
    const { error } = await client.from('profiles').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function obterContextoAcessoAtual() {
  const client = getClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('rpc_obter_contexto_acesso_atual');
    return error ? null : data || null;
  } catch {
    return null;
  }
}

export async function listarSetoresOrganizacionais() {
  const client = getClient();
  if (!client) return null;
  const { data, error } = await client.from('setores_organizacionais').select('*').order('ordem', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listarPermissoesCatalogo() {
  const client = getClient();
  if (!client) return null;
  const { data, error } = await client.from('rbac_permissoes_catalogo').select('*').order('ordem', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listarMatrizSetorCargo() {
  const client = getClient();
  if (!client) return null;
  const { data, error } = await client.from('rbac_matriz_setor_cargo').select('*');
  if (error) throw error;
  return data || [];
}

export async function salvarPermissoesSetorCargo(
  setorCodigo: string,
  cargoSetor: string,
  permissoesObj?: Record<string, any>
) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_salvar_permissoes_setor_cargo', {
    p_setor_codigo: setorCodigo,
    p_cargo_setor: cargoSetor,
    p_alteracoes: permissoesObj || {}
  });
  if (error) throw error;
  return data;
}

export async function restaurarPadraoSetor(setorCodigo: string) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_restaurar_padrao_setor', { p_setor_codigo: setorCodigo });
  if (error) throw error;
  return data;
}

export async function listarOverridesUsuario(userIdOpt?: string) {
  const client = getClient();
  if (!client) return [];
  let q = client.from('rbac_usuario_overrides').select('*').order('criado_em', { ascending: false });
  if (userIdOpt) q = q.eq('user_id', userIdOpt);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function salvarOverrideUsuario(
  userId: string,
  permissaoCodigo: string,
  permitido: boolean,
  motivo: string,
  expiraEm?: string | null
) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_salvar_override_usuario', {
    p_user_id: userId,
    p_permissao_codigo: permissaoCodigo,
    p_permitido: Boolean(permitido),
    p_motivo: motivo,
    p_expira_em: expiraEm || null
  });
  if (error) throw error;
  return data;
}

export async function removerOverrideUsuario(userId: string, permissaoCodigo: string) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_remover_override_usuario', {
    p_user_id: userId,
    p_permissao_codigo: permissaoCodigo
  });
  if (error) throw error;
  return data;
}

export async function definirEncarregadoSetor(setorCodigo: string, novoEncarregadoId: string) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_definir_encarregado_setor', {
    p_setor_codigo: setorCodigo,
    p_novo_encarregado_id: novoEncarregadoId
  });
  if (error) throw error;
  return data;
}

export async function atualizarOperadorHierarquia(userId: string, dados?: Record<string, any>) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const opts = dados || {};
  const { data, error } = await client.rpc('rpc_atualizar_operador_hierarquia', {
    p_user_id: userId,
    p_full_name: opts.full_name || opts.nome || '',
    p_setor_codigo: opts.setor_codigo || 'PEDAGOGICO',
    p_cargo_setor: opts.cargo_setor || 'MEMBRO',
    p_ativo: opts.ativo !== false
  });
  if (error) throw error;
  return data;
}

export async function listarNumeracaoVisivel(ano?: number) {
  const client = getClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('rpc_listar_numeracao_visivel', { p_ano: ano || 2026 });
    return error ? null : data || null;
  } catch {
    return null;
  }
}

export async function reservarNumeroDocumento(tipo: string, setorCodigo?: string | null, ano?: number, motivo?: string | null) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_reservar_numero_documento', {
    p_tipo: String(tipo || 'OFICIO').toUpperCase(),
    p_setor_codigo: setorCodigo || null,
    p_ano: ano || 2026,
    p_motivo: motivo || null
  });
  if (error) throw error;
  return data;
}

export async function ajustarContadorDocumento(
  tipo: string,
  setorCodigo: string,
  proximoNumero: number,
  ano?: number,
  motivo?: string | null
) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const { data, error } = await client.rpc('rpc_ajustar_contador_documento', {
    p_tipo: String(tipo || 'OFICIO').toUpperCase(),
    p_setor_codigo: setorCodigo,
    p_ano: ano || 2026,
    p_proximo_numero: Number(proximoNumero),
    p_motivo: motivo || null
  });
  if (error) throw error;
  return data;
}

export async function obterStatusCotasIa() {
  const client = getClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('rpc_obter_status_cotas_ia');
    return error ? null : data || null;
  } catch {
    return null;
  }
}

export async function atualizarFeatureFlagsIa(flagsPatch?: Record<string, any>) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const sess = await getSession();
  const payload = Object.assign({}, flagsPatch || {}, {
    updated_by: sess?.user?.id || null,
    updated_at: new Date().toISOString()
  });
  const { data, error } = await client.from('ai_feature_flags').update(payload).eq('id', 1).select('*').maybeSingle();
  if (error) throw error;
  return data;
}

export async function listarMemoriasSupabase() {
  const client = getClient();
  if (!client) return [];
  const { data, error } = await client.rpc('rpc_listar_memorias_resumo');
  if (!error && Array.isArray(data) && data.length > 0) {
    return data;
  }
  const res = await client
    .from('olympos_memorias')
    .select('slug, nome, arquivo, camada, dominio, perfil_rbac, google_doc_id, google_doc_url, conteudo_md, conteudo_sha256, total_linhas, versao, status_sync, ultima_origem, atualizado_em')
    .order('slug', { ascending: true });
  if (res.error) throw res.error;
  return Array.isArray(res.data) ? res.data : [];
}

export async function lerMemoriaSupabase(slugOuArquivo: string) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const trimmed = String(slugOuArquivo || '').trim();
  const isDocId = /^[a-zA-Z0-9_-]{20,}$/.test(trimmed);
  const raw = trimmed.toLowerCase();
  const normSlug = raw.replace(/^_+memoria_+/, '').replace(/\.md$/i, '');
  const slug = normSlug === 'prometheus' ? 'prometeu' : normSlug;
  if (!trimmed) throw new Error('Slug ou ID de memória inválido.');

  const memQuery = isDocId
    ? client.from('olympos_memorias').select('*').eq('google_doc_id', trimmed).maybeSingle()
    : client.from('olympos_memorias').select('*').eq('slug', slug).maybeSingle();

  const { data: memoria, error: errMem } = await memQuery;
  if (errMem) throw errMem;

  const resolvedSlug = (memoria && memoria.slug ? String(memoria.slug) : '') || (isDocId ? '' : slug);
  if (!resolvedSlug) {
    return { memoria: null, entradas: [], historico: [] };
  }

  const [{ data: entradas }, { data: historico }] = await Promise.all([
    client
      .from('olympos_memorias_entradas')
      .select('id, sync_marker, tipo_entrada, secao_alvo, conteudo_adicionado, origem, autor_rotulo, sincronizado_doc, sincronizado_doc_em, ultimo_erro_sync, criado_em')
      .eq('slug', resolvedSlug)
      .order('criado_em', { ascending: false })
      .limit(15),
    client
      .from('olympos_memorias_historico')
      .select('id, versao_anterior, conteudo_sha256_anterior, origem_anterior, atualizado_por_rotulo_anterior, capturado_em')
      .eq('slug', resolvedSlug)
      .order('versao_anterior', { ascending: false })
      .limit(10)
  ]);

  return {
    memoria: memoria || null,
    entradas: Array.isArray(entradas) ? entradas : [],
    historico: Array.isArray(historico) ? historico : []
  };
}

export async function adicionarEntradaMemoriaSupabase(params: {
  slug: string;
  conteudo: string;
  tipoEntrada?: string;
  secaoAlvo?: string;
  origem?: string;
}) {
  const client = getClient();
  if (!client) throw new Error('Supabase não inicializado.');
  const sess = await getSession();
  const autorRotulo = sess?.user?.email || 'Hub Olympos';
  const rawSlug = String(params.slug || '').trim().toLowerCase().replace(/^_+memoria_+/, '').replace(/\.md$/i, '');
  const slug = rawSlug === 'prometheus' ? 'prometeu' : rawSlug;

  const { data, error } = await client.rpc('rpc_adicionar_entrada_memoria', {
    p_slug: slug,
    p_conteudo: String(params.conteudo || '').trim(),
    p_tipo: String(params.tipoEntrada || 'REGISTRO').trim().toUpperCase(),
    p_secao: String(params.secaoAlvo || 'ADENDO').trim().toUpperCase(),
    p_origem: String(params.origem || 'hub_ui').trim().toLowerCase(),
    p_autor_rotulo: autorRotulo
  });
  if (error) throw error;
  if (!data || data.ok === false) {
    throw new Error(data?.mensagem || 'Falha ao registrar entrada na memória.');
  }

  let dispatchResult: Record<string, any> | null = null;
  try {
    const cfg = getConfig();
    const token = await getJwtToken();
    if (cfg?.url && cfg?.anonKey && token) {
      const resp = await fetch(`${cfg.url.replace(/\/+$/, '')}/functions/v1/memorias-sync-dispatcher`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ slug })
      });
      dispatchResult = await resp.json().catch(() => ({ ok: resp.ok }));
    }
  } catch {
    dispatchResult = { ok: false, pendente: true };
  }

  return Object.assign({}, data, { dispatchResult });
}

export const OlymposSupabase = {
  DEFAULT_PUBLIC_SUPABASE_URL,
  extrairUrlSupabaseDaChave,
  getConfig,
  isConfigured,
  init,
  getClient,
  login,
  logout,
  getSession,
  getCachedProfile,
  checkMfaStatus,
  enrollMfaTotp,
  challengeAndVerifyMfa,
  unenrollMfa,
  isRoleMfaMandatory,
  buscarPublicacoesSemanticas,
  normalizarCategoriaInstitucional,
  normalizarEscola,
  carregarEscolas,
  sincronizarEscola,
  sincronizarCatalogoEscolasJson,
  excluirEscola,
  carregarSecretariasParceiras,
  sincronizarSecretariaParceira,
  excluirSecretariaParceira,
  carregarAgendaEventos,
  salvarAgendaEvento,
  excluirAgendaEvento,
  atualizarStatusEventoAgenda,
  carregarNumeracaoGabinete,
  sincronizarNumeracaoGabinete,
  carregarPublicacoesDiario,
  listarPerfisUsuarios,
  atualizarPerfilUsuario,
  atualizarPerfilProprio,
  excluirPerfilUsuario,
  obterContextoAcessoAtual,
  listarSetoresOrganizacionais,
  listarPermissoesCatalogo,
  listarMatrizSetorCargo,
  salvarPermissoesSetorCargo,
  restaurarPadraoSetor,
  listarOverridesUsuario,
  salvarOverrideUsuario,
  removerOverrideUsuario,
  definirEncarregadoSetor,
  atualizarOperadorHierarquia,
  listarNumeracaoVisivel,
  reservarNumeroDocumento,
  ajustarContadorDocumento,
  obterStatusCotasIa,
  atualizarFeatureFlagsIa,
  listarMemoriasSupabase,
  lerMemoriaSupabase,
  adicionarEntradaMemoriaSupabase
};

if (typeof window !== 'undefined') {
  if (!window.OlymposSupabase) {
    defineImmutableGlobal('OlymposSupabase', OlymposSupabase);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        OlymposSupabase.init();
      });
    } else {
      OlymposSupabase.init();
    }
  }
}

export default OlymposSupabase;
