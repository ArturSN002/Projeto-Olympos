import type { Page } from '@playwright/test';

const SUPABASE_HOST = 'https://rbwizevjvbvjwtbwwyif.supabase.co';
const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';
const MOCK_OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';

function makeMockJwt(expUnix = 2200000000): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: MOCK_USER_ID,
      email: 'e2e.mod@smeb.cearamirim.rn.gov.br',
      role: 'authenticated',
      aal: 'aal2',
      exp: expUnix,
      iat: 1700000000,
    }),
  ).toString('base64url');
  return `${header}.${payload}.mock-signature-e2e`;
}

export const MOCK_OFICIOS = Array.from({ length: 35 }, (_, idx) => {
  const num = idx + 1;
  const setores = ['GABINETE', 'RECURSOS_HUMANOS', 'JURIDICO', 'PEDAGOGICO'];
  const siglas: Record<string, string> = {
    GABINETE: 'GS',
    RECURSOS_HUMANOS: 'RH',
    JURIDICO: 'JUR',
    PEDAGOGICO: 'PED',
  };
  const setor = setores[idx % setores.length];
  const day = String(28 - (idx % 20)).padStart(2, '0');
  return {
    id: 1000 + num,
    drive_file_id: `drive-oficio-${num}`,
    tipo: 'OFICIO',
    subcategoria: 'GERAL',
    pasta_drive_id: '1UMHKKCWgJTq4YtcWni1ixL6tHKwyLpcK',
    setor_codigo: setor,
    sigla_setor: siglas[setor],
    numero: num,
    ano: 2026,
    nome_arquivo: `Ofício nº ${String(num).padStart(3, '0')}/2026-${siglas[setor]} — Encaminhamento ${setor} #${num}`,
    assunto_ou_titulo: `Assunto administrativo ${setor} item ${num}`,
    destinatario_ou_servidor: `Coordenação ${setor}`,
    mime_type: 'application/vnd.google-apps.document',
    drive_url: `https://docs.google.com/document/d/drive-oficio-${num}/edit`,
    pdf_export_url: `https://docs.google.com/document/d/drive-oficio-${num}/export?format=pdf`,
    criado_em: `2026-11-${day}T10:00:00Z`,
    modificado_em: `2026-11-${day}T12:00:00Z`,
    sincronizado_em: '2026-11-28T12:00:00Z',
  };
});

export const MOCK_DIARIO_EXECUCOES = [
  {
    id: 1,
    executado_em: '2026-11-28T09:40:00Z',
    data_referencia: '2026-11-28',
    modo_coleta: 'INTEGRAL',
    usou_fallback_data: false,
    status: 'OK',
    duracao_ms: 48200,
    horario_brt: '06:40',
    dentro_sla_08h: true,
    total_publicacoes: 14,
    total_smeb: 6,
    ia_tentativas: 14,
    ia_sucessos: 13,
    ia_falhas_402: 0,
    ia_falhas_429: 1,
    ia_outras_falhas: 0,
    taxa_falha_ia: 7.14,
    metodo_upload_drive: 'DRIVE_SA',
  },
  {
    id: 2,
    executado_em: '2026-11-27T02:05:00Z',
    data_referencia: '2026-11-27',
    modo_coleta: 'INTEGRAL',
    usou_fallback_data: true,
    status: 'PARCIAL',
    duracao_ms: 92400,
    horario_brt: '23:05',
    dentro_sla_08h: true,
    total_publicacoes: 13,
    total_smeb: 2,
    ia_tentativas: 13,
    ia_sucessos: 12,
    ia_falhas_402: 1,
    ia_falhas_429: 0,
    ia_outras_falhas: 0,
    taxa_falha_ia: 7.69,
    metodo_upload_drive: 'GAS_WEBHOOK',
  },
];

export const MOCK_SYNC_JOBS = [
  {
    id: 11,
    executado_em: '2026-11-28T11:30:00Z',
    origem: 'MANUAL_SPA',
    tipo_escopo: 'OFICIO',
    metodo: 'DRIVE_REST_V3',
    status: 'OK',
    duracao_ms: 4120,
    pastas_processadas: 3,
    total_encontrados: 631,
    total_sincronizados: 35,
    incompleto: false,
    erros_count: 0,
  },
  {
    id: 10,
    executado_em: '2026-11-28T11:00:00Z',
    origem: 'GAS_TRIGGER_30MIN',
    tipo_escopo: 'TODOS',
    metodo: 'DRIVE_APP_FALLBACK',
    status: 'OK',
    duracao_ms: 8900,
    pastas_processadas: 6,
    total_encontrados: 631,
    total_sincronizados: 12,
    incompleto: false,
    erros_count: 0,
  },
];

export async function setupOlymposE2EContext(page: Page): Promise<void> {
  const jwt = makeMockJwt();
  const profileObj = {
    id: MOCK_USER_ID,
    email: 'e2e.mod@smeb.cearamirim.rn.gov.br',
    full_name: 'Moderador E2E SMEB',
    role: 'MODERADOR',
    department: 'Gabinete da Secretaria',
    setor_codigo: 'MODERADOR',
    cargo_setor: 'MODERADOR',
    ativo: true,
    termo_sigilo_aceito_em: '2026-11-01T00:00:00Z',
    termo_sigilo_versao: '1.0-LGPD-2026',
    onboarding_version_seen: 'v4.2-onda3',
  };

  const sessionObj = {
    ok: true,
    token: jwt,
    access_token: jwt,
    usuario: profileObj.email,
    nome: profileObj.full_name,
    department: profileObj.department,
    user: { id: MOCK_USER_ID, email: profileObj.email },
    profile: profileObj,
    perfil: {
      id: 'MODERADOR',
      nome: 'Moderador',
      abasPermitidas: [
        'visao-geral', 'oficios', 'portarias', 'certificados', 'relatorios',
        'chamados', 'calendario', 'papiro-cadmo', 'servidores', 'processos-seletivos',
        'mural', 'chat', 'diario-oficial', 'escolas', 'inventario', 'configuracoes', 'auditoria',
      ],
    },
  };

  await page.addInitScript(
    ({ sessionJson, profileJson, tourKey, authStorageVal }) => {
      try {
        sessionStorage.setItem('olympos_session_rbac', sessionJson);
        sessionStorage.setItem('olympos_rbac_profile_cache', profileJson);
        localStorage.setItem(tourKey, 'v4.2-onda3');
        localStorage.setItem('sb-rbwizevjvbvjwtbwwyif-auth-token', authStorageVal);
      } catch {
        // noop
      }
    },
    {
      sessionJson: JSON.stringify(sessionObj),
      profileJson: JSON.stringify(profileObj),
      tourKey: `olympos_onboarding_seen_MODERADOR_${MOCK_USER_ID}`,
      authStorageVal: JSON.stringify({
        access_token: jwt,
        token_type: 'bearer',
        expires_in: 86400,
        expires_at: 2200000000,
        refresh_token: 'mock-refresh-e2e',
        user: {
          id: MOCK_USER_ID,
          email: profileObj.email,
          app_metadata: { role: 'MODERADOR', setor_codigo: 'MODERADOR', cargo_setor: 'MODERADOR' },
          user_metadata: { full_name: profileObj.full_name },
        },
      }),
    },
  );

  // Neutraliza fontes externas e bibliotecas opcionais externas para execução offline/rápida
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );

  await page.route(`${SUPABASE_HOST}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const isHead = req.method() === 'HEAD';
    const corsHeaders = {
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'content-range',
    };

    const jsonOk = (body: unknown, extraHeaders: Record<string, string> = {}) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        headers: { ...corsHeaders, ...extraHeaders },
        body: isHead ? '' : JSON.stringify(body),
      });

    if (pathname.startsWith('/auth/v1/')) {
      if (pathname.endsWith('/user')) {
        return jsonOk({
          id: MOCK_USER_ID,
          email: profileObj.email,
          app_metadata: { role: 'MODERADOR' },
          user_metadata: { full_name: profileObj.full_name },
        });
      }
      return jsonOk({ ok: true });
    }

    if (pathname === '/functions/v1/gas-gateway') {
      const postData = req.postDataJSON?.() || {};
      const action = String(postData.action || '');
      if (action === 'seguranca_status_webhooks') {
        return jsonOk({
          ok: true,
          primaryConfigured: true,
          primaryLength: 48,
          primaryStrong: true,
          dualKeyRotationActive: false,
          boletimDestinatariosCount: 2,
          supabaseConfigured: true,
        });
      }
      return jsonOk({ ok: true, status: 'online', destinatarios: 'gabinete@smeb.cearamirim.rn.gov.br' });
    }

    if (pathname === '/rest/v1/documentos_emitidos') {
      const params = url.searchParams;
      let rows = [...MOCK_OFICIOS];
      const setorEq = params.get('setor_codigo');
      if (setorEq && setorEq.startsWith('eq.')) {
        const alvo = setorEq.slice(3);
        rows = rows.filter((r) => r.setor_codigo === alvo);
      }
      const orFilter = params.get('or');
      if (orFilter) {
        const match = orFilter.match(/ilike\.\*([^*]+)\*/i);
        if (match && match[1]) {
          const term = match[1].trim().toLowerCase();
          rows = rows.filter((r) =>
            `${r.nome_arquivo} ${r.destinatario_ou_servidor} ${r.assunto_ou_titulo}`.toLowerCase().includes(term),
          );
        }
      }
      const offset = Math.max(0, Number(params.get('offset') || 0) || 0);
      const limit = Math.max(1, Number(params.get('limit') || rows.length || 100) || 100);
      const sliced = rows.slice(offset, offset + limit);
      const endIdx = sliced.length > 0 ? offset + sliced.length - 1 : 0;
      const contentRange = rows.length === 0 ? '*/0' : `${offset}-${endIdx}/${rows.length}`;
      return jsonOk(sliced, { 'content-range': contentRange });
    }

    if (pathname === '/rest/v1/diario_execucoes') {
      return jsonOk(MOCK_DIARIO_EXECUCOES);
    }
    if (pathname === '/rest/v1/sync_jobs') {
      return jsonOk(MOCK_SYNC_JOBS);
    }
    if (pathname === '/rest/v1/vw_mural_feed_ativo') {
      return jsonOk([
        {
          id: 'mural-1',
          titulo: 'Comunicado E2E Mural SMEB',
          resumo: 'Alinhamento intersetorial semanal para testes automatizados.',
          conteudo_md: null,
          tipo: 'AVISO_OPERACIONAL',
          escopo: 'GERAL_SMEB',
          setores_destino: [],
          evento_calendario_id: null,
          imagem_url: null,
          link_acao: null,
          fixado: false,
          exibir_no_kiosk: false,
          publicado_em: '2026-11-28T10:00:00Z',
          expira_em: null,
          autor_id: MOCK_USER_ID,
          autor_nome: 'Moderador E2E SMEB',
          autor_setor: 'MODERADOR',
          total_confirmacoes: 1,
          eu_dei_ciente: false,
        },
      ]);
    }
    if (pathname === '/rest/v1/rpc/rpc_diretorio_interno_minimo') {
      return jsonOk([
        {
          id: MOCK_USER_ID,
          full_name: 'Moderador E2E SMEB',
          role_code: 'MODERADOR',
          department: 'Gabinete da Secretaria',
        },
        {
          id: MOCK_OTHER_USER_ID,
          full_name: 'Ana Claudia RH',
          role_code: 'RH_COMISSAO',
          department: 'Setor de Recursos Humanos',
        },
      ]);
    }
    if (pathname === '/rest/v1/rpc/rpc_obter_status_cotas_ia') {
      return jsonOk({
        ok: true,
        flags: {
          oraculo_generativo_ativo: true,
          prometheus_catalogacao_ia_ativo: true,
          triagem_assistiva_ativo: true,
          permitir_visitante_ia: false,
        },
        modelos: {
          'gemma-4-31b-it': { modelo: 'gemma-4-31b-it', usadas: 26, soft_cap: 10200, hard_cap: 12000, rpm_limit: 25, tpm_limit: 14000, erros_429: 0 },
          'gemini-3.5-flash-lite': { modelo: 'gemini-3.5-flash-lite', usadas: 7, soft_cap: 340, hard_cap: 400, rpm_limit: 10, tpm_limit: 200000, erros_429: 0 },
          'gemini-embedding-2-preview': { modelo: 'gemini-embedding-2-preview', usadas: 13, soft_cap: 680, hard_cap: 800, rpm_limit: 75, tpm_limit: 25000, erros_429: 0 },
        },
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_chat_contar_nao_lidas') {
      return jsonOk([]);
    }
    if (pathname === '/rest/v1/profiles') {
      const accept = String(req.headers()['accept'] || '');
      if (accept.includes('vnd.pgrst.object+json')) {
        return jsonOk(profileObj);
      }
      return jsonOk([profileObj]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      return jsonOk([]);
    }
    return jsonOk({ ok: true });
  });
}
