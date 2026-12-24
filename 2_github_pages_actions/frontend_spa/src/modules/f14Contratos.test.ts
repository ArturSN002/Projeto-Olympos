import { describe, expect, it } from 'vitest';
import {
  agregarPainelSetorialLocal,
  avaliarVereditoBaseOraculo,
  classificarUrgenciaPrazo,
  extrairEvidenciaVerificavelDePublicacaoDiario,
  extrairTrechoOrigemDiario,
  formatarDataFonteOficial,
  isEvidenciaVerificavel,
  montarCitacaoVerificavelTexto,
  normalizarResumoProgramaPdde,
  sanitizarUrlOficialExternaF14,
  traduzirErroSqlB3,
} from './f14Contratos';

describe('f14Contratos (Ciclo 02 — Onda F14)', () => {
  it('classifica urgência de prazos corretamente', () => {
    const agora = new Date('2026-12-24T12:00:00Z');
    expect(classificarUrgenciaPrazo('2026-12-20', 'PENDENTE', agora)).toBe('VENCIDA');
    expect(classificarUrgenciaPrazo('2026-12-25', 'EM_ANALISE', agora)).toBe('VENCENDO_72H');
    expect(classificarUrgenciaPrazo('2027-01-15', 'RECEBIDO', agora)).toBe('NO_PRAZO');
    expect(classificarUrgenciaPrazo('2026-12-01', 'RESOLVIDO', agora)).toBe('CONCLUIDA');
    expect(classificarUrgenciaPrazo(null, 'PENDENTE', agora)).toBe('SEM_PRAZO');
  });

  it('agrega visão setorial local com totais de vencidas, 72h e comprovantes', () => {
    const agora = new Date('2026-12-24T12:00:00Z');
    const res = agregarPainelSetorialLocal(
      [
        { id: 1, setor: 'ENGENHARIA', status: 'RECEBIDO', data_limite_entrega: '2026-12-20' },
        { id: 2, setor: 'ENGENHARIA', status: 'EM_ANALISE', data_limite_entrega: '2026-12-26' },
        {
          id: 3,
          setor: 'FINANCEIRO',
          status: 'RESOLVIDO',
          data_limite_entrega: '2026-12-10',
          comprovante_entrega_url: 'https://drive.google.com/file/d/abc/view',
        },
      ],
      'TODOS',
      agora,
    );
    expect(res.origem).toBe('FALLBACK_LOCAL');
    expect(res.totais).toEqual({
      total: 3,
      vencidas: 1,
      vencendo_72h: 1,
      aguardando_comprovante: 2,
      concluidas_com_evidencia: 1,
    });
    expect(res.por_setor[0].setor).toBe('ENGENHARIA');
    expect(res.itens[0].urgencia_prazo).toBe('VENCIDA');
  });

  it('separa elegibilidade de adesão no PDDE e agrupa exceções', () => {
    const resumo = normalizarResumoProgramaPdde({
      ciclo_id: 'ciclo-pdde-2026',
      escolas: [
        {
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24052248',
          escola_nome: 'E.M. A',
          status_elegibilidade: 'ELEGIVEL',
          status_adesao: 'ENVIADO_COMPROVADO',
          comprovante_url: 'https://example.org/comp-a',
        },
        {
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24086029',
          escola_nome: 'E.M. B',
          status_elegibilidade: 'ELEGIVEL',
          status_adesao: 'PENDENTE_ACAO',
          motivo_excecao: 'Falta ata assinada da UEx',
        },
        {
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24052426',
          escola_nome: 'E.M. C',
          status_elegibilidade: 'INELEGIVEL',
          status_adesao: 'NAO_APLICAVEL',
        },
        {
          ciclo_id: 'ciclo-pdde-2026',
          codigo_inep: '24021020',
          escola_nome: 'E.M. D',
          status_elegibilidade: 'IMPEDIDA_UEX',
          status_adesao: 'EXCECAO_BLOQUEADA',
          motivo_excecao: 'Mandato UEx vencido',
        },
      ],
    });
    expect(resumo.contadores).toEqual({
      total_rede: 4,
      elegiveis: 2,
      inelegiveis: 1,
      impedidas_uex: 1,
      enviados_comprovados: 1,
      pendentes_acao: 1,
      excecoes_bloqueadas: 0,
    });
    expect(resumo.excecoes_por_motivo).toHaveLength(2);
    expect(resumo.excecoes.some((e) => e.codigo_inep === '24052426')).toBe(false);
  });

  it('extrai trecho sugerido de ato do Diário Oficial', () => {
    expect(
      extrairTrechoOrigemDiario({
        prazosIa: [{ trecho: 'Prazo de 15 dias úteis para envio da prestação de contas.' }],
        titulo: 'Portaria Teste',
      }),
    ).toBe('Prazo de 15 dias úteis para envio da prestação de contas.');
  });

  it('avalia veredito BASE_INSUFICIENTE exigindo rótulo, data, trecho literal e URL https oficial', () => {
    expect(avaliarVereditoBaseOraculo({ vereditoBase: 'BASE_INSUFICIENTE' }, []).veredito).toBe('BASE_INSUFICIENTE');
    // Sem data_fonte, trecho_literal ou url_fonte https externa: nunca aceita como verificável mesmo com similarity/fts_rank altos.
    expect(
      avaliarVereditoBaseOraculo({ vereditoBase: 'FUNDAMENTADA' }, [
        { fonte_tipo: 'PORTARIA', fonte_id: 'P-1', titulo: 'T', chunk_texto: 'Resumo apenas', similarity: 0.95, fts_rank: 1 },
      ]).veredito,
    ).toBe('BASE_INSUFICIENTE');
    expect(
      avaliarVereditoBaseOraculo(null, [
        {
          fonte_tipo: 'FEMURN',
          fonte_id: 'A1B2C3D4',
          titulo: 'Ato',
          documento_rotulo: 'Ato',
          data_fonte: '2026-12-01',
          trecho_literal: 'Trecho literal.',
          chunk_texto: 'Trecho literal.',
          url_fonte: '#diario-oficial',
          similarity: 0.9,
          fts_rank: 1,
        },
      ]).veredito,
    ).toBe('BASE_INSUFICIENTE');
    expect(
      avaliarVereditoBaseOraculo(null, [
        {
          fonte_tipo: 'RESOLUCAO_FNDE_MEC',
          fonte_id: 'R-15',
          titulo: 'Resolução FNDE',
          documento_rotulo: 'Resolução FNDE nº 15/2021',
          data_fonte: '2021-09-16',
          trecho_literal: 'Prazo anual.',
          chunk_texto: 'Prazo anual.',
          url_fonte: 'https://www.gov.br/fnde',
          similarity: 0.81,
        },
      ]).veredito,
    ).toBe('FUNDAMENTADA');

    expect(sanitizarUrlOficialExternaF14('#diario-oficial')).toBe('');
    expect(sanitizarUrlOficialExternaF14('http://exemplo.gov.br')).toBe('');
    expect(sanitizarUrlOficialExternaF14('https://www.diariomunicipal.com.br/femurn/materia/AA11BB22')).toBe(
      'https://www.diariomunicipal.com.br/femurn/materia/AA11BB22',
    );
    expect(
      isEvidenciaVerificavel({
        fonte_tipo: 'FEMURN',
        fonte_id: 'AA11BB22',
        titulo: 'Portaria',
        data_fonte: null,
        atualizado_em: '2026-12-20T00:00:00Z',
        trecho_literal: 'Texto',
        chunk_texto: 'Texto',
        url_fonte: 'https://www.diariomunicipal.com.br/femurn/materia/AA11BB22',
      }),
    ).toBe(false);

    expect(formatarDataFonteOficial('2026-05-14')).toEqual({ texto: '14/05/2026', origem: 'DATA_FONTE' });
    const cit = montarCitacaoVerificavelTexto({
      fonte_tipo: 'RESOLUCAO_FNDE_MEC',
      fonte_id: 'RES-15-2021',
      titulo: 'Resolução FNDE 15',
      documento_rotulo: 'Resolução FNDE nº 15/2021',
      secao_referencia: 'Art. 12',
      data_fonte: '2021-09-16',
      trecho_literal: 'A prestação de contas será encaminhada anualmente.',
      chunk_texto: 'A prestação de contas será encaminhada anualmente.',
      url_fonte: 'https://www.gov.br/fnde',
    });
    expect(cit).toContain('Resolução FNDE nº 15/2021 (Art. 12)');
    expect(cit).toContain('16/09/2021');
    expect(cit).toContain('https://www.gov.br/fnde');
  });

  it('extrai evidência verificável de publicacoes_diario sem aceitar resumo_ia ou link interno', () => {
    // Caso 1: apenas resumo_ia, sem data_publicacao nem conteudo_ner.resumo_texto → null
    expect(
      extrairEvidenciaVerificavelDePublicacaoDiario({
        id: 'pub-incompleta',
        codigo_femurn: 'AA11BB22',
        titulo: 'Ato Incompleto',
        data_publicacao: null,
        resumo_ia: 'Resumo sintético gerado pela IA.',
        conteudo_ner: {},
      }),
    ).toBeNull();

    // Caso 2: publicação completa com prefixo literal em conteudo_ner.resumo_texto e URL em conteudo_ner.url_materia
    const ev = extrairEvidenciaVerificavelDePublicacaoDiario({
      id: 'pub-ok',
      codigo_femurn: 'AA11BB22',
      titulo: 'PORTARIA Nº 099/2026 - TESTE',
      data_publicacao: '2026-12-10',
      resumo_ia: 'RESUMO IA DISTINTO QUE NAO DEVE APARECER',
      conteudo_ner: {
        resumo_texto: 'PREFIXO LITERAL OFICIAL DA PUBLICACAO.',
        url_materia: 'https://www.diariomunicipal.com.br/femurn/materia/AA11BB22',
      },
    });
    expect(ev).not.toBeNull();
    expect(ev?.documento_rotulo).toBe('PORTARIA Nº 099/2026 - TESTE');
    expect(ev?.data_fonte).toBe('2026-12-10');
    expect(ev?.trecho_literal).toBe('PREFIXO LITERAL OFICIAL DA PUBLICACAO.');
    expect(ev?.trecho_literal).not.toContain('RESUMO IA DISTINTO');
    expect(ev?.url_fonte).toBe('https://www.diariomunicipal.com.br/femurn/materia/AA11BB22');
  });

  it('normaliza retorno raiz da migração 088 em rpc_programa_resumo_excecoes', () => {
    const res = normalizarResumoProgramaPdde({
      ciclo_id: 'ciclo-088',
      escolas: [],
      resumoRpc: {
        ciclo_id: 'ciclo-088',
        total_rede: 10,
        elegiveis: 8,
        inelegiveis: 1,
        impedidas_uex: 1,
        enviados_comprovados: 5,
        pendentes_acao: 2,
        excecoes_bloqueadas: 1,
        excecoes_por_motivo: [
          { status_adesao: 'PENDENTE_ACAO', motivo: 'Falta ata assinada', quantidade: 2 },
          { status_adesao: 'EXCECAO_BLOQUEADA', motivo: 'Mandato UEx vencido', quantidade: 1 },
        ],
      },
    });
    expect(res.contadores).toEqual({
      total_rede: 10,
      elegiveis: 8,
      inelegiveis: 1,
      impedidas_uex: 1,
      enviados_comprovados: 5,
      pendentes_acao: 2,
      excecoes_bloqueadas: 1,
    });
    expect(res.excecoes_por_motivo[0]).toMatchObject({ motivo: 'Falta ata assinada', total: 2, tipo: 'PENDENTE_ACAO' });
    expect(res.excecoes_por_motivo[1]).toMatchObject({ motivo: 'Mandato UEx vencido', total: 1, tipo: 'EXCECAO_BLOQUEADA' });
  });

  it('traduz erros SQL/PostgREST esperados da Onda B3', () => {
    expect(traduzirErroSqlB3({ code: '23505' }, 'diario').duplicado).toBe(true);
    expect(traduzirErroSqlB3({ code: 'PGRST202' }, 'pdde').backendPendente).toBe(true);
    expect(traduzirErroSqlB3({ code: '42501' }, 'prazos').mensagem).toContain('permissão');
  });
});
