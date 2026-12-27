/**
 * Onda F19 (Ciclo 7) — Contratos puros, validações de importação e classificadores
 * de BI Escolar Zero-PII (Migrações 101 e 102).
 *
 * Garantias:
 *   - Sem dependência de DOM ou rede; testável diretamente via Vitest.
 *   - INEP sempre preservado como string de 8 dígitos (preservando zeros à esquerda).
 *   - Célula vazia de medida é omitida (nunca convertida em zero).
 *   - `polo_territorial` nunca é reclassificado no cliente para `POLO_01..POLO_07`;
 *     sempre sinalizado como "Agrupamento provisório".
 *   - `meta_frequencia_pct === null` nunca é tratado como reprovação.
 */

import type { ContextoAcessoAtual } from '../core/rbacEngine';

export const ANO_BI_MIN = 2000;
export const ANO_BI_MAX = 9999;
export const MAX_LINHAS_LOTE_BI = 2000;
export const MAX_CONTAGEM_BI = 2_147_483_647;

export const BIMESTRES_BI = [0, 1, 2, 3, 4] as const;
export type BimestreBi = (typeof BIMESTRES_BI)[number];

export const ETAPAS_BI = [
  'REDE_GERAL',
  'EDUCACAO_INFANTIL',
  'ANOS_INICIAIS',
  'ANOS_FINAIS',
  'EJA',
] as const;
export type EtapaBi = (typeof ETAPAS_BI)[number];

export const ETAPA_BI_LABELS: Record<EtapaBi, string> = {
  REDE_GERAL: 'Total geral da unidade (REDE_GERAL)',
  EDUCACAO_INFANTIL: 'Educação Infantil',
  ANOS_INICIAIS: 'Anos Iniciais',
  ANOS_FINAIS: 'Anos Finais',
  EJA: 'EJA',
};

export const FONTES_BI = [
  'CENSO_SAEB_SMEB',
  'CENSO_ESCOLAR',
  'IDEB',
  'SAEB',
  'SMEB',
] as const;
export type FonteBi = (typeof FONTES_BI)[number];
export const FONTE_BI_PADRAO: FonteBi = 'CENSO_SAEB_SMEB';

export const CAMADAS_MAPA_BI = ['categorias', 'frequencia', 'ideb', 'manutencao'] as const;
export type CamadaMapaBi = (typeof CAMADAS_MAPA_BI)[number];

export const CAMADA_MAPA_LABELS: Record<CamadaMapaBi, string> = {
  categorias: 'Categorias da rede',
  frequencia: 'Frequência e busca ativa',
  ideb: 'IDEB e distorção',
  manutencao: 'Manutenção',
};

export const POLO_BI_REGEX = /^POLO_[A-Z0-9][A-Z0-9_]{0,74}$/;
export const POLOS_ESPECIAIS_BI = new Set(['SEDE_URBANO', 'CMEI_URBANO', 'A_CONFIRMAR']);
export const INEP_BI_REGEX = /^[0-9]{8}$/;
export const DECIMAL_2_REGEX = /^\d+(?:\.\d{1,2})?$/;

export const COLUNAS_CHAVE_LOTE_BI = ['codigo_inep', 'bimestre', 'etapa_ensino'] as const;
export const COLUNAS_CONTAGEM_BI = ['matriculas_ativas', 'alertas_busca_ativa_count'] as const;
export const COLUNAS_TAXA_PCT_BI = ['taxa_frequencia_pct', 'taxa_distorcao_idade_serie_pct'] as const;
export const COLUNAS_IDEB_BI = ['ideb_observado', 'ideb_meta'] as const;
export const COLUNAS_SAEB_BI = ['saeb_lp', 'saeb_mt'] as const;
export const COLUNAS_MEDIDA_BI = [
  ...COLUNAS_CONTAGEM_BI,
  ...COLUNAS_TAXA_PCT_BI,
  ...COLUNAS_IDEB_BI,
  ...COLUNAS_SAEB_BI,
] as const;
export type ColunaMedidaBi = (typeof COLUNAS_MEDIDA_BI)[number];

export const COLUNAS_LOTE_BI_PERMITIDAS = [
  ...COLUNAS_CHAVE_LOTE_BI,
  ...COLUNAS_MEDIDA_BI,
  'fonte_dados',
] as const;

const COLUNAS_LOTE_SET = new Set<string>(COLUNAS_LOTE_BI_PERMITIDAS);
const NOMINAIS_CONHECIDAS_REGEX =
  /^(nome|aluno|estudante|professor|servidor|docente|cpf|rg|nis|mae|pai|responsavel|endereco|telefone|email|matricula_aluno|data_nascimento|nascimento)$/i;

export interface BiSerieIndicador {
  etapa_ensino: EtapaBi;
  matriculas_ativas: number;
  taxa_frequencia_pct: number | null;
  taxa_distorcao_idade_serie_pct: number | null;
  alertas_busca_ativa_count: number;
  ideb_observado: number | null;
  ideb_meta: number | null;
  saeb_lp: number | null;
  saeb_mt: number | null;
  fonte_dados: FonteBi;
}

export interface BiPddeCiclo {
  programa_sigla: string;
  status_elegibilidade: string;
  status_adesao: string;
}

export interface BiEscolaMapaItem {
  escola_id: string;
  codigo_inep: string;
  nome: string;
  polo_territorial: string;
  latitude: number | null;
  longitude: number | null;
  series: BiSerieIndicador[];
  chamados_manutencao_abertos: number | null;
  rotas_ativas: number | null;
  pdde: BiPddeCiclo[] | null;
}

export interface BiMapaIndicadoresResponse {
  ano_letivo: number;
  bimestre: BimestreBi;
  polo_territorial: string | null;
  total_escolas: number;
  com_indicadores: number;
  escolas: BiEscolaMapaItem[];
}

export interface BiPoloConsolidadoItem {
  polo_territorial: string;
  total_escolas: number;
  com_indicadores: number;
  matriculas_ativas: number | null;
  matriculas_com_frequencia: number;
  frequencia_ponderada_pct: number | null;
  escolas_com_frequencia: number;
  escolas_abaixo_meta_frequencia: number | null;
  escolas_com_ideb_comparavel: number;
  escolas_abaixo_meta_ideb: number | null;
  chamados_manutencao_abertos: number | null;
  chamados_manutencao_resolvidos: number | null;
  rotas_ativas: number | null;
}

export interface BiRelatorioPoloResponse {
  ano_letivo: number;
  bimestre: BimestreBi;
  polo_territorial: string | null;
  meta_frequencia_pct: number | null;
  total_polos: number;
  total_escolas: number;
  polos: BiPoloConsolidadoItem[];
}

export interface BiLoteLinhaInput {
  codigo_inep: string;
  bimestre: BimestreBi;
  etapa_ensino: EtapaBi;
  matriculas_ativas?: number;
  taxa_frequencia_pct?: number;
  taxa_distorcao_idade_serie_pct?: number;
  alertas_busca_ativa_count?: number;
  ideb_observado?: number;
  ideb_meta?: number;
  saeb_lp?: number;
  saeb_mt?: number;
  fonte_dados?: FonteBi;
}

export interface BiLoteValidacaoErro {
  linha: number; // 1 = cabeçalho, >= 2 = linha do arquivo
  coluna: string;
  mensagem: string;
}

export interface BiLoteValidacaoResultado {
  ok: boolean;
  anoLetivo: number | null;
  linhas: BiLoteLinhaInput[];
  unidadesDistintas: number;
  bimestresDistintos: BimestreBi[];
  etapasDistintas: EtapaBi[];
  erros: BiLoteValidacaoErro[];
}

export interface BiImportacaoResultado {
  lote_id: string;
  ano_letivo: number;
  recebidas: number;
  unidades: number;
  gravadas: number;
  inalteradas: number;
}

export interface BiAcessoAvaliacao {
  podeLerBi: boolean;
  podeVerChamadosPdde: boolean;
  podeVerRotas: boolean;
  podeExportarBi: boolean;
  perfilAutorizadoImportar: boolean;
  podeImportarAgora: boolean;
  motivoLeitura?: string;
  motivoImportacao?: string;
}

export type EstadoMetaFrequenciaBi = 'definida' | 'ausente' | 'erro' | 'nao_consultada';

export type ClassificacaoFrequencia =
  | { estado: 'sem_base'; rotulo: string; tom: 'neutral' }
  | { estado: 'sem_meta'; rotulo: string; tom: 'neutral' }
  | { estado: 'abaixo_meta'; rotulo: string; tom: 'danger' }
  | { estado: 'na_meta'; rotulo: string; tom: 'ok' };

export type ClassificacaoFrequenciaDetalhada =
  | ClassificacaoFrequencia
  | { estado: 'erro_meta'; rotulo: string; tom: 'warn' }
  | { estado: 'meta_nao_consultada'; rotulo: string; tom: 'neutral' };

export type ClassificacaoIdeb =
  | { estado: 'indisponivel'; rotulo: string; tom: 'neutral' }
  | { estado: 'abaixo_meta'; rotulo: string; tom: 'danger' }
  | { estado: 'na_meta'; rotulo: string; tom: 'ok' };

function hasPerm(ctx: ContextoAcessoAtual | null | undefined, perm: string): boolean {
  if (!ctx || !ctx.autenticado || ctx.ativo === false) return false;
  if (ctx.isModerador) return true;
  return Array.isArray(ctx.permissoes) && ctx.permissoes.includes(perm);
}

/**
 * Avalia permissões efetivas da Onda F19 segundo as migrações 101 e 102.
 * Importante: a importação (101) exige setor `GABINETE` ou `PEDAGOGICO` `ENCARREGADO`,
 * `escolas.editar`, `relatorios.ver` e sessão `aal2`. Moderador global fora desses
 * setores NÃO satisfaz a regra de importação na 101.
 */
export function avaliarAcessoBiEscolar(
  ctx: ContextoAcessoAtual | null | undefined,
  aal: string | null | undefined,
): BiAcessoAvaliacao {
  if (!ctx || !ctx.autenticado || ctx.ativo === false) {
    return {
      podeLerBi: false,
      podeVerChamadosPdde: false,
      podeVerRotas: false,
      podeExportarBi: false,
      perfilAutorizadoImportar: false,
      podeImportarAgora: false,
      motivoLeitura: 'Entre com uma conta institucional autorizada para consultar indicadores escolares.',
      motivoImportacao: 'Autenticação necessária para importar indicadores.',
    };
  }

  const podeLerBi = hasPerm(ctx, 'relatorios.ver');
  if (!podeLerBi) {
    return {
      podeLerBi: false,
      podeVerChamadosPdde: false,
      podeVerRotas: false,
      podeExportarBi: false,
      perfilAutorizadoImportar: false,
      podeImportarAgora: false,
      motivoLeitura: 'Seu perfil atual não possui permissão para consultar indicadores (relatorios.ver).',
      motivoImportacao: 'Permissão relatorios.ver necessária para importar indicadores.',
    };
  }

  const setor = String(ctx.setorCodigo || '').toUpperCase();
  const cargo = String(ctx.cargoSetor || '').toUpperCase();
  const podeEditarEscolas = hasPerm(ctx, 'escolas.editar');
  const setorAutorizadoImport =
    setor === 'GABINETE' || (setor === 'PEDAGOGICO' && cargo === 'ENCARREGADO');
  const perfilAutorizadoImportar = Boolean(podeEditarEscolas && setorAutorizadoImport);
  const isAal2 = String(aal || '').toLowerCase() === 'aal2';

  let motivoImportacao: string | undefined;
  if (!podeEditarEscolas) {
    motivoImportacao = 'Importação restrita a perfis com permissão escolas.editar.';
  } else if (!setorAutorizadoImport) {
    motivoImportacao =
      'A importação exige vínculo ativo no Gabinete ou cargo de Encarregado no Setor Pedagógico (migração 101).';
  } else if (!isAal2) {
    motivoImportacao = 'Confirmação de importação exige sessão autenticada em dois fatores (MFA AAL2).';
  }

  return {
    podeLerBi: true,
    podeVerChamadosPdde: hasPerm(ctx, 'chamados.ver'),
    podeVerRotas: hasPerm(ctx, 'transporte.ver'),
    podeExportarBi: hasPerm(ctx, 'relatorios.exportar'),
    perfilAutorizadoImportar,
    podeImportarAgora: perfilAutorizadoImportar && isAal2,
    motivoImportacao,
  };
}

export function poloBiValido(polo: string | null | undefined): boolean {
  if (polo === null || polo === undefined || polo.trim() === '') return true;
  const norm = polo.trim().toUpperCase();
  return POLOS_ESPECIAIS_BI.has(norm) || POLO_BI_REGEX.test(norm);
}

export function validarFiltroBi(
  anoInput: unknown,
  bimestreInput: unknown,
  poloInput?: unknown,
): { ok: true; ano: number; bimestre: BimestreBi; polo: string | null } | { ok: false; erro: string } {
  const anoRaw = String(anoInput ?? '').trim();
  if (!/^\d{4}$/.test(anoRaw)) {
    return { ok: false, erro: 'Informe um ano letivo inteiro entre 2000 e 9999.' };
  }
  const ano = Number(anoRaw);
  if (!Number.isInteger(ano) || ano < ANO_BI_MIN || ano > ANO_BI_MAX) {
    return { ok: false, erro: 'Ano letivo deve estar entre 2000 e 9999.' };
  }

  const bimRaw = String(bimestreInput ?? '0').trim();
  if (!/^[0-4]$/.test(bimRaw)) {
    return { ok: false, erro: 'Bimestre inválido. Use 0 (anual) ou de 1 a 4.' };
  }
  const bimestre = Number(bimRaw) as BimestreBi;

  const poloClean = String(poloInput ?? '').trim().toUpperCase();
  if (poloClean && !poloBiValido(poloClean)) {
    return { ok: false, erro: 'Código de agrupamento territorial inválido.' };
  }

  return { ok: true, ano, bimestre, polo: poloClean || null };
}

export function formatarPeriodoBi(ano: number, bimestre: number): string {
  if (bimestre === 0) return `${ano} · Anual (bimestre 0)`;
  return `${ano} · ${bimestre}º bimestre`;
}

export function formatarRotuloPolo(codigo: string | null | undefined): string {
  const clean = String(codigo || '').trim().toUpperCase();
  if (!clean) return 'Todos os agrupamentos (provisório)';
  return `${clean} (Agrupamento provisório)`;
}

export function formatarPctBi(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  return `${Number(val).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function formatarNumeroBi(val: number | null | undefined, casas = 2): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  return Number(val).toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  });
}

export function formatarInteiroBi(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  return Math.round(Number(val)).toLocaleString('pt-BR');
}

export function formatarBaseFrequenciaBi(
  matriculasComFrequencia: number | null | undefined,
  matriculasAtivas: number | null | undefined,
): string {
  if (matriculasAtivas === null || matriculasAtivas === undefined || !Number.isFinite(Number(matriculasAtivas))) {
    return 'Sem base';
  }
  const num =
    matriculasComFrequencia === null ||
    matriculasComFrequencia === undefined ||
    !Number.isFinite(Number(matriculasComFrequencia))
      ? 0
      : Number(matriculasComFrequencia);
  return `${formatarInteiroBi(num)} / ${formatarInteiroBi(Number(matriculasAtivas))}`;
}

export function classificarFrequencia(
  taxaPct: number | null | undefined,
  metaPct: number | null | undefined,
): ClassificacaoFrequencia {
  if (taxaPct === null || taxaPct === undefined || !Number.isFinite(Number(taxaPct))) {
    return { estado: 'sem_base', rotulo: 'Sem base de frequência', tom: 'neutral' };
  }
  if (metaPct === null || metaPct === undefined || !Number.isFinite(Number(metaPct))) {
    return { estado: 'sem_meta', rotulo: 'Meta não definida para o período', tom: 'neutral' };
  }
  const taxa = Number(taxaPct);
  const meta = Number(metaPct);
  if (taxa < meta) {
    return { estado: 'abaixo_meta', rotulo: 'Abaixo da meta', tom: 'danger' };
  }
  return { estado: 'na_meta', rotulo: 'Na meta ou acima', tom: 'ok' };
}

export function classificarFrequenciaComEstadoMeta(
  taxaPct: number | null | undefined,
  metaPct: number | null | undefined,
  estadoMeta: EstadoMetaFrequenciaBi,
): ClassificacaoFrequenciaDetalhada {
  if (taxaPct === null || taxaPct === undefined || !Number.isFinite(Number(taxaPct))) {
    return { estado: 'sem_base', rotulo: 'Sem base de frequência', tom: 'neutral' };
  }
  if (estadoMeta === 'erro') {
    return { estado: 'erro_meta', rotulo: 'Meta indisponível (falha ao consultar)', tom: 'warn' };
  }
  if (estadoMeta === 'nao_consultada') {
    return { estado: 'meta_nao_consultada', rotulo: 'Meta não consultada', tom: 'neutral' };
  }
  if (estadoMeta === 'ausente') {
    return classificarFrequencia(taxaPct, null);
  }
  return classificarFrequencia(taxaPct, metaPct);
}

export function classificarIdebSerie(
  idebObservado: number | null | undefined,
  idebMeta: number | null | undefined,
): ClassificacaoIdeb {
  if (
    idebObservado === null ||
    idebObservado === undefined ||
    !Number.isFinite(Number(idebObservado)) ||
    idebMeta === null ||
    idebMeta === undefined ||
    !Number.isFinite(Number(idebMeta))
  ) {
    return { estado: 'indisponivel', rotulo: 'Sem comparação (exige observado e meta na mesma série)', tom: 'neutral' };
  }
  if (Number(idebObservado) < Number(idebMeta)) {
    return { estado: 'abaixo_meta', rotulo: 'Abaixo da meta IDEB', tom: 'danger' };
  }
  return { estado: 'na_meta', rotulo: 'Na meta ou acima', tom: 'ok' };
}

/**
 * Seleciona uma única série sem somar REDE_GERAL às etapas.
 */
export function selecionarSerieEtapa(
  series: BiSerieIndicador[] | null | undefined,
  etapaPreferida: EtapaBi | 'AUTO',
): BiSerieIndicador | null {
  if (!Array.isArray(series) || series.length === 0) return null;
  if (etapaPreferida !== 'AUTO') {
    return series.find((s) => s.etapa_ensino === etapaPreferida) || null;
  }
  return series.find((s) => s.etapa_ensino === 'REDE_GERAL') || series[0] || null;
}

/**
 * Parser RFC-4180 de CSV que preserva zeros à esquerda e remove BOM UTF-8.
 * Detecta automaticamente `,` (padrão da amostra B8) ou `;` quando a linha de cabeçalho só usa `;`.
 */
export function parseCsvIndicadores(rawText: string): { headers: string[]; rows: string[][] } {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const firstLineEnd = text.search(/\r?\n/);
  const firstLine = firstLineEnd >= 0 ? text.slice(0, firstLineEnd) : text;
  const delim = firstLine.includes(',') ? ',' : firstLine.includes(';') ? ';' : ',';

  const parsedRows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      parsedRows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      parsedRows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    parsedRows.push(row);
  }

  const nonEmpty = parsedRows.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => String(h ?? '').trim());
  const rows = nonEmpty.slice(1);
  return { headers, rows };
}

export function parseXlsxMatrixIndicadores(matrix: unknown[][]): { headers: string[]; rows: string[][] } {
  const nonEmpty = (Array.isArray(matrix) ? matrix : []).filter(
    (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''),
  );
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => String(h ?? '').trim());
  const rows = nonEmpty.slice(1).map((r) => headers.map((_, idx) => String(r[idx] ?? '').trim()));
  return { headers, rows };
}

function parseMedidaNumerica(
  raw: string,
  campo: ColunaMedidaBi,
): { ok: true; value: number } | { ok: false; erro: string } {
  const clean = raw.trim().replace(',', '.');
  if (!DECIMAL_2_REGEX.test(clean)) {
    return { ok: false, erro: 'Valor deve ser numérico não negativo com até 2 casas decimais.' };
  }
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, erro: 'Valor numérico inválido.' };
  }
  if ((COLUNAS_CONTAGEM_BI as readonly string[]).includes(campo)) {
    if (!Number.isInteger(num) || num > MAX_CONTAGEM_BI) {
      return { ok: false, erro: `Contagem deve ser um número inteiro entre 0 e ${MAX_CONTAGEM_BI}.` };
    }
    return { ok: true, value: num };
  }
  if ((COLUNAS_TAXA_PCT_BI as readonly string[]).includes(campo)) {
    if (num > 100) return { ok: false, erro: 'Taxa percentual deve estar entre 0 e 100.' };
    return { ok: true, value: num };
  }
  if ((COLUNAS_IDEB_BI as readonly string[]).includes(campo)) {
    if (num > 10) return { ok: false, erro: 'IDEB deve estar entre 0 e 10.' };
    return { ok: true, value: num };
  }
  if (num > 999.99) {
    return { ok: false, erro: 'Pontuação SAEB deve estar entre 0 e 999,99.' };
  }
  return { ok: true, value: num };
}

/**
 * Valida cabeçalhos, linhas, chaves, faixas e unicidade de lote de indicadores BI
 * SEM reproduzir conteúdo potencialmente pessoal nas mensagens de erro.
 */
export function validarLoteIndicadores(
  headersRaw: string[],
  rowsRaw: string[][],
  anoInput: unknown,
): BiLoteValidacaoResultado {
  const erros: BiLoteValidacaoErro[] = [];
  const anoRaw = String(anoInput ?? '').trim();
  const anoNum = /^\d{4}$/.test(anoRaw) ? Number(anoRaw) : Number.NaN;
  const anoOk = Number.isInteger(anoNum) && anoNum >= ANO_BI_MIN && anoNum <= ANO_BI_MAX;
  if (!anoOk) {
    erros.push({
      linha: 0,
      coluna: 'ano_letivo',
      mensagem: 'Informe um ano letivo inteiro entre 2000 e 9999.',
    });
  }

  const headers = headersRaw.map((h) => String(h ?? '').trim());
  const seenHeaders = new Set<string>();
  const headerIdx = new Map<string, number>();

  headers.forEach((h, idx) => {
    if (!h) {
      erros.push({ linha: 1, coluna: `coluna_${idx + 1}`, mensagem: 'Cabeçalho vazio não permitido.' });
      return;
    }
    if (seenHeaders.has(h)) {
      erros.push({ linha: 1, coluna: h, mensagem: 'Cabeçalho duplicado no arquivo.' });
      return;
    }
    seenHeaders.add(h);
    if (!COLUNAS_LOTE_SET.has(h)) {
      const ehNominal = NOMINAIS_CONHECIDAS_REGEX.test(h);
      erros.push({
        linha: 1,
        coluna: ehNominal ? 'coluna_nominal_bloqueada' : `coluna_${idx + 1}`,
        mensagem: ehNominal
          ? `Coluna nominal/pessoal bloqueada (${h}). O lote aceita apenas dados agregados.`
          : `Coluna desconhecida não permitida (${h}).`,
      });
      return;
    }
    headerIdx.set(h, idx);
  });

  for (const colReq of COLUNAS_CHAVE_LOTE_BI) {
    if (!headerIdx.has(colReq)) {
      erros.push({ linha: 1, coluna: colReq, mensagem: `Coluna obrigatória ausente: ${colReq}.` });
    }
  }

  const nonEmptyRows = rowsRaw.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmptyRows.length === 0) {
    erros.push({ linha: 0, coluna: 'arquivo', mensagem: 'O arquivo não contém linhas de dados.' });
  } else if (nonEmptyRows.length > MAX_LINHAS_LOTE_BI) {
    erros.push({
      linha: 0,
      coluna: 'arquivo',
      mensagem: `O lote excede o limite de ${MAX_LINHAS_LOTE_BI} linhas (${nonEmptyRows.length} encontradas).`,
    });
  }

  const linhasValidas: BiLoteLinhaInput[] = [];
  const chavesVistas = new Map<string, number>();
  const unidadesSet = new Set<string>();
  const bimestresSet = new Set<BimestreBi>();
  const etapasSet = new Set<EtapaBi>();
  const etapaSet = new Set<string>(ETAPAS_BI);
  const fonteSet = new Set<string>(FONTES_BI);

  if (erros.length === 0 || (nonEmptyRows.length > 0 && nonEmptyRows.length <= MAX_LINHAS_LOTE_BI)) {
    nonEmptyRows.forEach((cols, rowIdx) => {
      const numLinha = rowIdx + 2;
      const getVal = (col: string): string => {
        const idx = headerIdx.get(col);
        return idx === undefined ? '' : String(cols[idx] ?? '').trim();
      };

      let linhaOk = true;
      const inep = getVal('codigo_inep');
      if (!INEP_BI_REGEX.test(inep)) {
        erros.push({
          linha: numLinha,
          coluna: 'codigo_inep',
          mensagem: 'INEP deve ser texto com exatamente 8 dígitos numéricos (preservar zeros à esquerda).',
        });
        linhaOk = false;
      }

      const bimRaw = getVal('bimestre');
      if (!/^[0-4]$/.test(bimRaw)) {
        erros.push({
          linha: numLinha,
          coluna: 'bimestre',
          mensagem: 'Bimestre deve ser inteiro de 0 (anual) a 4.',
        });
        linhaOk = false;
      }

      const etapa = getVal('etapa_ensino').toUpperCase();
      if (!etapaSet.has(etapa)) {
        erros.push({
          linha: numLinha,
          coluna: 'etapa_ensino',
          mensagem: 'Etapa inválida. Use REDE_GERAL, EDUCACAO_INFANTIL, ANOS_INICIAIS, ANOS_FINAIS ou EJA.',
        });
        linhaOk = false;
      }

      const fonteRaw = getVal('fonte_dados').toUpperCase();
      if (fonteRaw && !fonteSet.has(fonteRaw)) {
        erros.push({
          linha: numLinha,
          coluna: 'fonte_dados',
          mensagem: 'Fonte inválida. Use CENSO_SAEB_SMEB, CENSO_ESCOLAR, IDEB, SAEB ou SMEB.',
        });
        linhaOk = false;
      }

      const obj: BiLoteLinhaInput = {
        codigo_inep: inep,
        bimestre: Number(bimRaw) as BimestreBi,
        etapa_ensino: etapa as EtapaBi,
      };
      let temMedida = false;

      for (const colMedida of COLUNAS_MEDIDA_BI) {
        if (!headerIdx.has(colMedida)) continue;
        const valStr = getVal(colMedida);
        if (valStr === '') continue; // Vazio não vira zero!
        const parsed = parseMedidaNumerica(valStr, colMedida);
        if (!parsed.ok) {
          erros.push({ linha: numLinha, coluna: colMedida, mensagem: parsed.erro });
          linhaOk = false;
        } else {
          obj[colMedida] = parsed.value;
          temMedida = true;
        }
      }

      if (fonteRaw && fonteSet.has(fonteRaw)) {
        obj.fonte_dados = fonteRaw as FonteBi;
      }

      if (!temMedida) {
        erros.push({
          linha: numLinha,
          coluna: 'medidas',
          mensagem: 'Informe ao menos uma medida numérica por linha.',
        });
        linhaOk = false;
      }

      if (INEP_BI_REGEX.test(inep) && /^[0-4]$/.test(bimRaw) && etapaSet.has(etapa)) {
        const chave = `${inep}::${bimRaw}::${etapa}`;
        const prev = chavesVistas.get(chave);
        if (prev !== undefined) {
          erros.push({
            linha: numLinha,
            coluna: 'codigo_inep/bimestre/etapa_ensino',
            mensagem: `Chave duplicada no lote (já informada na linha ${prev}).`,
          });
          linhaOk = false;
        } else {
          chavesVistas.set(chave, numLinha);
        }
      }

      if (linhaOk) {
        linhasValidas.push(obj);
        unidadesSet.add(inep);
        bimestresSet.add(obj.bimestre);
        etapasSet.add(obj.etapa_ensino);
      }
    });
  }

  return {
    ok: erros.length === 0 && anoOk && linhasValidas.length > 0,
    anoLetivo: anoOk ? anoNum : null,
    linhas: erros.length === 0 ? linhasValidas : [],
    unidadesDistintas: unidadesSet.size,
    bimestresDistintos: Array.from(bimestresSet).sort((a, b) => a - b),
    etapasDistintas: Array.from(etapasSet),
    erros,
  };
}

export function traduzirErroBiSql(err: unknown): { codigo: string; mensagem: string; sessaoExpirada?: boolean } {
  const e = (err || {}) as { code?: string; message?: string; status?: number };
  const code = String(e.code || '').toUpperCase();
  const msg = String(e.message || '');

  if (code === 'PGRST301' || e.status === 401 || /jwt expired|invalid jwt/i.test(msg)) {
    return {
      codigo: code || '401',
      sessaoExpirada: true,
      mensagem: 'Sua sessão expirou. Entre novamente para continuar consultando ou importando indicadores.',
    };
  }
  if (code === '42501') {
    return {
      codigo: '42501',
      mensagem: 'Acesso ou autenticação MFA (AAL2) insuficiente para esta operação de indicadores.',
    };
  }
  if (code === '22023') {
    return {
      codigo: '22023',
      mensagem: msg || 'Parâmetros ou formato do lote inválidos. Revise o período, colunas e valores.',
    };
  }
  if (code === '23503') {
    return {
      codigo: '23503',
      mensagem:
        'Um ou mais códigos INEP não correspondem a unidades municipais ativas elegíveis (o lote inteiro foi rejeitado).',
    };
  }
  return {
    codigo: code || 'NETWORK',
    mensagem: 'Não foi possível concluir a consulta ao serviço de indicadores. Verifique a conexão e tente novamente.',
  };
}

/**
 * Converte texto UTF-8 para faixa WinAnsi (Helvetica/pdf-lib) preservando acentos do português.
 */
export function toWinAnsiSafeBi(text: string): string {
  return String(text || '')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u00d7/g, 'x')
    .replace(/[^\x20-\xFF]/g, '');
}
