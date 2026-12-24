/**
 * Hub Olympos — Contratos puros e helpers da Onda F16 (Ciclo 4)
 * Interação 5: Calendário Escolar ↔ Transporte ↔ Mural (Migração 094 LIVE)
 * Interação 7: Agenda de Formações ↔ Certificados (Migrações 095 e 096 + Edge Function formacoes-certificados)
 *
 * Sem dependências de DOM ou rede para testes unitários rápidos e previsíveis.
 */

export type TipoImpactoOperacional =
  | 'NENHUM'
  | 'MUDANCA_HORARIO'
  | 'DIA_SEM_AULA'
  | 'FERIADO_MUNICIPAL'
  | 'CALENDARIO_UNIVERSITARIO'
  | 'FORMACAO_PEDAGOGICA';

export type OrigemCalendarioAviso =
  | 'UNIVERSITARIO'
  | 'FERIADO_MUNICIPAL'
  | 'OPERACIONAL_TRANSPORTE';

export type StatusInscricaoFormacao = 'INSCRITO' | 'LISTA_ESPERA' | 'CANCELADO';

export type StatusPresencaFormacao =
  | 'PENDENTE_VALIDACAO'
  | 'PRESENTE_VALIDADO'
  | 'AUSENTE'
  | 'PARCIAL_INSUFICIENTE';

export interface RotaAfetadaResumo {
  id: string;
  codigo: string;
  nome: string;
}

export interface AvisoTransporteMuralBase {
  id?: string;
  operacao_volta_normal_em?: string | null;
  expira_em?: string | null;
  origem_calendario?: OrigemCalendarioAviso | string | null;
  rotas_afetadas_ids?: string[] | null;
  rotas_afetadas?: RotaAfetadaResumo[] | null;
}

export interface AvisoTransportePublicadoRes {
  ok: true;
  aviso_id: string;
  status_moderacao: 'APROVADA' | 'PENDENTE_MODERACAO' | string;
  expira_em?: string | null;
  operacao_volta_normal_em?: string | null;
  duplicado?: boolean;
}

export interface EventoCalendarioImpactoInput {
  id: string;
  titulo: string;
  dataInicio: string;
  dataFim?: string;
  horario?: string;
  descricao?: string;
  tipoImpactoOperacional?: TipoImpactoOperacional | string;
  cargaHorariaHoras?: number | null;
  dataRetornoNormal?: string | null;
  codigosInepAfetados?: string[];
}

export interface InscricaoFormacaoLoteItem {
  id: string;
  servidor_id?: string | null;
  nome_participante: string;
  email_institucional_ou_contato?: string | null;
  codigo_inep_lotacao?: string | null;
  status_inscricao?: StatusInscricaoFormacao;
}

export interface ParticipacaoFormacaoItem {
  id: string;
  evento_calendario_id?: string;
  servidor_id?: string | null;
  nome_participante: string;
  email_institucional_ou_contato?: string | null;
  codigo_inep_lotacao?: string | null;
  status_inscricao: StatusInscricaoFormacao | string;
  status_presenca: StatusPresencaFormacao | string;
  frequencia_percentual?: number | null;
  cert_id?: string | null;
  emitido_em?: string | null;
  identificador_hash?: string | null;
}

export interface EventoFormacaoResumo {
  id: string;
  titulo: string;
  data_inicio: string;
  data_fim: string;
  carga_horaria_horas: number;
}

export interface ParticipanteEmissaoFormacao {
  participacao_id: string;
  cert_id: string;
  nome_participante: string;
  identificador_hash: string;
}

export interface PayloadQrFormacao {
  cert_id: string;
  event_type: 'CERTIFICADO';
  event_name: string;
  event_date: string;
  hours: number;
  recipient_name: string;
  recipient_id_hash: string;
  issued_at: string;
  issuer: string;
}

export interface ErroB5Traduzido {
  mensagem: string;
  codigo: string;
  backendPendente: boolean;
  duplicado: boolean;
  naoAutorizado: boolean;
}

export const IMPACTOS_TRANSPORTE: readonly TipoImpactoOperacional[] = [
  'MUDANCA_HORARIO',
  'DIA_SEM_AULA',
  'FERIADO_MUNICIPAL',
  'CALENDARIO_UNIVERSITARIO',
];

export const TIPOS_IMPACTO_OPTIONS: ReadonlyArray<{
  value: TipoImpactoOperacional;
  label: string;
}> = [
  { value: 'NENHUM', label: 'Sem impacto operacional específico' },
  { value: 'MUDANCA_HORARIO', label: 'Mudança de horário (Transporte)' },
  { value: 'DIA_SEM_AULA', label: 'Dia sem aula (Transporte)' },
  { value: 'FERIADO_MUNICIPAL', label: 'Feriado municipal (Transporte)' },
  { value: 'CALENDARIO_UNIVERSITARIO', label: 'Calendário universitário (Transporte)' },
  { value: 'FORMACAO_PEDAGOGICA', label: 'Formação pedagógica (Certificados)' },
];

export function isImpactoTransporte(tipo?: string | null): boolean {
  const norm = String(tipo || '').trim().toUpperCase();
  return (IMPACTOS_TRANSPORTE as readonly string[]).includes(norm);
}

export function isEventoFormacao(tipo?: string | null): boolean {
  return String(tipo || '').trim().toUpperCase() === 'FORMACAO_PEDAGOGICA';
}

export function normalizarTipoImpacto(tipo?: string | null): TipoImpactoOperacional {
  const norm = String(tipo || 'NENHUM').trim().toUpperCase();
  const validos = new Set<string>(TIPOS_IMPACTO_OPTIONS.map((o) => o.value));
  return validos.has(norm) ? (norm as TipoImpactoOperacional) : 'NENHUM';
}

export function rotuloTipoImpacto(tipo?: string | null): string {
  switch (normalizarTipoImpacto(tipo)) {
    case 'MUDANCA_HORARIO':
      return 'Mudança de horário';
    case 'DIA_SEM_AULA':
      return 'Dia sem aula';
    case 'FERIADO_MUNICIPAL':
      return 'Feriado municipal';
    case 'CALENDARIO_UNIVERSITARIO':
      return 'Calendário universitário';
    case 'FORMACAO_PEDAGOGICA':
      return 'Formação pedagógica';
    default:
      return 'Agenda regular';
  }
}

export function rotuloOrigemCalendario(origem?: string | null): string {
  const norm = String(origem || '').trim().toUpperCase();
  if (norm === 'UNIVERSITARIO') return 'Calendário Universitário';
  if (norm === 'FERIADO_MUNICIPAL') return 'Feriado Municipal';
  if (norm === 'OPERACIONAL_TRANSPORTE') return 'Operacional Transporte';
  return '';
}

/**
 * Retorna a data civil corrente (YYYY-MM-DD) no fuso horário America/Fortaleza (-03:00).
 */
export function dataHojeFortaleza(agora: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(agora);
  } catch {
    const shifted = new Date(agora.getTime() - 3 * 3600 * 1000);
    return shifted.toISOString().slice(0, 10);
  }
}

/**
 * Verifica se um aviso do mural do Transporte ainda está vigente.
 * Prioriza `operacao_volta_normal_em` (timestamp exato). Sem ele, compara `expira_em` (YYYY-MM-DD).
 */
export function isAvisoMuralVigente(
  aviso: AvisoTransporteMuralBase | null | undefined,
  agora: Date = new Date(),
): boolean {
  if (!aviso) return false;
  const retornoRaw = String(aviso.operacao_volta_normal_em || '').trim();
  if (retornoRaw) {
    const ts = Date.parse(retornoRaw);
    if (Number.isFinite(ts)) {
      return ts > agora.getTime();
    }
  }
  const expiraRaw = String(aviso.expira_em || '').trim();
  if (expiraRaw) {
    const dataExp = expiraRaw.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataExp)) {
      return dataExp >= dataHojeFortaleza(agora);
    }
    const tsExp = Date.parse(expiraRaw);
    if (Number.isFinite(tsExp)) {
      return tsExp > agora.getTime();
    }
  }
  return true;
}

export function filtrarAvisosMuralVigentes<T extends AvisoTransporteMuralBase>(
  avisos: readonly T[],
  agora: Date = new Date(),
): T[] {
  if (!Array.isArray(avisos)) return [];
  return avisos.filter((aviso) => isAvisoMuralVigente(aviso, agora));
}

function somarDiasIso(dataIso: string, dias: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!m) return dataIso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias));
  return dt.toISOString().slice(0, 10);
}

/**
 * Calcula uma data/hora padrão de retorno da operação em ISO-8601 (-03:00),
 * garantindo que seja posterior ao momento atual (`agora`).
 */
export function calcularOperacaoVoltaNormalPadraoIso(
  dataFim: string,
  dataRetornoNormal?: string | null,
  agora: Date = new Date(),
): string {
  const retornoCand = String(dataRetornoNormal || '').trim().slice(0, 10);
  const fimNorm = String(dataFim || '').trim().slice(0, 10);
  let dataBase = /^\d{4}-\d{2}-\d{2}$/.test(retornoCand)
    ? retornoCand
    : /^\d{4}-\d{2}-\d{2}$/.test(fimNorm)
      ? somarDiasIso(fimNorm, 1)
      : somarDiasIso(dataHojeFortaleza(agora), 1);

  let iso = `${dataBase}T07:00:00-03:00`;
  if (!Number.isFinite(Date.parse(iso)) || Date.parse(iso) <= agora.getTime()) {
    dataBase = somarDiasIso(dataHojeFortaleza(agora), 1);
    iso = `${dataBase}T07:00:00-03:00`;
  }
  return iso;
}

/**
 * Converte valor de `<input type="datetime-local">` (`YYYY-MM-DDTHH:mm`) para ISO-8601 com offset -03:00.
 */
export function converterDatetimeLocalParaFortalezaIso(valor: string): string {
  const clean = String(valor || '').trim();
  if (!clean) return '';
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(clean)) return clean;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(clean);
  if (!m) return '';
  const seg = m[3] || '00';
  return `${m[1]}T${m[2]}:${seg}-03:00`;
}

/**
 * Converte um ISO-8601 para o formato `YYYY-MM-DDTHH:mm` no fuso America/Fortaleza.
 */
export function formatarIsoParaDatetimeLocal(iso: string | null | undefined): string {
  const clean = String(iso || '').trim();
  if (!clean) return '';
  const mOffset = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?-03:00$/.exec(clean);
  if (mOffset) return `${mOffset[1]}T${mOffset[2]}`;
  const dt = new Date(clean);
  if (!Number.isFinite(dt.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const hora = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')}T${hora}:${get('minute')}`;
  } catch {
    return clean.slice(0, 16);
  }
}

function formatarDataBr(dataIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dataIso || '').trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(dataIso || '').trim();
}

export function gerarRascunhoAvisoTransporte(
  evento: EventoCalendarioImpactoInput,
  agora: Date = new Date(),
): { titulo: string; texto: string; operacaoVoltaNormalEm: string } {
  const dataFim = evento.dataFim || evento.dataInicio;
  const retornoIso = calcularOperacaoVoltaNormalPadraoIso(
    dataFim,
    evento.dataRetornoNormal,
    agora,
  );
  const periodo =
    evento.dataInicio === dataFim
      ? formatarDataBr(evento.dataInicio)
      : `${formatarDataBr(evento.dataInicio)} a ${formatarDataBr(dataFim)}`;
  const rotulo = rotuloTipoImpacto(evento.tipoImpactoOperacional);
  const prefixo = normalizarTipoImpacto(evento.tipoImpactoOperacional) === 'CALENDARIO_UNIVERSITARIO'
    ? 'Calendário Universitário'
    : rotulo;
  const tituloBruto = `${prefixo}: ${String(evento.titulo || 'Alteração operacional').trim()}`;
  const titulo = tituloBruto.slice(0, 120).padEnd(3, '.');

  const partesTexto = [
    `Aviso oficial referente a "${String(evento.titulo || '').trim()}" (${periodo}).`,
  ];
  if (evento.horario) {
    partesTexto.push(`Horário informado: ${evento.horario}.`);
  }
  if (evento.descricao) {
    partesTexto.push(String(evento.descricao).trim());
  }
  partesTexto.push(
    'Consulte as rotas afetadas abaixo. As rotas permanentes não foram alteradas; este aviso expira automaticamente quando a operação voltar ao normal.',
  );
  const texto = partesTexto.join(' ').slice(0, 800);
  return { titulo, texto, operacaoVoltaNormalEm: retornoIso };
}

/**
 * Extrai códigos INEP únicos válidos (exatamente 8 dígitos) a partir de texto livre.
 */
export function parseCodigosInepTexto(texto: string | null | undefined): string[] {
  const matches = String(texto || '').match(/\b\d{8}\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

function gerarUuidPadrao(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  // Fallback RFC 4122 v4 determinístico apenas em ambientes sem crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizarStatusInscricao(raw?: string): StatusInscricaoFormacao {
  const u = String(raw || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (u === 'LISTA_ESPERA' || u === 'ESPERA') return 'LISTA_ESPERA';
  if (u === 'CANCELADO' || u === 'CANCELADA') return 'CANCELADO';
  return 'INSCRITO';
}

/**
 * Converte linhas livres, CSV (`;`/`,`) ou TSV em itens prontos para `rpc_formacao_registrar_inscricoes_lote`.
 * Formato aceito: `Nome; Email ou contato; INEP (8 dígitos); Status (opcional)`.
 */
export function parseListaInscricoesFormacao(
  texto: string,
  geradorUuid: () => string = gerarUuidPadrao,
): { itens: InscricaoFormacaoLoteItem[]; ignorados: string[]; truncado: boolean } {
  const linhas = String(texto || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const itens: InscricaoFormacaoLoteItem[] = [];
  const ignorados: string[] = [];
  let truncado = false;

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const sep = linha.includes('\t') ? '\t' : linha.includes(';') ? ';' : ',';
    const cols = linha.split(sep).map((c) => c.trim().replace(/^["']|["']$/g, ''));

    // Ignorar cabeçalho comum
    if (
      i === 0 &&
      /^(nome|participante|servidor)/i.test(cols[0] || '') &&
      cols.some((c) => /email|contato|inep|status/i.test(c))
    ) {
      continue;
    }

    const nome = (cols[0] || '').trim();
    if (nome.length < 2) {
      ignorados.push(linha);
      continue;
    }

    if (itens.length >= 250) {
      truncado = true;
      break;
    }

    const contato = cols[1] && cols[1].length > 0 ? cols[1].slice(0, 180) : null;
    const inepRaw = (cols[2] || '').replace(/\D/g, '');
    const codigoInep = /^\d{8}$/.test(inepRaw) ? inepRaw : null;
    const status = normalizarStatusInscricao(cols[3]);

    itens.push({
      id: geradorUuid(),
      nome_participante: nome.slice(0, 180),
      email_institucional_ou_contato: contato,
      codigo_inep_lotacao: codigoInep,
      status_inscricao: status,
    });
  }

  return { itens, ignorados, truncado };
}

export interface ResumoParticipacoesFormacao {
  total: number;
  inscritos: number;
  listaEspera: number;
  cancelados: number;
  presentesValidados: number;
  pendentesValidacao: number;
  ausentes: number;
  parciais: number;
  jaCertificados: number;
  elegiveisPendentesEmissao: number;
}

export function resumirParticipacoesFormacao(
  lista: readonly ParticipacaoFormacaoItem[],
): ResumoParticipacoesFormacao {
  const r: ResumoParticipacoesFormacao = {
    total: 0,
    inscritos: 0,
    listaEspera: 0,
    cancelados: 0,
    presentesValidados: 0,
    pendentesValidacao: 0,
    ausentes: 0,
    parciais: 0,
    jaCertificados: 0,
    elegiveisPendentesEmissao: 0,
  };
  if (!Array.isArray(lista)) return r;

  for (const item of lista) {
    r.total++;
    const stInsc = String(item.status_inscricao || '').toUpperCase();
    const stPres = String(item.status_presenca || '').toUpperCase();
    const temCert = Boolean(item.cert_id);
    if (temCert) r.jaCertificados++;

    if (stInsc === 'LISTA_ESPERA') {
      r.listaEspera++;
      continue;
    }
    if (stInsc === 'CANCELADO') {
      r.cancelados++;
      continue;
    }
    r.inscritos++;
    if (stPres === 'PRESENTE_VALIDADO') {
      r.presentesValidados++;
      if (!temCert) r.elegiveisPendentesEmissao++;
    } else if (stPres === 'AUSENTE') {
      r.ausentes++;
    } else if (stPres === 'PARCIAL_INSUFICIENTE') {
      r.parciais++;
    } else {
      r.pendentesValidacao++;
    }
  }
  return r;
}

/**
 * Monta exatamente o payload canônico conferido pela migração 096 (`formacoes-certificados`),
 * preservando frações decimais (ex.: `4.5`h) em `hours`.
 */
export function montarPayloadQrFormacao(
  evento: EventoFormacaoResumo,
  participante: ParticipanteEmissaoFormacao,
  issuedAt: string = new Date().toISOString(),
): PayloadQrFormacao {
  const horasRaw = Number(evento.carga_horaria_horas);
  const hours = Number.isFinite(horasRaw) ? Math.round(horasRaw * 10) / 10 : 0;
  return {
    cert_id: String(participante.cert_id).trim(),
    event_type: 'CERTIFICADO',
    event_name: String(evento.titulo).trim(),
    event_date: String(evento.data_inicio).trim().slice(0, 10),
    hours,
    recipient_name: String(participante.nome_participante).trim(),
    recipient_id_hash: String(participante.identificador_hash).trim(),
    issued_at: issuedAt,
    issuer: 'SMEB Ceará-Mirim/RN',
  };
}

export function particionarEmLotes<T>(itens: readonly T[], tamanho: number): T[][] {
  const step = Math.max(1, Math.floor(tamanho));
  const out: T[][] = [];
  for (let i = 0; i < itens.length; i += step) {
    out.push(itens.slice(i, i + step));
  }
  return out;
}

/**
 * Traduz códigos SQLSTATE / PostgREST / HTTP das entregas B5 (094, 095, 096 e Edge Function).
 */
export function traduzirErroSqlB5(err: unknown, contexto = 'Operação'): ErroB5Traduzido {
  const e = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const code = String(e.code || e.status || e.statusCode || '').trim().toUpperCase();
  const rawMsg = String(e.message || e.error || err || '').trim();

  if (
    code === '42883' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '404' ||
    /could not find the function|does not exist|relation .* does not exist/i.test(rawMsg)
  ) {
    return {
      mensagem: `${contexto}: recurso ainda não aplicado no banco de dados (migração B5 pendente).`,
      codigo: code || 'BACKEND_PENDENTE',
      backendPendente: true,
      duplicado: false,
      naoAutorizado: false,
    };
  }

  if (code === '42501' || code === '403' || /permiss[aã]o|unauthorized|forbidden/i.test(rawMsg)) {
    return {
      mensagem: `${contexto}: você não possui permissão para executar esta ação.`,
      codigo: code || '42501',
      backendPendente: false,
      duplicado: false,
      naoAutorizado: true,
    };
  }

  if (code === '23505' || code === '409' || /duplicate|duplicad|conflit/i.test(rawMsg)) {
    return {
      mensagem: rawMsg || `${contexto}: já existe um registro conflitante para este evento.`,
      codigo: code || '23505',
      backendPendente: false,
      duplicado: true,
      naoAutorizado: false,
    };
  }

  if (code === '23514' || /presen[cç]a.*emitid|check constraint/i.test(rawMsg)) {
    return {
      mensagem:
        rawMsg ||
        `${contexto}: registro bloqueado porque já existe certificado oficial emitido para este participante.`,
      codigo: code || '23514',
      backendPendente: false,
      duplicado: false,
      naoAutorizado: false,
    };
  }

  if (code === '22023' || code === '422') {
    return {
      mensagem: rawMsg || `${contexto}: dados inválidos ou inconsistentes para o lote solicitado.`,
      codigo: code || '22023',
      backendPendente: false,
      duplicado: false,
      naoAutorizado: false,
    };
  }

  if (code === 'P0002') {
    return {
      mensagem: rawMsg || `${contexto}: registro não encontrado.`,
      codigo: 'P0002',
      backendPendente: false,
      duplicado: false,
      naoAutorizado: false,
    };
  }

  return {
    mensagem: rawMsg || `${contexto}: não foi possível concluir a operação.`,
    codigo: code || 'ERRO',
    backendPendente: false,
    duplicado: false,
    naoAutorizado: false,
  };
}
