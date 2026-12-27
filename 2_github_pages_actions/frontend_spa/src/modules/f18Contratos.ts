/**
 * Onda F18 (Ciclo 6) — Contratos puros, validações e tradutores de erro.
 * Sem dependências de DOM, Supabase ou WebCrypto runtime.
 *
 * F18.1: Auditoria Preventiva da Folha (Migração 099)
 * F18.2: Assinatura Institucional Verificável (Migração 100 + Edge `atos-assinatura-verificavel` v1)
 */

import type { ContextoAcessoAtual } from '../core/rbacEngine';

export const UUID_F18_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
export const COMPETENCIA_REGEX = /^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/;
export const DOC_ID_DECIMAL_REGEX = /^[1-9][0-9]{0,18}$/;
export const BIGINT_MAX = 9223372036854775807n;

// ============================================================================
// F18.1 — Auditoria Preventiva da Folha (Migração 099)
// ============================================================================

export type TipologiaAuditoriaFolha =
  | 'ACUMULO_ACIMA_60H'
  | 'TRIPLICE_VINCULO'
  | 'CARGO_INACUMULAVEL_CF37'
  | 'CHOQUE_TURNO_DECLARADO'
  | 'CONFLITO_LICENCA_ATIVIDADE_EXTERNA';

export type SeveridadeAuditoriaFolha = 'ALTA' | 'MEDIA' | 'OBSERVACAO';

export type StatusSaneamentoFolha =
  | 'PENDENTE_VERIFICACAO'
  | 'NOTIFICADO_ESCLARECIMENTO'
  | 'REGULARIDADE_COMPROVADA'
  | 'OPCAO_FORMALIZADA'
  | 'ARQUIVADO_JUSTIFICADO';

export type DestinoSaneamentoFolha = Exclude<StatusSaneamentoFolha, 'PENDENTE_VERIFICACAO'>;

export interface TipologiaMeta {
  codigo: TipologiaAuditoriaFolha;
  rotulo: string;
  severidade: SeveridadeAuditoriaFolha;
}

export const TIPOLOGIAS_AUDITORIA_FOLHA: readonly TipologiaMeta[] = [
  { codigo: 'ACUMULO_ACIMA_60H', rotulo: 'Carga declarada acima de 60 h', severidade: 'OBSERVACAO' },
  { codigo: 'TRIPLICE_VINCULO', rotulo: 'Três ou mais vínculos', severidade: 'ALTA' },
  { codigo: 'CARGO_INACUMULAVEL_CF37', rotulo: 'Revisar combinação de cargos', severidade: 'MEDIA' },
  { codigo: 'CHOQUE_TURNO_DECLARADO', rotulo: 'Coincidência de turnos declarados', severidade: 'MEDIA' },
  { codigo: 'CONFLITO_LICENCA_ATIVIDADE_EXTERNA', rotulo: 'Atividade externa durante licença', severidade: 'ALTA' },
] as const;

export const TIPOLOGIA_LABEL_MAP: Record<string, string> = Object.fromEntries(
  TIPOLOGIAS_AUDITORIA_FOLHA.map((t) => [t.codigo, t.rotulo]),
);

export const SEVERIDADE_LABEL_MAP: Record<SeveridadeAuditoriaFolha, string> = {
  ALTA: 'Alta',
  MEDIA: 'Média',
  OBSERVACAO: 'Observação',
};

export const STATUS_SANEAMENTO_LABELS: Record<StatusSaneamentoFolha, string> = {
  PENDENTE_VERIFICACAO: 'Pendente de verificação',
  NOTIFICADO_ESCLARECIMENTO: 'Esclarecimento solicitado',
  REGULARIDADE_COMPROVADA: 'Regularidade comprovada',
  OPCAO_FORMALIZADA: 'Opção formalizada',
  ARQUIVADO_JUSTIFICADO: 'Arquivado com justificativa',
};

export const SETORES_AUDITORIA_FOLHA = ['GABINETE', 'JURIDICO', 'RECURSOS_HUMANOS'] as const;
export const PARECER_MIN_LEN = 10;
export const PARECER_MAX_LEN = 2000;

export interface AchadoAuditoriaFolha {
  id: string;
  nome_exibicao_mascarado: string;
  tipologia: TipologiaAuditoriaFolha;
  severidade: SeveridadeAuditoriaFolha;
  soma_carga_horaria: number | null;
  entes_envolvidos: string[];
  status_saneamento: StatusSaneamentoFolha;
  atualizado_em: string;
}

export interface ResumoAuditoriaFolhaResponse {
  competencia: string;
  processada: boolean;
  total: number;
  pendentes: number;
  por_tipologia: Partial<Record<TipologiaAuditoriaFolha, number>>;
  achados: AchadoAuditoriaFolha[];
}

export interface AcessoAuditoriaFolha {
  permitido: boolean;
  requerMfaAal2: boolean;
  motivo?: string;
}

export function avaliarAcessoAuditoriaFolha(
  ctx: ContextoAcessoAtual | null | undefined,
  currentAal?: string | null,
): AcessoAuditoriaFolha {
  if (!ctx || !ctx.autenticado || ctx.ativo === false) {
    return {
      permitido: false,
      requerMfaAal2: true,
      motivo: 'Sessão institucional ativa necessária para acessar a auditoria preventiva da folha.',
    };
  }
  if (ctx.isModerador || ctx.setorCodigo === 'MODERADOR' || ctx.cargoSetor === 'MODERADOR') {
    return {
      permitido: false,
      requerMfaAal2: true,
      motivo:
        'A migração 099 restringe a revisão preventiva aos encarregados ativos de Gabinete, Jurídico e Recursos Humanos. O moderador global não possui acesso a esta fila.',
    };
  }
  const setorOk = (SETORES_AUDITORIA_FOLHA as readonly string[]).includes(String(ctx.setorCodigo || ''));
  if (!setorOk || ctx.cargoSetor !== 'ENCARREGADO') {
    return {
      permitido: false,
      requerMfaAal2: true,
      motivo: 'Acesso restrito aos encarregados ativos dos setores Gabinete, Jurídico e Recursos Humanos.',
    };
  }
  if (!Array.isArray(ctx.permissoes) || !ctx.permissoes.includes('servidores.ver')) {
    return {
      permitido: false,
      requerMfaAal2: true,
      motivo: 'Permissão servidores.ver necessária para revisar indícios preventivos da folha.',
    };
  }
  if (String(currentAal || '').trim().toLowerCase() !== 'aal2') {
    return {
      permitido: false,
      requerMfaAal2: true,
      motivo:
        'Verificação em duas etapas (MFA / AAL2) obrigatória nesta sessão para consultar e registrar decisões de auditoria da folha.',
    };
  }
  return { permitido: true, requerMfaAal2: true };
}

export function validarCompetenciaAuditoria(raw: string | null | undefined): { ok: boolean; valor: string; erro?: string } {
  const valor = String(raw ?? '').trim();
  if (!COMPETENCIA_REGEX.test(valor)) {
    return { ok: false, valor, erro: 'Informe a competência no formato AAAA-MM (ex.: 2026-12).' };
  }
  return { ok: true, valor };
}

export function normalizarParecerSaneamento(raw: string | null | undefined): string {
  return String(raw ?? '').trim().replace(/\s+/gu, ' ');
}

export function statusPermitidosParaTransicao(statusAtual: StatusSaneamentoFolha | string): DestinoSaneamentoFolha[] {
  if (statusAtual === 'PENDENTE_VERIFICACAO') {
    return [
      'NOTIFICADO_ESCLARECIMENTO',
      'REGULARIDADE_COMPROVADA',
      'OPCAO_FORMALIZADA',
      'ARQUIVADO_JUSTIFICADO',
    ];
  }
  if (statusAtual === 'NOTIFICADO_ESCLARECIMENTO') {
    return ['REGULARIDADE_COMPROVADA', 'OPCAO_FORMALIZADA', 'ARQUIVADO_JUSTIFICADO'];
  }
  return [];
}

export function validarSaneamentoFolha(params: {
  achadoId: string;
  statusAtual: StatusSaneamentoFolha | string;
  statusDestino: string;
  parecer: string;
}): { ok: boolean; parecerNormalizado: string; erro?: string } {
  const achadoId = String(params.achadoId || '').trim();
  const parecerNormalizado = normalizarParecerSaneamento(params.parecer);
  if (!UUID_F18_REGEX.test(achadoId)) {
    return { ok: false, parecerNormalizado, erro: 'Selecione um indício válido antes de registrar a decisão.' };
  }
  const permitidos = statusPermitidosParaTransicao(params.statusAtual);
  if (!permitidos.includes(params.statusDestino as DestinoSaneamentoFolha)) {
    return {
      ok: false,
      parecerNormalizado,
      erro: 'Encaminhamento inválido para o estado atual deste achado. Recarregue o resumo.',
    };
  }
  if (parecerNormalizado.length < PARECER_MIN_LEN || parecerNormalizado.length > PARECER_MAX_LEN) {
    return {
      ok: false,
      parecerNormalizado,
      erro: `O parecer deve ter entre ${PARECER_MIN_LEN} e ${PARECER_MAX_LEN} caracteres (após normalizar espaços).`,
    };
  }
  return { ok: true, parecerNormalizado };
}

export function contarEmEsclarecimento(achados: readonly AchadoAuditoriaFolha[] | null | undefined): number {
  if (!Array.isArray(achados)) return 0;
  return achados.filter((a) => a.status_saneamento === 'NOTIFICADO_ESCLARECIMENTO').length;
}

export function rotuloTipologiaFolha(codigo: string): string {
  return TIPOLOGIA_LABEL_MAP[codigo] || codigo;
}

export function rotuloStatusSaneamento(codigo: string): string {
  return STATUS_SANEAMENTO_LABELS[codigo as StatusSaneamentoFolha] || codigo;
}

export function montarRascunhoMinutaEsclarecimento(
  achado: Pick<AchadoAuditoriaFolha, 'id' | 'nome_exibicao_mascarado' | 'tipologia' | 'entes_envolvidos'>,
  competencia: string,
): { destinatario: string; assunto: string; corpo: string } {
  const rotulo = rotuloTipologiaFolha(achado.tipologia);
  const entes = Array.isArray(achado.entes_envolvidos) && achado.entes_envolvidos.length > 0
    ? achado.entes_envolvidos.join(', ')
    : '[INFORMAR ENTES ENVOLVIDOS]';
  return {
    destinatario: '[INFORMAR DESTINATÁRIO / SETOR COMPETENTE]',
    assunto: `Solicitação de esclarecimento — Triagem preventiva ${competencia} (${rotulo})`,
    corpo: [
      'Prezados(as),',
      '',
      `No âmbito da triagem preventiva da competência ${competencia} (referência interna ${achado.nome_exibicao_mascarado}, achado ${achado.id.slice(0, 8)}), solicita-se esclarecimento documental referente ao indício: ${rotulo}.`,
      '',
      `Entes indicados no lote conciliado: ${entes}.`,
      'Prazo para manifestação e juntada de comprovantes: [INFORMAR PRAZO].',
      '',
      'Observação: este documento é apenas um rascunho para revisão humana. Não inclua dados clínicos, CID ou informações pessoais desnecessárias. A emissão, numeração e envio seguem o fluxo ordinário do setor.',
      '',
      'Atenciosamente,',
      '[NOME E CARGO DO RESPONSÁVEL]',
    ].join('\n'),
  };
}

export function traduzirErroAuditoriaFolha(
  err: { code?: string; message?: string; mensagem?: string; status?: number } | null | undefined,
): string {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(err?.status ?? 0);
  const msgRaw = String(err?.mensagem || err?.message || '').trim();

  if (code === '42501' || status === 403) {
    return 'Acesso negado à auditoria da folha. Confirme se o perfil é encarregado ativo (Gabinete, Jurídico ou RH) com servidores.ver e sessão MFA (AAL2).';
  }
  if (code === 'PT409' || status === 409) {
    return 'Este achado foi atualizado ou encerrado em outra sessão. O resumo será recarregado para nova revisão.';
  }
  if (code === '22023') {
    return msgRaw || 'Confira a competência (AAAA-MM), o encaminhamento e o parecer (10 a 2.000 caracteres).';
  }
  if (code === '42883' || code === 'PGRST202') {
    return 'As funções de auditoria preventiva da folha (migração 099) não estão disponíveis neste ambiente.';
  }
  if (status === 401) {
    return 'Sessão expirada. Entre novamente e confirme o MFA (AAL2) para continuar.';
  }
  return msgRaw || 'Não foi possível concluir a consulta ou o registro de saneamento.';
}

// ============================================================================
// F18.2 — Assinatura Institucional Verificável (Migração 100 + Edge v1)
// ============================================================================

export const MODALIDADE_ASSINATURA_PILOTO = 'ECDSA_P256_INSTITUCIONAL';
export const ESCOPOS_CHAVE_ASSINATURA_ATOS = ['PORTARIAS_OFICIOS', 'ATOS_GABINETE'] as const;
export type EscopoChaveAssinaturaAtos = (typeof ESCOPOS_CHAVE_ASSINATURA_ATOS)[number];
export const MAX_BODY_BYTES_ASSINATURA = 8192;

export interface AcessoAssinaturaAtos {
  podeGerirChaves: boolean;
  podeAssinarOficio: boolean;
  podeAssinarPortaria: boolean;
  podeRevogarQualquerChave: boolean;
  requerMfaAal2: boolean;
  motivo?: string;
}

export function avaliarAcessoAssinaturaAtos(
  ctx: ContextoAcessoAtual | null | undefined,
  currentAal?: string | null,
): AcessoAssinaturaAtos {
  const negado = (motivo: string): AcessoAssinaturaAtos => ({
    podeGerirChaves: false,
    podeAssinarOficio: false,
    podeAssinarPortaria: false,
    podeRevogarQualquerChave: false,
    requerMfaAal2: true,
    motivo,
  });

  if (!ctx || !ctx.autenticado || ctx.ativo === false) {
    return negado('Autenticação institucional ativa necessária para gerenciar chaves e assinar atos.');
  }
  const isMod = Boolean(ctx.isModerador || ctx.setorCodigo === 'MODERADOR' || ctx.cargoSetor === 'MODERADOR');
  const isEncGabinete = ctx.setorCodigo === 'GABINETE' && ctx.cargoSetor === 'ENCARREGADO';
  if (!isMod && !isEncGabinete) {
    return negado('A assinatura institucional do piloto é restrita ao Moderador ou ao Encarregado ativo do Gabinete.');
  }
  if (String(currentAal || '').trim().toLowerCase() !== 'aal2') {
    return negado('Verificação em duas etapas (MFA / AAL2) obrigatória para cadastrar chaves, assinar ou revogar.');
  }
  const perms = Array.isArray(ctx.permissoes) ? ctx.permissoes : [];
  const podeAssinarOficio = isMod || perms.includes('oficios.emitir');
  const podeAssinarPortaria = isMod || perms.includes('portarias.emitir_lote');
  return {
    podeGerirChaves: true,
    podeAssinarOficio,
    podeAssinarPortaria,
    podeRevogarQualquerChave: isMod,
    requerMfaAal2: true,
  };
}

export interface DocumentoParaAssinatura {
  id: number | string | null | undefined;
  tipo: string | null | undefined;
  orgao_emissor?: string | null;
  setor_codigo?: string | null;
}

export function documentoElegivelAssinaturaPiloto(doc: DocumentoParaAssinatura): {
  elegivel: boolean;
  documentoId: string;
  motivo?: string;
} {
  const rawId = doc?.id === null || doc?.id === undefined ? '' : String(doc.id).trim();
  if (!DOC_ID_DECIMAL_REGEX.test(rawId) || BigInt(rawId) > BIGINT_MAX) {
    return { elegivel: false, documentoId: rawId, motivo: 'Identificador decimal do ato inválido ou sem precisão segura.' };
  }
  const tipo = String(doc?.tipo || '').trim().toUpperCase();
  if (tipo !== 'OFICIO' && tipo !== 'PORTARIA') {
    return { elegivel: false, documentoId: rawId, motivo: 'Somente OFICIO e PORTARIA estão habilitados neste piloto.' };
  }
  if (!doc?.orgao_emissor) {
    return {
      elegivel: false,
      documentoId: rawId,
      motivo: 'Campo orgao_emissor ausente na consulta do acervo.',
    };
  }
  if (String(doc.orgao_emissor).trim().toUpperCase() !== 'SMEB') {
    return { elegivel: false, documentoId: rawId, motivo: 'Apenas atos da SMEB são aceitos neste piloto.' };
  }
  if (!doc?.setor_codigo) {
    return {
      elegivel: false,
      documentoId: rawId,
      motivo: 'Campo setor_codigo ausente na consulta do acervo.',
    };
  }
  if (String(doc.setor_codigo).trim().toUpperCase() !== 'GABINETE') {
    return { elegivel: false, documentoId: rawId, motivo: 'Apenas atos do setor GABINETE são aceitos neste piloto.' };
  }
  return { elegivel: true, documentoId: rawId };
}

export function montarMensagemAtoV1(documentoId: string, keyId: string, pdfSha256: string): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(['OLYMPOS-ATO-V1', documentoId, keyId, pdfSha256]));
}

export function bytesParaHexMinusculo(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function bytesParaBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export interface PublicJwkP256 {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export function extrairPublicJwkPermitida(jwk: JsonWebKey): PublicJwkP256 {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') {
    throw new Error('Chave pública ECDSA P-256 inválida.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(jwk.x) || !/^[A-Za-z0-9_-]{43}$/.test(jwk.y)) {
    throw new Error('Coordenadas x/y da chave pública P-256 em formato inválido.');
  }
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

export interface RespostaConsultaManifestoPublico {
  codigo_verificacao: string;
  pdf_sha256: string;
  tipo: 'OFICIO' | 'PORTARIA' | string;
  modalidade_assinatura: string;
  assinado_em: string;
  assinatura_confirmada: boolean;
  estado: 'ASSINATURA_CONFERIDA' | 'CHAVE_INATIVA' | string;
}

export type VereditoVerificacaoAto =
  | 'conferido'
  | 'registro_valido'
  | 'divergente'
  | 'chave_inativa';

export interface AvaliacaoVerificacaoPublica {
  veredito: VereditoVerificacaoAto;
  titulo: string;
  descricao: string;
  hashCoincide: boolean | null;
}

export function avaliarVerificacaoPublicaAto(
  res: RespostaConsultaManifestoPublico,
  sha256Local?: string | null,
): AvaliacaoVerificacaoPublica {
  const hashLocal = String(sha256Local || '').trim().toLowerCase();
  const temPdfLocal = SHA256_HEX_REGEX.test(hashLocal);
  const hashRegistrado = String(res.pdf_sha256 || '').trim().toLowerCase();
  const hashCoincide = temPdfLocal ? hashLocal === hashRegistrado : null;

  if (temPdfLocal && hashLocal !== hashRegistrado) {
    return {
      veredito: 'divergente',
      titulo: 'Arquivo divergente do manifesto registrado',
      descricao:
        'O resumo SHA-256 do PDF selecionado não corresponde ao ato registrado para este código. Não utilize este arquivo como cópia autêntica.',
      hashCoincide: false,
    };
  }

  if (res.estado === 'CHAVE_INATIVA' || res.assinatura_confirmada !== true) {
    return {
      veredito: 'chave_inativa',
      titulo: 'Chave inativa — assinatura não confirmada',
      descricao:
        'O registro permanece preservado, mas a chave institucional utilizada foi revogada ou está inativa no momento.',
      hashCoincide,
    };
  }

  if (temPdfLocal && hashLocal === hashRegistrado && res.assinatura_confirmada === true && res.estado === 'ASSINATURA_CONFERIDA') {
    return {
      veredito: 'conferido',
      titulo: 'Arquivo conferido com sucesso',
      descricao:
        'O resumo SHA-256 calculado localmente no seu dispositivo coincide com o manifesto oficial e a assinatura ECDSA P-256 está ativa.',
      hashCoincide: true,
    };
  }

  return {
    veredito: 'registro_valido',
    titulo: 'Registro válido e chave ativa',
    descricao:
      'Para confirmar a integridade exata do arquivo em mãos, selecione o PDF original abaixo (a verificação acontece no seu dispositivo, sem envio do arquivo).',
    hashCoincide: null,
  };
}

export function montarUrlVerificacaoPublicaAto(baseUrl: string, codigoVerificacao: string): string {
  const cleanBase = String(baseUrl || '').split('#')[0];
  return `${cleanBase}#verificar-ato?codigo_verificacao=${encodeURIComponent(String(codigoVerificacao || '').trim())}`;
}

export function traduzirErroAssinaturaAtos(
  err: { code?: string; message?: string; mensagem?: string; status?: number } | null | undefined,
  statusHttp?: number,
): string {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(statusHttp ?? err?.status ?? 0);

  if (status === 401 || code === 'AUTENTICACAO_NECESSARIA' || code === 'SESSAO_INVALIDA') {
    return 'Sessão inválida ou expirada. Faça login novamente com MFA (AAL2).';
  }
  if (code === 'MFA_NECESSARIO') {
    return 'Verificação em duas etapas (MFA / AAL2) obrigatória para esta operação.';
  }
  if (status === 403 || code === 'SEM_PERMISSAO') {
    return 'Sem permissão para esta operação (verifique perfil, escopo da chave, titularidade e permissão do tipo de ato).';
  }
  if (status === 404 || code === 'MANIFESTO_AUSENTE') {
    return 'Nenhum manifesto encontrado para o código ou arquivo informado.';
  }
  if (status === 409 || code === 'CONFLITO') {
    return 'Conflito de registro: este resumo já está vinculado a outro ato/chave ou a chave já foi revogada.';
  }
  if (code === 'ASSINATURA_INVALIDA' || code === 'ASSINATURA_DIVERGENTE') {
    return 'Assinatura criptográfica inválida ou divergente do ato e do resumo informados.';
  }
  if (code === 'MODALIDADE_NAO_HABILITADA') {
    return 'Modalidade de assinatura não habilitada neste piloto (somente ECDSA_P256_INSTITUCIONAL).';
  }
  if (status === 413) {
    return 'Corpo da requisição excedeu o limite máximo de 8 KiB.';
  }
  if (status === 429 || code === 'LIMITE_EXCEDIDO') {
    return 'Limite temporário de consultas ou operações atingido. Aguarde antes de tentar novamente.';
  }
  if (status === 422 || code === 'DADOS_INVALIDOS' || code === 'DOCUMENTO_INVALIDO' || code === 'CHAVE_INVALIDA' || code === 'CAMPO_INVALIDO') {
    return 'Dados inválidos para a operação. Revise o identificador do ato, a chave e o formato do arquivo.';
  }
  if (status === 503 || code === 'SERVICO_INDISPONIVEL' || code === 'COTA_INDISPONIVEL' || code === 'CONFIGURACAO_AUSENTE') {
    return 'Serviço de verificação/assinatura temporariamente indisponível. Tente novamente mais tarde.';
  }
  return String(err?.mensagem || err?.message || 'Não foi possível concluir a operação de assinatura verificável.');
}
