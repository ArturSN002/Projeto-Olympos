import { describe, expect, it } from 'vitest';
import {
  montarArgsFichaEscola360,
  montarTextoMinutaPr2018,
  normalizarCodigoInep,
  normalizarListaInepsProtocolo,
  traduzirErroSqlB2
} from './f13Contratos';

describe('Onda F13 — Contratos puros Escola 360 & Protocolos 1:N', () => {
  it('normaliza código INEP de 8 dígitos e aplica regra esc_040 / esc_000', () => {
    expect(normalizarCodigoInep(' 24001234 ')).toBe('24001234');
    expect(normalizarCodigoInep('1234')).toBeNull();
    expect(normalizarCodigoInep('')).toBeNull();

    // Escola regular (inclusive esc_040 divergente): envia APENAS p_codigo_inep, p_escola_id = null
    expect(montarArgsFichaEscola360({ id: 'esc_040', inep: '24055511' })).toEqual({
      ok: true,
      args: { p_codigo_inep: '24055511', p_escola_id: null },
      isSede: false
    });

    // Sede SMEB (esc_000 sem INEP): fallback por p_escola_id
    expect(montarArgsFichaEscola360({ id: 'esc_000', inep: null })).toEqual({
      ok: true,
      args: { p_codigo_inep: null, p_escola_id: 'esc_000' },
      isSede: true
    });

    // Escola sem INEP diferente da Sede: pendente de conferência
    const inv = montarArgsFichaEscola360({ id: 'esc_099', inep: null });
    expect(inv.ok).toBe(false);
    if (!inv.ok) {
      expect(inv.pendenteConferencia).toBe(true);
      expect(inv.motivo).toContain('pendente de conferência');
    }
  });

  it('mapeia SQLSTATEs B2 (22023, P0002, 42501, 23505, 23503, 23514) para mensagens amigáveis', () => {
    const p0002Ficha = traduzirErroSqlB2({ code: 'P0002', message: 'Unidade não localizada.' }, 'ficha');
    expect(p0002Ficha.pendenteConferencia).toBe(true);
    expect(p0002Ficha.mensagem).toContain('Cadastro pendente de conferência');

    expect(traduzirErroSqlB2({ code: '22023', message: 'Escolas inválidas no protocolo.' }, 'protocolo').mensagem).toBe(
      'Escolas inválidas no protocolo.'
    );
    expect(traduzirErroSqlB2({ code: '42501' }, 'minuta').mensagem).toContain('visibilidade completa');
    expect(traduzirErroSqlB2({ code: '23505' }, 'protocolo').mensagem).toContain('dados divergentes');
    expect(traduzirErroSqlB2({ code: '23503' }, 'chamado').mensagem).toContain('Combinação inválida');
    expect(traduzirErroSqlB2({ code: '23514' }, 'chamado').mensagem).toContain('Combinação inválida');
  });

  it('deduplica e ordena códigos INEP envolvidos no protocolo', () => {
    expect(normalizarListaInepsProtocolo(['24000002', '24000001', '24000002', 'invalido', ''])).toEqual([
      '24000001',
      '24000002'
    ]);
  });

  it('monta minuta PR/2018 consolidada por escola com e sem pendências abertas', () => {
    const minutaComPendencia = montarTextoMinutaPr2018(
      {
        modo: 'RASCUNHO',
        protocolo_entrada_id: 'proto-1',
        destinatario_sugerido: 'SEINFRA',
        assunto_sugerido: 'Resposta ao Ofício 01/2026',
        pendencias_abertas_count: 1,
        paragrafos_andamento_por_escola: [
          {
            chamado_id: 10,
            codigo_inep: '24000001',
            escola: 'E.M. Alpha',
            status: 'RESOLVIDO',
            parecer_tecnico: 'Telhado reparado',
            atualizado_em: '2026-12-08T12:00:00Z',
            texto: 'E.M. Alpha — RESOLVIDO: Telhado reparado'
          },
          {
            chamado_id: 11,
            codigo_inep: '24000002',
            escola: 'CEI Beta',
            status: 'EM_ANALISE',
            parecer_tecnico: null,
            atualizado_em: '2026-12-08T13:00:00Z',
            texto: 'CEI Beta — EM_ANALISE'
          }
        ]
      },
      {
        numero_oficio_origem: 'Ofício nº 01/2026-SEINFRA',
        numero_protocolo_entrada: 'ENT-2026-001'
      }
    );

    expect(minutaComPendencia).toContain('Ofício nº 01/2026-SEINFRA');
    expect(minutaComPendencia).toContain('ENT-2026-001');
    expect(minutaComPendencia).toContain('1. E.M. Alpha — RESOLVIDO: Telhado reparado [INEP 24000001] (atualizado em 08/12/2026).');
    expect(minutaComPendencia).toContain('2. CEI Beta — EM_ANALISE [INEP 24000002]');
    expect(minutaComPendencia).toContain('1 pendência(s) em aberto');

    const minutaFechada = montarTextoMinutaPr2018({
      modo: 'RASCUNHO',
      protocolo_entrada_id: 'proto-2',
      destinatario_sugerido: 'MP/RN',
      assunto_sugerido: 'Resposta final',
      pendencias_abertas_count: 0,
      paragrafos_andamento_por_escola: [
        {
          chamado_id: 12,
          codigo_inep: '24000001',
          escola: 'E.M. Alpha',
          status: 'RESOLVIDO',
          parecer_tecnico: 'Concluído',
          atualizado_em: '2026-12-08T12:00:00Z',
          texto: 'E.M. Alpha — RESOLVIDO: Concluído'
        }
      ]
    });
    expect(minutaFechada).not.toContain('pendência(s) em aberto');
  });
});
