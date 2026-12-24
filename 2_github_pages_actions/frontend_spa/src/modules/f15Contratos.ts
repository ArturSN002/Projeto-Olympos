/**
 * Onda F15 (Ciclo 03 Frontend) — Contratos e Helpers Puros:
 * Interação 6: Chamados ↔ Almoxarifado e Inventário
 *
 * Invariantes obrigatórios:
 * 1) Estado tripartite de materiais no chamado:
 *    - FALTA_ESTOQUE (Em Falta) ≠ RESERVADO (Reservado p/ Chamado) ≠ SAIDA_EFETIVADA (Saída Física Confirmada).
 * 2) Saldo disponível de consumíveis:
 *    - saldo_disponivel = max(0, saldo_atual_deposito - saldo_reservado_deposito).
 * 3) Proibição de baixa patrimonial prematura:
 *    - Vincular item defeituoso ao chamado move apenas para EM_MANUTENCAO com status_confirmacao = PENDENTE_CONFIRMACAO.
 *    - Baixa definitiva (BAIXA_CONFIRMADA / BAIXADO) exige confirmação separada com laudo por perfil com inventario.baixar_ajustar.
 *
 * Módulo puro sem dependência de DOM para garantir testabilidade unitária.
 */

export type MaterialChamadoStatus =
  | 'FALTA_ESTOQUE'
  | 'RESERVADO'
  | 'SAIDA_EFETIVADA'
  | 'CANCELADO';

export type TrocaPatrimonialConfirmacaoStatus =
  | 'PENDENTE_CONFIRMACAO'
  | 'BAIXA_CONFIRMADA'
  | 'RETORNADO_ESTOQUE'
  | 'CANCELADA';

export type TrocaPatrimonialDesfecho =
  | 'CONFIRMAR_BAIXA'
  | 'RETORNAR_ESTOQUE'
  | 'CANCELAR';

export interface LoteSaldoInput {
  id?: string;
  saldo_atual_deposito?: number | string | null;
  saldo_reservado_deposito?: number | string | null;
  estoque_minimo?: number | string | null;
  unidade_medida?: string | null;
}

export interface SaldoDisponivelLote {
  saldo_fisico: number;
  saldo_reservado: number;
  saldo_disponivel: number;
  estoque_minimo: number;
  abaixo_minimo: boolean;
}

export interface ChamadoMaterialRegistro {
  id: string;
  pendencia_id: number | string;
  lote_id: string;
  codigo_lote?: string | null;
  nome_item?: string | null;
  unidade_medida?: string | null;
  quantidade_solicitada: number;
  quantidade_reservada: number;
  quantidade_entregue?: number | null;
  status_material: MaterialChamadoStatus;
  remessa_codigo?: string | null;
  movimentacao_id?: string | null;
  recebido_por_nome?: string | null;
  observacao?: string | null;
  solicitado_em?: string | null;
  efetivado_em?: string | null;
}

export interface ResumoMateriaisChamado {
  em_falta: ChamadoMaterialRegistro[];
  reservados: ChamadoMaterialRegistro[];
  saidas_efetivadas: ChamadoMaterialRegistro[];
  cancelados: ChamadoMaterialRegistro[];
  totais: {
    em_falta: number;
    reservados: number;
    saidas_efetivadas: number;
    total_ativos: number;
  };
}

export interface ChamadoTrocaPatrimonialRegistro {
  id: string;
  pendencia_id: number | string;
  codigo_inep?: string | null;
  escola_id?: string | null;
  escola_nome?: string | null;
  item_defeituoso_id: string;
  item_defeituoso_codigo?: string | null;
  item_defeituoso_nome?: string | null;
  item_substituto_id?: string | null;
  item_substituto_codigo?: string | null;
  item_substituto_nome?: string | null;
  status_confirmacao: TrocaPatrimonialConfirmacaoStatus;
  motivo_troca?: string | null;
  laudo_tecnico?: string | null;
  confirmado_por?: string | null;
  confirmado_em?: string | null;
  criado_em?: string | null;
}

export interface VinculoTrocaInput {
  itemDefeituosoId: string;
  itemDefeituosoStatus: string;
  itemSubstitutoId?: string | null;
  itemSubstitutoStatus?: string | null;
  motivo: string;
}

export interface VinculoTrocaValidacao {
  valido: boolean;
  erro?: string;
  statusIntermediarioDefeituoso: 'EM_MANUTENCAO';
  statusConfirmacaoInicial: 'PENDENTE_CONFIRMACAO';
}

export interface F15ErroTraduzido {
  code: string;
  mensagem: string;
  backendPendente?: boolean;
  duplicado?: boolean;
}

export function calcularSaldoDisponivelLote(lote: LoteSaldoInput | null | undefined): SaldoDisponivelLote {
  const fisicoRaw = Number(lote?.saldo_atual_deposito ?? 0);
  const reservadoRaw = Number(lote?.saldo_reservado_deposito ?? 0);
  const minimoRaw = Number(lote?.estoque_minimo ?? 0);

  const saldo_fisico = Number.isFinite(fisicoRaw) ? Math.max(0, fisicoRaw) : 0;
  const saldo_reservado = Number.isFinite(reservadoRaw) ? Math.max(0, reservadoRaw) : 0;
  const saldo_disponivel = Math.max(0, saldo_fisico - saldo_reservado);
  const estoque_minimo = Number.isFinite(minimoRaw) ? Math.max(0, minimoRaw) : 0;

  return {
    saldo_fisico,
    saldo_reservado,
    saldo_disponivel,
    estoque_minimo,
    abaixo_minimo: saldo_disponivel <= estoque_minimo,
  };
}

export function classificarDisponibilidadeMaterial(
  saldoDisponivel: number,
  quantidadeSolicitada: number,
): {
  statusPrevisto: 'RESERVADO' | 'FALTA_ESTOQUE';
  quantidadeReservada: number;
  quantidadeEmFalta: number;
  resumo: string;
} {
  const disp = Number.isFinite(saldoDisponivel) ? Math.max(0, Math.floor(saldoDisponivel)) : 0;
  const qtd = Number.isFinite(quantidadeSolicitada) ? Math.max(0, Math.floor(quantidadeSolicitada)) : 0;

  if (qtd <= 0) {
    return {
      statusPrevisto: 'FALTA_ESTOQUE',
      quantidadeReservada: 0,
      quantidadeEmFalta: 0,
      resumo: 'Informe uma quantidade maior que zero.',
    };
  }

  if (disp >= qtd) {
    return {
      statusPrevisto: 'RESERVADO',
      quantidadeReservada: qtd,
      quantidadeEmFalta: 0,
      resumo: `Será reservado (${qtd}) sem dar saída física antes da entrega.`,
    };
  }

  return {
    statusPrevisto: 'FALTA_ESTOQUE',
    quantidadeReservada: 0,
    quantidadeEmFalta: Math.max(0, qtd - disp),
    resumo:
      disp === 0
        ? `Em falta no almoxarifado (disponível: 0; solicitado: ${qtd}).`
        : `Saldo disponível insuficiente (${disp} disponível para ${qtd} solicitado): será registrado em falta.`,
  };
}

export function resumirMateriaisChamado(
  registros: ChamadoMaterialRegistro[] | null | undefined,
): ResumoMateriaisChamado {
  const lista = Array.isArray(registros) ? registros : [];
  const em_falta: ChamadoMaterialRegistro[] = [];
  const reservados: ChamadoMaterialRegistro[] = [];
  const saidas_efetivadas: ChamadoMaterialRegistro[] = [];
  const cancelados: ChamadoMaterialRegistro[] = [];

  for (const r of lista) {
    const st = String(r.status_material || '').toUpperCase();
    if (st === 'FALTA_ESTOQUE') em_falta.push(r);
    else if (st === 'RESERVADO') reservados.push(r);
    else if (st === 'SAIDA_EFETIVADA') saidas_efetivadas.push(r);
    else cancelados.push(r);
  }

  return {
    em_falta,
    reservados,
    saidas_efetivadas,
    cancelados,
    totais: {
      em_falta: em_falta.length,
      reservados: reservados.length,
      saidas_efetivadas: saidas_efetivadas.length,
      total_ativos: em_falta.length + reservados.length + saidas_efetivadas.length,
    },
  };
}

export function validarVinculoTrocaPatrimonial(input: VinculoTrocaInput): VinculoTrocaValidacao {
  const defId = String(input.itemDefeituosoId || '').trim();
  const defStatus = String(input.itemDefeituosoStatus || '').toUpperCase().trim();
  const subId = String(input.itemSubstitutoId || '').trim();
  const subStatus = String(input.itemSubstitutoStatus || '').toUpperCase().trim();
  const motivo = String(input.motivo || '').trim();

  const base = {
    statusIntermediarioDefeituoso: 'EM_MANUTENCAO' as const,
    statusConfirmacaoInicial: 'PENDENTE_CONFIRMACAO' as const,
  };

  if (!defId) {
    return { valido: false, erro: 'Selecione o equipamento defeituoso vinculado à escola.', ...base };
  }
  if (defStatus === 'BAIXADO') {
    return { valido: false, erro: 'Este bem já possui baixa patrimonial definitiva e não pode abrir nova troca.', ...base };
  }
  if (subId && subId === defId) {
    return { valido: false, erro: 'O equipamento substituto deve ser diferente do equipamento defeituoso.', ...base };
  }
  if (subId && subStatus !== 'EM_ESTOQUE') {
    return { valido: false, erro: 'Apenas bens com status Em Estoque no depósito podem ser alocados como substitutos.', ...base };
  }
  if (motivo.length < 5) {
    return { valido: false, erro: 'Descreva o motivo técnico da troca ou recolhimento (mínimo 5 caracteres).', ...base };
  }

  return { valido: true, ...base };
}

export function podeConfirmarDesfechoPatrimonial(
  temPermBaixarAjustar: boolean,
  statusConfirmacao: string | null | undefined,
): boolean {
  return Boolean(temPermBaixarAjustar) && String(statusConfirmacao || '').toUpperCase().trim() === 'PENDENTE_CONFIRMACAO';
}

export function labelStatusMaterialChamado(status: MaterialChamadoStatus | string): string {
  switch (String(status || '').toUpperCase()) {
    case 'FALTA_ESTOQUE':
      return 'Em Falta';
    case 'RESERVADO':
      return 'Reservado p/ Chamado';
    case 'SAIDA_EFETIVADA':
      return 'Saída Efetivada';
    case 'CANCELADO':
      return 'Cancelado';
    default:
      return String(status || '—');
  }
}

export function labelStatusTrocaPatrimonial(status: TrocaPatrimonialConfirmacaoStatus | string): string {
  switch (String(status || '').toUpperCase()) {
    case 'PENDENTE_CONFIRMACAO':
      return 'Pendente de Confirmação';
    case 'BAIXA_CONFIRMADA':
      return 'Baixa Confirmada';
    case 'RETORNADO_ESTOQUE':
      return 'Retornado ao Estoque';
    case 'CANCELADA':
      return 'Cancelada';
    default:
      return String(status || '—');
  }
}

export function traduzirErroSqlB4(
  err: unknown,
  contexto: 'materiais' | 'saida' | 'troca' | 'desfecho' = 'materiais',
): F15ErroTraduzido {
  const obj = (err && typeof err === 'object' ? err : {}) as { code?: unknown; message?: unknown };
  const code = String(obj.code || '').toUpperCase().trim();
  const message = String(obj.message || '');

  if (code === '42883' || code === '42P01' || code === 'PGRST202' || code === 'PGRST205') {
    return {
      code: code || 'BACKEND_B4_PENDENTE',
      backendPendente: true,
      mensagem:
        contexto === 'troca' || contexto === 'desfecho'
          ? 'Vínculo de trocas patrimoniais aguarda aplicação da Onda B4 (migração 093) no banco.'
          : 'Reservas e baixas de almoxarifado por chamado aguardam aplicação da Onda B4 (migração 092) no banco.',
    };
  }
  if (code === '42501') {
    return {
      code,
      mensagem:
        contexto === 'desfecho'
          ? 'Apenas perfis com permissão de baixa patrimonial (inventario.baixar_ajustar) podem confirmar este desfecho.'
          : 'Seu perfil atual não possui permissão para executar esta operação de almoxarifado/patrimônio.',
    };
  }
  if (code === '23505') {
    return {
      code,
      duplicado: true,
      mensagem: 'Já existe um registro ativo equivalente vinculado a este chamado.',
    };
  }
  if (code === '40001') {
    return {
      code,
      mensagem: 'O saldo ou status do bem foi alterado simultaneamente por outro operador. Atualize e tente novamente.',
    };
  }
  if (code === '23514' || code === '22023' || code === '23503') {
    return {
      code,
      mensagem: message || 'Revise os campos obrigatórios, quantidades e o estado atual dos bens selecionados.',
    };
  }
  if (code === 'P0002') {
    return {
      code,
      mensagem: 'Chamado, lote ou bem patrimonial não encontrado no banco de dados.',
    };
  }
  return {
    code: code || 'ERRO_GENERICO',
    mensagem: message || 'Não foi possível concluir a operação no momento.',
  };
}
