import { webcrypto } from 'node:crypto';
import type { Page } from '@playwright/test';

const SUPABASE_HOST = 'https://rbwizevjvbvjwtbwwyif.supabase.co';
const MOCK_USER_ID = '11111111-1111-4111-8111-111111111111';
const MOCK_OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const MOCK_SESSION_ID = '33333333-3333-4333-8333-333333333333';
const jsdelivrUnpkgCache = new Map<string, { body: Buffer; contentType: string }>();

function makeMockJwt(expUnix = 2200000000, aal: 'aal1' | 'aal2' = 'aal2'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: MOCK_USER_ID,
      email: 'e2e.mod@smeb.cearamirim.rn.gov.br',
      role: 'authenticated',
      aal,
      session_id: MOCK_SESSION_ID,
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
  inventarioLotes?: Array<Record<string, unknown>>;
  simulateB4Pending?: boolean;
  simulateB5Pending?: boolean;
  calendarioAgenda?: Array<Record<string, unknown>>;
  agendaSemAcessoAoTransporte?: boolean;
  transporteRotas?: Array<Record<string, unknown>>;
  transporteParadas?: Array<Record<string, unknown>>;
  transporteRoteirizacoesHistorico?: Array<Record<string, unknown>>;
  transporteSomenteLeitura?: boolean;
  simularRateLimitRoteirizacao?: boolean;
  atenaEscolas?: Array<Record<string, unknown>>;
  atenaServidores?: Array<Record<string, unknown>>;
  atenaDemandas?: Array<Record<string, unknown>>;
  mfaAalLevel?: 'aal1' | 'aal2';
  folhaResumoPorCompetencia?: Record<string, { processada: boolean; achados: Array<Record<string, unknown>> }>;
  simularConflitoPt409ProximoSaneamento?: boolean;
  customPermissoes?: string[];
  customPaginasPermitidas?: string[];
  biEscolasBase?: Array<{
    escola_id: string;
    codigo_inep: string;
    nome: string;
    polo_territorial: string;
    latitude: number | null;
    longitude: number | null;
    chamados_manutencao_abertos: number;
    chamados_manutencao_resolvidos: number;
    rotas_ids: string[];
    pdde: Array<{ programa_sigla: string; status_elegibilidade: string; status_adesao: string }>;
  }>;
  biSeriesIniciais?: Array<{ ano_letivo: number; codigo_inep: string; bimestre: number; etapa_ensino: string; matriculas_ativas?: number; taxa_frequencia_pct?: number | null; taxa_distorcao_idade_serie_pct?: number | null; alertas_busca_ativa_count?: number; ideb_observado?: number | null; ideb_meta?: number | null; saeb_lp?: number | null; saeb_mt?: number | null; fonte_dados?: string }>;
  biMetaFrequenciaPorPeriodo?: Record<string, number>;
  biSimularErroRede?: boolean;
  biAtrasarMapaMs?: number;
  acervoDocumentos?: Array<Record<string, unknown>>;
  simularSemPermissaoOficioEmitir?: boolean;
  simularSemPermissaoPortariaEmitir?: boolean;
  simularAssinaturaOffline?: boolean;
  pssEditais?: Array<Record<string, unknown>>;
  deviceTrustDevices?: Array<Record<string, unknown>>;
  failRestCalls?: boolean;
  simularB9Ativa?: boolean;
  vitrinePublicaPayload?: Record<string, unknown>;
  vitrinePublicaStatus?: number;
  vitrinePublicaRetryAfter?: number;
  vitrinePublicaDelayMs?: number;
  ativarWidgetAtendimentoPublico?: boolean;
  atendimentoEdgeStatus?: number;
  atendimentoRetryAfter?: number;
  atendimentoCatalogo?: Array<Record<string, unknown>>;
  atendimentoMetricas?: Array<Record<string, unknown>>;
  simularB92NaoImplantada?: boolean;
}

export async function setupOlymposE2EContext(
  page: Page,
  options: OlymposE2EContextOptions = {},
): Promise<void> {
  const authenticated = options.authenticated !== false;
  const role = options.role || 'MODERADOR';
  const setorCodigo = options.setorCodigo || (role === 'PEDAGOGICO_EVENTOS' ? 'PEDAGOGICO' : role === 'RH_COMISSAO' ? 'RECURSOS_HUMANOS' : role === 'ADMIN_GABINETE' ? 'GABINETE' : role);
  const cargoSetor = options.cargoSetor || (role === 'MODERADOR' ? 'MODERADOR' : role === 'ADMIN_GABINETE' ? 'ENCARREGADO' : 'MEMBRO');
  const mfaAal: 'aal1' | 'aal2' = options.mfaAalLevel || 'aal2';
  const jwt = makeMockJwt(2200000000, mfaAal);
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
              'mural', 'chat', 'diario-oficial', 'escolas', 'inventario', 'transporte', 'configuracoes', 'auditoria',
            ]
          : options.transporteSomenteLeitura || setorCodigo === 'TRANSPORTE_ESCOLAR'
            ? ['visao-geral', 'oficios', 'chamados', 'calendario', 'mural', 'diario-oficial', 'escolas', 'transporte', 'configuracoes']
            : role === 'RH_COMISSAO' || role === 'JURIDICO' || (setorCodigo === 'PEDAGOGICO' && cargoSetor === 'ENCARREGADO')
              ? ['visao-geral', 'oficios', 'chamados', 'calendario', 'mural', 'diario-oficial', 'escolas', 'servidores', 'papiro-cadmo', 'configuracoes', 'verificar-ato']
              : ['visao-geral', 'oficios', 'chamados', 'calendario', 'mural', 'diario-oficial', 'escolas', 'configuracoes', 'verificar-ato'],
    },
  };

  await page.addInitScript(
    ({ isAuth, sessionJson, profileJson, tourKey, authStorageVal, ativarWidgetAtendimento }) => {
      try {
        if (ativarWidgetAtendimento) {
          (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__ = true;
        } else {
          delete (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__;
        }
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
      ativarWidgetAtendimento: options.ativarWidgetAtendimentoPublico === true,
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
  // Fallback SRI-idêntico para libs CDN em cdn.jsdelivr.net/npm/* caso o ambiente retorne 403
  // Usa page.context().route(...) para interceptar também requisições vindas do Service Worker após reload.
  await page.context().route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/.+/i, async (route) => {
    const reqUrl = route.request().url();
    const headers = { 'Access-Control-Allow-Origin': '*' };
    const cached = jsdelivrUnpkgCache.get(reqUrl);
    if (cached) {
      return route.fulfill({
        status: 200,
        contentType: cached.contentType,
        headers,
        body: cached.body,
      });
    }
    try {
      const upstream = await route.fetch();
      if (upstream.ok()) {
        const body = await upstream.body();
        const contentType = upstream.headers()['content-type'] || 'text/javascript; charset=utf-8';
        jsdelivrUnpkgCache.set(reqUrl, { body, contentType });
        return route.fulfill({ status: 200, contentType, headers, body });
      }
    } catch {
      // Fallback para unpkg (mesmos pacotes/versões npm)
    }
    const unpkgUrl = reqUrl.replace(/^https:\/\/cdn\.jsdelivr\.net\/npm\//i, 'https://unpkg.com/');
    try {
      const resp = await fetch(unpkgUrl);
      if (resp.ok) {
        const body = Buffer.from(await resp.arrayBuffer());
        const contentType = resp.headers.get('content-type') || 'text/javascript; charset=utf-8';
        jsdelivrUnpkgCache.set(reqUrl, { body, contentType });
        return route.fulfill({ status: 200, contentType, headers, body });
      }
    } catch {
      // segue para abort
    }
    return route.abort('failed');
  });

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

  const agora = Date.now();
  const diaEmMs = 24 * 60 * 60 * 1000;
  const mockPublicacoesDiario = options.publicacoesDiario || [
    {
      id: 'diario-1',
      data_publicacao: new Date(agora - diaEmMs).toISOString().slice(0, 10),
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
      data_publicacao: new Date(agora - 2 * diaEmMs).toISOString().slice(0, 10),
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

  const mockPendencias: Array<Record<string, any>> = [...(options.pendenciasChamados || [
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
  ])];

  const mockBackups = options.backupRuns || [
    {
      id: 'dr-1',
      status: 'CONCLUIDO',
      executado_em: '2026-11-29T03:00:00Z',
      tamanho_bytes: 204800,
    },
  ];

  const mockInvItens: Array<Record<string, any>> = [...(options.inventarioItens || [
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
  ])];

  const mockInvLotes: Array<Record<string, any>> = [...(options.inventarioLotes || [
    {
      id: 'lote-f15-1',
      codigo_lote: 'CON-2026-0101',
      nome_item: 'Fio Elétrico 2,5mm (Rolo 100m)',
      categoria: 'FERRAMENTA',
      modo_rastreio: 'CONSUMIVEL_QUANTITATIVO',
      unidade_medida: 'RL',
      fornecedor_origem: 'Almoxarifado SMEB',
      quantidade_entrada: 10,
      saldo_atual_deposito: 5,
      saldo_reservado_deposito: 0,
      estoque_minimo: 2,
      data_entrada_deposito: '2026-12-01',
      criado_em: '2026-12-01T10:00:00Z',
    },
  ])];
  const mockInvMovs: Array<Record<string, any>> = [];
  const mockChamadosMateriais: Array<Record<string, any>> = [];
  const mockChamadosTrocas: Array<Record<string, any>> = [];
  let nextF15Seq = 1;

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

  const mockTranspSemestres: Array<Record<string, unknown>> = [
    {
      id: 'sem-2026-1',
      instituicao_codigo: 'SMEB_CEARA_MIRIM',
      codigo: '2026_1',
      label: '2026.1',
      ano: 2026,
      periodo: 1,
      status: 'ATUAL',
      data_inicio: '2026-02-02',
      data_fim: '2026-07-15',
      observacoes: 'Semestre piloto E2E',
    },
  ];
  const mockTranspRotas: Array<Record<string, unknown>> = options.transporteRotas ?? [
    {
      id: 'rota-natal-1',
      instituicao_codigo: 'SMEB_CEARA_MIRIM',
      codigo: 'ROTA_NATAL_01',
      nome: 'Rota Natal — Campus Central',
      turnos: ['MATUTINO', 'NOTURNO'],
      dias_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
      origem: 'Ceará-Mirim (Centro)',
      destino: 'UFRN / IFRN Natal',
      instituicoes_atendidas: ['UFRN', 'IFRN'],
      capacidade_estimada: 44,
      ativa: true,
      observacoes: null,
    },
  ];
  const mockTranspFrota: Array<Record<string, unknown>> = [
    {
      id: 'veic-1',
      instituicao_codigo: 'SMEB_CEARA_MIRIM',
      placa: 'ABC1D23',
      apelido: 'Ônibus 01',
      modelo: 'Volksbus 15.190',
      capacidade: 44,
      rota_id: 'rota-natal-1',
      turnos: ['MATUTINO', 'NOTURNO'],
      status_veiculo: 'ATIVO',
      observacoes: null,
    },
  ];
  const mockTranspParadas: Array<Record<string, unknown>> = options.transporteParadas
    ? options.transporteParadas.map((p) => ({ ...p }))
    : [
        {
          id: 'parada-1',
          instituicao_codigo: 'SMEB_CEARA_MIRIM',
          nome: 'Praça da Matriz',
          referencia: 'Em frente à Igreja Matriz',
          bairro: 'Centro',
          latitude: -5.634,
          longitude: -35.428,
          rota_id: 'rota-natal-1',
          ordem_rota: 1,
          turnos: ['MATUTINO'],
          ativa: true,
          atualizado_em: '2026-12-26T12:00:00.000000+00:00',
        },
      ];
  const mockTranspRotHist: Array<Record<string, unknown>> = options.transporteRoteirizacoesHistorico
    ? options.transporteRoteirizacoesHistorico.map((h) => ({ ...h }))
    : [];
  let mockRotHistSeq = 1;
  const mockAtenaEscolas: Array<Record<string, unknown>> = options.atenaEscolas
    ? options.atenaEscolas.map((e) => ({ ...e }))
    : [];
  const mockAtenaServidores: Array<Record<string, unknown>> = options.atenaServidores
    ? options.atenaServidores.map((s) => ({ ...s }))
    : [];
  const mockAtenaDemandas: Array<Record<string, unknown>> = options.atenaDemandas
    ? options.atenaDemandas.map((d) => ({ ...d }))
    : [];
  const mockAtenaPropostas: Array<Record<string, unknown>> = [];
  let mockAtenaDemSeq = 1;
  let mockAtenaSimSeq = 1;

  let conflitoPt409Pendente = Boolean(options.simularConflitoPt409ProximoSaneamento);
  // F19 (Ciclo 7) BI Escolar mock store
  const biEscolasBase = options.biEscolasBase || [];
  const biSeriesMap = new Map<string, Record<string, any>>();
  for (const s of options.biSeriesIniciais || []) {
    biSeriesMap.set(`${s.ano_letivo}::${s.codigo_inep}::${s.bimestre}::${s.etapa_ensino}`, {
      ano_letivo: s.ano_letivo,
      codigo_inep: s.codigo_inep,
      bimestre: s.bimestre,
      etapa_ensino: s.etapa_ensino,
      matriculas_ativas: s.matriculas_ativas ?? 0,
      taxa_frequencia_pct: s.taxa_frequencia_pct ?? null,
      taxa_distorcao_idade_serie_pct: s.taxa_distorcao_idade_serie_pct ?? null,
      alertas_busca_ativa_count: s.alertas_busca_ativa_count ?? 0,
      ideb_observado: s.ideb_observado ?? null,
      ideb_meta: s.ideb_meta ?? null,
      saeb_lp: s.saeb_lp ?? null,
      saeb_mt: s.saeb_mt ?? null,
      fonte_dados: s.fonte_dados || 'CENSO_SAEB_SMEB',
    });
  }
  const biMetasMap = new Map<string, number>();
  if (options.biMetaFrequenciaPorPeriodo) {
    for (const [k, v] of Object.entries(options.biMetaFrequenciaPorPeriodo)) {
      biMetasMap.set(k, v);
    }
  }
  let biLoteSeq = 1;
  // F18.1 & F18.2 mock stores (por página)
  const mockFolhaPorComp: Record<string, { processada: boolean; achados: Array<Record<string, unknown>> }> = {};
  if (options.folhaResumoPorCompetencia) {
    for (const [comp, val] of Object.entries(options.folhaResumoPorCompetencia)) {
      mockFolhaPorComp[comp] = {
        processada: Boolean(val.processada),
        achados: (val.achados || []).map((a) => ({ ...a })),
      };
    }
  }
  const mockAtosChaves = new Map<string, { key_id: string; uso_escopo: string; public_jwk: JsonWebKey; owner: string; ativa: boolean }>();
  const mockAtosManifestos = new Map<string, {
    codigo_verificacao: string;
    documento_id: string;
    tipo: string;
    key_id: string;
    pdf_sha256: string;
    token_ecdsa: string;
    modalidade_assinatura: string;
    assinado_em: string;
  }>();
  let mockAtosKeySeq = 1;
  let mockAtosCodSeq = 1;

  const mockTranspAuditoria: Array<Record<string, unknown>> = [
    {
      inscricao_id: 'insc-aud-1',
      estudante_id: 'est-aud-1',
      id_aluno: 'CM-2026-0001',
      nome_completo: 'Estudante Auditoria E2E',
      cpf_mascarado: '***.123.456-**',
      semestre_id: 'sem-2026-1',
      semestre_codigo: '2026_1',
      semestre_label: '2026.1',
      semestre_data_fim: '2026-12-20',
      rota_id: 'rota-natal-1',
      rota_codigo: 'ROTA_NATAL_01',
      rota_nome: 'Rota Natal — Campus Central',
      instituicao_ensino: 'UFRN Campus Central',
      matricula_academica: '2026001234',
      turnos: ['MATUTINO', 'NOTURNO'],
      dias_semana: ['SEG', 'TER', 'QUI'],
      transporte_23h: false,
      pcd: false,
      estagio_ativo: false,
      status_atividade: 'PENDENTE',
      status_validacao: 'EM_ANALISE',
      status_docs: 'PENDENTE',
      carteira_variante_turno: 'MAT_NOT',
      carteira_versao: 1,
      carteira_valida_ate: '2026-12-20',
      hash_validacao_declaracao: '',
      parecer_estudante: '',
      observacoes_internas: '',
      anexos_confirmados: 1,
    },
  ];

  const mockTranspAnexosDrive: Array<Record<string, unknown>> = [
    {
      id: 'anx-aud-1',
      inscricao_id: 'insc-aud-1',
      tipo_documento: 'IDENTIDADE',
      versao: 1,
      nome_arquivo: 'rg_estudante.png',
      mime_type: 'image/png',
      tamanho_bytes: 96,
      drive_file_id: 'drive-file-e2e-rg-1',
      status_upload: 'CONFIRMADO',
    },
  ];

  const mockTranspMuralAvisos: Array<Record<string, unknown>> = [
    {
      id: 'mural-transp-1',
      rota_id: 'rota-natal-1',
      rota_nome: 'Rota Natal — Campus Central',
      semana_id: '2026-W49',
      categoria: 'AVISO_GERAL',
      titulo: 'Embarque Matutino na Praça da Matriz',
      texto: 'Embarque pontual às 06:00 na parada principal da Praça da Matriz.',
      autor_papel: 'STAFF_SMEB',
      autor_exibicao: 'Coordenação Transporte SMEB',
      status_moderacao: 'APROVADA',
      fixado: true,
      ativo: true,
      votos_positivos: 5,
      votos_negativos: 0,
      criado_em: '2026-12-01T09:00:00Z',
    },
    {
      id: 'mural-transp-2',
      rota_id: 'rota-natal-1',
      rota_nome: 'Rota Natal — Campus Central',
      semana_id: '2026-W49',
      categoria: 'COMUNITARIO',
      titulo: 'Sugestão de parada adicional no campus',
      texto: 'Estudantes pedem atenção ao ponto de desembarque no Setor II.',
      autor_papel: 'ESTUDANTE',
      autor_exibicao: 'Estudante (Portal)',
      status_moderacao: 'PENDENTE_MODERACAO',
      fixado: false,
      ativo: true,
      votos_positivos: 0,
      votos_negativos: 0,
      criado_em: '2026-12-02T09:00:00Z',
    },
  ];

  const mockTranspTemplates: Array<Record<string, unknown>> = [
    {
      id: 'tmpl-transp-1',
      codigo: 'FOTO_ILEGIVEL',
      titulo: 'Foto 3x4 fora do padrão ou ilegível',
      categoria_ocorrencia: 'FOTO_INVALIDA',
      corpo_template:
        'Olá, {{nome}}. Sua foto 3x4 enviada para o semestre {{semestre}} (protocolo {{protocolo}}) está desfocada. Reenvie pela aba Substituir Anexos.',
      ativo: true,
      ordem: 10,
      atualizado_em: '2026-12-01T10:00:00Z',
    },
    {
      id: 'tmpl-transp-2',
      codigo: 'APROVACAO_CARTEIRA_LIBERADA',
      titulo: 'Cadastro aprovado e carteirinha liberada',
      categoria_ocorrencia: 'APROVACAO',
      corpo_template:
        'Parabéns, {{nome}}! Protocolo {{protocolo}} no semestre {{semestre}} ({{rota}}) aprovado. Baixe sua carteirinha offline no Portal.',
      ativo: true,
      ordem: 70,
      atualizado_em: '2026-12-01T10:00:00Z',
    },
  ];

  const mockTranspNotificacoesLog: Array<Record<string, unknown>> = [];

  const mockCalendarioAgenda: Array<Record<string, unknown>> = options.calendarioAgenda
    ? options.calendarioAgenda.map((e) => ({ ...e }))
    : [];
  const mockFormacaoParticipacoes: Array<Record<string, any>> = [];
  const mockFormacaoCertificados: Map<string, Record<string, any>> = new Map();

  const mockTranspLgpdTitulares: Array<Record<string, unknown>> = [
    {
      estudante_id: 'est-aud-1',
      id_aluno: 'CM-2026-0001',
      nome_completo: 'Estudante Auditoria E2E',
      cpf_mascarado: '***.123.456-**',
      anonimizado_em: null,
      criado_em: '2026-11-20T10:00:00Z',
      total_inscricoes: 1,
      total_anexos_ativos: 1,
    },
    {
      estudante_id: 'est-lgpd-2',
      id_aluno: 'CM-2026-0099',
      nome_completo: 'Titular LGPD Revogação E2E',
      cpf_mascarado: '***.987.654-**',
      anonimizado_em: null,
      criado_em: '2026-11-21T10:00:00Z',
      total_inscricoes: 1,
      total_anexos_ativos: 1,
    },
  ];

  const mockTranspMaestroLotes: Array<Record<string, unknown>> = [];
  const mockProtocolosEntrada: Array<Record<string, any>> = [];
  const mockDiarioDedupKeys = new Set<string>();
  let nextMockTicketSeq = 100;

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

    const jsonErr = (status: number, code: string, message: string) =>
      route.fulfill({
        status,
        contentType: 'application/json; charset=utf-8',
        headers: corsHeaders,
        body: isHead ? '' : JSON.stringify({ code, message, details: null, hint: null }),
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
          factors: mfaAal === 'aal2' ? [{ id: 'totp-e2e-1', factor_type: 'totp', status: 'verified' }] : [],
          app_metadata: { role, setor_codigo: setorCodigo, cargo_setor: cargoSetor },
          user_metadata: { full_name: profileObj.full_name },
        });
      }
      return jsonOk({ ok: true });
    }

    if (pathname === '/functions/v1/atos-assinatura-verificavel') {
      if (req.method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: corsHeaders });
      }
      if (options.simularAssinaturaOffline) {
        return route.abort('failed');
      }
      const utf8 = new TextEncoder();
      const b64urlToBytes = (s: string) => {
        const b64 = s.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((s.length + 3) % 4);
        return Uint8Array.from(Buffer.from(b64, 'base64'));
      };
      const verifySig = async (jwk: JsonWebKey, docId: string, keyId: string, hash: string, tok: string) => {
        try {
          const key = await webcrypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
          const msg = utf8.encode(JSON.stringify(['OLYMPOS-ATO-V1', docId, keyId, hash]));
          return await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlToBytes(tok), msg);
        } catch {
          return false;
        }
      };

      const isGetConsulta = req.method() === 'GET';
      const body = isGetConsulta
        ? { acao: 'consultar', ...Object.fromEntries(url.searchParams.entries()) }
        : ((req.postDataJSON?.() || {}) as Record<string, any>);

      if (body.acao === 'consultar') {
        const cod = body.codigo_verificacao ? String(body.codigo_verificacao).toLowerCase() : null;
        const hash = body.pdf_sha256 ? String(body.pdf_sha256).toLowerCase() : null;
        let found = cod ? mockAtosManifestos.get(cod) : undefined;
        if (!found && hash) {
          found = Array.from(mockAtosManifestos.values()).find((m) => m.pdf_sha256 === hash);
        }
        if (!found) return route.fulfill({ status: 404, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'MANIFESTO_AUSENTE' }) });
        const ch = mockAtosChaves.get(found.key_id);
        if (!ch) return route.fulfill({ status: 409, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'MANIFESTO_INVALIDO' }) });
        const sigOk = await verifySig(ch.public_jwk, found.documento_id, found.key_id, found.pdf_sha256, found.token_ecdsa);
        if (!sigOk) return route.fulfill({ status: 409, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'ASSINATURA_DIVERGENTE' }) });
        return jsonOk({
          ok: true,
          dados: {
            codigo_verificacao: found.codigo_verificacao,
            pdf_sha256: found.pdf_sha256,
            tipo: found.tipo,
            modalidade_assinatura: 'ECDSA_P256_INSTITUCIONAL',
            assinado_em: found.assinado_em,
            assinatura_confirmada: ch.ativa === true,
            estado: ch.ativa ? 'ASSINATURA_CONFERIDA' : 'CHAVE_INATIVA',
          },
        });
      }

      if (!authenticated) return route.fulfill({ status: 401, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'AUTENTICACAO_NECESSARIA' }) });
      const isMod = role === 'MODERADOR' || setorCodigo === 'MODERADOR' || cargoSetor === 'MODERADOR';
      const isEncGab = setorCodigo === 'GABINETE' && cargoSetor === 'ENCARREGADO';
      if (mfaAal !== 'aal2') return route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'MFA_NECESSARIO' }) });
      if (!isMod && !isEncGab) return route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'SEM_PERMISSAO' }) });

      if (body.acao === 'cadastrar_chave') {
        const keyId = `50000000-0000-4000-8000-${String(mockAtosKeySeq++).padStart(12, '0')}`;
        const jwk = body.public_jwk as JsonWebKey;
        if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || 'd' in jwk) {
          return route.fulfill({ status: 422, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'CHAVE_INVALIDA' }) });
        }
        mockAtosChaves.set(keyId, {
          key_id: keyId,
          uso_escopo: String(body.uso_escopo || 'PORTARIAS_OFICIOS'),
          public_jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y },
          owner: MOCK_USER_ID,
          ativa: true,
        });
        return jsonOk({ ok: true, dados: { key_id: keyId, uso_escopo: String(body.uso_escopo), ativa: true } });
      }

      if (body.acao === 'revogar_chave') {
        const ch = mockAtosChaves.get(String(body.key_id || '').toLowerCase());
        if (!ch) return route.fulfill({ status: 404, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'CHAVE_AUSENTE' }) });
        if (!ch.ativa) return route.fulfill({ status: 409, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'CONFLITO' }) });
        ch.ativa = false;
        return jsonOk({ ok: true, dados: { key_id: ch.key_id, uso_escopo: ch.uso_escopo, ativa: false } });
      }

      if (body.acao === 'registrar') {
        const docId = String(body.documento_id || '');
        const keyId = String(body.key_id || '').toLowerCase();
        const hash = String(body.pdf_sha256 || '').toLowerCase();
        const tok = String(body.token_ecdsa || '');
        const ch = mockAtosChaves.get(keyId);
        if (!ch || !ch.ativa) return route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'SEM_PERMISSAO' }) });
        const doc = (options.acervoDocumentos || MOCK_OFICIOS).find((d: any) => String(d.id) === docId) as any;
        const tipoDoc = String(doc?.tipo || 'OFICIO').toUpperCase();
        if (tipoDoc === 'OFICIO' && options.simularSemPermissaoOficioEmitir) {
          return route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'SEM_PERMISSAO' }) });
        }
        if (tipoDoc === 'PORTARIA' && options.simularSemPermissaoPortariaEmitir) {
          return route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'SEM_PERMISSAO' }) });
        }
        const sigOk = await verifySig(ch.public_jwk, docId, keyId, hash, tok);
        if (!sigOk) return route.fulfill({ status: 422, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'ASSINATURA_INVALIDA' }) });

        const dup = Array.from(mockAtosManifestos.values()).find((m) => m.pdf_sha256 === hash);
        if (dup) {
          if (dup.documento_id === docId && dup.key_id === keyId) {
            return jsonOk({ ok: true, dados: { codigo_verificacao: dup.codigo_verificacao, pdf_sha256: dup.pdf_sha256, assinado_em: dup.assinado_em } });
          }
          return route.fulfill({ status: 409, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'CONFLITO' }) });
        }
        const codigo = `60000000-0000-4000-8000-${String(mockAtosCodSeq++).padStart(12, '0')}`;
        const assinadoEm = new Date().toISOString();
        mockAtosManifestos.set(codigo, {
          codigo_verificacao: codigo,
          documento_id: docId,
          tipo: tipoDoc,
          key_id: keyId,
          pdf_sha256: hash,
          token_ecdsa: tok,
          modalidade_assinatura: 'ECDSA_P256_INSTITUCIONAL',
          assinado_em: assinadoEm,
        });
        return jsonOk({ ok: true, dados: { codigo_verificacao: codigo, pdf_sha256: hash, assinado_em: assinadoEm } });
      }

      return route.fulfill({ status: 422, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: false, code: 'MODALIDADE_NAO_HABILITADA' }) });
    }

    if (pathname === '/functions/v1/transporte-roteirizacao' && req.method() === 'POST') {
      if (options.transporteSomenteLeitura) {
        return jsonErr(403, 'FORBIDDEN_RBAC', 'Permissão transporte.operar necessária.');
      }
      if (options.simularRateLimitRoteirizacao) {
        return jsonErr(429, 'RATE_LIMIT', 'Aguarde 8 s antes de repetir.');
      }
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const rotaId = String(body.rota_id || '');
      const turno = String(body.turno || 'MATUTINO');
      const iniId = String(body.inicio_parada_id || '');
      const fimId = String(body.fim_parada_id || '');
      const eleg = mockTranspParadas
        .filter((p) => p.rota_id === rotaId && p.ativa !== false)
        .filter((p) => {
          const ts = Array.isArray(p.turnos) ? p.turnos : [];
          return ts.length === 0 || ts.includes(turno);
        })
        .sort((a, b) => Number(a.ordem_rota) - Number(b.ordem_rota) || String(a.id).localeCompare(String(b.id)));
      if (eleg.length < 2 || eleg.length > 30) {
        return jsonErr(422, 'QUANTIDADE_PARADAS_INVALIDA', 'Escolha uma rota e um turno com 2 a 30 paradas ativas.');
      }
      const ini = eleg.find((p) => p.id === iniId);
      const fim = eleg.find((p) => p.id === fimId);
      if (!ini || !fim || ini === fim) {
        return jsonErr(422, 'EXTREMOS_INVALIDOS', 'Extremos inválidos.');
      }
      const meio = eleg.filter((p) => p !== ini && p !== fim).reverse();
      const seq = [ini, ...meio, fim];
      const paradasPrevia = seq.map((p, idx) => ({
        parada_id: String(p.id),
        nome: String(p.nome),
        latitude: Number(p.latitude),
        longitude: Number(p.longitude),
        ordem: idx + 1,
        distancia_ate_via_metros: idx === 1 ? 95 : 12,
      }));
      return jsonOk({
        ok: true,
        rota_id: rotaId,
        turno,
        modo: 'PREVIA',
        provedor: 'OSRM',
        distancia_metros: 5335,
        duracao_estimada_segundos: 720,
        paradas: paradasPrevia,
        geometria: {
          type: 'LineString',
          coordinates: seq.map((p) => [Number(p.longitude), Number(p.latitude)]),
        },
        atribuicao: {
          dados: '© OpenStreetMap contributors',
          licenca: 'https://www.openstreetmap.org/copyright',
          roteamento: 'OSRM / FOSSGIS',
          corrigir_mapa: 'https://www.openstreetmap.org/fixthemap',
        },
      });
    }

    if (pathname === '/functions/v1/transporte-publico' && req.method() === 'POST') {
      const { action } = (req.postDataJSON?.() || {}) as { action?: string };
      if (action === 'obterCatalogoRotasEMural') {
        return jsonOk({
          ok: true,
          rotas: mockTranspRotas
            .filter((rota) => rota.ativa)
            .map(({ id, codigo, nome, turnos }) => ({ id, codigo, nome, turnos })),
          paradas: [],
          avisos: [],
        });
      }
    }

    if (pathname === '/functions/v1/formacoes-certificados' && req.method() === 'POST') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '404', 'Function formacoes-certificados not found');
      }
      const body = (req.postDataJSON?.() || {}) as {
        evento_calendario_id?: string;
        certificados?: Array<{ participacao_id: string; cert_token_ecdsa: string; pdf_base64: string }>;
      };
      const evtId = String(body.evento_calendario_id || '');
      const evt = mockCalendarioAgenda.find((e) => String(e.id) === evtId);
      const lista = Array.isArray(body.certificados) ? body.certificados : [];
      if (!evt) return jsonErr(404, 'P0002', 'Evento de formação não encontrado.');
      if (lista.length === 0 || lista.length > 15) {
        return jsonErr(422, '22023', 'Envie entre 1 e 15 certificados por lote.');
      }
      const out: Array<Record<string, unknown>> = [];
      for (const c of lista) {
        const part = mockFormacaoParticipacoes.find((p) => p.id === c.participacao_id);
        if (!part || part.status_inscricao !== 'INSCRITO' || part.status_presenca !== 'PRESENTE_VALIDADO') {
          return jsonErr(422, '22023', 'Participante não elegível para emissão.');
        }
        const certId = `SMEB-FORM-${String(part.id).replace(/-/g, '')}`;
        if (mockFormacaoCertificados.has(certId)) {
          const prev = mockFormacaoCertificados.get(certId)!;
          out.push({ participacao_id: part.id, cert_id: certId, pdf_sha256: prev.pdf_sha256, emitido_em: prev.emitido_em, duplicado: true });
          continue;
        }
        const emitidoEm = new Date().toISOString();
        const rec = {
          cert_id: certId,
          participacao_id: part.id,
          cert_token_ecdsa: c.cert_token_ecdsa,
          pdf_base64: c.pdf_base64,
          pdf_sha256: `sha256-${certId.slice(-8)}`,
          evento: {
            id: evt.id,
            titulo: evt.titulo,
            data_inicio: evt.data_inicio,
            data_fim: evt.data_fim,
            carga_horaria_horas: Number(evt.carga_horaria_horas || 0),
          },
          emitido_em: emitidoEm,
        };
        mockFormacaoCertificados.set(certId, rec);
        part.cert_id = certId;
        part.emitido_em = emitidoEm;
        out.push({ participacao_id: part.id, cert_id: certId, pdf_sha256: rec.pdf_sha256, emitido_em: emitidoEm, duplicado: false });
      }
      return jsonOk({ ok: true, certificados: out });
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

    if (pathname === '/functions/v1/oraculo-busca') {
      const reqBody = (req.postDataJSON?.() || {}) as { query?: string; filtroFonte?: string | null };
      const q = String(reqBody.query || '').toLowerCase();
      if (q.includes('xyz_sem_base') || q.includes('inexistente') || q.includes('alien')) {
        return jsonOk({
          ok: true,
          query: reqBody.query || '',
          modoBusca: 'HIBRIDO_RRF_VETORIAL',
          vereditoBase: 'BASE_INSUFICIENTE',
          limiarAplicado: 0.62,
          motivoBaseInsuficiente:
            'Não há base normativa suficiente no acervo autorizado do Olympos para responder com segurança a esta pergunta.',
          evidencias: [],
          personaRoteada: null,
          generativeMode: null,
        });
      }
      return jsonOk({
        ok: true,
        query: reqBody.query || '',
        modoBusca: 'HIBRIDO_RRF_VETORIAL',
        modelUsed: 'gemini-embedding-2-preview',
        vereditoBase: 'FUNDAMENTADA',
        limiarAplicado: 0.62,
        evidencias: [
          {
            id: 'chunk-pdde-1',
            fonte_tipo: 'RESOLUCAO_FNDE_MEC',
            fonte_id: 'RES-FNDE-15-2021',
            titulo: 'Resolução CD/FNDE nº 15/2021 — Prestação de Contas PDDE',
            documento_rotulo: 'Resolução CD/FNDE nº 15/2021',
            secao_referencia: 'Art. 12',
            data_fonte: '2021-09-16',
            url_fonte: 'https://www.gov.br/fnde/pt-br/acesso-a-informacao/legislacao/resolucoes/2021/resolucao-no-15',
            persona_tag: 'demeter',
            trecho_literal:
              'O prazo de envio da prestação de contas do PDDE pelas Unidades Executoras encerra-se até 30 de abril do exercício subsequente, mediante recibo do SiGPC.',
            chunk_texto:
              'O prazo de envio da prestação de contas do PDDE pelas Unidades Executoras encerra-se até 30 de abril do exercício subsequente, mediante recibo do SiGPC.',
            similarity: 0.89,
            fts_rank: 0.8,
          },
        ],
        personaRoteada: null,
        generativeMode: null,
      });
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
      if (action === 'transporte_drive_listar_pasta') {
        return jsonOk({
          ok: true,
          configured: true,
          folderId: 'drive-transp-root-e2e',
          folderName: 'Transporte SMEB E2E',
          folderUrl: 'https://drive.google.com/drive/folders/drive-transp-root-e2e',
          subpastasCount: 1,
        });
      }
      if (action === 'transporte_drive_ler_base64') {
        return jsonOk({
          ok: true,
          fileId: String(postData?.dados?.fileId || 'drive-file-e2e-rg-1'),
          nomeArquivo: 'rg_estudante.png',
          mimeType: 'image/png',
          tamanhoBytes: 68,
          base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        });
      }
      return jsonOk({ ok: true, status: 'online', destinatarios: 'gabinete@smeb.cearamirim.rn.gov.br' });
    }

    if (pathname === '/rest/v1/documentos_emitidos') {
      const params = url.searchParams;
      let rows = options.acervoDocumentos
        ? options.acervoDocumentos.map((d) => ({ ...d }))
        : [...MOCK_OFICIOS].map((d) => ({ ...d, orgao_emissor: 'SMEB' }));
      const tipoEq = params.get('tipo');
      if (tipoEq && tipoEq.startsWith('eq.')) {
        const alvoTipo = tipoEq.slice(3).toUpperCase();
        rows = rows.filter((r: any) => String(r.tipo || '').toUpperCase() === alvoTipo);
      }
      const setorEq = params.get('setor_codigo');
      if (setorEq && setorEq.startsWith('eq.')) {
        const alvo = setorEq.slice(3);
        rows = rows.filter((r: any) => r.setor_codigo === alvo);
      }
      const orFilter = params.get('or');
      if (orFilter) {
        const match = orFilter.match(/ilike\.\*([^*]+)\*/i);
        if (match && match[1]) {
          const term = match[1].trim().toLowerCase();
          rows = rows.filter((r: any) =>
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
    if (
      pathname === '/rest/v1/pendencias_solicitacoes' ||
      pathname === '/rest/v1/vw_pendencias_solicitacoes_ativas' ||
      pathname === '/rest/v1/pendencias_chamados'
    ) {
      const accept = String(req.headers()['accept'] || '');
      const params = url.searchParams;
      if (req.method() === 'POST') {
        const rawBody = req.postDataJSON?.() || {};
        const items = Array.isArray(rawBody) ? rawBody : [rawBody];
        const nowIso = new Date().toISOString();
        const created = items.map((item: Record<string, any>) => {
          const id = ++nextMockTicketSeq;
          const novo = {
            id,
            numero_protocolo: item.numero_protocolo || `INT-2026-${id}`,
            status: item.status || 'PENDENTE',
            prioridade: item.urgencia ? 'URGENTE' : 'NORMAL',
            categoria_operacional: item.categoria_operacional || 'GERAL',
            criado_em: nowIso,
            atualizado_em: nowIso,
            ...item,
          };
          mockPendencias.push(novo);
          return novo;
        });
        return jsonOk(accept.includes('vnd.pgrst.object+json') ? created[0] : created);
      }
      if (req.method() === 'PATCH') {
        const patchBody = (req.postDataJSON?.() || {}) as Record<string, any>;
        const nowIso = new Date().toISOString();
        const updated: Array<Record<string, any>> = [];
        const eqFilters: Array<[string, string]> = [];
        params.forEach((val, key) => {
          if (val.startsWith('eq.')) eqFilters.push([key, val.slice(3)]);
        });
        for (const row of mockPendencias) {
          const matchesAll =
            eqFilters.length === 0 ||
            eqFilters.every(([col, expected]) => String(row[col] ?? '') === expected);
          if (matchesAll) {
            Object.assign(row, patchBody, { atualizado_em: nowIso });
            updated.push(row);
          }
        }
        return jsonOk(accept.includes('vnd.pgrst.object+json') ? updated[0] ?? null : updated);
      }

      let rows = [...mockPendencias];
      const idEq = params.get('id');
      if (idEq && idEq.startsWith('eq.')) {
        const targetId = idEq.slice(3);
        rows = rows.filter((r) => String(r.id) === String(targetId));
      }
      const protoIn = params.get('protocolo_entrada_id');
      if (protoIn && protoIn.startsWith('in.(') && protoIn.endsWith(')')) {
        const allowed = new Set(
          protoIn
            .slice(4, -1)
            .split(',')
            .map((v) => v.trim().replace(/^"|"$/g, ''))
            .filter(Boolean),
        );
        rows = rows.filter((r) => r.protocolo_entrada_id && allowed.has(String(r.protocolo_entrada_id)));
      }
      return jsonOk(accept.includes('vnd.pgrst.object+json') ? rows[0] ?? null : rows);
    }
    if (pathname === '/rest/v1/oficios_protocolos_entrada') {
      return jsonOk([...mockProtocolosEntrada].reverse());
    }
    if (pathname === '/rest/v1/backup_runs') {
      return jsonOk(mockBackups);
    }
    if (pathname === '/rest/v1/inventario_itens') {
      return jsonOk(mockInvItens);
    }
    if (pathname === '/rest/v1/inventario_catalogo_lotes') {
      return jsonOk(mockInvLotes);
    }
    if (pathname === '/rest/v1/inventario_movimentacoes') {
      return jsonOk([...mockInvMovs].reverse());
    }
    if (pathname === '/rest/v1/chamados_materiais_almoxarifado') {
      if (options.simulateB4Pending) {
        return jsonErr(404, 'PGRST205', "Could not find the table 'public.chamados_materiais_almoxarifado'");
      }
      const pid = url.searchParams.get('pendencia_id');
      const rows = pid && pid.startsWith('eq.')
        ? mockChamadosMateriais.filter((m) => String(m.pendencia_id) === pid.slice(3))
        : mockChamadosMateriais;
      return jsonOk([...rows].reverse());
    }
    if (pathname === '/rest/v1/chamados_trocas_patrimoniais') {
      if (options.simulateB4Pending) {
        return jsonErr(404, 'PGRST205', "Could not find the table 'public.chamados_trocas_patrimoniais'");
      }
      const pid = url.searchParams.get('pendencia_id');
      const rows = pid && pid.startsWith('eq.')
        ? mockChamadosTrocas.filter((t) => String(t.pendencia_id) === pid.slice(3))
        : mockChamadosTrocas;
      return jsonOk([...rows].reverse());
    }
    if (pathname === '/rest/v1/rpc/rpc_chamado_reservar_ou_apontar_falta_material') {
      if (options.simulateB4Pending) {
        return jsonErr(404, '42883', 'function rpc_chamado_reservar_ou_apontar_falta_material does not exist');
      }
      const body = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = body.p_payload || {};
      const lote = mockInvLotes.find((l) => l.id === p.lote_id);
      if (!lote) return jsonErr(404, 'P0002', 'Lote não encontrado.');
      const qtd = Math.max(1, Math.floor(Number(p.quantidade || 1)));
      const obsNorm = String(p.observacao || '').trim();
      const disp = Math.max(0, Number(lote.saldo_atual_deposito || 0) - Number(lote.saldo_reservado_deposito || 0));
      const reserva = disp >= qtd;

      // Espelha a regra da migração 092: dedup ativo e promoção in-place FALTA_ESTOQUE -> RESERVADO.
      const existente = mockChamadosMateriais.find(
        (m) =>
          String(m.pendencia_id) === String(p.pendencia_id) &&
          m.lote_id === lote.id &&
          Number(m.quantidade_solicitada) === qtd &&
          String(m.observacao || '').trim() === obsNorm &&
          (m.status_material === 'FALTA_ESTOQUE' || m.status_material === 'RESERVADO'),
      );
      if (existente && (existente.status_material === 'RESERVADO' || !reserva)) {
        return jsonOk({ ...existente, duplicado: true });
      }

      if (reserva) {
        lote.saldo_reservado_deposito = Number(lote.saldo_reservado_deposito || 0) + qtd;
      }
      if (existente) {
        existente.status_material = 'RESERVADO';
        existente.quantidade_reservada = qtd;
        return jsonOk({ ...existente, duplicado: false });
      }

      const novo = {
        id: `mat-f15-${nextF15Seq++}`,
        pendencia_id: p.pendencia_id,
        lote_id: lote.id,
        codigo_lote: lote.codigo_lote,
        nome_item: lote.nome_item,
        unidade_medida: lote.unidade_medida,
        quantidade_solicitada: qtd,
        quantidade_reservada: reserva ? qtd : 0,
        quantidade_entregue: 0,
        status_material: reserva ? 'RESERVADO' : 'FALTA_ESTOQUE',
        observacao: obsNorm || null,
        solicitado_em: new Date().toISOString(),
      };
      mockChamadosMateriais.push(novo);
      return jsonOk({ ...novo, duplicado: false });
    }
    if (pathname === '/rest/v1/rpc/rpc_inventario_movimentar_consumivel') {
      const body = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = body.p_payload || {};
      const lote = mockInvLotes.find((l) => l.id === p.lote_id);
      if (!lote) return jsonErr(404, 'P0002', 'Lote não encontrado.');
      const qtd = Math.max(1, Math.floor(Number(p.quantidade || 1)));
      const tipo = String(p.tipo_movimentacao || 'SAIDA_ESCOLA').toUpperCase();
      if (tipo === 'REPOSICAO_CONSUMIVEL') {
        lote.saldo_atual_deposito = Number(lote.saldo_atual_deposito || 0) + qtd;
        lote.quantidade_entrada = Number(lote.quantidade_entrada || 0) + qtd;
      } else {
        const disp = Number(lote.saldo_atual_deposito || 0) - Number(lote.saldo_reservado_deposito || 0);
        if (disp < qtd) {
          return jsonErr(400, '22023', `Saldo insuficiente no depósito (disponível: ${disp}, solicitado: ${qtd}).`);
        }
        lote.saldo_atual_deposito = Number(lote.saldo_atual_deposito || 0) - qtd;
      }
      const remessa = `REM-2026-CON-${String(nextF15Seq++).padStart(3, '0')}`;
      return jsonOk({
        ok: true,
        remessa_codigo: remessa,
        lote_id: lote.id,
        saldo_atual_deposito: lote.saldo_atual_deposito,
        quantidade: qtd,
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_chamado_efetivar_saida_material') {
      if (options.simulateB4Pending) {
        return jsonErr(404, '42883', 'function rpc_chamado_efetivar_saida_material does not exist');
      }
      const body = (req.postDataJSON?.() || {}) as { p_registro_id?: string; p_recebido_por?: string };
      const reg = mockChamadosMateriais.find((m) => m.id === body.p_registro_id);
      if (!reg) return jsonErr(404, 'P0002', 'Registro de material não encontrado.');
      if (reg.status_material === 'SAIDA_EFETIVADA') {
        return jsonOk({ ...reg, duplicado: true });
      }
      if (reg.status_material !== 'RESERVADO') {
        return jsonErr(400, '23514', 'Apenas reservas ativas podem ter saída física efetivada.');
      }
      const lote = mockInvLotes.find((l) => l.id === reg.lote_id);
      if (lote) {
        lote.saldo_reservado_deposito = Math.max(0, Number(lote.saldo_reservado_deposito || 0) - Number(reg.quantidade_reservada || 0));
        lote.saldo_atual_deposito = Math.max(0, Number(lote.saldo_atual_deposito || 0) - Number(reg.quantidade_solicitada || 0));
      }
      const remessa = `REM-2026-F15-${String(nextF15Seq++).padStart(3, '0')}`;
      const movId = `mov-f15-${nextF15Seq}`;
      reg.status_material = 'SAIDA_EFETIVADA';
      reg.quantidade_reservada = 0;
      reg.quantidade_entregue = reg.quantidade_solicitada;
      reg.remessa_codigo = remessa;
      reg.movimentacao_id = movId;
      reg.recebido_por_nome = String(body.p_recebido_por || 'Equipe');
      reg.efetivado_em = new Date().toISOString();
      mockInvMovs.push({
        id: movId,
        remessa_codigo: remessa,
        lote_id: reg.lote_id,
        item_id: null,
        pendencia_id: reg.pendencia_id,
        tipo_movimentacao: 'SAIDA_ESCOLA',
        quantidade: reg.quantidade_solicitada,
        origem_nome: 'Depósito Central SMEB',
        destino_nome: `Chamado #${reg.pendencia_id}`,
        recebido_por_nome: reg.recebido_por_nome,
        realizado_em: reg.efetivado_em,
      });
      return jsonOk({ ...reg });
    }
    if (pathname === '/rest/v1/rpc/rpc_chamado_registrar_troca_patrimonial') {
      if (options.simulateB4Pending) {
        return jsonErr(404, '42883', 'function rpc_chamado_registrar_troca_patrimonial does not exist');
      }
      const body = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = body.p_payload || {};
      const def = mockInvItens.find((i) => i.id === p.item_defeituoso_id);
      if (!def) return jsonErr(404, 'P0002', 'Item defeituoso não encontrado.');
      const sub = p.item_substituto_id ? mockInvItens.find((i) => i.id === p.item_substituto_id) : null;
      def.status_item = 'EM_MANUTENCAO';
      if (sub) {
        sub.status_item = 'ALOCADO';
        sub.lotacao_atual_nome = def.lotacao_atual_nome || 'Unidade Escolar';
      }
      const troca = {
        id: `troca-f15-${nextF15Seq++}`,
        pendencia_id: p.pendencia_id,
        codigo_inep: p.codigo_inep || null,
        escola_id: p.escola_id || null,
        item_defeituoso_id: def.id,
        item_defeituoso_codigo: def.codigo_unico,
        item_defeituoso_nome: def.nome_detalhado,
        item_substituto_id: sub?.id || null,
        item_substituto_codigo: sub?.codigo_unico || null,
        item_substituto_nome: sub?.nome_detalhado || null,
        status_confirmacao: 'PENDENTE_CONFIRMACAO',
        motivo_troca: String(p.motivo_troca || ''),
        laudo_tecnico: null,
        criado_em: new Date().toISOString(),
      };
      mockChamadosTrocas.push(troca);
      return jsonOk(troca);
    }
    if (pathname === '/rest/v1/rpc/rpc_chamado_confirmar_desfecho_patrimonial') {
      if (options.simulateB4Pending) {
        return jsonErr(404, '42883', 'function rpc_chamado_confirmar_desfecho_patrimonial does not exist');
      }
      const podeBaixar = role === 'MODERADOR' || (setorCodigo === 'ADMINISTRATIVO' && cargoSetor === 'ENCARREGADO') || (setorCodigo === 'GABINETE' && cargoSetor === 'ENCARREGADO');
      if (!podeBaixar) {
        return jsonErr(403, '42501', 'Apenas perfis com inventario.baixar_ajustar podem confirmar baixa.');
      }
      const body = (req.postDataJSON?.() || {}) as { p_troca_id?: string; p_decisao?: string; p_laudo?: string };
      const troca = mockChamadosTrocas.find((t) => t.id === body.p_troca_id);
      if (!troca) return jsonErr(404, 'P0002', 'Troca patrimonial não encontrada.');
      const def = mockInvItens.find((i) => i.id === troca.item_defeituoso_id);
      const sub = troca.item_substituto_id ? mockInvItens.find((i) => i.id === troca.item_substituto_id) : null;
      if (body.p_decisao === 'CONFIRMAR_BAIXA') {
        troca.status_confirmacao = 'BAIXA_CONFIRMADA';
        if (def) def.status_item = 'BAIXADO';
      } else if (body.p_decisao === 'CANCELAR') {
        troca.status_confirmacao = 'CANCELADA';
        if (def) def.status_item = 'ALOCADO';
        if (sub) {
          sub.status_item = 'EM_ESTOQUE';
          sub.lotacao_atual_nome = 'Depósito Central SMEB';
        }
      } else {
        troca.status_confirmacao = 'RETORNADO_ESTOQUE';
        if (def) def.status_item = 'EM_ESTOQUE';
      }
      troca.laudo_tecnico = String(body.p_laudo || '');
      troca.confirmado_em = new Date().toISOString();
      return jsonOk({ ...troca, duplicado: false });
    }
    if (pathname === '/rest/v1/pss_editais') {
      return jsonOk(mockPssEditais);
    }
    if (pathname === '/rest/v1/transporte_semestres') {
      return jsonOk(mockTranspSemestres);
    }
    if (pathname === '/rest/v1/transporte_rotas') {
      if (req.method() === 'POST') {
        const body = (req.postDataJSON?.() || {}) as Record<string, unknown>;
        const novo = {
          id: `rota-${mockTranspRotas.length + 1}`,
          instituicao_codigo: 'SMEB_CEARA_MIRIM',
          dias_semana: [],
          instituicoes_atendidas: [],
          ...body,
        };
        mockTranspRotas.push(novo);
        return jsonOk([novo]);
      }
      return jsonOk(options.agendaSemAcessoAoTransporte ? [] : mockTranspRotas);
    }
    if (pathname === '/rest/v1/transporte_frota') {
      if (req.method() === 'POST') {
        const body = (req.postDataJSON?.() || {}) as Record<string, unknown>;
        const novo = { id: `veic-${mockTranspFrota.length + 1}`, instituicao_codigo: 'SMEB_CEARA_MIRIM', ...body };
        mockTranspFrota.push(novo);
        return jsonOk([novo]);
      }
      return jsonOk(mockTranspFrota);
    }
    if (pathname === '/rest/v1/rpc/rpc_obter_contexto_acesso_atual') {
      if (!authenticated) return jsonOk({ autenticado: false });
      const perms = options.customPermissoes
        ? options.customPermissoes
        : options.transporteSomenteLeitura
        ? ['visao_geral.ver', 'transporte.ver']
        : role === 'RH_COMISSAO'
          ? ['visao_geral.ver', 'servidores.ver', 'permutas.ver', ...(options.simularSemPermissaoOficioEmitir ? [] : ['oficios.emitir'])]
          : role === 'JURIDICO'
            ? ['visao_geral.ver', 'servidores.ver', 'permutas.ver', 'oficios.emitir']
            : setorCodigo === 'GABINETE' && cargoSetor === 'ENCARREGADO'
              ? [
                  'visao_geral.ver',
                  'servidores.ver',
                  'oficios.ver',
                  ...(options.simularSemPermissaoOficioEmitir ? [] : ['oficios.emitir']),
                  ...(options.simularSemPermissaoPortariaEmitir ? [] : ['portarias.emitir_lote']),
                  'auditoria.ver',
                ]
              : setorCodigo === 'PEDAGOGICO' && cargoSetor === 'ENCARREGADO'
                ? ['visao_geral.ver', 'servidores.ver']
                : setorCodigo === 'TRANSPORTE_ESCOLAR'
                  ? ['visao_geral.ver', 'transporte.ver', 'transporte.operar']
                  : ['visao_geral.ver', 'transporte.ver', 'transporte.operar', 'servidores.ver', 'permutas.ver', 'calendario.ver', 'oficios.ver', 'oficios.emitir', 'portarias.emitir_lote', 'certificados.ver', 'certificados.operar'];
      const pags = options.customPaginasPermitidas
        ? options.customPaginasPermitidas
        : options.transporteSomenteLeitura
        ? ['visao-geral', 'transporte', 'configuracoes', 'verificar-ato']
        : role === 'RH_COMISSAO' || role === 'JURIDICO'
          ? ['visao-geral', 'servidores', 'oficios', 'papiro-cadmo', 'configuracoes', 'verificar-ato']
          : setorCodigo === 'PEDAGOGICO' && cargoSetor === 'ENCARREGADO'
            ? ['visao-geral', 'servidores', 'configuracoes', 'verificar-ato']
            : ['visao-geral', 'oficios', 'portarias', 'certificados', 'relatorios', 'chamados', 'calendario', 'papiro-cadmo', 'servidores', 'processos-seletivos', 'mural', 'chat', 'diario-oficial', 'escolas', 'inventario', 'transporte', 'configuracoes', 'auditoria', 'verificar-ato'];
      return jsonOk({
        autenticado: true,
        ativo: true,
        setor_codigo: setorCodigo,
        setor_nome: setorCodigo,
        cargo_setor: cargoSetor,
        legacy_role: role,
        requer_mfa: role === 'MODERADOR' || role === 'ADMIN_GABINETE' || (setorCodigo === 'RECURSOS_HUMANOS' && cargoSetor === 'ENCARREGADO'),
        permissoes: perms,
        paginas_permitidas: pags,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_bi_mapa_indicadores_rede') {
      if (options.biAtrasarMapaMs) {
        await new Promise((r) => setTimeout(r, options.biAtrasarMapaMs));
      }
      if (options.biSimularErroRede) {
        return jsonErr(503, 'NETWORK', 'Serviço BI temporariamente indisponível.');
      }
      const effPerms = options.customPermissoes || (role === 'MODERADOR' ? ['relatorios.ver', 'chamados.ver', 'transporte.ver'] : []);
      if (!authenticated || !effPerms.includes('relatorios.ver')) {
        return jsonErr(403, '42501', 'Acesso insuficiente para consultar indicadores.');
      }
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const ano = Number(body.p_ano);
      const bim = Number(body.p_bimestre ?? 0);
      const polo = body.p_polo ? String(body.p_polo).toUpperCase() : null;
      const verCham = effPerms.includes('chamados.ver');
      const verRotas = effPerms.includes('transporte.ver');
      const filtradas = biEscolasBase.filter((e) => !polo || e.polo_territorial === polo);
      const escolasResp = filtradas.map((e) => {
        const series = Array.from(biSeriesMap.values())
          .filter((s) => s.ano_letivo === ano && s.bimestre === bim && s.codigo_inep === e.codigo_inep)
          .sort((a, b) => String(a.etapa_ensino).localeCompare(String(b.etapa_ensino)))
          .map(({ ano_letivo: _a, bimestre: _b, codigo_inep: _c, ...rest }) => rest);
        return {
          escola_id: e.escola_id,
          codigo_inep: e.codigo_inep,
          nome: e.nome,
          polo_territorial: e.polo_territorial,
          latitude: e.latitude,
          longitude: e.longitude,
          series,
          chamados_manutencao_abertos: verCham ? e.chamados_manutencao_abertos : null,
          rotas_ativas: verRotas ? e.rotas_ids.length : null,
          pdde: verCham ? e.pdde : null,
        };
      });
      return jsonOk({
        ano_letivo: ano,
        bimestre: bim,
        polo_territorial: polo,
        total_escolas: escolasResp.length,
        com_indicadores: escolasResp.filter((e) => e.series.length > 0).length,
        escolas: escolasResp,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_relatorio_consolidado_polo') {
      if (options.biSimularErroRede) {
        return jsonErr(503, 'NETWORK', 'Serviço BI temporariamente indisponível.');
      }
      const effPerms = options.customPermissoes || (role === 'MODERADOR' ? ['relatorios.ver', 'chamados.ver', 'transporte.ver'] : []);
      if (!authenticated || !effPerms.includes('relatorios.ver')) {
        return jsonErr(403, '42501', 'Acesso insuficiente para consultar relatórios por polo.');
      }
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const ano = Number(body.p_ano);
      const bim = Number(body.p_bimestre ?? 0);
      const polo = body.p_polo ? String(body.p_polo).toUpperCase() : null;
      const metaRaw = biMetasMap.get(`${ano}-${bim}`);
      const meta = metaRaw !== undefined ? metaRaw : null;
      const verCham = effPerms.includes('chamados.ver');
      const verRotas = effPerms.includes('transporte.ver');
      const filtradas = biEscolasBase.filter((e) => !polo || e.polo_territorial === polo);
      const byPolo = new Map<string, typeof filtradas>();
      for (const e of filtradas) {
        const arr = byPolo.get(e.polo_territorial) || [];
        arr.push(e);
        byPolo.set(e.polo_territorial, arr);
      }
      const polosResp = Array.from(byPolo.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([poloCod, escs]) => {
          let comInd = 0;
          let matrTotal = 0;
          let baseFreqTotal = 0;
          let pondTotal = 0;
          let escComFreq = 0;
          let escAbFreq = 0;
          let escComIdeb = 0;
          let escAbIdeb = 0;
          const rotasSet = new Set<string>();
          let abertos = 0;
          let resolvidos = 0;
          for (const e of escs) {
            abertos += e.chamados_manutencao_abertos;
            resolvidos += e.chamados_manutencao_resolvidos;
            for (const r of e.rotas_ids) rotasSet.add(r);
            const sList = Array.from(biSeriesMap.values()).filter(
              (s) => s.ano_letivo === ano && s.bimestre === bim && s.codigo_inep === e.codigo_inep,
            );
            if (sList.length === 0) continue;
            comInd++;
            const temGeral = sList.some((s) => s.etapa_ensino === 'REDE_GERAL');
            let eMatr = 0;
            let eBase = 0;
            let ePond = 0;
            let eTemFreq = false;
            let eTemIdeb = false;
            let eAbIdeb = false;
            for (const s of sList) {
              const ehGeral = s.etapa_ensino === 'REDE_GERAL';
              if (ehGeral === temGeral) {
                const m = Number(s.matriculas_ativas || 0);
                eMatr += m;
                if (s.taxa_frequencia_pct !== null && s.taxa_frequencia_pct !== undefined && m > 0) {
                  eBase += m;
                  ePond += m * Number(s.taxa_frequencia_pct);
                  eTemFreq = true;
                }
              }
              if (s.ideb_observado !== null && s.ideb_meta !== null) {
                eTemIdeb = true;
                if (Number(s.ideb_observado) < Number(s.ideb_meta)) eAbIdeb = true;
              }
            }
            matrTotal += eMatr;
            baseFreqTotal += eBase;
            pondTotal += ePond;
            if (eTemFreq) {
              escComFreq++;
              if (meta !== null && ePond < meta * eBase) escAbFreq++;
            }
            if (eTemIdeb) {
              escComIdeb++;
              if (eAbIdeb) escAbIdeb++;
            }
          }
          return {
            polo_territorial: poloCod,
            total_escolas: escs.length,
            com_indicadores: comInd,
            matriculas_ativas: comInd > 0 ? matrTotal : null,
            matriculas_com_frequencia: baseFreqTotal,
            frequencia_ponderada_pct: baseFreqTotal > 0 ? Math.round((pondTotal / baseFreqTotal) * 100) / 100 : null,
            escolas_com_frequencia: escComFreq,
            escolas_abaixo_meta_frequencia: meta !== null && escComFreq > 0 ? escAbFreq : null,
            escolas_com_ideb_comparavel: escComIdeb,
            escolas_abaixo_meta_ideb: escComIdeb > 0 ? escAbIdeb : null,
            chamados_manutencao_abertos: verCham ? abertos : null,
            chamados_manutencao_resolvidos: verCham ? resolvidos : null,
            rotas_ativas: verRotas ? rotasSet.size : null,
          };
        });
      return jsonOk({
        ano_letivo: ano,
        bimestre: bim,
        polo_territorial: polo,
        meta_frequencia_pct: meta,
        total_polos: polosResp.length,
        total_escolas: filtradas.length,
        polos: polosResp,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_bi_importar_lote_indicadores') {
      const effPerms = options.customPermissoes || [];
      const setorOk = setorCodigo === 'GABINETE' || (setorCodigo === 'PEDAGOGICO' && cargoSetor === 'ENCARREGADO');
      if (!authenticated || mfaAal !== 'aal2' || !setorOk || !effPerms.includes('escolas.editar') || !effPerms.includes('relatorios.ver')) {
        return jsonErr(403, '42501', 'Acesso insuficiente para importar indicadores.');
      }
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const ano = Number(body.p_ano);
      const linhas = Array.isArray(body.p_linhas) ? body.p_linhas : [];
      if (!Number.isInteger(ano) || ano < 2000 || ano > 9999 || linhas.length < 1 || linhas.length > 2000) {
        return jsonErr(400, '22023', 'Parâmetros de lote inválidos.');
      }
      const inepsUnicos = new Set(linhas.map((l: any) => String(l.codigo_inep || '')));
      for (const inep of inepsUnicos) {
        if (!biEscolasBase.some((e) => e.codigo_inep === inep)) {
          return jsonErr(400, '23503', 'INEP sem vínculo com unidade municipal ativa.');
        }
      }
      let gravadas = 0;
      for (const l of linhas) {
        const key = `${ano}::${l.codigo_inep}::${l.bimestre}::${l.etapa_ensino}`;
        const nextRec = {
          ano_letivo: ano,
          codigo_inep: String(l.codigo_inep),
          bimestre: Number(l.bimestre),
          etapa_ensino: String(l.etapa_ensino),
          matriculas_ativas: Number(l.matriculas_ativas ?? 0),
          taxa_frequencia_pct: l.taxa_frequencia_pct ?? null,
          taxa_distorcao_idade_serie_pct: l.taxa_distorcao_idade_serie_pct ?? null,
          alertas_busca_ativa_count: Number(l.alertas_busca_ativa_count ?? 0),
          ideb_observado: l.ideb_observado ?? null,
          ideb_meta: l.ideb_meta ?? null,
          saeb_lp: l.saeb_lp ?? null,
          saeb_mt: l.saeb_mt ?? null,
          fonte_dados: String(l.fonte_dados || 'CENSO_SAEB_SMEB'),
        };
        const prev = biSeriesMap.get(key);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(nextRec)) {
          biSeriesMap.set(key, nextRec);
          gravadas++;
        }
      }
      const loteId = `80000000-0000-4000-8000-${String(biLoteSeq++).padStart(12, '0')}`;
      return jsonOk({
        lote_id: loteId,
        ano_letivo: ano,
        recebidas: linhas.length,
        unidades: inepsUnicos.size,
        gravadas,
        inalteradas: linhas.length - gravadas,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_auditoria_folha_resumo_preventivo') {
      const autorOk =
        authenticated &&
        mfaAal === 'aal2' &&
        role !== 'MODERADOR' &&
        cargoSetor === 'ENCARREGADO' &&
        ['GABINETE', 'JURIDICO', 'RECURSOS_HUMANOS'].includes(setorCodigo);
      if (!autorOk) return jsonErr(403, '42501', 'Perfil ou autenticação insuficiente para auditoria de folha.');
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const comp = String(body.p_competencia || '');
      if (!/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(comp)) return jsonErr(400, '22023', 'Competência inválida.');
      const slot = mockFolhaPorComp[comp];
      if (!slot || !slot.processada) {
        return jsonOk({ competencia: comp, processada: false, total: 0, pendentes: 0, por_tipologia: {}, achados: [] });
      }
      const porTip: Record<string, number> = {};
      for (const a of slot.achados) {
        const k = String(a.tipologia || '');
        porTip[k] = (porTip[k] || 0) + 1;
      }
      return jsonOk({
        competencia: comp,
        processada: true,
        total: slot.achados.length,
        pendentes: slot.achados.filter((a) => a.status_saneamento === 'PENDENTE_VERIFICACAO').length,
        por_tipologia: porTip,
        achados: slot.achados,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_auditoria_folha_registrar_saneamento') {
      const autorOk =
        authenticated &&
        mfaAal === 'aal2' &&
        role !== 'MODERADOR' &&
        cargoSetor === 'ENCARREGADO' &&
        ['GABINETE', 'JURIDICO', 'RECURSOS_HUMANOS'].includes(setorCodigo);
      if (!autorOk) return jsonErr(403, '42501', 'Perfil ou autenticação insuficiente para auditoria de folha.');
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const achadoId = String(body.p_achado_id || '');
      const status = String(body.p_status || '');
      const parecer = String(body.p_parecer || '').trim().replace(/\s+/gu, ' ');
      if (parecer.length < 10 || parecer.length > 2000) {
        return jsonErr(400, '22023', 'Parecer deve ter entre 10 e 2000 caracteres.');
      }
      let target: Record<string, unknown> | undefined;
      for (const slot of Object.values(mockFolhaPorComp)) {
        target = slot.achados.find((a) => a.id === achadoId);
        if (target) break;
      }
      if (conflitoPt409Pendente && target) {
        conflitoPt409Pendente = false;
        target.status_saneamento = 'REGULARIDADE_COMPROVADA';
        target.atualizado_em = new Date().toISOString();
        return jsonErr(409, 'PT409', 'Este achado foi decidido em outra sessão. Recarregue o resumo.');
      }
      if (!target || !['PENDENTE_VERIFICACAO', 'NOTIFICADO_ESCLARECIMENTO'].includes(String(target.status_saneamento)) || target.status_saneamento === status) {
        return jsonErr(409, 'PT409', 'Recarregue o achado antes de prosseguir.');
      }
      target.status_saneamento = status;
      target.atualizado_em = new Date().toISOString();
      return jsonOk({ id: achadoId, status_saneamento: status, atualizado_em: target.atualizado_em });
    }

    if (pathname === '/rest/v1/transporte_roteirizacoes_historico') {
      const rotaEq = url.searchParams.get('rota_id')?.replace(/^eq\./, '');
      const turnoEq = url.searchParams.get('turno')?.replace(/^eq\./, '');
      const lista = mockTranspRotHist
        .filter((h) => (!rotaEq || h.rota_id === rotaEq) && (!turnoEq || h.turno === turnoEq))
        .sort((a, b) => String(b.aplicado_em).localeCompare(String(a.aplicado_em)));
      return jsonOk(lista);
    }

    if (pathname === '/rest/v1/rpc/rpc_transporte_aplicar_ordem_paradas_revisada') {
      if (options.transporteSomenteLeitura) {
        return jsonErr(403, '42501', 'Operador do Transporte necessário.');
      }
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const p = (body.p_payload || {}) as Record<string, any>;
      if (p.confirmado !== true) {
        return jsonErr(400, '22023', 'Confirme a decisão.');
      }
      const estadoAtual = (rId: string, t: string) =>
        mockTranspParadas
          .filter((item) => item.rota_id === rId && item.ativa !== false)
          .filter((item) => {
            const ts = Array.isArray(item.turnos) ? item.turnos : [];
            return ts.length === 0 || ts.includes(t);
          })
          .sort((a, b) => Number(a.ordem_rota) - Number(b.ordem_rota) || String(a.id).localeCompare(String(b.id)))
          .map((item) => ({
            parada_id: String(item.id),
            ordem_rota: Number(item.ordem_rota),
            atualizado_em: String(item.atualizado_em || ''),
          }));

      if (p.acao === 'REVERTER') {
        const orig = mockTranspRotHist.find((h) => h.id === p.historico_id && !h.reversao_de);
        if (!orig) return jsonErr(400, '22023', 'Aplicação indisponível para reversão.');
        const jaRevertida = mockTranspRotHist.some((h) => h.reversao_de === orig.id);
        const antes = estadoAtual(String(orig.rota_id), String(orig.turno));
        if (jaRevertida || JSON.stringify(antes) !== JSON.stringify(orig.ordem_aplicada)) {
          return jsonErr(409, 'PT409', 'Ordem já revertida ou alterada após a aplicação.');
        }
        const agoraIso = new Date().toISOString();
        for (const item of orig.ordem_anterior as Array<{ parada_id: string; ordem_rota: number }>) {
          const alvo = mockTranspParadas.find((x) => x.id === item.parada_id);
          if (alvo) {
            alvo.ordem_rota = item.ordem_rota;
            alvo.atualizado_em = agoraIso;
          }
        }
        const depois = estadoAtual(String(orig.rota_id), String(orig.turno));
        const id = `00000000-0000-4000-8000-${String(mockRotHistSeq++).padStart(12, '0')}`;
        mockTranspRotHist.push({
          id,
          rota_id: orig.rota_id,
          turno: orig.turno,
          inicio_parada_id: depois[0].parada_id,
          fim_parada_id: depois[depois.length - 1].parada_id,
          distancia_metros: null,
          duracao_estimada_segundos: null,
          ordem_anterior: antes,
          ordem_aplicada: depois,
          geometria_geojson: null,
          observacao_operacional: null,
          aplicado_por: MOCK_USER_ID,
          aplicado_em: agoraIso,
          reversao_de: orig.id,
        });
        return jsonOk({ ok: true, alterada: true, historico_id: id, rota_id: orig.rota_id, turno: orig.turno, ordem_aplicada: depois, reversao_de: orig.id });
      }

      const rotaId = String(p.rota_id || '');
      const turno = String(p.turno || '');
      const antes = estadoAtual(rotaId, turno);
      const revNorm = [...(p.ordem_anterior || [])].sort(
        (a: any, b: any) => Number(a.ordem_rota) - Number(b.ordem_rota) || String(a.parada_id).localeCompare(String(b.parada_id)),
      );
      if (JSON.stringify(revNorm) !== JSON.stringify(antes)) {
        return jsonErr(409, 'PT409', 'Cadastro alterado. Recarregue as paradas e refaça a prévia.');
      }
      const agoraIso = new Date().toISOString();
      let mudou = false;
      for (const item of p.paradas as Array<{ parada_id: string; ordem: number }>) {
        const alvo = mockTranspParadas.find((x) => x.id === item.parada_id);
        if (alvo && Number(alvo.ordem_rota) !== Number(item.ordem)) {
          alvo.ordem_rota = Number(item.ordem);
          alvo.atualizado_em = agoraIso;
          mudou = true;
        }
      }
      if (!mudou) {
        return jsonOk({ ok: true, alterada: false, ordem_aplicada: antes });
      }
      const depois = estadoAtual(rotaId, turno);
      const id = `00000000-0000-4000-8000-${String(mockRotHistSeq++).padStart(12, '0')}`;
      mockTranspRotHist.push({
        id,
        rota_id: rotaId,
        turno,
        inicio_parada_id: depois[0].parada_id,
        fim_parada_id: depois[depois.length - 1].parada_id,
        distancia_metros: p.distancia_metros,
        duracao_estimada_segundos: p.duracao_estimada_segundos,
        ordem_anterior: antes,
        ordem_aplicada: depois,
        geometria_geojson: p.geometria,
        observacao_operacional: p.observacao_operacional || null,
        aplicado_por: MOCK_USER_ID,
        aplicado_em: agoraIso,
        reversao_de: null,
      });
      return jsonOk({ ok: true, alterada: true, historico_id: id, rota_id: rotaId, turno, ordem_aplicada: depois, reversao_de: null });
    }

    if (pathname === '/rest/v1/atendimento_intencoes_catalogo') {
      if (options.simularB92NaoImplantada) {
        return jsonErr(404, 'PGRST205', 'Could not find the table public.atendimento_intencoes_catalogo');
      }
      const effPerms = options.customPermissoes || [];
      const autorizado =
        authenticated &&
        role !== 'MODERADOR' &&
        setorCodigo === 'GABINETE' &&
        cargoSetor === 'ENCARREGADO' &&
        effPerms.includes('mural.publicar') &&
        mfaAal === 'aal2';
      if (!autorizado) {
        return jsonErr(403, '42501', 'Acesso restrito ao encarregado ativo do Gabinete com AAL2.');
      }
      if (req.method() === 'GET') {
        const dados = options.atendimentoCatalogo || [
          {
            intencao: 'ESCOLAS',
            atalho: 1,
            titulo: 'Escolas e matrículas',
            orientacao: 'Consulte a unidade pelo INEP. A divulgação do calendário não garante vaga.',
            ativo: true,
          },
          {
            intencao: 'AUTENTICIDADE',
            atalho: 2,
            titulo: 'Autenticidade de ato ou certificado',
            orientacao: 'Use o código de verificação do ato ou o identificador do certificado. Não envie arquivos.',
            ativo: true,
          },
          {
            intencao: 'TRANSPORTE',
            atalho: 3,
            titulo: 'Rotas e mural do transporte',
            orientacao: 'Consulte os detalhes das rotas e os avisos no Portal do Estudante.',
            ativo: true,
          },
          {
            intencao: 'DIARIO',
            atalho: 4,
            titulo: 'Diário Oficial',
            orientacao: 'Consulte as publicações da SMEB pelo código FEMURN.',
            ativo: true,
          },
          {
            intencao: 'PROTOCOLO',
            atalho: null,
            titulo: 'Situação de protocolo',
            orientacao: 'Informe apenas o número do protocolo de pendência.',
            ativo: true,
          },
        ];
        return jsonOk(dados);
      }
      if (req.method() === 'PATCH') {
        const patchBody = (req.postDataJSON?.() || {}) as Record<string, unknown>;
        const orientacao = typeof patchBody.orientacao === 'string' ? patchBody.orientacao.trim() : '';
        if (
          !orientacao ||
          orientacao.length > 240 ||
          /[<>@\p{Cc}]|([0-9][. ()+-]*){8}|:\/\//u.test(orientacao)
        ) {
          return jsonErr(400, '23514', 'Orientação editorial fora da regra da migração 104.');
        }
        return jsonOk([patchBody]);
      }
    }

    if (pathname === '/rest/v1/atendimento_metricas_diarias') {
      if (options.simularB92NaoImplantada) {
        return jsonErr(404, 'PGRST205', 'Could not find the table public.atendimento_metricas_diarias');
      }
      const effPerms = options.customPermissoes || [];
      const autorizado =
        authenticated &&
        role !== 'MODERADOR' &&
        setorCodigo === 'GABINETE' &&
        cargoSetor === 'ENCARREGADO' &&
        effPerms.includes('mural.publicar') &&
        mfaAal === 'aal2';
      if (!autorizado) {
        return jsonErr(403, '42501', 'Acesso restrito ao encarregado ativo do Gabinete com AAL2.');
      }
      const metricas = options.atendimentoMetricas || [
        { dia: '2026-12-27', canal: 'WEB_PUBLICO', intencao: 'MENU', consultas: 12 },
        { dia: '2026-12-27', canal: 'TELEGRAM', intencao: 'DIARIO', consultas: 5 },
      ];
      return jsonOk(metricas);
    }

    if (pathname === '/functions/v1/atendimento-conversacional') {
      if (req.method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: corsHeaders });
      }
      if (req.method() !== 'POST') {
        return route.fulfill({
          status: 405,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'METODO_INVALIDO' }),
        });
      }
      if (url.search) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'CONSULTA_INVALIDA' }),
        });
      }
      if (options.atendimentoEdgeStatus === 429) {
        return route.fulfill({
          status: 429,
          contentType: 'application/json; charset=utf-8',
          headers: {
            ...corsHeaders,
            'access-control-expose-headers': 'content-range, retry-after',
            'Retry-After': String(options.atendimentoRetryAfter ?? 14),
            'Cache-Control': 'no-store',
          },
          body: JSON.stringify({ ok: false, codigo: 'LIMITE_DE_CONSULTAS' }),
        });
      }
      if (options.atendimentoEdgeStatus === 503) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'ATENDIMENTO_INDISPONIVEL' }),
        });
      }
      if (options.atendimentoEdgeStatus === 422) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'MENSAGEM_INVALIDA' }),
        });
      }
      const rawBuf = req.postDataBuffer?.() || Buffer.from('');
      if (rawBuf.byteLength > 1024) {
        return route.fulfill({
          status: 413,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'CORPO_EXCEDIDO' }),
        });
      }
      const ct = String(req.headers()['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') {
        return route.fulfill({
          status: 415,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'USE_JSON' }),
        });
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        return route.fulfill({
          status: 400,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'JSON_INVALIDO' }),
        });
      }
      const msg = typeof parsed?.mensagem === 'string' ? parsed.mensagem.trim() : '';
      if (!parsed || Object.keys(parsed).length !== 1 || !msg || msg.length > 128) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'MENSAGEM_INVALIDA' }),
        });
      }
      const low = msg.toLowerCase();
      let intencao = 'NAO_RECONHECIDA';
      let resposta =
        'Opção não reconhecida.\n1 · Escolas e matrículas\n2 · Autenticidade de ato ou certificado\n3 · Rotas e mural do transporte\n4 · Diário Oficial\n/status · Situação de protocolo\nDigite o número da opção. Não envie informações pessoais.';
      if (low === 'menu' || low === '0' || low === '/menu') {
        intencao = 'MENU';
        resposta =
          'Atendimento oficial da SMEB\n1 · Escolas e matrículas\n2 · Autenticidade de ato ou certificado\n3 · Rotas e mural do transporte\n4 · Diário Oficial\n/status · Situação de protocolo\nDigite o número da opção. Não envie informações pessoais.';
      } else if (low === '1') {
        intencao = 'ESCOLAS';
        resposta =
          'Consulte a unidade pelo INEP. A divulgação do calendário não garante vaga.\nPeríodo geral de matrículas 2027 · 05/01/2027 a 20/01/2027\nPara endereço e turnos, digite 1 seguido do INEP de oito dígitos.';
      } else if (/^1\s+01000001$/.test(low)) {
        intencao = 'ESCOLAS';
        resposta =
          'Consulte a unidade pelo INEP. A divulgação do calendário não garante vaga.\nE.M. Vitrine Gravatá\nEstrada Principal, s/n\nTurnos · Matutino, Vespertino';
      } else if (/^2\s+smeb-form-[0-9a-f]{32}$/.test(low)) {
        intencao = 'AUTENTICIDADE';
        resposta =
          'Use o código de verificação do ato ou o identificador do certificado. Não envie arquivos.\nCertificado registrado na Lira. Confira o QR para validar o documento apresentado.';
      } else if (/^2\s+[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(low)) {
        intencao = 'AUTENTICIDADE';
        resposta =
          'Use o código de verificação do ato ou o identificador do certificado. Não envie arquivos.\nAssinatura conferida para o registro. Para comparar o arquivo, valide o PDF no Hub.';
      } else if (low === '3') {
        intencao = 'TRANSPORTE';
        resposta =
          'Consulte os detalhes das rotas e os avisos no Portal do Estudante.\nRotas ativas · 2\nCódigos (até 5) · R01, R02\nAvisos oficiais vigentes · 1\nAssuntos · aviso geral';
      } else if (low === '4' || /^4\s+abcdef12$/.test(low)) {
        intencao = 'DIARIO';
        resposta = 'Consulte as publicações da SMEB pelo código FEMURN.\n27/12/2026 · FEMURN ABCDEF12';
      } else if (/^\/?status\s+pend-2026-100001-123$/.test(low)) {
        intencao = 'PROTOCOLO';
        resposta = 'Informe apenas o número do protocolo de pendência.\nSituação · Em análise';
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
        body: JSON.stringify({ ok: true, intencao, resposta }),
      });
    }

    if (pathname === '/functions/v1/rede-escolar-publica') {
      if (req.method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: corsHeaders });
      }
      if (req.method() !== 'GET') {
        return route.fulfill({
          status: 405,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, Allow: 'GET, OPTIONS', 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'METODO_INVALIDO' }),
        });
      }
      if (url.search) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'CONSULTA_SEM_PARAMETROS' }),
        });
      }
      if (options.vitrinePublicaDelayMs) {
        await new Promise((r) => setTimeout(r, options.vitrinePublicaDelayMs));
      }
      const st = options.vitrinePublicaStatus ?? 200;
      if (st === 429) {
        return route.fulfill({
          status: 429,
          contentType: 'application/json; charset=utf-8',
          headers: {
            ...corsHeaders,
            'access-control-expose-headers': 'content-range, retry-after',
            'Retry-After': String(options.vitrinePublicaRetryAfter ?? 12),
            'Cache-Control': 'no-store',
          },
          body: JSON.stringify({ ok: false, codigo: 'LIMITE_DE_CONSULTAS' }),
        });
      }
      if (st !== 200) {
        return route.fulfill({
          status: st,
          contentType: 'application/json; charset=utf-8',
          headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
          body: JSON.stringify({ ok: false, codigo: 'VITRINE_INDISPONIVEL' }),
        });
      }
      const defaultPayload = {
        ok: true,
        data_referencia: '2026-12-27',
        escolas: [
          {
            inep: '01000001',
            nome: 'E.M. Vitrine Gravatá',
            categoria: 'Escola',
            zona: 'Rural',
            bairro_distrito: 'Gravatá',
            polo_territorial: 'POLO_GRAVATA',
            endereco: 'Estrada de Gravatá, s/n',
            latitude: -5.6,
            longitude: -35.4,
            turnos: ['Matutino', 'Vespertino'],
            etapas_ofertadas: ['EDUCACAO_INFANTIL', 'ANOS_INICIAIS'],
            horario_atendimento_secretaria: 'Seg a Sex, 07h30 às 13h30',
            telefone_institucional_publico: '(84) 3274-0001',
            email_institucional_publico: 'gravata@smeb.cearamirim.rn.gov.br',
          },
          {
            inep: '01000004',
            nome: 'E.M. Vitrine Centro',
            categoria: 'Escola',
            zona: 'Urbana',
            bairro_distrito: 'Centro',
            polo_territorial: 'SEDE_URBANO',
            endereco: 'Av. Principal, 100',
            latitude: -5.63,
            longitude: -35.42,
            turnos: ['Noturno'],
            etapas_ofertadas: ['EJA'],
            horario_atendimento_secretaria: null,
            telefone_institucional_publico: null,
            email_institucional_publico: null,
          },
        ],
        calendario: [
          {
            tipo: 'MATRICULA',
            titulo: 'Período geral de matrículas 2027',
            resumo: 'Atendimento nas secretarias escolares conforme cronograma SMEB.',
            inicio: '2027-01-05',
            fim: '2027-01-20',
            polo_territorial: null,
            etapa: null,
          },
          {
            tipo: 'ANO_LETIVO',
            titulo: 'Acolhimento Infantil Gravatá',
            resumo: 'Reunião inicial da Educação Infantil no polo.',
            inicio: '2027-02-01',
            fim: '2027-02-01',
            polo_territorial: 'POLO_GRAVATA',
            etapa: 'EDUCACAO_INFANTIL',
          },
        ],
        cardapios: [
          {
            tipo: 'CARDAPIO',
            titulo: 'Cardápio semanal geral',
            resumo: 'Cardápio escolar balanceado para a semana vigente.',
            inicio: '2026-12-28',
            fim: '2027-01-01',
            polo_territorial: null,
            etapa: null,
          },
          {
            tipo: 'CARDAPIO',
            titulo: 'Cardápio EJA Sede',
            resumo: 'Lanche noturno específico da EJA no polo sede.',
            inicio: '2026-12-28',
            fim: '2027-01-01',
            polo_territorial: 'SEDE_URBANO',
            etapa: 'EJA',
          },
        ],
      };
      return jsonOk(options.vitrinePublicaPayload ?? defaultPayload, {
        'Cache-Control': 'public, max-age=300',
      });
    }

    if (pathname === '/rest/v1/escolas' && options.simularB9Ativa && !authenticated) {
      return jsonErr(401, '42501', 'Acesso anônimo bloqueado pela migração 103.');
    }

    if (
      pathname === '/rest/v1/catalogos_json' &&
      options.simularB9Ativa &&
      !authenticated &&
      (url.searchParams.get('chave') || '').includes('escolas_ceara_mirim')
    ) {
      return jsonOk([]);
    }

    if (pathname === '/rest/v1/escolas' && options.atenaEscolas) {
      return jsonOk(mockAtenaEscolas);
    }

    if (pathname === '/rest/v1/servidores' && options.atenaServidores) {
      const somenteAtivos = setorCodigo === 'PEDAGOGICO';
      const idEq = url.searchParams.get('id')?.replace(/^eq\./, '').toLowerCase();
      const nomeIlikeRaw = url.searchParams.get('nome')?.replace(/^ilike\./i, '');
      let lista = somenteAtivos ? mockAtenaServidores.filter((s) => s.status === 'ATIVO') : [...mockAtenaServidores];
      if (idEq) {
        lista = lista.filter((s) => String(s.id || '').toLowerCase() === idEq);
      }
      if (nomeIlikeRaw) {
        const needle = nomeIlikeRaw.replace(/^[*%]+|[*%]+$/g, '').toLowerCase();
        if (needle) lista = lista.filter((s) => String(s.nome || '').toLowerCase().includes(needle));
      }
      lista.sort(
        (a, b) =>
          String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR') ||
          String(a.id || '').localeCompare(String(b.id || '')),
      );
      const offsetParam = url.searchParams.get('offset');
      const limitParam = url.searchParams.get('limit');
      const rangeHeader = req.headers()['range'] || '';
      const rangeMatch = rangeHeader.match(/(\d+)-(\d+)/);
      if (rangeMatch) {
        const from = Number(rangeMatch[1]);
        const to = Number(rangeMatch[2]);
        lista = lista.slice(from, to + 1);
      } else if (offsetParam !== null || limitParam !== null) {
        const from = Number(offsetParam || 0);
        const lim = limitParam !== null ? Number(limitParam) : lista.length;
        lista = lista.slice(from, from + lim);
      }
      return jsonOk(lista);
    }

    if (pathname === '/rest/v1/lotacoes_demandas_escolares') {
      const idEq = url.searchParams.get('id')?.replace(/^eq\./, '').toLowerCase();
      const inepEq = url.searchParams.get('codigo_inep')?.replace(/^eq\./, '');
      const anoEq = url.searchParams.get('ano_letivo')?.replace(/^eq\./, '');
      const compIlikeRaw = url.searchParams.get('componente_curricular')?.replace(/^ilike\./i, '');
      let lista = [...mockAtenaDemandas];
      if (idEq) lista = lista.filter((d) => String(d.id || '').toLowerCase() === idEq);
      if (inepEq) lista = lista.filter((d) => String(d.codigo_inep || '') === inepEq);
      if (anoEq) lista = lista.filter((d) => Number(d.ano_letivo) === Number(anoEq));
      if (compIlikeRaw) {
        const needle = compIlikeRaw.replace(/^[*%]+|[*%]+$/g, '').toLowerCase();
        if (needle) lista = lista.filter((d) => String(d.componente_curricular || '').toLowerCase().includes(needle));
      }
      lista.sort(
        (a, b) =>
          String(b.criada_em || '').localeCompare(String(a.criada_em || '')) ||
          String(b.id || '').localeCompare(String(a.id || '')),
      );
      const offsetParam = url.searchParams.get('offset');
      const limitParam = url.searchParams.get('limit');
      const rangeHeader = req.headers()['range'] || '';
      const rangeMatch = rangeHeader.match(/(\d+)-(\d+)/);
      if (rangeMatch) {
        const from = Number(rangeMatch[1]);
        const to = Number(rangeMatch[2]);
        lista = lista.slice(from, to + 1);
      } else if (offsetParam !== null || limitParam !== null) {
        const from = Number(offsetParam || 0);
        const lim = limitParam !== null ? Number(limitParam) : lista.length;
        lista = lista.slice(from, from + lim);
      }
      return jsonOk(lista);
    }

    if (pathname === '/rest/v1/rpc/rpc_atena_criar_demanda') {
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const inep = String(body.p_codigo_inep || '');
      const esc = mockAtenaEscolas.find((e) => e.inep === inep && String(e.status || '').toUpperCase() === 'ATIVA');
      if (!esc) return jsonErr(400, '22023', 'Escola ativa com INEP e coordenadas válidas necessária.');
      const dem = {
        id: `10000000-0000-4000-8000-${String(mockAtenaDemSeq++).padStart(12, '0')}`,
        ano_letivo: Number(body.p_ano_letivo),
        codigo_inep: inep,
        escola_id: String(esc.id),
        componente_curricular: String(body.p_componente_curricular).trim(),
        turno: String(body.p_turno),
        carga_horaria_semanal: Number(body.p_carga_horaria_semanal),
        status_demanda: 'ABERTA',
        ultima_simulacao_id: null,
        criada_por: MOCK_USER_ID,
        criada_em: new Date().toISOString(),
      };
      mockAtenaDemandas.unshift(dem);
      return jsonOk(dem);
    }

    if (pathname === '/rest/v1/rpc/rpc_atena_simular_compatibilidade_lotacao') {
      const body = (req.postDataJSON?.() || {}) as Record<string, any>;
      const dem = mockAtenaDemandas.find((d) => d.id === body.p_demanda_id);
      if (!dem) return jsonErr(400, '22023', 'Demanda inexistente.');
      const somenteAtivos = setorCodigo === 'PEDAGOGICO';
      const cands = body.p_candidatos;
      if (cands === undefined || cands === null) {
        const lote = dem.ultima_simulacao_id;
        const vis = mockAtenaPropostas
          .filter((p) => p.demanda_id === dem.id && p.simulacao_id === lote)
          .filter((p) => {
            if (!somenteAtivos) return true;
            const s = mockAtenaServidores.find((x) => x.id === p.servidor_id);
            return s?.status === 'ATIVO';
          })
          .sort((a, b) => Number(b.score_compatibilidade) - Number(a.score_compatibilidade) || Number(a.distancia_km) - Number(b.distancia_km) || String(a.servidor_id).localeCompare(String(b.servidor_id)));
        return jsonOk({ demanda_id: dem.id, simulacao_id: lote, propostas: vis, bloqueados: null, modo: 'CONSULTA' });
      }
      const esc = mockAtenaEscolas.find((e) => e.id === dem.escola_id)!;
      const lote = `20000000-0000-4000-8000-${String(mockAtenaSimSeq++).padStart(12, '0')}`;
      const recusas: Array<{ servidor_id: string; motivos: string[] }> = [];
      const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
        const rad = (g: number) => (g * Math.PI) / 180;
        const hav = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
        return Math.round(2 * 6371.0088 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, hav)))) * 100) / 100;
      };
      const chavesValidas = new Set(['servidor_id', 'componente_curricular', 'carga_atual_smeb', 'carga_externa_declarada', 'turnos_ocupados', 'tem_janela', 'latitude_origem', 'longitude_origem']);
      for (const item of cands as Array<Record<string, any>>) {
        if (Object.keys(item).some((k) => !chavesValidas.has(k))) {
          return jsonErr(400, '22023', 'Campos estranhos no candidato.');
        }
        const srv = mockAtenaServidores.find((s) => s.id === item.servidor_id && (!somenteAtivos || s.status === 'ATIVO'));
        const motivos: string[] = [];
        if (!srv) motivos.push('VINCULO_NAO_LOCALIZADO');
        if (String(item.componente_curricular).trim().toLowerCase() !== String(dem.componente_curricular).toLowerCase()) {
          motivos.push('COMPONENTE_DIVERGENTE');
        }
        const total = Number(item.carga_atual_smeb) + Number(item.carga_externa_declarada) + Number(dem.carga_horaria_semanal);
        if (total > 60) motivos.push('CARGA_ACIMA_60H');
        const oc = (item.turnos_ocupados || []) as string[];
        const td = String(dem.turno);
        if (oc.includes(td) || (td === 'INTEGRAL' && oc.some((t) => t === 'MATUTINO' || t === 'VESPERTINO')) || ((td === 'MATUTINO' || td === 'VESPERTINO') && oc.includes('INTEGRAL'))) {
          motivos.push('CHOQUE_TURNO');
        }
        let km = 0;
        if (item.latitude_origem === null || item.longitude_origem === null) {
          motivos.push('ORIGEM_NAO_INFORMADA');
        } else {
          km = haversineKm(Number(esc.latitude), Number(esc.longitude), Number(item.latitude_origem), Number(item.longitude_origem));
        }
        if (motivos.length > 0) {
          recusas.push({ servidor_id: String(item.servidor_id), motivos });
          continue;
        }
        const prox = Math.round((50 / (1 + km / 10)) * 100) / 100;
        const hor = item.tem_janela ? 0 : 20;
        const marg = (60 - total) * 0.5;
        const alertas: string[] = [];
        if (item.tem_janela) alertas.push('JANELA_DECLARADA');
        if (total === 60) alertas.push('NO_LIMITE_60H');
        mockAtenaPropostas.push({
          id: `30000000-0000-4000-8000-${String(mockAtenaPropostas.length + 1).padStart(12, '0')}`,
          demanda_id: dem.id,
          simulacao_id: lote,
          servidor_id: String(item.servidor_id),
          nome_servidor: String(srv!.nome),
          carga_atual_smeb: Number(item.carga_atual_smeb),
          carga_externa_declarada: Number(item.carga_externa_declarada),
          carga_total: total,
          turnos_ocupados: oc,
          tem_janela: Boolean(item.tem_janela),
          distancia_km: km,
          score_compatibilidade: Math.round((prox + hor + marg) * 100) / 100,
          pontos: { proximidade: prox, horario: hor, margem: marg },
          alertas_restricao: alertas,
          status_proposta: 'RASCUNHO',
        });
      }
      dem.status_demanda = 'EM_SIMULACAO';
      dem.ultima_simulacao_id = lote;
      const vis = mockAtenaPropostas
        .filter((p) => p.demanda_id === dem.id && p.simulacao_id === lote)
        .sort((a, b) => Number(b.score_compatibilidade) - Number(a.score_compatibilidade) || Number(a.distancia_km) - Number(b.distancia_km) || String(a.servidor_id).localeCompare(String(b.servidor_id)));
      return jsonOk({ demanda_id: dem.id, simulacao_id: lote, propostas: vis, bloqueados: recusas, modo: 'SIMULACAO' });
    }

    if (pathname === '/rest/v1/transporte_paradas') {
      if (req.method() === 'POST') {
        const body = (req.postDataJSON?.() || {}) as Record<string, unknown>;
        const novo = { id: `parada-${mockTranspParadas.length + 1}`, instituicao_codigo: 'SMEB_CEARA_MIRIM', ...body };
        mockTranspParadas.push(novo);
        return jsonOk([novo]);
      }
      return jsonOk(mockTranspParadas);
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_dashboard_stats') {
      const atual = mockTranspSemestres.find((s) => s.status === 'ATUAL') || null;
      return jsonOk({
        ok: true,
        semestre_atual: atual,
        rotas_ativas: mockTranspRotas.filter((r) => r.ativa !== false).length,
        rotas_total: mockTranspRotas.length,
        veiculos_ativos: mockTranspFrota.filter((v) => v.status_veiculo === 'ATIVO').length,
        veiculos_total: mockTranspFrota.length,
        paradas_ativas: mockTranspParadas.filter((p) => p.ativa !== false).length,
        inscricoes_total: 0,
        inscricoes_ativas: 0,
        anexos_confirmados: 0,
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_salvar_semestre') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, unknown> };
      const p = raw.p_payload || {};
      if (p.status === 'ATUAL') {
        mockTranspSemestres.forEach((s) => {
          if (s.status === 'ATUAL') s.status = 'PASSADO';
        });
      }
      const novo = {
        id: `sem-${mockTranspSemestres.length + 1}`,
        instituicao_codigo: 'SMEB_CEARA_MIRIM',
        ...p,
      };
      mockTranspSemestres.push(novo);
      return jsonOk({ ok: true, semestre: novo });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_definir_semestre_atual') {
      const raw = (req.postDataJSON?.() || {}) as { p_semestre_id?: string };
      mockTranspSemestres.forEach((s) => {
        s.status = s.id === raw.p_semestre_id ? 'ATUAL' : s.status === 'ATUAL' ? 'PASSADO' : s.status;
      });
      return jsonOk({ ok: true });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_alterar_status_semestre') {
      const raw = (req.postDataJSON?.() || {}) as { p_semestre_id?: string; p_status?: string };
      const target = mockTranspSemestres.find((s) => s.id === raw.p_semestre_id);
      if (target && raw.p_status) target.status = raw.p_status;
      return jsonOk({ ok: true });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_listar_fila_auditoria') {
      return jsonOk({
        ok: true,
        contadores: {
          pendentes: mockTranspAuditoria.filter((i) => i.status_validacao === 'PENDENTE').length,
          em_analise: mockTranspAuditoria.filter((i) => i.status_validacao === 'EM_ANALISE').length,
          aprovados: mockTranspAuditoria.filter((i) => i.status_validacao === 'APROVADO').length,
        },
        itens: mockTranspAuditoria,
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_detalhar_inscricao_auditoria' ||
        pathname === '/rest/v1/rpc/rpc_transporte_revelar_dossie') {
      const raw = (req.postDataJSON?.() || {}) as { p_inscricao_id?: string };
      const item = mockTranspAuditoria.find((i) => i.inscricao_id === raw.p_inscricao_id) || mockTranspAuditoria[0];
      return jsonOk({
        ok: true,
        inscricao: { ...item, id: item.inscricao_id },
        estudante: {
          id: item.estudante_id,
          id_aluno: item.id_aluno,
          cpf_mascarado: item.cpf_mascarado,
          nome_completo: item.nome_completo,
        },
        anexos: pathname.endsWith('_revelar_dossie')
          ? mockTranspAnexosDrive
          : mockTranspAnexosDrive.map(({ id, tipo_documento, versao, status_upload }) => ({
              id, tipo_documento, versao, status_upload,
            })),
        historico_eventos: [],
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_decidir_auditoria') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = raw.p_payload || {};
      const item = mockTranspAuditoria.find((i) => i.inscricao_id === p.inscricao_id) || mockTranspAuditoria[0];
      if (p.decisao === 'APROVAR') {
        item.status_validacao = 'APROVADO';
        item.status_atividade = 'ATIVO';
        item.status_docs = 'GERADO';
        item.hash_validacao_declaracao = 'E2EAUDIT1234567890ABCDEF12345678';
      } else if (p.decisao === 'PENDENCIA') {
        item.status_validacao = 'PENDENCIA';
        item.status_atividade = 'PENDENTE';
      } else if (p.decisao === 'REJEITAR') {
        item.status_validacao = 'REJEITADO';
        item.status_atividade = 'INATIVO';
      } else if (p.decisao === 'SUSPENDER') {
        item.status_atividade = 'SUSPENSO';
      }
      if (p.parecer_estudante) item.parecer_estudante = p.parecer_estudante;
      return jsonOk({
        ok: true,
        inscricao_id: item.inscricao_id,
        decisao: p.decisao,
        status_atividade: item.status_atividade,
        status_validacao: item.status_validacao,
        status_docs: item.status_docs,
        carteira_variante_turno: item.carteira_variante_turno,
        carteira_valida_ate: item.carteira_valida_ate,
        hash_validacao_declaracao: item.hash_validacao_declaracao,
        carteira_versao: item.carteira_versao,
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_listar_contas_campo') {
      return jsonOk({
        ok: true,
        contas: [
          {
            id: 'conta-fiscal-mock-1',
            papel: 'FISCAL',
            estudante_id: null,
            identificador_mascarado: 'FIS***01',
            nome_exibicao: 'Fiscal E2E Base',
            email: 'fiscal@smeb.rn.gov.br',
            primeiro_acesso: false,
            ativo: true,
            id_aluno: null,
          },
        ],
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_criar_conta_fiscal') {
      const raw = (req.postDataJSON?.() || {}) as Record<string, any>;
      return jsonOk({
        ok: true,
        conta: {
          id: 'conta-fiscal-mock-novo',
          papel: 'FISCAL',
          identificador_login: String(raw.p_identificador || 'FISCAL02').toUpperCase(),
          identificador_mascarado: 'FIS***02',
          nome_exibicao: String(raw.p_nome_exibicao || 'Fiscal Novo'),
          email: raw.p_email || null,
          primeiro_acesso: true,
          ativo: true,
        },
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_listar_inspecoes_fiscais') {
      return jsonOk({
        ok: true,
        inspecoes: [
          {
            id: 'insp-mock-1',
            client_event_id: 'fisc-mock-1',
            codigo_lido: 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|1234567890ABCDEF',
            id_aluno_informado: 'CM-2026-0001',
            resultado: 'VALIDA',
            modo_leitura: 'OFFLINE_SYNC',
            inspecionado_em: '2026-12-01T10:30:00Z',
            fiscal_nome: 'Fiscal E2E Base',
            fiscal_identificador: 'FIS***01',
            estudante_protocolo: 'CM-2026-0001',
            estudante_nome: 'Estudante Auditoria E2E',
            semestre_codigo: '2026_1',
            rota_nome: 'Rota Universitária Natal',
          },
        ],
      });
    }
    if (pathname === '/rest/v1/calendario_agenda') {
      if (req.method() === 'POST' || req.method() === 'PATCH') {
        const body = (req.postDataJSON?.() || {}) as Record<string, any>;
        const idx = mockCalendarioAgenda.findIndex((e) => String(e.id) === String(body.id));
        if (idx >= 0) {
          mockCalendarioAgenda[idx] = { ...mockCalendarioAgenda[idx], ...body };
          return jsonOk([mockCalendarioAgenda[idx]]);
        }
        mockCalendarioAgenda.push(body);
        return jsonOk([body]);
      }
      let out = [...mockCalendarioAgenda];
      const anoFilter = url.searchParams.get('ano');
      if (anoFilter?.startsWith('eq.')) {
        const ano = Number(anoFilter.slice(3));
        out = out.filter((e) => Number(e.ano) === ano);
      }
      const impactFilter = url.searchParams.get('tipo_impacto_operacional');
      if (impactFilter?.startsWith('eq.')) {
        const imp = impactFilter.slice(3);
        out = out.filter((e) => String(e.tipo_impacto_operacional || 'NENHUM') === imp);
      }
      return jsonOk(out);
    }

    if (pathname === '/rest/v1/rpc/rpc_calendario_publicar_aviso_transporte_revisado') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_calendario_publicar_aviso_transporte_revisado does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = raw.p_payload || {};
      const rotasIds = Array.isArray(p.rotas_afetadas_ids) ? p.rotas_afetadas_ids.map(String) : [];
      if (rotasIds.length === 0) {
        return jsonErr(400, '22023', 'Selecione ao menos uma rota afetada.');
      }
      const existente = mockTranspMuralAvisos.find((a) => String(a.evento_calendario_id || '') === String(p.evento_calendario_id || ''));
      if (existente) {
        return jsonOk({
          ok: true,
          aviso_id: existente.id,
          status_moderacao: existente.status_moderacao,
          expira_em: existente.expira_em,
          operacao_volta_normal_em: existente.operacao_volta_normal_em,
          duplicado: true,
        });
      }
      const evt = mockCalendarioAgenda.find((e) => String(e.id) === String(p.evento_calendario_id || ''));
      const origem = evt?.tipo_impacto_operacional === 'CALENDARIO_UNIVERSITARIO'
        ? 'UNIVERSITARIO'
        : evt?.tipo_impacto_operacional === 'FERIADO_MUNICIPAL'
          ? 'FERIADO_MUNICIPAL'
          : 'OPERACIONAL_TRANSPORTE';
      const avisoId = `mural-cal-${mockTranspMuralAvisos.length + 1}`;
      const retornoIso = String(p.operacao_volta_normal_em || new Date(Date.now() + 86400000).toISOString());
      const statusModeracao = options.agendaSemAcessoAoTransporte ? 'PENDENTE_MODERACAO' : 'APROVADA';
      const rotasObjs = mockTranspRotas
        .filter((r) => rotasIds.includes(String(r.id)))
        .map((r) => ({ id: r.id, codigo: r.codigo, nome: r.nome }));
      mockTranspMuralAvisos.unshift({
        id: avisoId,
        evento_calendario_id: p.evento_calendario_id,
        origem_calendario: origem,
        rota_id: rotasIds[0] || null,
        rota_nome: rotasObjs[0]?.nome || null,
        rotas_afetadas_ids: rotasIds,
        rotas_afetadas: rotasObjs,
        semana_id: '2026-W52',
        categoria: 'CALENDARIO',
        titulo: String(p.titulo || ''),
        texto: String(p.texto || ''),
        autor_papel: 'STAFF_SMEB',
        autor_exibicao: 'Calendário SMEB',
        status_moderacao: statusModeracao,
        fixado: false,
        ativo: true,
        votos_positivos: 0,
        votos_negativos: 0,
        expira_em: retornoIso.slice(0, 10),
        operacao_volta_normal_em: retornoIso,
        criado_em: new Date().toISOString(),
      });
      return jsonOk({
        ok: true,
        aviso_id: avisoId,
        status_moderacao: statusModeracao,
        expira_em: retornoIso.slice(0, 10),
        operacao_volta_normal_em: retornoIso,
        duplicado: false,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_formacao_registrar_inscricoes_lote') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_formacao_registrar_inscricoes_lote does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_evento_id?: string; p_inscricoes?: Array<Record<string, any>> };
      const evtId = String(raw.p_evento_id || '');
      const itens = Array.isArray(raw.p_inscricoes) ? raw.p_inscricoes : [];
      for (const it of itens) {
        const idx = mockFormacaoParticipacoes.findIndex((p) => p.id === it.id);
        const rec = {
          id: String(it.id),
          evento_calendario_id: evtId,
          nome_participante: String(it.nome_participante || ''),
          email_institucional_ou_contato: it.email_institucional_ou_contato || null,
          codigo_inep_lotacao: it.codigo_inep_lotacao || null,
          status_inscricao: String(it.status_inscricao || 'INSCRITO'),
          status_presenca: 'PENDENTE_VALIDACAO',
          frequencia_percentual: null,
          identificador_hash: `HASH_${String(it.id).slice(0, 8).toUpperCase()}`,
          cert_id: null,
          emitido_em: null,
        };
        if (idx >= 0) mockFormacaoParticipacoes[idx] = { ...mockFormacaoParticipacoes[idx], ...rec };
        else mockFormacaoParticipacoes.push(rec);
      }
      return jsonOk({ ok: true, processadas: itens.length });
    }

    if (pathname === '/rest/v1/rpc/rpc_formacao_listar_participacoes') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_formacao_listar_participacoes does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_evento_id?: string };
      const evtId = String(raw.p_evento_id || '');
      return jsonOk({
        ok: true,
        participacoes: mockFormacaoParticipacoes.filter((p) => p.evento_calendario_id === evtId),
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_formacao_validar_presenca_lote') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_formacao_validar_presenca_lote does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_evento_id?: string; p_participacoes?: Array<Record<string, any>> };
      const evtId = String(raw.p_evento_id || '');
      const lista = Array.isArray(raw.p_participacoes) ? raw.p_participacoes : [];
      for (const it of lista) {
        const part = mockFormacaoParticipacoes.find((p) => p.id === it.id && p.evento_calendario_id === evtId);
        if (!part || part.status_inscricao !== 'INSCRITO') {
          return jsonErr(400, '22023', 'Não é permitido validar presença para lista de espera ou cancelados.');
        }
        if (part.cert_id) {
          return jsonErr(400, '23514', 'Presença bloqueada porque o certificado já foi emitido.');
        }
      }
      for (const it of lista) {
        const part = mockFormacaoParticipacoes.find((p) => p.id === it.id && p.evento_calendario_id === evtId);
        if (part) {
          part.status_presenca = String(it.status_presenca || 'PENDENTE_VALIDACAO');
          part.frequencia_percentual = it.frequencia_percentual ?? null;
        }
      }
      return jsonOk({ ok: true, atualizadas: lista.length });
    }

    if (pathname === '/rest/v1/rpc/rpc_formacao_preparar_emissao_certificados') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_formacao_preparar_emissao_certificados does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_evento_id?: string };
      const evtId = String(raw.p_evento_id || '');
      const evt = mockCalendarioAgenda.find((e) => String(e.id) === evtId);
      if (!evt) return jsonErr(404, 'P0002', 'Formação não encontrada.');
      const participantes = mockFormacaoParticipacoes
        .filter(
          (p) =>
            p.evento_calendario_id === evtId &&
            p.status_inscricao === 'INSCRITO' &&
            p.status_presenca === 'PRESENTE_VALIDADO' &&
            !p.cert_id,
        )
        .map((p) => ({
          participacao_id: p.id,
          cert_id: `SMEB-FORM-${String(p.id).replace(/-/g, '')}`,
          nome_participante: p.nome_participante,
          identificador_hash: p.identificador_hash,
        }));
      return jsonOk({
        ok: true,
        evento: {
          id: evt.id,
          titulo: evt.titulo,
          data_inicio: evt.data_inicio,
          data_fim: evt.data_fim,
          carga_horaria_horas: Number(evt.carga_horaria_horas || 0),
        },
        participantes,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_formacao_obter_certificado') {
      if (options.simulateB5Pending) {
        return jsonErr(404, '42883', 'function rpc_formacao_obter_certificado does not exist');
      }
      const raw = (req.postDataJSON?.() || {}) as { p_cert_id?: string };
      const rec = mockFormacaoCertificados.get(String(raw.p_cert_id || ''));
      if (!rec) return jsonErr(404, 'P0002', 'Certificado não encontrado.');
      return jsonOk({ ok: true, ...rec });
    }

    if (pathname === '/rest/v1/rpc/rpc_transporte_staff_listar_mural') {
      const raw = (req.postDataJSON?.() || {}) as { p_status?: string; p_busca?: string };
      const st = String(raw.p_status || '').trim().toUpperCase();
      const q = String(raw.p_busca || '').trim().toLowerCase();
      const avisos = mockTranspMuralAvisos.filter((a) => {
        const okStatus = !st || String(a.status_moderacao || '').toUpperCase() === st;
        const okBusca = !q || `${a.titulo} ${a.texto} ${a.rota_nome || ''}`.toLowerCase().includes(q);
        return okStatus && okBusca;
      });
      return jsonOk({ ok: true, avisos });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_staff_salvar_aviso_mural') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = raw.p_payload || {};
      if (p.id) {
        const idx = mockTranspMuralAvisos.findIndex((a) => a.id === p.id);
        if (idx >= 0) {
          mockTranspMuralAvisos[idx] = {
            ...mockTranspMuralAvisos[idx],
            ...p,
          };
          return jsonOk({ ok: true, aviso: mockTranspMuralAvisos[idx] });
        }
      }
      const rota = mockTranspRotas.find((r) => r.id === p.rota_id);
      const novo = {
        id: `mural-transp-${mockTranspMuralAvisos.length + 1}`,
        rota_id: p.rota_id || null,
        rota_nome: rota ? rota.nome : null,
        semana_id: p.semana_id || '2026-W49',
        categoria: p.categoria || 'AVISO_GERAL',
        titulo: p.titulo || 'Aviso Oficial',
        texto: p.texto || 'Texto oficial',
        autor_papel: 'STAFF_SMEB',
        autor_exibicao: 'Coordenação Transporte SMEB',
        status_moderacao: p.status_moderacao || 'APROVADA',
        fixado: Boolean(p.fixado),
        ativo: p.ativo !== false,
        votos_positivos: 0,
        votos_negativos: 0,
        criado_em: new Date().toISOString(),
      };
      mockTranspMuralAvisos.unshift(novo);
      return jsonOk({ ok: true, aviso: novo });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_listar_templates_mensagens') {
      return jsonOk({ ok: true, templates: mockTranspTemplates });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_salvar_template_mensagem') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = raw.p_payload || {};
      const novo = {
        id: p.id || `tmpl-transp-${mockTranspTemplates.length + 1}`,
        codigo: String(p.codigo || 'TEMPLATE_CUSTOM').toUpperCase(),
        titulo: p.titulo || 'Template Personalizado',
        categoria_ocorrencia: p.categoria_ocorrencia || 'GERAL',
        corpo_template: p.corpo_template || 'Mensagem padrão SMEB.',
        ativo: p.ativo !== false,
        ordem: Number(p.ordem || 100),
        atualizado_em: new Date().toISOString(),
      };
      const idx = mockTranspTemplates.findIndex((t) => t.id === novo.id || t.codigo === novo.codigo);
      if (idx >= 0) {
        mockTranspTemplates[idx] = novo;
      } else {
        mockTranspTemplates.push(novo);
      }
      return jsonOk({ ok: true, template: novo });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_registrar_notificacao_template') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const log = {
        id: `notif-log-${mockTranspNotificacoesLog.length + 1}`,
        ...(raw.p_payload || {}),
        status_entrega: 'REGISTRADO',
        criado_em: new Date().toISOString(),
      };
      mockTranspNotificacoesLog.push(log);
      return jsonOk({ ok: true, notificacao: log });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_lgpd_listar_titulares') {
      const raw = (req.postDataJSON?.() || {}) as { p_busca?: string };
      const q = String(raw.p_busca || '').trim().toLowerCase();
      const titulares = mockTranspLgpdTitulares.filter(
        (t) => !q || `${t.nome_completo} ${t.id_aluno} ${t.cpf_mascarado}`.toLowerCase().includes(q),
      );
      return jsonOk({ ok: true, titulares });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_lgpd_exportar_titular') {
      const raw = (req.postDataJSON?.() || {}) as { p_estudante_id?: string };
      const tit = mockTranspLgpdTitulares.find((t) => t.estudante_id === raw.p_estudante_id) || mockTranspLgpdTitulares[0];
      return jsonOk({
        ok: true,
        formato: 'LGPD_PORTABILIDADE_V1',
        exportado_em: new Date().toISOString(),
        titular: tit,
        inscricoes: [{ semestre_codigo: '2026_1', rota: 'Rota Natal — Campus Central', status_validacao: 'EM_ANALISE' }],
        anexos_metadados: [{ tipo_documento: 'IDENTIDADE', status_upload: 'CONFIRMADO' }],
        inspecoes_fiscais: [],
        notificacoes: mockTranspNotificacoesLog,
      });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_lgpd_anonimizar_titular') {
      const raw = (req.postDataJSON?.() || {}) as { p_estudante_id?: string };
      const tit = mockTranspLgpdTitulares.find((t) => t.estudante_id === raw.p_estudante_id);
      if (tit) {
        tit.nome_completo = 'Titular Anonimizado (LGPD)';
        tit.cpf_mascarado = '***.***.***-**';
        tit.anonimizado_em = new Date().toISOString();
      }
      return jsonOk({ ok: true, estudante_id: raw.p_estudante_id, anonimizado: true, anexos_marcados: 1 });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_importar_lote_maestro') {
      const raw = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = raw.p_payload || {};
      const registros = Array.isArray(p.registros) ? p.registros : [];
      const lote = {
        id: `lote-maestro-${mockTranspMaestroLotes.length + 1}`,
        origem: 'SYSTEM_MAESTRO_V12',
        nome_arquivo: p.nome_arquivo || 'maestro_v12.json',
        semestre_codigo: p.semestre_codigo || '2026_1',
        total_linhas: registros.length,
        importados: registros.length,
        atualizados: 0,
        ignorados: 0,
        criado_em: new Date().toISOString(),
      };
      mockTranspMaestroLotes.unshift(lote);
      return jsonOk({ ok: true, lote_id: lote.id, ...lote });
    }
    if (pathname === '/rest/v1/rpc/rpc_transporte_listar_lotes_migracao') {
      return jsonOk({ ok: true, lotes: mockTranspMaestroLotes });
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
    if (pathname === '/rest/v1/rpc/rpc_obter_ficha_escola_360') {
      const body = (req.postDataJSON?.() || {}) as { p_codigo_inep?: string | null; p_escola_id?: string | null };
      const inep = body.p_codigo_inep ? String(body.p_codigo_inep).trim() : null;
      const escolaId = body.p_escola_id ? String(body.p_escola_id).trim() : null;

      if (inep === '24999999') {
        return jsonErr(404, 'P0002', 'Escola não localizada na base oficial.');
      }

      if (!inep && escolaId === 'esc_000') {
        const matching = mockPendencias.filter((p) => String(p.escola_id || '') === 'esc_000');
        const porStatus: Record<string, number> = {};
        for (const p of matching) {
          const st = String(p.status || 'PENDENTE');
          porStatus[st] = (porStatus[st] || 0) + 1;
        }
        return jsonOk({
          cadastro: {
            id: 'esc_000',
            inep: null,
            nome: 'Secretaria Municipal de Educação Básica (SMEB - Sede)',
            categoria: 'Instituição',
            rede: 'Municipal',
            zona: 'Urbana',
            endereco: 'Rua Dr. Heráclito Vilar, Centro Administrativo',
            bairro_distrito: 'Centro',
            diretor: 'Gabinete SMEB',
            telefone: '(84) 3274-0000',
            latitude: -5.635,
            longitude: -35.425,
            segmentos: [],
          },
          manutencao: {
            por_status: porStatus,
            ultimos: matching.slice(-5).reverse(),
          },
          inventario_resumo: {
            total: 4,
            por_categoria_estado: [
              { categoria: 'INFORMATICA', estado_conservacao: 'BOM', total: 4 },
            ],
          },
          rotas_vigentes: [],
        });
      }

      const resolvedInep = inep || '24041234';
      const matching = mockPendencias.filter((p) => String(p.codigo_inep || '') === resolvedInep);
      const porStatus: Record<string, number> = {};
      for (const p of matching) {
        const st = String(p.status || 'PENDENTE');
        porStatus[st] = (porStatus[st] || 0) + 1;
      }
      return jsonOk({
        cadastro: {
          id: escolaId || `esc_e2e_${resolvedInep}`,
          inep: resolvedInep,
          nome: `Escola Municipal Base INEP ${resolvedInep}`,
          categoria: 'Escola',
          rede: 'Municipal',
          zona: 'Urbana',
          endereco: 'Rua da Educação, 100',
          bairro_distrito: 'Centro',
          diretor: 'Gestão Escolar E2E',
          telefone: '(84) 99999-0000',
          latitude: -5.634,
          longitude: -35.423,
          segmentos: ['Ensino Fundamental'],
        },
        manutencao: {
          por_status: porStatus,
          ultimos: matching.slice(-5).reverse(),
        },
        inventario_resumo: {
          total: 2,
          por_categoria_estado: [
            { categoria: 'INFORMATICA', estado_conservacao: 'BOM', total: 2 },
          ],
        },
        rotas_vigentes: [
          { id: 'rota-natal-1', codigo: 'ROT-01', nome: 'Rota Natal — Campus Central' },
        ],
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_protocolo_abrir_chamados_vinculados') {
      const reqBody = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = reqBody.p_payload || {};
      const ineps = Array.isArray(p.codigos_inep_envolvidos) ? p.codigos_inep_envolvidos.map(String) : [];
      const protoId = `proto-e2e-${mockProtocolosEntrada.length + 1}`;
      const nowIso = new Date().toISOString();
      const protoRow = {
        id: protoId,
        numero_protocolo_entrada: String(p.numero_protocolo_entrada || `PROT-E2E-${mockProtocolosEntrada.length + 1}`),
        numero_oficio_origem: String(p.numero_oficio_origem || 'Ofício E2E'),
        orgao_remetente: String(p.orgao_remetente || 'Órgão Externo'),
        data_recebimento: String(p.data_recebimento || nowIso.slice(0, 10)),
        assunto: String(p.assunto || 'Demanda escolar'),
        resumo_demanda: p.resumo_demanda || null,
        setor_destino_codigo: String(p.setor_destino_codigo || 'ENGENHARIA'),
        codigos_inep_envolvidos: ineps,
        status_protocolo: 'ABERTO',
        criado_em: nowIso,
        atualizado_em: nowIso,
      };
      mockProtocolosEntrada.push(protoRow);

      const chamados = ineps.map((codigoInep, idx) => {
        const ticketId = ++nextMockTicketSeq;
        const ticketRow = {
          id: ticketId,
          numero_protocolo: `PROT-${protoRow.numero_protocolo_entrada}-${idx + 1}`,
          status: 'RECEBIDO',
          prioridade: 'NORMAL',
          setor: protoRow.setor_destino_codigo,
          setor_codigo: protoRow.setor_destino_codigo,
          assunto_tipo: protoRow.assunto,
          justificativa: protoRow.resumo_demanda || protoRow.assunto,
          codigo_inep: codigoInep,
          escola_id: `esc_e2e_${codigoInep}`,
          categoria_operacional: String(p.categoria_operacional || 'MANUTENCAO_ESCOLAR'),
          protocolo_entrada_id: protoId,
          parecer_tecnico: null,
          criado_em: nowIso,
          atualizado_em: nowIso,
        };
        mockPendencias.push(ticketRow);
        return {
          id: ticketRow.id,
          codigo_inep: codigoInep,
          status: ticketRow.status,
        };
      });

      return jsonOk({
        protocolo_entrada_id: protoId,
        numero_protocolo_entrada: protoRow.numero_protocolo_entrada,
        chamados,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_protocolo_gerar_minuta_resposta') {
      const reqBody = (req.postDataJSON?.() || {}) as { p_protocolo_id?: string };
      const pid = String(reqBody.p_protocolo_id || '');
      const proto = mockProtocolosEntrada.find((r) => r.id === pid);
      if (!proto) {
        return jsonErr(404, 'P0002', 'Protocolo não encontrado.');
      }
      const linked = mockPendencias.filter((t) => String(t.protocolo_entrada_id || '') === pid);
      const abertasCount = linked.filter((t) => !['RESOLVIDO', 'ARQUIVADO'].includes(String(t.status || ''))).length;
      return jsonOk({
        modo: 'RASCUNHO',
        protocolo_entrada_id: pid,
        destinatario_sugerido: proto.orgao_remetente,
        assunto_sugerido: `Resposta ao ${proto.numero_oficio_origem} — ${proto.assunto}`,
        paragrafos_andamento_por_escola: linked.map((t) => ({
          chamado_id: Number(t.id),
          codigo_inep: String(t.codigo_inep || ''),
          escola: `Escola INEP ${t.codigo_inep}`,
          status: String(t.status || 'RECEBIDO'),
          parecer_tecnico: t.parecer_tecnico || null,
          atualizado_em: t.atualizado_em || proto.atualizado_em,
          texto: `Escola INEP ${t.codigo_inep}: status ${t.status}${t.parecer_tecnico ? ` — ${t.parecer_tecnico}` : ''}`,
        })),
        pendencias_abertas_count: abertasCount,
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_pendencias_painel_setorial_prazos') {
      const reqBody = (req.postDataJSON?.() || {}) as { p_setor_codigo?: string | null };
      const filtro = String(reqBody.p_setor_codigo || '').toUpperCase();
      const base = [
        {
          id: 9101,
          numero_protocolo: 'DIARIO-2026-001',
          assunto_tipo: 'Prestação de Contas PDDE Básico 2026',
          setor: 'FINANCEIRO',
          setor_codigo: 'FINANCEIRO',
          responsavel_nome: 'Coordenação Financeira E2E',
          status: 'EM_ANALISE',
          data_limite_entrega: new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10),
          fonte_oficial_tipo: 'RESOLUCAO_FNDE_MEC',
          fonte_oficial_rotulo: 'Resolução FNDE nº 15/2021',
          fonte_oficial_url: 'https://www.gov.br/fnde',
          fonte_oficial_data: '2021-09-16',
          comprovante_entrega_url: null,
          urgencia_prazo: 'VENCIDA',
        },
        {
          id: 9102,
          numero_protocolo: 'INT-2026-002',
          assunto_tipo: 'Relatório de Transporte Escolar',
          setor: 'TRANSPORTE_ESCOLAR',
          setor_codigo: 'TRANSPORTE_ESCOLAR',
          responsavel_nome: 'Equipe Transporte E2E',
          status: 'RESOLVIDO',
          data_limite_entrega: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10),
          fonte_oficial_tipo: 'PORTARIA_SMEB',
          fonte_oficial_rotulo: 'Portaria SMEB nº 045/2026',
          fonte_oficial_url: 'https://drive.google.com/file/d/mock-portaria/view',
          fonte_oficial_data: '2026-12-01',
          comprovante_entrega_url: 'https://drive.google.com/file/d/mock-comprovante/view',
          comprovante_validado_em: '2026-12-20T12:00:00Z',
          urgencia_prazo: 'CONCLUIDA',
        },
        {
          id: 9103,
          numero_protocolo: 'INT-2026-003',
          assunto_tipo: 'Comprovante pendente de validação',
          setor: 'ADMINISTRATIVO',
          setor_codigo: 'ADMINISTRATIVO',
          responsavel_nome: 'Equipe Administrativa E2E',
          status: 'EM_ANALISE',
          data_limite_entrega: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString().slice(0, 10),
          fonte_oficial_tipo: 'OFICIO_EXTERNO',
          fonte_oficial_rotulo: 'Ofício nº 012/2026',
          fonte_oficial_url: 'https://drive.google.com/file/d/mock-oficio-12/view',
          fonte_oficial_data: '2026-12-10',
          comprovante_entrega_url: 'https://drive.google.com/file/d/mock-anexo-sem-validacao/view',
          comprovante_validado_em: null,
          urgencia_prazo: 'NO_PRAZO',
        },
      ];
      const itens = filtro && filtro !== 'TODOS' ? base.filter((i) => i.setor_codigo === filtro) : base;
      return jsonOk({
        totais: {
          total: itens.length,
          vencidas: itens.filter((i) => i.urgencia_prazo === 'VENCIDA').length,
          vencendo_72h: itens.filter((i) => i.urgencia_prazo === 'VENCENDO_72H').length,
          aguardando_comprovante: itens.filter((i) => !i.comprovante_entrega_url && i.urgencia_prazo !== 'CONCLUIDA').length,
          concluidas_com_evidencia: itens.filter((i) => i.comprovante_entrega_url && i.urgencia_prazo === 'CONCLUIDA').length,
        },
        por_setor: [
          { setor: 'FINANCEIRO', total: 1, vencidas: 1, vencendo_72h: 0, aguardando_comprovante: 1, concluidas_com_evidencia: 0 },
          { setor: 'TRANSPORTE_ESCOLAR', total: 1, vencidas: 0, vencendo_72h: 0, aguardando_comprovante: 0, concluidas_com_evidencia: 1 },
          { setor: 'ADMINISTRATIVO', total: 1, vencidas: 0, vencendo_72h: 0, aguardando_comprovante: 0, concluidas_com_evidencia: 0 },
        ],
        itens,
      });
    }

    if (pathname === '/rest/v1/programas_ciclos_prazos') {
      return jsonOk([
        {
          id: 'ciclo-pdde-2026',
          programa_sigla: 'PDDE_BASICO',
          exercicio_ano: 2026,
          titulo: 'Adesão e Prestação de Contas PDDE Básico',
          setor_responsavel_codigo: 'FINANCEIRO',
          prazo_limite: '2027-04-30',
          fonte_oficial_rotulo: 'Resolução CD/FNDE nº 15/2021',
          fonte_oficial_url: 'https://www.gov.br/fnde',
          documento_comprobatorio_exigido: 'Recibo de envio no SiGPC',
          ativo: true,
        },
      ]);
    }

    if (pathname === '/rest/v1/programas_adesao_escolas') {
      return jsonOk([
        {
          id: 'pae-1',
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24052248',
          escola_id: 'esc_001',
          escola_nome: 'E.M. Adele de Oliveira',
          status_elegibilidade: 'ELEGIVEL',
          status_adesao: 'ENVIADO_COMPROVADO',
          comprovante_url: 'https://drive.google.com/file/d/mock-sigpc-1/view',
          protocolo_envio: 'SIGPC-2026-101',
          enviado_em: '2026-12-15T10:00:00Z',
        },
        {
          id: 'pae-2',
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24086029',
          escola_id: 'esc_002',
          escola_nome: 'E.M. Prof. Alberto Nicácio',
          status_elegibilidade: 'ELEGIVEL',
          status_adesao: 'PENDENTE_ACAO',
          motivo_excecao: 'Falta ata assinada da UEx',
        },
        {
          id: 'pae-3',
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24077305',
          escola_id: 'esc_040',
          escola_nome: 'E.M. Roberto de Freire Teixeira',
          status_elegibilidade: 'IMPEDIDA_UEX',
          status_adesao: 'EXCECAO_BLOQUEADA',
          motivo_excecao: 'Mandato da diretoria UEx vencido',
        },
        {
          id: 'pae-4',
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24052426',
          escola_id: 'esc_041',
          escola_nome: 'Unidade Não Elegível E2E',
          status_elegibilidade: 'INELEGIVEL',
          motivo_elegibilidade: 'Sem matrícula no Censo do exercício',
          status_adesao: 'NAO_APLICAVEL',
        },
      ]);
    }

    if (pathname === '/rest/v1/rpc/rpc_programa_resumo_excecoes') {
      // Formato real de produção da migração 088 (totais na raiz + excecoes_por_motivo).
      return jsonOk({
        ciclo_id: 'ciclo-pdde-2026',
        total_rede: 4,
        elegiveis: 2,
        inelegiveis: 1,
        impedidas_uex: 1,
        enviados_comprovados: 1,
        pendentes_acao: 1,
        excecoes_bloqueadas: 1,
        excecoes_por_motivo: [
          { status_adesao: 'PENDENTE_ACAO', motivo: 'Falta ata assinada da UEx', quantidade: 1 },
          { status_adesao: 'EXCECAO_BLOQUEADA', motivo: 'Mandato da diretoria UEx vencido', quantidade: 1 },
        ],
      });
    }

    if (pathname === '/rest/v1/rpc/rpc_diario_criar_pendencia_de_ato') {
      const reqBody = (req.postDataJSON?.() || {}) as { p_payload?: Record<string, any> };
      const p = reqBody.p_payload || {};
      const dedupKey = `${String(p.codigo_femurn || '').trim()}::${String(p.trecho_origem || '').trim().toLowerCase()}`;
      if (mockDiarioDedupKeys.has(dedupKey)) {
        return jsonErr(409, '23505', 'Já existe uma pendência ativa registrada para este ato e trecho.');
      }
      mockDiarioDedupKeys.add(dedupKey);
      const id = ++nextMockTicketSeq;
      const proto = `DO-2026-${id}`;
      mockPendencias.push({
        id,
        numero_protocolo: proto,
        status: 'RECEBIDO',
        setor: String(p.setor_responsavel || 'GABINETE'),
        setor_codigo: String(p.setor_responsavel || 'GABINETE'),
        assunto_tipo: String(p.assunto_tipo || 'Prazo do Diário Oficial'),
        justificativa: String(p.trecho_origem || ''),
        data_limite_entrega: p.data_limite_entrega || null,
        categoria_operacional: 'DIARIO_OFICIAL',
        fonte_oficial_tipo: 'DIARIO_FEMURN',
        fonte_oficial_rotulo: `FEMURN ${String(p.codigo_femurn || '')}`,
        fonte_oficial_url: p.link_ato || null,
        trecho_origem_diario: String(p.trecho_origem || ''),
        criado_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString(),
      });
      return jsonOk({
        pendencia_id: id,
        numero_protocolo: proto,
        codigo_femurn: String(p.codigo_femurn || ''),
        status: 'RECEBIDO',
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
  const tab = container.getByRole('tab', { name: label });
  await tab.waitFor({ state: 'visible', timeout: 8000 });
  await tab.click();
}
