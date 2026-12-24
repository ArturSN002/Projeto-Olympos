import { describe, expect, it } from 'vitest';
import {
  calcularSaldoDisponivelLote,
  classificarDisponibilidadeMaterial,
  labelStatusMaterialChamado,
  labelStatusTrocaPatrimonial,
  podeConfirmarDesfechoPatrimonial,
  resumirMateriaisChamado,
  traduzirErroSqlB4,
  validarVinculoTrocaPatrimonial,
} from './f15Contratos';

describe('f15Contratos (Ciclo 03 — Onda F15)', () => {
  it('calcula saldo disponível subtraindo reservas e baseia alerta no disponível', () => {
    expect(
      calcularSaldoDisponivelLote({
        saldo_atual_deposito: 10,
        saldo_reservado_deposito: 4,
        estoque_minimo: 6,
      }),
    ).toEqual({
      saldo_fisico: 10,
      saldo_reservado: 4,
      saldo_disponivel: 6,
      estoque_minimo: 6,
      abaixo_minimo: true,
    });

    // Nunca retorna negativo mesmo com inconsistência transitória
    expect(
      calcularSaldoDisponivelLote({
        saldo_atual_deposito: 2,
        saldo_reservado_deposito: 5,
        estoque_minimo: 1,
      }).saldo_disponivel,
    ).toBe(0);
  });

  it('classifica disponibilidade entre RESERVADO e FALTA_ESTOQUE', () => {
    expect(classificarDisponibilidadeMaterial(8, 3)).toMatchObject({
      statusPrevisto: 'RESERVADO',
      quantidadeReservada: 3,
      quantidadeEmFalta: 0,
    });
    expect(classificarDisponibilidadeMaterial(2, 5)).toMatchObject({
      statusPrevisto: 'FALTA_ESTOQUE',
      quantidadeReservada: 0,
      quantidadeEmFalta: 3,
    });
    expect(classificarDisponibilidadeMaterial(0, 1)).toMatchObject({
      statusPrevisto: 'FALTA_ESTOQUE',
      quantidadeReservada: 0,
      quantidadeEmFalta: 1,
    });
  });

  it('resume materiais do chamado separando os 3 estados ativos', () => {
    const res = resumirMateriaisChamado([
      {
        id: 'm1',
        pendencia_id: 1,
        lote_id: 'l1',
        quantidade_solicitada: 4,
        quantidade_reservada: 0,
        status_material: 'FALTA_ESTOQUE',
      },
      {
        id: 'm2',
        pendencia_id: 1,
        lote_id: 'l2',
        quantidade_solicitada: 2,
        quantidade_reservada: 2,
        status_material: 'RESERVADO',
      },
      {
        id: 'm3',
        pendencia_id: 1,
        lote_id: 'l3',
        quantidade_solicitada: 3,
        quantidade_reservada: 0,
        quantidade_entregue: 3,
        status_material: 'SAIDA_EFETIVADA',
        remessa_codigo: 'REM-2026-0001',
      },
      {
        id: 'm4',
        pendencia_id: 1,
        lote_id: 'l4',
        quantidade_solicitada: 1,
        quantidade_reservada: 0,
        status_material: 'CANCELADO',
      },
    ]);

    expect(res.totais).toEqual({
      em_falta: 1,
      reservados: 1,
      saidas_efetivadas: 1,
      total_ativos: 3,
    });
    expect(res.saidas_efetivadas[0].remessa_codigo).toBe('REM-2026-0001');
  });

  it('impede baixa prematura e valida vínculo de troca patrimonial', () => {
    expect(
      validarVinculoTrocaPatrimonial({
        itemDefeituosoId: 'it-1',
        itemDefeituosoStatus: 'ALOCADO',
        itemSubstitutoId: 'it-1',
        itemSubstitutoStatus: 'EM_ESTOQUE',
        motivo: 'Placa queimada',
      }).valido,
    ).toBe(false);

    expect(
      validarVinculoTrocaPatrimonial({
        itemDefeituosoId: 'it-1',
        itemDefeituosoStatus: 'BAIXADO',
        motivo: 'Já baixado',
      }).valido,
    ).toBe(false);

    expect(
      validarVinculoTrocaPatrimonial({
        itemDefeituosoId: 'it-1',
        itemDefeituosoStatus: 'ALOCADO',
        itemSubstitutoId: 'it-2',
        itemSubstitutoStatus: 'ALOCADO',
        motivo: 'Substituto já em uso',
      }).valido,
    ).toBe(false);

    const ok = validarVinculoTrocaPatrimonial({
      itemDefeituosoId: 'it-1',
      itemDefeituosoStatus: 'ALOCADO',
      itemSubstitutoId: 'it-2',
      itemSubstitutoStatus: 'EM_ESTOQUE',
      motivo: 'Compressora sem partida após descarga elétrica',
    });
    expect(ok.valido).toBe(true);
    expect(ok.statusIntermediarioDefeituoso).toBe('EM_MANUTENCAO');
    expect(ok.statusConfirmacaoInicial).toBe('PENDENTE_CONFIRMACAO');
  });

  it('restringe confirmação de desfecho à permissão inventario.baixar_ajustar e status pendente', () => {
    expect(podeConfirmarDesfechoPatrimonial(true, 'PENDENTE_CONFIRMACAO')).toBe(true);
    expect(podeConfirmarDesfechoPatrimonial(false, 'PENDENTE_CONFIRMACAO')).toBe(false);
    expect(podeConfirmarDesfechoPatrimonial(true, 'BAIXA_CONFIRMADA')).toBe(false);
  });

  it('formata rótulos e traduz erros SQL/PostgREST esperados da Onda B4', () => {
    expect(labelStatusMaterialChamado('FALTA_ESTOQUE')).toBe('Em Falta');
    expect(labelStatusMaterialChamado('RESERVADO')).toBe('Reservado p/ Chamado');
    expect(labelStatusMaterialChamado('SAIDA_EFETIVADA')).toBe('Saída Efetivada');
    expect(labelStatusTrocaPatrimonial('PENDENTE_CONFIRMACAO')).toBe('Pendente de Confirmação');
    expect(traduzirErroSqlB4({ code: 'PGRST205' }, 'materiais').backendPendente).toBe(true);
    expect(traduzirErroSqlB4({ code: '42883' }, 'troca').mensagem).toContain('093');
    expect(traduzirErroSqlB4({ code: '42501' }, 'desfecho').mensagem).toContain('inventario.baixar_ajustar');
  });
});
