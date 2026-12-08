/**
 * Onda F13 (Ciclo 01 Frontend) — Contratos e Helpers Puros:
 * 1) Ficha Escola 360 (INEP + fallback esc_000) & Abertura Rápida de Manutenção
 * 2) Protocolo de Ofícios Recebidos ↔ Chamados (1:N) & Minuta em Rascunho PR/2018
 */

export const ESCOLA360_PREFILL_STORAGE_KEY = 'olympos_escola360_prefill_chamado';

export interface FichaEscola360Cadastro {
  id: string;
  inep?: string | null;
  nome: string;
  categoria?: string | null;
  rede?: string | null;
  zona?: string | null;
  endereco?: string | null;
  bairro_distrito?: string | null;
  diretor?: string | null;
  telefone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  segmentos?: string[] | null;
}

export interface FichaEscola360ChamadoItem {
  id: number;
  numero_protocolo?: string | null;
  status: string;
  assunto_tipo?: string | null;
  sla_estimado_entrega?: string | null;
  atualizado_em?: string | null;
}

export interface FichaEscola360InventarioResumo {
  total: number;
  por_categoria_estado: Array<{
    categoria: string;
    estado_conservacao: string;
    total: number;
  }>;
}

export interface FichaEscola360RotaVigente {
  id: string;
  codigo: string;
  nome: string;
}

export interface FichaEscola360Response {
  cadastro: FichaEscola360Cadastro;
  manutencao: {
    por_status: Record<string, number>;
    ultimos: FichaEscola360ChamadoItem[];
  };
  inventario_resumo: FichaEscola360InventarioResumo | null;
  rotas_vigentes: FichaEscola360RotaVigente[];
}

export interface EscolaManutencaoPrefill {
  escola_id: string;
  codigo_inep: string | null;
  nome: string;
  endereco?: string | null;
  bairro_distrito?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  categoria_operacional: 'MANUTENCAO_ESCOLAR';
  setor_sugerido?: string;
}

export interface ProtocoloEntradaRow {
  id: string;
  numero_protocolo_entrada: string;
  numero_oficio_origem: string;
  orgao_remetente: string;
  data_recebimento: string;
  assunto: string;
  resumo_demanda?: string | null;
  drive_file_id?: string | null;
  drive_url?: string | null;
  setor_destino_codigo: string;
  codigos_inep_envolvidos: string[];
  status_protocolo: string;
  rascunho_resposta_md?: string | null;
  oficio_resposta_id?: number | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface ProtocoloAbrirPayload {
  numero_protocolo_entrada: string;
  numero_oficio_origem: string;
  orgao_remetente: string;
  data_recebimento?: string;
  assunto: string;
  resumo_demanda?: string;
  drive_file_id?: string;
  drive_url?: string;
  setor_destino_codigo: string;
  categoria_operacional?: 'GERAL' | 'MANUTENCAO_ESCOLAR' | 'PRAZO_NORMATIVO' | 'DIARIO_OFICIAL' | 'PATRIMONIO_ESTOQUE';
  codigos_inep_envolvidos: string[];
}

export interface ProtocoloAbrirResponse {
  protocolo_entrada_id: string;
  numero_protocolo_entrada: string;
  chamados: Array<{
    id: number;
    codigo_inep: string;
    status: string;
  }>;
}

export interface ProtocoloAndamentoEscola {
  chamado_id: number;
  codigo_inep: string;
  escola: string;
  status: string;
  parecer_tecnico?: string | null;
  atualizado_em?: string | null;
  texto: string;
}

export interface ProtocoloMinutaResponse {
  modo: 'RASCUNHO';
  protocolo_entrada_id: string;
  destinatario_sugerido: string;
  assunto_sugerido: string;
  paragrafos_andamento_por_escola: ProtocoloAndamentoEscola[];
  pendencias_abertas_count: number;
}

export function normalizarCodigoInep(val: unknown): string | null {
  const digits = String(val ?? '').trim();
  return /^\d{8}$/.test(digits) ? digits : null;
}

export function montarArgsFichaEscola360(escola: {
  id?: string | null;
  inep?: string | null;
}):
  | {
      ok: true;
      args: { p_codigo_inep: string | null; p_escola_id: string | null };
      isSede: boolean;
    }
  | {
      ok: false;
      motivo: string;
      pendenteConferencia: true;
    } {
  const inep8 = normalizarCodigoInep(escola?.inep);
  if (inep8) {
    // Nunca enviar p_escola_id junto ao INEP para evitar conflitos de conciliação cadastral (ex.: esc_040)
    return {
      ok: true,
      args: { p_codigo_inep: inep8, p_escola_id: null },
      isSede: false
    };
  }

  const escolaId = String(escola?.id || '').trim();
  if (escolaId === 'esc_000') {
    return {
      ok: true,
      args: { p_codigo_inep: null, p_escola_id: 'esc_000' },
      isSede: true
    };
  }

  return {
    ok: false,
    motivo: 'Cadastro pendente de conferência na base da SMEB (código INEP ausente ou inválido).',
    pendenteConferencia: true
  };
}

export function traduzirErroSqlB2(
  err: { code?: string; message?: string; details?: string } | null | undefined,
  contexto: 'ficha' | 'protocolo' | 'minuta' | 'chamado'
): { mensagem: string; pendenteConferencia?: boolean } {
  const code = String(err?.code || '').trim().toUpperCase();
  const rawMsg = String(err?.message || '').trim();

  if (code === 'P0002') {
    if (contexto === 'ficha') {
      return {
        mensagem:
          'Cadastro pendente de conferência na base da SMEB: esta unidade ainda não foi localizada no banco oficial.',
        pendenteConferencia: true
      };
    }
    return {
      mensagem: 'Protocolo ou unidade escolar indisponível para esta consulta.'
    };
  }

  if (code === '22023') {
    return {
      mensagem:
        rawMsg ||
        'Confira os campos obrigatórios, a categoria operacional e os códigos INEP selecionados.'
    };
  }

  if (code === '42501') {
    if (contexto === 'minuta') {
      return {
        mensagem:
          'Seu perfil não possui visibilidade completa sobre todos os chamados deste protocolo para montar a minuta.'
      };
    }
    return {
      mensagem: rawMsg || 'Ação não autorizada para o seu perfil ou setor atual.'
    };
  }

  if (code === '23505') {
    if (contexto === 'protocolo') {
      return {
        mensagem:
          'Já existe um protocolo de entrada com este número utilizando dados divergentes.'
      };
    }
    return {
      mensagem: rawMsg || 'Registro duplicado detectado (código INEP ou número já cadastrado).'
    };
  }

  if (code === '23503' || code === '23514') {
    return {
      mensagem:
        rawMsg ||
        'Combinação inválida de unidade escolar, código INEP, setor de destino ou categoria.'
    };
  }

  return {
    mensagem: rawMsg || 'Não foi possível concluir a operação no servidor.'
  };
}

export function normalizarListaInepsProtocolo(ineps: readonly unknown[]): string[] {
  const unicos = new Set<string>();
  for (const item of ineps) {
    const norm = normalizarCodigoInep(item);
    if (norm) unicos.add(norm);
  }
  return Array.from(unicos).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function formatarDataCurtaBr(iso: unknown): string {
  const raw = String(iso || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString('pt-BR');
}

export function montarTextoMinutaPr2018(
  minuta: ProtocoloMinutaResponse,
  protocolo?: Partial<ProtocoloEntradaRow>
): string {
  const oficioOrigem = protocolo?.numero_oficio_origem || 'ofício recebido';
  const protoEntrada = protocolo?.numero_protocolo_entrada
    ? ` (Protocolo de Entrada ${protocolo.numero_protocolo_entrada})`
    : '';
  const itens = Array.isArray(minuta.paragrafos_andamento_por_escola)
    ? minuta.paragrafos_andamento_por_escola
    : [];

  const linhas: string[] = [
    `Em resposta ao ${oficioOrigem}${protoEntrada}, encaminhamos o andamento consolidado das demandas registradas por unidade escolar:`,
    ''
  ];

  if (itens.length === 0) {
    linhas.push('• Nenhum chamado vinculado foi retornado para este protocolo.');
  } else {
    itens.forEach((item, idx) => {
      const dataFmt = formatarDataCurtaBr(item.atualizado_em);
      const sufixoData = dataFmt ? ` (atualizado em ${dataFmt})` : '';
      const baseTexto =
        item.texto && item.texto.trim()
          ? item.texto.trim()
          : `${item.escola} — ${item.status}${item.parecer_tecnico ? `: ${item.parecer_tecnico}` : ''}`;
      linhas.push(`${idx + 1}. ${baseTexto} [INEP ${item.codigo_inep}]${sufixoData}.`);
    });
  }

  if (Number(minuta.pendencias_abertas_count || 0) > 0) {
    linhas.push('');
    linhas.push(
      `Observação para revisão interna: ainda constam ${minuta.pendencias_abertas_count} pendência(s) em aberto neste protocolo.`
    );
  }

  return linhas.join('\n').trim();
}
