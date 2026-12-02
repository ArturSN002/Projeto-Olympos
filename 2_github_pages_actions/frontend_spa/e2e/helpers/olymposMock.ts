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

export interface OlymposE2EContextOptions {
  authenticated?: boolean;
  role?: 'MODERADOR' | 'ADMIN_GABINETE' | 'PEDAGOGICO_EVENTOS' | 'RH_COMISSAO' | 'JURIDICO' | 'VISITANTE';
  setorCodigo?: string;
  cargoSetor?: string;
  publicacoesDiario?: Array<Record<string, unknown>>;
  pendenciasChamados?: Array<Record<string, unknown>>;
  backupRuns?: Array<Record<string, unknown>>;
  inventarioItens?: Array<Record<string, unknown>>;
  pssEditais?: Array<Record<string, unknown>>;
  deviceTrustDevices?: Array<Record<string, unknown>>;
  failRestCalls?: boolean;
}

export async function setupOlymposE2EContext(
  page: Page,
  options: OlymposE2EContextOptions = {},
): Promise<void> {
  const authenticated = options.authenticated !== false;
  const role = options.role || 'MODERADOR';
  const setorCodigo = options.setorCodigo || (role === 'PEDAGOGICO_EVENTOS' ? 'PEDAGOGICO' : role === 'RH_COMISSAO' ? 'RECURSOS_HUMANOS' : role === 'ADMIN_GABINETE' ? 'GABINETE' : role);
  const cargoSetor = options.cargoSetor || (role === 'MODERADOR' ? 'MODERADOR' : role === 'ADMIN_GABINETE' ? 'ENCARREGADO' : 'MEMBRO');
  const jwt = makeMockJwt();
  const profileObj = {
    id: MOCK_USER_ID,
    email: role === 'MODERADOR' ? 'e2e.mod@smeb.cearamirim.rn.gov.br' : 'e2e.setor@smeb.cearamirim.rn.gov.br',
    full_name: role === 'MODERADOR' ? 'Moderador E2E SMEB' : 'Operador Setorial E2E',
    role,
    department: role === 'PEDAGOGICO_EVENTOS' ? 'Setor Pedagógico' : 'Gabinete da Secretaria',
    setor_codigo: setorCodigo,
    cargo_setor: cargoSetor,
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
      id: role,
      nome: role === 'MODERADOR' ? 'Moderador' : 'Operador',
      abasPermitidas:
        role === 'MODERADOR' || role === 'ADMIN_GABINETE'
          ? [
              'visao-geral', 'oficios', 'portarias', 'certificados', 'relatorios',
              'chamados', 'calendario', 'papiro-cadmo', 'servidores', 'processos-seletivos',
              'mural', 'chat', 'diario-oficial', 'escolas', 'inventario', 'configuracoes', 'auditoria',
            ]
          : ['visao-geral', 'oficios', 'chamados', 'calendario', 'mural', 'diario-oficial', 'escolas', 'configuracoes'],
    },
  };

  await page.addInitScript(
    ({ isAuth, sessionJson, profileJson, tourKey, authStorageVal }) => {
      try {
        if (!isAuth) {
          sessionStorage.removeItem('olympos_session_rbac');
          sessionStorage.removeItem('olympos_rbac_profile_cache');
          localStorage.removeItem('sb-rbwizevjvbvjwtbwwyif-auth-token');
          return;
        }
        sessionStorage.setItem('olympos_session_rbac', sessionJson);
        sessionStorage.setItem('olympos_rbac_profile_cache', profileJson);
        localStorage.setItem(tourKey, 'v4.2-onda3');
        localStorage.setItem('sb-rbwizevjvbvjwtbwwyif-auth-token', authStorageVal);
      } catch {
        // noop
      }
    },
    {
      isAuth: authenticated,
      sessionJson: JSON.stringify(sessionObj),
      profileJson: JSON.stringify(profileObj),
      tourKey: `olympos_onboarding_seen_${role}_${MOCK_USER_ID}`,
      authStorageVal: JSON.stringify({
        access_token: jwt,
        token_type: 'bearer',
        expires_in: 86400,
        expires_at: 2200000000,
        refresh_token: 'mock-refresh-e2e',
        user: {
          id: MOCK_USER_ID,
          email: profileObj.email,
          app_metadata: { role, setor_codigo: setorCodigo, cargo_setor: cargoSetor },
          user_metadata: { full_name: profileObj.full_name },
        },
      }),
    },
  );

  // Neutraliza fontes externas e bibliotecas opcionais externas para execução offline/rápida
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );

  let trustedDevices = [...(options.deviceTrustDevices || [
    {
      id: 'dev-e2e-001',
      device_id: 'dev-e2e-001',
      device_label: 'Estacao Gabinete Chrome E2E',
      trusted_until: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      revoked_at: null,
      last_used_at: '2026-11-29T10:00:00Z',
    },
  ])];

  const mockPublicacoesDiario = options.publicacoesDiario || [
    {
      id: 'diario-1',
      data_publicacao: '2026-11-28',
      codigo_femurn: 'A24F91B2',
      titulo: 'PORTARIA Nº 045/2026 - DESIGNA COMISSÃO DE AVALIAÇÃO SMEB',
      ato_tipo: 'PORTARIA',
      escopo_orgao: 'SMEB',
      secretaria_origem: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      relevancia_smeb: true,
      resumo_ia: 'Portaria de designação de comissão pedagógica.',
      tags_ia: ['Portaria', 'SMEB'],
      url_drive: 'https://drive.google.com/file/d/mock-diario-1/view',
    },
    {
      id: 'diario-2',
      data_publicacao: '2026-11-27',
      codigo_femurn: 'B81C33E0',
      titulo: 'EXTRATO DE CONTRATO TRANSPORTE ESCOLAR RURAL',
      ato_tipo: 'CONTRATO',
      escopo_orgao: 'OUTRAS_SECRETARIAS',
      secretaria_origem: 'GABINETE DO PREFEITO',
      relevancia_smeb: false,
      resumo_ia: 'Extrato publicado na edição diária FEMURN.',
      tags_ia: ['Transporte'],
      url_drive: 'https://drive.google.com/file/d/mock-diario-2/view',
    },
  ];

  const mockPendencias = options.pendenciasChamados || [
    {
      id: 'ch-1',
      status: 'ABERTO',
      prioridade: 'URGENTE',
      criado_em: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'ch-2',
      status: 'EM_ANALISE',
      prioridade: 'NORMAL',
      criado_em: new Date().toISOString(),
    },
  ];

  const mockBackups = options.backupRuns || [
    {
      id: 'dr-1',
      status: 'CONCLUIDO',
      executado_em: '2026-11-29T03:00:00Z',
      tamanho_bytes: 204800,
    },
  ];

  const mockInvItens = options.inventarioItens || [
    {
      id: 'inv-item-1',
      codigo_unico: 'PAT-SMEB-0001',
      tombamento_prefeitura: 'TOMB-2026-01',
      nome_detalhado: 'Notebook Educacional ChromeOS',
      marca_modelo: 'Lenovo 100e',
      categoria: 'INFORMATICA',
      estado_conservacao: 'BOM',
      status_item: 'EM_USO',
      lotacao_atual_nome: 'E.M. Modelo Centro',
      lotacao_anterior_nome: 'Almoxarifado SMEB',
      data_entrada_deposito: '2026-11-01',
      data_saida_deposito: '2026-11-10',
      atualizado_em: '2026-11-28T12:00:00Z',
    },
  ];

  const mockPssEditais = options.pssEditais || [
    {
      id: 'pss-edital-1',
      numero_edital: '001/2026',
      titulo: 'PSS Professor Polivalente Temporário',
      ano_referencia: 2026,
      status: 'INSCRICOES_ABERTAS',
      criado_em: '2026-11-10T10:00:00Z',
    },
  ];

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

    if (options.failRestCalls && pathname.startsWith('/rest/v1/')) {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Offline simulado E2E' }),
      });
    }

    if (pathname.startsWith('/auth/v1/')) {
      if (pathname.endsWith('/user')) {
        if (!authenticated) {
          return route.fulfill({
            status: 401,
            contentType: 'application/json',
            headers: corsHeaders,
            body: JSON.stringify({ error: 'not authenticated' }),
          });
        }
        return jsonOk({
          id: MOCK_USER_ID,
          email: profileObj.email,
          app_metadata: { role, setor_codigo: setorCodigo, cargo_setor: cargoSetor },
          user_metadata: { full_name: profileObj.full_name },
        });
      }
      return jsonOk({ ok: true });
    }

    if (pathname === '/functions/v1/device-trust') {
      const payload = (req.postDataJSON?.() || {}) as Record<string, unknown>;
      const act = String(payload.action || '');
      if (act === 'list') {
        return jsonOk({ ok: true, devices: trustedDevices });
      }
      if (act === 'register' || act === 'mark_short_grace') {
        const until = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
        return jsonOk({ ok: true, deviceId: 'dev-e2e-001', trustedUntil: until });
      }
      if (act === 'challenge') {
        return jsonOk({ ok: true, nonce: 'mock-nonce-e2e-123' });
      }
      if (act === 'verify') {
        const until = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
        return jsonOk({ ok: true, deviceTrustToken: 'mock-dtt-token', trustedUntil: until });
      }
      if (act === 'revoke') {
        if (payload.allDevices) {
          trustedDevices = [];
        } else if (payload.deviceId) {
          trustedDevices = trustedDevices.filter((d) => d.device_id !== payload.deviceId);
        }
        return jsonOk({ ok: true, revoked: true });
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

    if (pathname === '/rest/v1/publicacoes_diario') {
      return jsonOk(mockPublicacoesDiario);
    }
    if (pathname === '/rest/v1/pendencias_solicitacoes' || pathname === '/rest/v1/pendencias_chamados') {
      return jsonOk(mockPendencias);
    }
    if (pathname === '/rest/v1/backup_runs') {
      return jsonOk(mockBackups);
    }
    if (pathname === '/rest/v1/inventario_itens') {
      return jsonOk(mockInvItens);
    }
    if (pathname === '/rest/v1/pss_editais') {
      return jsonOk(mockPssEditais);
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
        return jsonOk(authenticated ? profileObj : null);
      }
      return jsonOk([
        profileObj,
        {
          id: '00000000-0000-4000-8000-000000000003',
          email: 'enc.gab@smeb.cearamirim.rn.gov.br',
          full_name: 'Encarregado Gabinete E2E',
          role: 'ADMIN_GABINETE',
          setor_codigo: 'GABINETE',
          cargo_setor: 'ENCARREGADO',
          ativo: true,
        },
        {
          id: '00000000-0000-4000-8000-000000000004',
          email: 'membro.ped@smeb.cearamirim.rn.gov.br',
          full_name: 'Membro Pedagógico E2E',
          role: 'PEDAGOGICO_EVENTOS',
          setor_codigo: 'PEDAGOGICO',
          cargo_setor: 'MEMBRO',
          ativo: true,
        },
      ]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      return jsonOk([]);
    }
    return jsonOk({ ok: true });
  });
}

export async function selecionarSubtabAjustes(page: Page, label: string | RegExp): Promise<void> {
  const container = page.locator('#configSubtabsUi5');
  await container.locator('[role="tab"]').first().waitFor({ state: 'visible', timeout: 8000 });
  const stripTab = container.getByRole('tab', { name: label });
  if (await stripTab.isVisible()) {
    await stripTab.click();
    return;
  }
  const overflowBtn = container.locator('[data-ui5-stable="overflow-end"]');
  await overflowBtn.waitFor({ state: 'visible', timeout: 5000 });
  await overflowBtn.click();
  const popoverItem = container
    .locator('ui5-responsive-popover ui5-li-custom')
    .filter({ hasText: label })
    .first();
  await popoverItem.waitFor({ state: 'visible', timeout: 5000 });
  await popoverItem.click();
}
