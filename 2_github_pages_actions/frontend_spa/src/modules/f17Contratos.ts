/**
 * Onda F17 (Ciclo 5) — Contratos puros e validadores compartilhados:
 *   - F17.1: Roteirização assistida de transporte escolar (Edge v1 + Migração 097)
 *   - F17.2: Pincel de Atena — simulação de lotação docente (Migração 098)
 *
 * Sem efeitos colaterais de DOM ou rede. Totalmente coberto por Vitest.
 */

import type { ContextoAcessoAtual } from '../core/rbacEngine';
import type { TransporteParada, TransporteRota } from '../shared/transporte/types';

/* ==========================================================================
   F17.1 — ROTEIRIZAÇÃO ASSISTIDA DE TRANSPORTE ESCOLAR (B6.1 / B6.2 — Mig 097)
   ========================================================================== */

export const INSTITUICAO_SMEB = 'SMEB_CEARA_MIRIM';
export const TURNOS_ROTEIRIZACAO = ['MATUTINO', 'VESPERTINO', 'NOTURNO'] as const;
export type TurnoRoteirizacao = (typeof TURNOS_ROTEIRIZACAO)[number];

export const MIN_PARADAS_ROTEIRIZACAO = 2;
export const MAX_PARADAS_ROTEIRIZACAO = 30;
export const ALERTA_DISTANCIA_VIA_METROS = 80;
export const MAX_OBSERVACAO_ROTEIRIZACAO = 500;

export interface ParadaOriginalRoteirizacao {
  id: string;
  nome: string;
  ordem_rota: number;
  atualizado_em: string;
  latitude: number;
  longitude: number;
  turnos: string[];
}

export interface ParadaPreviaRoteirizacao {
  parada_id: string;
  nome: string;
  latitude: number;
  longitude: number;
  ordem: number;
  distancia_ate_via_metros: number;
}

export interface AtribuicaoRoteirizacao {
  dados: string;
  licenca: string;
  roteamento: string;
  corrigir_mapa: string;
}

export interface GeometriaLineString {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}

export interface PreviaRoteirizacaoResponse {
  ok: true;
  rota_id: string;
  turno: TurnoRoteirizacao;
  modo: 'PREVIA';
  provedor: 'OSRM' | string;
  distancia_metros: number;
  duracao_estimada_segundos: number;
  paradas: ParadaPreviaRoteirizacao[];
  geometria: GeometriaLineString;
  atribuicao?: AtribuicaoRoteirizacao;
}

export interface OrdemAnteriorItem {
  parada_id: string;
  ordem_rota: number;
  atualizado_em: string;
}

export interface PayloadAplicarOrdemRevisada {
  acao: 'APLICAR';
  confirmado: true;
  rota_id: string;
  turno: TurnoRoteirizacao;
  inicio_parada_id: string;
  fim_parada_id: string;
  ordem_anterior: OrdemAnteriorItem[];
  paradas: ParadaPreviaRoteirizacao[];
  distancia_metros: number;
  duracao_estimada_segundos: number;
  geometria: GeometriaLineString;
  observacao_operacional: string | null;
}

export interface PayloadReverterOrdem {
  acao: 'REVERTER';
  confirmado: true;
  historico_id: string;
}

export interface HistoricoRoteirizacaoItem {
  id: string;
  rota_id: string;
  turno: string;
  inicio_parada_id: string;
  fim_parada_id: string;
  distancia_metros: number | null;
  duracao_estimada_segundos: number | null;
  ordem_anterior: OrdemAnteriorItem[];
  ordem_aplicada: OrdemAnteriorItem[];
  geometria_geojson: GeometriaLineString | null;
  observacao_operacional: string | null;
  aplicado_por: string;
  aplicado_em: string;
  reversao_de: string | null;
}

export interface ComparacaoParadaRow {
  parada_id: string;
  nome: string;
  ordem_anterior_pos: number;
  ordem_anterior_valor: number;
  ordem_sugerida: number;
  delta: number;
  papel: 'INICIO' | 'FIM' | null;
  distancia_ate_via_metros: number;
  alertaDistanciaVia: boolean;
}

export interface SelecaoRoteirizacao {
  rota_id: string;
  turno: TurnoRoteirizacao;
  inicio_parada_id: string;
  fim_parada_id: string;
}

function isCoordFinita(lat: unknown, lng: unknown): boolean {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  return (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    Math.abs(latNum) <= 90 &&
    Math.abs(lngNum) <= 180
  );
}

/**
 * Filtra paradas ativas, georreferenciadas e elegíveis ao turno informado.
 * Ordena por ordem_rota ascendente e desempata por id ascendente (mesma regra da Edge v1 e da RPC 097).
 * Preserva o texto ISO exato de atualizado_em.
 */
export function filtrarParadasElegiveisRoteirizacao(
  paradas: readonly TransporteParada[],
  rotaId: string,
  turno: TurnoRoteirizacao,
): ParadaOriginalRoteirizacao[] {
  if (!rotaId) return [];
  return paradas
    .filter((p) => {
      if (!p || !p.ativa) return false;
      if (p.rota_id !== rotaId) return false;
      if (p.instituicao_codigo && p.instituicao_codigo !== INSTITUICAO_SMEB) return false;
      if (!isCoordFinita(p.latitude, p.longitude)) return false;
      const turnos = Array.isArray(p.turnos) ? p.turnos : [];
      return turnos.length === 0 || turnos.includes(turno);
    })
    .map((p) => ({
      id: String(p.id),
      nome: String(p.nome || ''),
      ordem_rota: Number(p.ordem_rota ?? 0),
      atualizado_em: String(p.atualizado_em || ''),
      latitude: Number(p.latitude),
      longitude: Number(p.longitude),
      turnos: Array.isArray(p.turnos) ? [...p.turnos] : [],
    }))
    .sort((a, b) => {
      if (a.ordem_rota !== b.ordem_rota) return a.ordem_rota - b.ordem_rota;
      return a.id.localeCompare(b.id);
    });
}

export function validarSelecaoRoteirizacao(params: {
  rota: TransporteRota | null | undefined;
  turno: string;
  inicioParadaId: string;
  fimParadaId: string;
  paradasElegiveis: readonly ParadaOriginalRoteirizacao[];
}): { ok: boolean; erro?: string } {
  const { rota, turno, inicioParadaId, fimParadaId, paradasElegiveis } = params;
  if (!rota || !rota.ativa) {
    return { ok: false, erro: 'Selecione uma rota ativa para revisar o itinerário.' };
  }
  if (!(TURNOS_ROTEIRIZACAO as readonly string[]).includes(turno)) {
    return { ok: false, erro: 'Selecione um turno válido (Matutino, Vespertino ou Noturno).' };
  }
  if (!Array.isArray(rota.turnos) || !rota.turnos.includes(turno)) {
    return { ok: false, erro: `O turno ${turno} não está cadastrado na rota selecionada.` };
  }
  const n = paradasElegiveis.length;
  if (n < MIN_PARADAS_ROTEIRIZACAO) {
    return {
      ok: false,
      erro:
        n === 0
          ? 'Esta rota/turno não possui paradas ativas georreferenciadas. Cadastre ao menos 2 paradas para gerar uma prévia.'
          : 'Mínimo de 2 paradas ativas georreferenciadas exigido para calcular um itinerário (apenas 1 encontrada neste turno).',
    };
  }
  if (n > MAX_PARADAS_ROTEIRIZACAO) {
    return {
      ok: false,
      erro: `O limite operacional do piloto é de ${MAX_PARADAS_ROTEIRIZACAO} paradas por turno (${n} encontradas).`,
    };
  }
  if (!inicioParadaId || !fimParadaId) {
    return { ok: false, erro: 'Selecione as paradas de início e fim do trajeto.' };
  }
  if (inicioParadaId.toLowerCase() === fimParadaId.toLowerCase()) {
    return { ok: false, erro: 'A parada de início e a parada de fim devem ser distintas.' };
  }
  const ids = new Set(paradasElegiveis.map((p) => p.id));
  if (!ids.has(inicioParadaId) || !ids.has(fimParadaId)) {
    return { ok: false, erro: 'As paradas de início e fim precisam estar entre as paradas elegíveis do turno.' };
  }
  return { ok: true };
}

export function compararSequenciaParadas(
  paradasOriginais: readonly ParadaOriginalRoteirizacao[],
  paradasSugeridas: readonly ParadaPreviaRoteirizacao[],
): ComparacaoParadaRow[] {
  const posAnterior = new Map<string, { pos: number; valor: number; nome: string }>();
  paradasOriginais.forEach((p, idx) => {
    posAnterior.set(p.id, { pos: idx + 1, valor: p.ordem_rota, nome: p.nome });
  });

  const ordenadas = [...paradasSugeridas].sort((a, b) => a.ordem - b.ordem);
  const total = ordenadas.length;

  return ordenadas.map((item, idx) => {
    const prev = posAnterior.get(item.parada_id);
    const ordemPrevPos = prev ? prev.pos : idx + 1;
    const ordemPrevVal = prev ? prev.valor : item.ordem;
    const distVia = Math.round(Number(item.distancia_ate_via_metros || 0));
    const papel: 'INICIO' | 'FIM' | null = idx === 0 ? 'INICIO' : idx === total - 1 ? 'FIM' : null;
    return {
      parada_id: item.parada_id,
      nome: item.nome || prev?.nome || item.parada_id,
      ordem_anterior_pos: ordemPrevPos,
      ordem_anterior_valor: ordemPrevVal,
      ordem_sugerida: item.ordem,
      delta: ordemPrevPos - item.ordem,
      papel,
      distancia_ate_via_metros: distVia,
      alertaDistanciaVia: distVia > ALERTA_DISTANCIA_VIA_METROS,
    };
  });
}

export function montarPayloadAplicarOrdemRevisada(params: {
  selecao: SelecaoRoteirizacao;
  paradasOriginais: readonly ParadaOriginalRoteirizacao[];
  previa: PreviaRoteirizacaoResponse;
  observacao?: string | null;
}): PayloadAplicarOrdemRevisada {
  const obsTrim = String(params.observacao ?? '').trim().slice(0, MAX_OBSERVACAO_ROTEIRIZACAO);
  const paradasOrdenadas = [...params.previa.paradas].sort((a, b) => a.ordem - b.ordem);
  return {
    acao: 'APLICAR',
    confirmado: true,
    rota_id: params.selecao.rota_id,
    turno: params.selecao.turno,
    inicio_parada_id: params.selecao.inicio_parada_id,
    fim_parada_id: params.selecao.fim_parada_id,
    ordem_anterior: params.paradasOriginais.map((p) => ({
      parada_id: p.id,
      ordem_rota: p.ordem_rota,
      atualizado_em: p.atualizado_em,
    })),
    paradas: paradasOrdenadas.map((p, idx) => ({
      parada_id: p.parada_id,
      nome: p.nome,
      latitude: Number(p.latitude),
      longitude: Number(p.longitude),
      ordem: idx + 1,
      distancia_ate_via_metros: Math.round(Number(p.distancia_ate_via_metros || 0)),
    })),
    distancia_metros: Math.round(Number(params.previa.distancia_metros)),
    duracao_estimada_segundos: Math.round(Number(params.previa.duracao_estimada_segundos)),
    geometria: {
      type: 'LineString',
      coordinates: params.previa.geometria.coordinates.map(([lon, lat]) => [Number(lon), Number(lat)]),
    },
    observacao_operacional: obsTrim.length > 0 ? obsTrim : null,
  };
}

export function montarPayloadReverterOrdem(historicoId: string): PayloadReverterOrdem {
  return {
    acao: 'REVERTER',
    confirmado: true,
    historico_id: String(historicoId || '').trim(),
  };
}

export function formatarDistanciaMetros(metros: number | null | undefined): string {
  const val = Number(metros);
  if (!Number.isFinite(val) || val < 0) return '—';
  if (val < 1000) return `${Math.round(val)} m`;
  return `${(Math.round(val / 10) / 100).toFixed(2).replace('.', ',')} km`;
}

export function formatarDuracaoSegundos(segundos: number | null | undefined): string {
  const total = Math.round(Number(segundos));
  if (!Number.isFinite(total) || total < 0) return '—';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}min`;
  if (m > 0) return s > 0 ? `${m}min ${s}s` : `${m}min`;
  return `${s}s`;
}

export function traduzirErroRoteirizacao(
  err: { code?: string; message?: string; mensagem?: string; status?: number } | null | undefined,
  statusHttp?: number,
): string {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(statusHttp ?? err?.status ?? 0);
  const msgRaw = String(err?.mensagem || err?.message || '').trim();

  if (status === 429 || code === 'RATE_LIMIT') {
    return msgRaw || 'Limite temporário de consultas atingido. Aguarde alguns segundos antes de repetir.';
  }
  if (code === 'PT409' || status === 409) {
    return 'Cadastro alterado ou operação já revertida. Os dados serão recarregados para nova revisão.';
  }
  if (code === '23514') {
    return 'A nova sequência alteraria a ordem relativa de outro turno desta rota. Revise as paradas compartilhadas antes de aplicar.';
  }
  if (code === '42501' || status === 403) {
    return 'Seu perfil não possui permissão para executar esta operação no Transporte Escolar (exige transporte.ver e transporte.operar).';
  }
  if (code === '42883' || code === 'PGRST202') {
    return 'A gravação da ordem revisada está indisponível neste ambiente. A prévia, o descarte e a exportação em PDF continuam funcionando.';
  }
  if (code === '22023') {
    return msgRaw || 'Dados da revisão incompatíveis com o cadastro atual. Recarregue as paradas e tente novamente.';
  }
  if (status === 502 || status === 503 || code === 'ROTEADOR_INDISPONIVEL' || code === 'ROTEADOR_NAO_CONFIGURADO') {
    return msgRaw || 'O motor de roteirização está temporariamente indisponível. O cadastro manual permanece ativo.';
  }
  if (status === 401 || code === 'AUTH_REQUIRED') {
    return 'Sessão expirada. Entre novamente para consultar ou aplicar alterações.';
  }
  return msgRaw || 'Não foi possível concluir a operação de roteirização agora.';
}

/* ==========================================================================
   F17.2 — PINCEL DE ATENA: LOTAÇÃO DOCENTE ASSISTIDA (B6.3 — Mig 098)
   ========================================================================== */

export const TURNOS_ATENA = ['MATUTINO', 'VESPERTINO', 'NOTURNO', 'INTEGRAL'] as const;
export type TurnoAtena = (typeof TURNOS_ATENA)[number];

export const CARGA_DEMANDA_MIN = 2;
export const CARGA_DEMANDA_MAX = 40;
export const CARGA_LIMITE_PILOTO = 60;
export const MAX_CANDIDATOS_ATENA = 100;
export const MAX_BYTES_LOTE_ATENA = 131072;

export const MOTIVOS_BLOQUEIO_ATENA_LABELS: Record<string, string> = {
  CARGA_ACIMA_60H: 'Carga semanal acima de 60 h (parâmetro do piloto)',
  CHOQUE_TURNO: 'Choque de turno com a demanda (Integral ocupa manhã e tarde)',
  COMPONENTE_DIVERGENTE: 'Componente curricular divergente da demanda',
  ORIGEM_NAO_INFORMADA: 'Coordenadas de origem não informadas',
  DISTANCIA_FORA_DA_FAIXA: 'Distância calculada fora da faixa aceita',
  CONFERIR_VINCULO_DOCENTE: 'Conferir vínculo docente ou situação cadastral',
  VINCULO_NAO_LOCALIZADO: 'Vínculo não localizado ou fora da visibilidade do perfil',
};

export const ALERTAS_ATENA_LABELS: Record<string, string> = {
  NO_LIMITE_60H: 'No limite de 60 h semanais',
  JANELA_DECLARADA: 'Janela de horário declarada (−20 pts)',
};

export interface DemandaAtena {
  id: string;
  ano_letivo: number;
  codigo_inep: string;
  escola_id: string;
  componente_curricular: string;
  turno: TurnoAtena;
  carga_horaria_semanal: number;
  status_demanda: string;
  ultima_simulacao_id: string | null;
  criada_em?: string;
}

export interface CandidatoAtenaInput {
  servidor_id: string;
  nome_exibicao_local?: string;
  componente_curricular: string;
  carga_atual_smeb: number;
  carga_externa_declarada: number;
  turnos_ocupados: TurnoAtena[];
  tem_janela: boolean;
  latitude_origem: number | null;
  longitude_origem: number | null;
}

/** Exatamente as 8 chaves aceitas pela migração 098. */
export interface CandidatoAtenaPayload {
  servidor_id: string;
  componente_curricular: string;
  carga_atual_smeb: number;
  carga_externa_declarada: number;
  turnos_ocupados: TurnoAtena[];
  tem_janela: boolean;
  latitude_origem: number | null;
  longitude_origem: number | null;
}

export interface PropostaAtena {
  id: string;
  servidor_id: string;
  nome_servidor: string;
  carga_atual_smeb: number;
  carga_externa_declarada: number;
  carga_total: number;
  turnos_ocupados: TurnoAtena[];
  tem_janela: boolean;
  distancia_km: number;
  score_compatibilidade: number;
  pontos: {
    proximidade: number;
    horario: number;
    margem: number;
  };
  alertas_restricao: string[];
  status_proposta: string;
}

export interface BloqueadoAtena {
  servidor_id: string;
  motivos: string[];
}

export interface RodadaAtenaResponse {
  demanda_id: string;
  simulacao_id: string | null;
  propostas: PropostaAtena[];
  bloqueados: BloqueadoAtena[] | null;
  modo: 'SIMULACAO' | 'CONSULTA';
}

export interface AcessoAtenaInfo {
  permitido: boolean;
  somenteAtivos: boolean;
  requerMfaAal2: boolean;
  motivo?: string;
}

const UUID_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const INEP_REGEX = /^[0-9]{8}$/;

export function avaliarAcessoAtena(ctx: ContextoAcessoAtual | null | undefined): AcessoAtenaInfo {
  if (!ctx || !ctx.autenticado || !ctx.ativo) {
    return {
      permitido: false,
      somenteAtivos: true,
      requerMfaAal2: false,
      motivo: 'Entre com uma conta ativa para acessar o simulador de lotação.',
    };
  }
  const temServidoresVer = ctx.isModerador || ctx.permissoes.includes('servidores.ver');
  if (!temServidoresVer) {
    return {
      permitido: false,
      somenteAtivos: true,
      requerMfaAal2: Boolean(ctx.requerMfa),
      motivo: 'Permissão servidores.ver necessária para acessar o simulador de lotação.',
    };
  }
  const isRh = ctx.setorCodigo === 'RECURSOS_HUMANOS';
  const isGab = ctx.setorCodigo === 'GABINETE' || ctx.isGabinete;
  const isMod = ctx.setorCodigo === 'MODERADOR' || ctx.isModerador;
  const isPedEnc = ctx.setorCodigo === 'PEDAGOGICO' && ctx.cargoSetor === 'ENCARREGADO';

  if (!isRh && !isGab && !isMod && !isPedEnc) {
    return {
      permitido: false,
      somenteAtivos: true,
      requerMfaAal2: Boolean(ctx.requerMfa),
      motivo: 'Acesso restrito a RH, Gabinete e Encarregado do Pedagógico.',
    };
  }

  return {
    permitido: true,
    somenteAtivos: isPedEnc && !isRh && !isGab && !isMod,
    requerMfaAal2: isGab || isMod || (isRh && ctx.cargoSetor === 'ENCARREGADO'),
  };
}

export function validarNovaDemandaAtena(input: {
  ano_letivo: unknown;
  codigo_inep: unknown;
  componente_curricular: unknown;
  turno: unknown;
  carga_horaria_semanal: unknown;
}): {
  ok: boolean;
  erro?: string;
  payload?: {
    p_ano_letivo: number;
    p_codigo_inep: string;
    p_componente_curricular: string;
    p_turno: TurnoAtena;
    p_carga_horaria_semanal: number;
  };
} {
  const ano = Number(input.ano_letivo);
  if (!Number.isInteger(ano) || ano < 2000 || ano > 9999) {
    return { ok: false, erro: 'Informe um ano letivo válido entre 2000 e 9999.' };
  }
  const inep = String(input.codigo_inep ?? '').trim();
  if (!INEP_REGEX.test(inep)) {
    return { ok: false, erro: 'O código INEP deve conter exatamente 8 dígitos numéricos (incluindo zeros iniciais).' };
  }
  const componente = String(input.componente_curricular ?? '').trim();
  if (componente.length < 1 || componente.length > 120) {
    return { ok: false, erro: 'Informe o componente curricular (1 a 120 caracteres).' };
  }
  const turno = String(input.turno ?? '').trim().toUpperCase();
  if (!(TURNOS_ATENA as readonly string[]).includes(turno)) {
    return { ok: false, erro: 'Selecione um turno válido (Matutino, Vespertino, Noturno ou Integral).' };
  }
  const carga = Number(input.carga_horaria_semanal);
  if (!Number.isInteger(carga) || carga < CARGA_DEMANDA_MIN || carga > CARGA_DEMANDA_MAX) {
    return { ok: false, erro: `A carga semanal da demanda deve ser um inteiro entre ${CARGA_DEMANDA_MIN} e ${CARGA_DEMANDA_MAX} h.` };
  }
  return {
    ok: true,
    payload: {
      p_ano_letivo: ano,
      p_codigo_inep: inep,
      p_componente_curricular: componente,
      p_turno: turno as TurnoAtena,
      p_carga_horaria_semanal: carga,
    },
  };
}

export function montarLoteCandidatosAtena(itens: readonly CandidatoAtenaInput[]): {
  ok: boolean;
  erro?: string;
  candidatos?: CandidatoAtenaPayload[];
} {
  if (!Array.isArray(itens) || itens.length < 1 || itens.length > MAX_CANDIDATOS_ATENA) {
    return {
      ok: false,
      erro: `Indique de 1 a ${MAX_CANDIDATOS_ATENA} vínculos docentes por rodada de simulação.`,
    };
  }

  const vistos = new Set<string>();
  const candidatos: CandidatoAtenaPayload[] = [];

  for (let i = 0; i < itens.length; i++) {
    const raw = itens[i];
    const rotulo = raw.nome_exibicao_local ? `"${raw.nome_exibicao_local}"` : `#${i + 1}`;
    const sid = String(raw.servidor_id ?? '').trim();
    if (!UUID_REGEX.test(sid)) {
      return { ok: false, erro: `Candidato ${rotulo}: selecione um vínculo válido do cadastro de servidores (UUID).` };
    }
    const sidLower = sid.toLowerCase();
    if (vistos.has(sidLower)) {
      return { ok: false, erro: `Candidato ${rotulo} repetido no lote. Indique cada vínculo uma única vez.` };
    }
    vistos.add(sidLower);

    const componente = String(raw.componente_curricular ?? '').trim();
    if (componente.length < 1 || componente.length > 120) {
      return { ok: false, erro: `Candidato ${rotulo}: informe o componente curricular (1 a 120 caracteres).` };
    }

    const smeb = Number(raw.carga_atual_smeb);
    const externa = Number(raw.carga_externa_declarada);
    if (!Number.isInteger(smeb) || smeb < 0 || !Number.isInteger(externa) || externa < 0 || smeb + externa > 168) {
      return { ok: false, erro: `Candidato ${rotulo}: informe cargas semanais inteiras válidas (0 a 168 h no total).` };
    }

    const turnosUnicos = Array.from(
      new Set(
        (Array.isArray(raw.turnos_ocupados) ? raw.turnos_ocupados : [])
          .map((t: unknown) => String(t).trim().toUpperCase())
          .filter((t: string) => (TURNOS_ATENA as readonly string[]).includes(t)),
      ),
    ) as TurnoAtena[];

    const temCarga = smeb + externa > 0;
    if (temCarga && turnosUnicos.length === 0) {
      return {
        ok: false,
        erro: `Candidato ${rotulo}: cargas positivas exigem ao menos um turno ocupado.`,
      };
    }
    if (!temCarga && turnosUnicos.length > 0) {
      return {
        ok: false,
        erro: `Candidato ${rotulo}: com carga ocupada zero, mantenha os turnos ocupados vazios.`,
      };
    }

    const hasLat = raw.latitude_origem !== null && raw.latitude_origem !== undefined;
    const hasLon = raw.longitude_origem !== null && raw.longitude_origem !== undefined;
    if (hasLat !== hasLon) {
      return {
        ok: false,
        erro: `Candidato ${rotulo}: informe latitude e longitude juntas ou deixe ambas em branco.`,
      };
    }

    let lat: number | null = null;
    let lon: number | null = null;
    if (hasLat && hasLon) {
      lat = Number(raw.latitude_origem);
      lon = Number(raw.longitude_origem);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        return { ok: false, erro: `Candidato ${rotulo}: coordenadas de origem fora da faixa válida.` };
      }
    }

    candidatos.push({
      servidor_id: sid,
      componente_curricular: componente,
      carga_atual_smeb: smeb,
      carga_externa_declarada: externa,
      turnos_ocupados: turnosUnicos,
      tem_janela: Boolean(raw.tem_janela),
      latitude_origem: lat,
      longitude_origem: lon,
    });
  }

  const serialized = JSON.stringify(candidatos);
  const bytes = new TextEncoder().encode(serialized).byteLength;
  if (bytes > MAX_BYTES_LOTE_ATENA) {
    return { ok: false, erro: `O lote excede o limite de 128 KiB (${Math.round(bytes / 1024)} KiB). Reduza o número de candidatos.` };
  }

  return { ok: true, candidatos };
}

export const ATENA_SERVIDORES_PAGE_SIZE = 50;
export const ATENA_DEMANDAS_PAGE_SIZE = 25;

export interface TermoBuscaAtena {
  raw: string;
  tipo: 'vazio' | 'uuid' | 'inep' | 'ano' | 'texto';
  valor: string;
}

export function normalizarTermoBuscaAtena(termo: string): TermoBuscaAtena {
  const raw = String(termo ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return { raw: '', tipo: 'vazio', valor: '' };
  if (UUID_REGEX.test(raw)) return { raw, tipo: 'uuid', valor: raw.toLowerCase() };
  if (/^[0-9]{8}$/.test(raw)) return { raw, tipo: 'inep', valor: raw };
  if (/^[0-9]{4}$/.test(raw)) return { raw, tipo: 'ano', valor: raw };
  const limpo = raw.replace(/[%_*(),\\]/g, '').trim().replace(/\s+/g, ' ');
  if (!limpo) return { raw, tipo: 'vazio', valor: '' };
  return { raw, tipo: 'texto', valor: limpo };
}

export function formatarRotuloServidorAtena(s: {
  id: string;
  nome: string;
  cargo?: string | null;
  status?: string | null;
}): string {
  const idCurto = String(s.id || '').slice(0, 8);
  return `${s.nome} — ${s.cargo || 'Sem cargo'} [${s.status || '—'}] · ID ${idCurto}`;
}

export function calcularJanelaPaginacaoAtena(
  pagina: number,
  pageSize: number,
): { paginaSegura: number; from: number; to: number } {
  const tamanhoSeguro = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 1;
  const paginaSegura = Number.isInteger(pagina) && pagina > 0 ? pagina : 0;
  const from = paginaSegura * tamanhoSeguro;
  // Solicita pageSize + 1 itens via .range(from, to) para detectar próxima página sem COUNT(*) em 26k linhas.
  const to = from + tamanhoSeguro;
  return { paginaSegura, from, to };
}

export function fatiarPaginaAtena<T>(rows: T[], pageSize: number): { itens: T[]; temProxima: boolean } {
  const lista = Array.isArray(rows) ? rows : [];
  const tamanhoSeguro = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 1;
  const temProxima = lista.length > tamanhoSeguro;
  return { itens: temProxima ? lista.slice(0, tamanhoSeguro) : lista, temProxima };
}

export function rotuloMotivoBloqueioAtena(codigo: string): string {
  return MOTIVOS_BLOQUEIO_ATENA_LABELS[codigo] || codigo;
}

export function rotuloAlertaAtena(codigo: string): string {
  return ALERTAS_ATENA_LABELS[codigo] || codigo;
}

export function traduzirErroAtena(
  err: { code?: string; message?: string; mensagem?: string; status?: number } | null | undefined,
): string {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(err?.status ?? 0);
  const msgRaw = String(err?.mensagem || err?.message || '').trim();

  if (code === '42501' || status === 403) {
    return 'Acesso negado à lotação docente. Verifique se seu setor/cargo tem acesso (RH, Gabinete ou Encarregado do Pedagógico com servidores.ver) e se a sessão está com MFA (AAL2) quando exigido.';
  }
  if (code === '42883' || code === 'PGRST202') {
    return 'A função de simulação (migração 098) ainda não está disponível neste ambiente.';
  }
  if (code === 'PT409' || status === 409) {
    return 'A demanda não está disponível para simulação ou o vínculo escola/INEP foi alterado. Recarregue as demandas.';
  }
  if (code === '22023') {
    return msgRaw || 'Confira ano, INEP (8 dígitos), componente, turno, cargas e eventual vínculo repetido.';
  }
  if (status === 401) {
    return 'Sessão expirada. Entre novamente para continuar.';
  }
  return msgRaw || 'Não foi possível concluir a operação no Pincel de Atena.';
}
