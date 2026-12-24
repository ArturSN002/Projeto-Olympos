/**
 * Onda F14 (Ciclo 02 Frontend) — Contratos e Helpers Puros:
 * 1) Prazos e Evidências por Setor + Programas da Rede (PDDE: Elegibilidade ≠ Adesão)
 * 2) Diário Oficial ↔ Pendências (fonte primária preservada, dedup por trecho)
 * 3) Oráculo com Fontes Verificáveis (Documento + Trecho Literal + Data da Fonte + Veredito Base Insuficiente)
 *
 * Módulo puro sem dependência de DOM para garantir testabilidade unitária.
 */

export type FonteOficialTipo =
  | 'DIARIO_FEMURN'
  | 'PORTARIA_SMEB'
  | 'RESOLUCAO_FNDE_MEC'
  | 'OFICIO_EXTERNO'
  | 'NORMA_MUNICIPAL'
  | 'OUTRA';

export type UrgenciaPrazoNivel = 'VENCIDA' | 'VENCENDO_72H' | 'NO_PRAZO' | 'CONCLUIDA' | 'SEM_PRAZO';

export interface PainelSetorialPrazoItem {
  id: number | string;
  numero_protocolo?: string | null;
  assunto_tipo?: string | null;
  setor: string;
  setor_codigo?: string | null;
  responsavel_nome?: string | null;
  responsavel_id?: string | null;
  status: string;
  data_limite_entrega?: string | null;
  fonte_oficial_tipo?: FonteOficialTipo | string | null;
  fonte_oficial_rotulo?: string | null;
  fonte_oficial_url?: string | null;
  fonte_oficial_data?: string | null;
  comprovante_entrega_url?: string | null;
  comprovante_drive_file_id?: string | null;
  comprovante_validado_em?: string | null;
  codigo_inep?: string | null;
  escola_id?: string | null;
  categoria_operacional?: string | null;
  publicacao_diario_id?: string | null;
  trecho_origem_diario?: string | null;
  urgencia_prazo?: UrgenciaPrazoNivel;
}

export interface PainelSetorialResumo {
  setor: string;
  total: number;
  vencidas: number;
  vencendo_72h: number;
  aguardando_comprovante: number;
  concluidas_com_evidencia: number;
}

export interface PainelSetorialResponse {
  totais: {
    total: number;
    vencidas: number;
    vencendo_72h: number;
    aguardando_comprovante: number;
    concluidas_com_evidencia: number;
  };
  por_setor: PainelSetorialResumo[];
  itens: PainelSetorialPrazoItem[];
  origem?: 'RPC' | 'FALLBACK_LOCAL';
}

export type ProgramaElegibilidadeStatus = 'ELEGIVEL' | 'INELEGIVEL' | 'IMPEDIDA_UEX';
export type ProgramaAdesaoStatus =
  | 'NAO_APLICAVEL'
  | 'PENDENTE_ACAO'
  | 'EM_PREENCHIMENTO'
  | 'ENVIADO_COMPROVADO'
  | 'EXCECAO_BLOQUEADA';

export interface ProgramaCicloPrazo {
  id: string;
  programa_sigla: string;
  exercicio_ano: number;
  titulo: string;
  setor_responsavel_codigo?: string | null;
  prazo_limite?: string | null;
  fonte_oficial_rotulo?: string | null;
  fonte_oficial_url?: string | null;
  documento_comprobatorio_exigido?: string | null;
  ativo?: boolean;
}

export interface ProgramaAdesaoEscola {
  id?: string;
  ciclo_id: string;
  codigo_inep: string;
  escola_id?: string | null;
  escola_nome?: string | null;
  status_elegibilidade: ProgramaElegibilidadeStatus;
  motivo_elegibilidade?: string | null;
  status_adesao: ProgramaAdesaoStatus;
  motivo_excecao?: string | null;
  comprovante_url?: string | null;
  protocolo_envio?: string | null;
  enviado_em?: string | null;
}

export interface ProgramaExcecaoGrupo {
  motivo: string;
  tipo: 'PENDENTE_ACAO' | 'EXCECAO_BLOQUEADA' | 'IMPEDIDA_UEX';
  total: number;
  codigos_inep: string[];
  escolas: Array<{ codigo_inep: string; escola_id?: string | null; escola_nome?: string | null }>;
}

export interface ProgramaResumoExcecoesResponse {
  ciclo_id: string;
  contadores: {
    total_rede: number;
    elegiveis: number;
    inelegiveis: number;
    impedidas_uex: number;
    enviados_comprovados: number;
    pendentes_acao: number;
    excecoes_bloqueadas: number;
  };
  excecoes_por_motivo: ProgramaExcecaoGrupo[];
  excecoes: ProgramaAdesaoEscola[];
}

export interface DiarioCriarPendenciaPayload {
  codigo_femurn: string;
  publicacao_diario_id?: string | null;
  assunto_tipo: string;
  setor_responsavel: string;
  responsavel_id?: string | null;
  data_limite_entrega?: string | null;
  trecho_origem: string;
  link_ato?: string | null;
  documento_comprobatorio_exigido?: string | null;
  data_publicacao?: string | null;
}

export interface DiarioCriarPendenciaResponse {
  pendencia_id: number | string;
  numero_protocolo?: string | null;
  codigo_femurn: string;
  status: string;
  duplicado?: boolean;
}

export type OraculoVereditoBase = 'FUNDAMENTADA' | 'BASE_INSUFICIENTE';

export interface OraculoCitationVerificavel {
  indice: number;
  fonte_tipo?: string;
  fonte_id?: string;
  titulo?: string;
  documento_rotulo?: string | null;
  data_fonte?: string | null;
  trecho_literal?: string | null;
  secao_referencia?: string | null;
  url_fonte?: string | null;
}

export interface OraculoEvidenceVerificavel {
  id?: string;
  fonte_tipo: string;
  fonte_id: string;
  chunk_index?: number;
  titulo: string;
  documento_rotulo?: string | null;
  data_fonte?: string | null;
  secao_referencia?: string | null;
  trecho_literal?: string | null;
  url_fonte?: string | null;
  persona_tag?: string | null;
  chunk_texto: string;
  rbac_min_role?: string;
  atualizado_em?: string | null;
  similarity?: number;
  fts_rank?: number;
  rrf_score?: number;
}

export interface F14ErroTraduzido {
  code: string;
  mensagem: string;
  backendPendente?: boolean;
  duplicado?: boolean;
}

export const LIMIAR_CONFIANCA_ORACULO = 0.62;
const STATUS_CONCLUIDO = new Set(['RESOLVIDO', 'CONCLUIDO', 'CANCELADO', 'ARQUIVADO']);
const MS_72H = 72 * 60 * 60 * 1000;

export function sanitizarUrlSeguraF14(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('#')) return val;
  if (/^https?:\/\/\S+/i.test(val)) return val;
  return '';
}

export function sanitizarUrlOficialExternaF14(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^https:\/\/\S+$/i.test(val)) return val;
  return '';
}

export function extrairDataFonteValida(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const isoDate = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (isoDate) {
    const ano = Number(isoDate[1]);
    const mes = Number(isoDate[2]);
    const dia = Number(isoDate[3]);
    const dt = new Date(Date.UTC(ano, mes - 1, dia));
    if (dt.getUTCFullYear() === ano && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === dia) {
      return `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`;
    }
    return null;
  }
  const brDate = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brDate) {
    const dia = Number(brDate[1]);
    const mes = Number(brDate[2]);
    const ano = Number(brDate[3]);
    const dt = new Date(Date.UTC(ano, mes - 1, dia));
    if (dt.getUTCFullYear() === ano && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === dia) {
      return `${brDate[3]}-${brDate[2]}-${brDate[1]}`;
    }
    return null;
  }
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

export function isEvidenciaVerificavel(ev: OraculoEvidenceVerificavel | null | undefined): boolean {
  if (!ev || typeof ev !== 'object') return false;
  const rotulo = String(ev.documento_rotulo || ev.titulo || '').trim();
  const dataFonte = extrairDataFonteValida(ev.data_fonte);
  const trechoLiteral = String(ev.trecho_literal || '').trim();
  const urlOficial = sanitizarUrlOficialExternaF14(ev.url_fonte);
  return Boolean(rotulo && dataFonte && trechoLiteral && urlOficial);
}

export function filtrarEvidenciasVerificaveis(
  evidencias: OraculoEvidenceVerificavel[] | null | undefined,
): OraculoEvidenceVerificavel[] {
  if (!Array.isArray(evidencias)) return [];
  return evidencias.filter((ev) => isEvidenciaVerificavel(ev));
}

export function extrairEvidenciaVerificavelDePublicacaoDiario(
  row: Record<string, any> | null | undefined,
): OraculoEvidenceVerificavel | null {
  if (!row || typeof row !== 'object') return null;
  const conteudoNer =
    row.conteudo_ner && typeof row.conteudo_ner === 'object' ? (row.conteudo_ner as Record<string, any>) : null;
  // Usa exclusivamente o texto literal em conteudo_ner.resumo_texto (nunca resumo_ia, resumo, texto_completo ou titulo).
  const trechoRaw = typeof conteudoNer?.resumo_texto === 'string' ? conteudoNer.resumo_texto.trim() : '';
  const trechoLiteral = trechoRaw.slice(0, 900);
  const dataFonte = extrairDataFonteValida(row.data_publicacao);
  const codigoFemurn = String(row.codigo_femurn || '').trim().toUpperCase();
  const urlMateria = sanitizarUrlOficialExternaF14(conteudoNer?.url_materia);
  const urlOficial =
    urlMateria ||
    (/^[0-9A-F]{8}$/.test(codigoFemurn)
      ? `https://www.diariomunicipal.com.br/femurn/materia/${codigoFemurn}`
      : '');
  const titulo = String(row.titulo || '').trim();

  const candidato: OraculoEvidenceVerificavel = {
    id: String(row.id || codigoFemurn || ''),
    fonte_tipo: 'FEMURN',
    fonte_id: codigoFemurn || String(row.id || ''),
    titulo,
    documento_rotulo: titulo,
    data_fonte: dataFonte,
    url_fonte: urlOficial || null,
    persona_tag: 'nike',
    trecho_literal: trechoLiteral || null,
    chunk_texto: trechoLiteral,
    similarity: 0,
    fts_rank: 1,
  };

  return isEvidenciaVerificavel(candidato) ? candidato : null;
}

function parseDataLimiteUtcFim(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;
  const isoDate = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    return new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]), 23, 59, 59, 999);
  }
  const brDate = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brDate) {
    return new Date(Number(brDate[3]), Number(brDate[2]) - 1, Number(brDate[1]), 23, 59, 59, 999);
  }
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function classificarUrgenciaPrazo(
  dataLimite: string | null | undefined,
  status: string | null | undefined,
  agora: Date = new Date(),
): UrgenciaPrazoNivel {
  const st = String(status || '').toUpperCase().trim();
  if (STATUS_CONCLUIDO.has(st)) return 'CONCLUIDA';
  if (!dataLimite) return 'SEM_PRAZO';
  const limite = parseDataLimiteUtcFim(String(dataLimite));
  if (!limite) return 'SEM_PRAZO';
  const diff = limite.getTime() - agora.getTime();
  if (diff < 0) return 'VENCIDA';
  if (diff <= MS_72H) return 'VENCENDO_72H';
  return 'NO_PRAZO';
}

export function agregarPainelSetorialLocal(
  tickets: Array<Record<string, any>>,
  setorFiltro?: string | null,
  agora: Date = new Date(),
): PainelSetorialResponse {
  const filtroNorm = String(setorFiltro || '').trim().toUpperCase();
  const itens: PainelSetorialPrazoItem[] = [];
  const porSetorMap = new Map<string, PainelSetorialResumo>();

  const totais = {
    total: 0,
    vencidas: 0,
    vencendo_72h: 0,
    aguardando_comprovante: 0,
    concluidas_com_evidencia: 0,
  };

  for (const t of Array.isArray(tickets) ? tickets : []) {
    const setorNome = String(t.setor || t.setor_codigo || 'Geral').trim() || 'Geral';
    const setorCod = String(t.setor_codigo || t.setor || '').trim().toUpperCase();
    if (filtroNorm && filtroNorm !== 'TODOS' && setorCod !== filtroNorm && setorNome.toUpperCase() !== filtroNorm) {
      continue;
    }

    const status = String(t.status || 'PENDENTE').toUpperCase();
    const dataLimite = t.data_limite_entrega || t.dia_entrega || t.sla_estimado_entrega || null;
    const urgencia = classificarUrgenciaPrazo(dataLimite, status, agora);
    const comprovanteUrl = sanitizarUrlSeguraF14(t.comprovante_entrega_url || '');
    const fonteUrl = sanitizarUrlSeguraF14(t.fonte_oficial_url || '');
    const concluida = STATUS_CONCLUIDO.has(status);
    const temEvidencia = Boolean(comprovanteUrl || t.comprovante_validado_em || t.comprovante_drive_file_id);

    const item: PainelSetorialPrazoItem = {
      id: t.id,
      numero_protocolo: t.numero_protocolo || null,
      assunto_tipo: t.assunto_tipo || t.titulo || null,
      setor: setorNome,
      setor_codigo: setorCod || null,
      responsavel_nome: t.responsavel_nome || t.atendido_por || t.nome || null,
      responsavel_id: t.responsavel_id || null,
      status,
      data_limite_entrega: dataLimite ? String(dataLimite) : null,
      fonte_oficial_tipo: t.fonte_oficial_tipo || (t.publicacao_diario_id ? 'DIARIO_FEMURN' : null),
      fonte_oficial_rotulo: t.fonte_oficial_rotulo || null,
      fonte_oficial_url: fonteUrl || null,
      fonte_oficial_data: t.fonte_oficial_data || null,
      comprovante_entrega_url: comprovanteUrl || null,
      comprovante_drive_file_id: t.comprovante_drive_file_id || null,
      comprovante_validado_em: t.comprovante_validado_em || null,
      codigo_inep: t.codigo_inep || null,
      escola_id: t.escola_id || null,
      categoria_operacional: t.categoria_operacional || null,
      publicacao_diario_id: t.publicacao_diario_id || null,
      trecho_origem_diario: t.trecho_origem_diario || null,
      urgencia_prazo: urgencia,
    };
    itens.push(item);

    let bucket = porSetorMap.get(setorNome);
    if (!bucket) {
      bucket = {
        setor: setorNome,
        total: 0,
        vencidas: 0,
        vencendo_72h: 0,
        aguardando_comprovante: 0,
        concluidas_com_evidencia: 0,
      };
      porSetorMap.set(setorNome, bucket);
    }

    bucket.total += 1;
    totais.total += 1;
    if (urgencia === 'VENCIDA') {
      bucket.vencidas += 1;
      totais.vencidas += 1;
    } else if (urgencia === 'VENCENDO_72H') {
      bucket.vencendo_72h += 1;
      totais.vencendo_72h += 1;
    }
    if (!temEvidencia && !concluida) {
      bucket.aguardando_comprovante += 1;
      totais.aguardando_comprovante += 1;
    } else if (concluida && temEvidencia) {
      bucket.concluidas_com_evidencia += 1;
      totais.concluidas_com_evidencia += 1;
    }
  }

  const pesoUrgencia: Record<UrgenciaPrazoNivel, number> = {
    VENCIDA: 0,
    VENCENDO_72H: 1,
    NO_PRAZO: 2,
    SEM_PRAZO: 3,
    CONCLUIDA: 4,
  };
  itens.sort((a, b) => {
    const pa = pesoUrgencia[a.urgencia_prazo || 'SEM_PRAZO'];
    const pb = pesoUrgencia[b.urgencia_prazo || 'SEM_PRAZO'];
    if (pa !== pb) return pa - pb;
    return String(a.data_limite_entrega || '9999-12-31').localeCompare(String(b.data_limite_entrega || '9999-12-31'));
  });

  const por_setor = Array.from(porSetorMap.values()).sort(
    (a, b) => b.vencidas - a.vencidas || b.vencendo_72h - a.vencendo_72h || a.setor.localeCompare(b.setor, 'pt-BR'),
  );

  return {
    totais,
    por_setor,
    itens,
    origem: 'FALLBACK_LOCAL',
  };
}

export function normalizarResumoProgramaPdde(payload: {
  ciclo_id: string;
  escolas?: ProgramaAdesaoEscola[];
  resumoRpc?:
    | (Omit<Partial<ProgramaResumoExcecoesResponse>, 'excecoes_por_motivo'> & {
        excecoes_por_motivo?: Array<
          Partial<ProgramaExcecaoGrupo> & { status_adesao?: string; quantidade?: number; motivo?: string }
        >;
      } & Record<string, any>)
    | null;
}): ProgramaResumoExcecoesResponse {
  const escolas = Array.isArray(payload.escolas) ? payload.escolas : [];
  const rpc = payload.resumoRpc || null;

  let elegiveis = 0;
  let inelegiveis = 0;
  let impedidas_uex = 0;
  let enviados_comprovados = 0;
  let pendentes_acao = 0;
  let excecoes_bloqueadas = 0;

  const excecoes: ProgramaAdesaoEscola[] = [];
  const gruposMap = new Map<string, ProgramaExcecaoGrupo>();

  const registrarExcecao = (
    esc: ProgramaAdesaoEscola,
    tipo: ProgramaExcecaoGrupo['tipo'],
    motivoPadrao: string,
  ) => {
    excecoes.push(esc);
    const motivo = String(esc.motivo_excecao || esc.motivo_elegibilidade || motivoPadrao).trim() || motivoPadrao;
    const key = `${tipo}::${motivo}`;
    let grp = gruposMap.get(key);
    if (!grp) {
      grp = { motivo, tipo, total: 0, codigos_inep: [], escolas: [] };
      gruposMap.set(key, grp);
    }
    grp.total += 1;
    grp.codigos_inep.push(esc.codigo_inep);
    grp.escolas.push({
      codigo_inep: esc.codigo_inep,
      escola_id: esc.escola_id || null,
      escola_nome: esc.escola_nome || null,
    });
  };

  for (const esc of escolas) {
    const eleg = esc.status_elegibilidade;
    const adesao = esc.status_adesao;

    // Invariante estrito: Elegibilidade ≠ Adesão.
    // Escolas INELEGIVEL ou IMPEDIDA_UEX nunca são contadas como "enviadas" nem como "pendentes de ação de escola elegível".
    if (eleg === 'ELEGIVEL') {
      elegiveis += 1;
      if (adesao === 'ENVIADO_COMPROVADO') {
        enviados_comprovados += 1;
      } else if (adesao === 'EXCECAO_BLOQUEADA') {
        excecoes_bloqueadas += 1;
        registrarExcecao(esc, 'EXCECAO_BLOQUEADA', 'Bloqueio documental / exceção na adesão');
      } else {
        pendentes_acao += 1;
        registrarExcecao(esc, 'PENDENTE_ACAO', 'Unidade elegível ainda sem envio comprovado');
      }
    } else if (eleg === 'IMPEDIDA_UEX') {
      impedidas_uex += 1;
      registrarExcecao(esc, 'IMPEDIDA_UEX', 'Impedimento cadastral ou pendência na UEx');
    } else {
      inelegiveis += 1;
    }
  }

  // Migração 088 (produção) retorna totais diretamente na raiz de rpc_programa_resumo_excecoes.
  const temTotaisRaiz =
    rpc !== null &&
    (typeof rpc.total_rede === 'number' ||
      typeof rpc.elegiveis === 'number' ||
      typeof rpc.inelegiveis === 'number');
  const usarRpcSemLista = escolas.length === 0 && Boolean(rpc?.contadores || temTotaisRaiz);
  const fonteContadores = rpc?.contadores || (temTotaisRaiz ? rpc : null);
  const contadores = usarRpcSemLista && fonteContadores
    ? {
        total_rede: Number(fonteContadores.total_rede || 0),
        elegiveis: Number(fonteContadores.elegiveis || 0),
        inelegiveis: Number(fonteContadores.inelegiveis || 0),
        impedidas_uex: Number(fonteContadores.impedidas_uex || 0),
        enviados_comprovados: Number(fonteContadores.enviados_comprovados || 0),
        pendentes_acao: Number(fonteContadores.pendentes_acao || 0),
        excecoes_bloqueadas: Number(fonteContadores.excecoes_bloqueadas || 0),
      }
    : {
        total_rede: escolas.length,
        elegiveis,
        inelegiveis,
        impedidas_uex,
        enviados_comprovados,
        pendentes_acao,
        excecoes_bloqueadas,
      };

  const normalizarMotivosRpc = (rawList: any[]): ProgramaExcecaoGrupo[] =>
    rawList
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const statusAdesao = String(item.status_adesao || item.tipo || '').toUpperCase();
        const tipo: ProgramaExcecaoGrupo['tipo'] =
          statusAdesao === 'EXCECAO_BLOQUEADA'
            ? 'EXCECAO_BLOQUEADA'
            : statusAdesao === 'IMPEDIDA_UEX'
              ? 'IMPEDIDA_UEX'
              : 'PENDENTE_ACAO';
        const total = Number(item.quantidade ?? item.total ?? 0) || 0;
        const motivo = String(item.motivo || 'Pendência sem motivo detalhado').trim() || 'Pendência sem motivo detalhado';
        return {
          motivo,
          tipo,
          total,
          codigos_inep: Array.isArray(item.codigos_inep) ? item.codigos_inep : [],
          escolas: Array.isArray(item.escolas) ? item.escolas : [],
        };
      })
      .sort((a, b) => b.total - a.total || a.motivo.localeCompare(b.motivo, 'pt-BR'));

  const excecoes_por_motivo =
    usarRpcSemLista && Array.isArray(rpc?.excecoes_por_motivo)
      ? normalizarMotivosRpc(rpc!.excecoes_por_motivo!)
      : Array.from(gruposMap.values()).sort((a, b) => b.total - a.total || a.motivo.localeCompare(b.motivo, 'pt-BR'));

  return {
    ciclo_id: payload.ciclo_id,
    contadores,
    excecoes_por_motivo,
    excecoes: usarRpcSemLista && Array.isArray(rpc?.excecoes) ? rpc!.excecoes! : excecoes,
  };
}

export function extrairTrechoOrigemDiario(pub: {
  prazosIa?: Array<Record<string, any> | string> | null;
  resumoIa?: string | null;
  textoResumoOrigem?: string | null;
  titulo?: string | null;
}): string {
  const prazos = Array.isArray(pub.prazosIa) ? pub.prazosIa : [];
  if (prazos.length > 0) {
    const first = prazos[0];
    if (typeof first === 'string' && first.trim()) return first.trim();
    if (first && typeof first === 'object') {
      const txt = String(first.trecho || first.texto || first.descricao || first.valor || '').trim();
      if (txt) return txt;
    }
  }
  const resumo = String(pub.textoResumoOrigem || pub.resumoIa || '').trim();
  if (resumo) return resumo.slice(0, 600);
  return String(pub.titulo || '').trim().slice(0, 400);
}

export function avaliarVereditoBaseOraculo(
  resp: {
    vereditoBase?: string | null;
    limiarAplicado?: number | null;
    motivoBaseInsuficiente?: string | null;
  } | null | undefined,
  evidencias: OraculoEvidenceVerificavel[] | null | undefined,
): {
  veredito: OraculoVereditoBase;
  limiar: number;
  maxSimilarity: number;
  motivo: string;
} {
  const verificaveis = filtrarEvidenciasVerificaveis(evidencias);
  const limiar =
    typeof resp?.limiarAplicado === 'number' && Number.isFinite(resp.limiarAplicado)
      ? resp.limiarAplicado
      : LIMIAR_CONFIANCA_ORACULO;
  const maxSimilarity = verificaveis.reduce((acc, ev) => {
    const s = Number(ev?.similarity);
    return Number.isFinite(s) && s > acc ? s : acc;
  }, 0);

  if (resp?.vereditoBase === 'BASE_INSUFICIENTE') {
    return {
      veredito: 'BASE_INSUFICIENTE',
      limiar,
      maxSimilarity,
      motivo:
        String(resp.motivoBaseInsuficiente || '').trim() ||
        'Não há base normativa suficiente no acervo autorizado do Olympos para responder com segurança a esta pergunta.',
    };
  }
  if (verificaveis.length === 0) {
    return {
      veredito: 'BASE_INSUFICIENTE',
      limiar,
      maxSimilarity: 0,
      motivo:
        'Não há base normativa suficiente no acervo autorizado do Olympos (documento, data oficial, trecho literal e endereço oficial são obrigatórios).',
    };
  }
  if (resp?.vereditoBase === 'FUNDAMENTADA') {
    return {
      veredito: 'FUNDAMENTADA',
      limiar,
      maxSimilarity,
      motivo: `${verificaveis.length} fonte(s) verificável(is) localizada(s) com documento, trecho e data.`,
    };
  }
  const temMatchTextual = verificaveis.some((ev) => Number(ev?.fts_rank || 0) > 0);
  if (maxSimilarity < limiar && !temMatchTextual) {
    return {
      veredito: 'BASE_INSUFICIENTE',
      limiar,
      maxSimilarity,
      motivo: `Evidências abaixo do limiar mínimo de confiança (${Math.round(limiar * 100)}%). Consulte diretamente a norma oficial ou reformule a pergunta.`,
    };
  }
  return {
    veredito: 'FUNDAMENTADA',
    limiar,
    maxSimilarity,
    motivo: `${verificaveis.length} fonte(s) verificável(is) localizada(s) com documento, trecho e data.`,
  };
}

export function formatarDataFonteOficial(
  dataFonte?: string | null,
  atualizadoEm?: string | null,
): { texto: string; origem: 'DATA_FONTE' | 'INDEXACAO' | 'NAO_INFORMADA' } {
  const fmt = (raw: string): string | null => {
    const s = raw.trim();
    if (!s) return null;
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (br) return `${br[1]}/${br[2]}/${br[3]}`;
    const dt = new Date(s);
    if (Number.isNaN(dt.getTime())) return null;
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
  };

  if (dataFonte) {
    const f = fmt(String(dataFonte));
    if (f) return { texto: f, origem: 'DATA_FONTE' };
  }
  if (atualizadoEm) {
    const f = fmt(String(atualizadoEm));
    if (f) return { texto: f, origem: 'INDEXACAO' };
  }
  return { texto: 'Data da fonte não informada', origem: 'NAO_INFORMADA' };
}

export function montarCitacaoVerificavelTexto(ev: OraculoEvidenceVerificavel): string {
  const doc = String(ev.documento_rotulo || ev.titulo || ev.fonte_id || 'Documento oficial').trim();
  const secao = ev.secao_referencia ? ` (${String(ev.secao_referencia).trim()})` : '';
  const dataInfo = formatarDataFonteOficial(ev.data_fonte);
  const dataLabel =
    dataInfo.origem === 'DATA_FONTE'
      ? `Data da fonte: ${dataInfo.texto}`
      : dataInfo.texto;
  const trecho = String(ev.trecho_literal || '').trim();
  const url = sanitizarUrlOficialExternaF14(ev.url_fonte);
  const lines = [
    `Documento: ${doc}${secao}`,
    dataLabel,
    trecho ? `Trecho: "${trecho}"` : '',
    url ? `Link: ${url}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function traduzirErroSqlB3(
  err: unknown,
  contexto: 'prazos' | 'pdde' | 'diario' | 'oraculo' = 'prazos',
): F14ErroTraduzido {
  const obj = (err && typeof err === 'object' ? err : {}) as { code?: unknown; message?: unknown; status?: unknown };
  const code = String(obj.code || '').toUpperCase().trim();
  const message = String(obj.message || '');

  if (code === '42883' || code === '42P01' || code === 'PGRST202' || code === 'PGRST205') {
    return {
      code: code || 'BACKEND_B3_PENDENTE',
      backendPendente: true,
      mensagem:
        contexto === 'diario'
          ? 'Ponte Diário Oficial → Pendências aguarda aplicação da Onda B3 (migração 089) no banco.'
          : contexto === 'pdde'
            ? 'Painel de Ciclos PDDE aguarda aplicação da Onda B3 (migração 088) no banco.'
            : 'Serviço da Onda B3 ainda não aplicado no banco.',
    };
  }
  if (code === '23505') {
    return {
      code,
      duplicado: true,
      mensagem:
        contexto === 'diario'
          ? 'Já existe uma pendência ativa registrada para este mesmo ato e trecho de origem.'
          : 'Registro duplicado detectado para este identificador.',
    };
  }
  if (code === '42501') {
    return {
      code,
      mensagem: 'Seu perfil atual não possui permissão para executar esta operação.',
    };
  }
  if (code === '22023' || code === '23514' || code === '23503') {
    return {
      code,
      mensagem: 'Revise os campos obrigatórios, o setor responsável e o vínculo informado.',
    };
  }
  if (code === 'P0002') {
    return {
      code,
      mensagem: 'O registro oficial de origem não foi encontrado no banco de dados.',
    };
  }
  return {
    code: code || 'ERRO_GENERICO',
    mensagem: message || 'Não foi possível concluir a operação no momento.',
  };
}
