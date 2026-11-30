import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderGradeNotasPanel } from './gradeNotas';
import type { PssEdital, PssEtapaConfig, PssSegmento } from './pssUtils';
import type { PssInscricaoResumo } from './triagemPanel';

describe('PSS Motor Niké — gradeNotas', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="gradeHost"></div>';
  });

  it('renderiza orientações amigáveis quando não há edital ou etapa', () => {
    const host = document.getElementById('gradeHost')!;
    renderGradeNotasPanel(host, null, [], [], [], [], [], async () => {});
    expect(host.textContent).toContain('Selecione um edital PSS');

    const edital: PssEdital = {
      id: 'ed-1',
      numero_edital: '001/2026',
      titulo: 'PSS Docentes',
      ano: 2026,
      status: 'ABERTO',
      regra_duplicidade: 'POR_EDITAL',
    };
    renderGradeNotasPanel(host, edital, [], [], [], [], [], async () => {});
    expect(host.textContent).toContain('Cadastre uma etapa da 1ª Fase');
  });

  it('renderiza N critérios, exclui eliminados na triagem documental e recalcula totais dinamicamente', () => {
    const host = document.getElementById('gradeHost')!;
    const edital: PssEdital = {
      id: 'ed-1',
      numero_edital: '001/2026',
      titulo: 'PSS Docentes',
      ano: 2026,
      status: 'ABERTO',
      regra_duplicidade: 'POR_EDITAL',
    };
    const segmentos: PssSegmento[] = [
      {
        id: 'seg-prof',
        edital_id: 'ed-1',
        cargo_nome: 'Professor',
        regiao_nome: 'Sede',
        vagas_imediatas: 10,
        vagas_cr: 5,
        exige_certificacao: false,
      },
    ];
    const etapas: PssEtapaConfig[] = [
      {
        id: 'et-1',
        edital_id: 'ed-1',
        ordem: 1,
        titulo_etapa: 'Análise de Títulos',
        tipo_etapa: 'TITULOS',
        carater: 'CLASSIFICATORIO',
        nota_minima: 0,
        peso: 1,
        permite_recurso: true,
        status_etapa: 'EM_AVALIACAO',
      },
    ];
    const criterios = [
      {
        id: 'cr-pos',
        etapa_id: 'et-1',
        codigo: 'POS',
        rotulo: 'Pós-Graduação',
        tipo: 'PONTUACAO' as const,
        valor_unitario: 5,
        nota_maxima: 10,
        eliminatorio: false,
        ordem: 1,
      },
      {
        id: 'cr-exp',
        etapa_id: 'et-1',
        cargo_nome: 'Professor',
        codigo: 'EXP',
        rotulo: 'Experiência Docente',
        tipo: 'PONTUACAO' as const,
        valor_unitario: 2,
        nota_maxima: 10,
        eliminatorio: false,
        ordem: 2,
      },
    ];
    const inscricoes: PssInscricaoResumo[] = [
      {
        id: 'ins-1',
        segmento_id: 'seg-prof',
        numero_inscricao: 'PSS-001',
        submitted_at: '2026-11-29T10:00:00Z',
        source_row_number: 1,
        status_triagem: 'ATIVA',
        status_documental: 'APTO',
        pss_candidatos: { id: 'cand-1', nome_completo: 'Maria Lima', cpf_mascarado: '***.222.333-**' },
      },
      {
        id: 'ins-elim',
        segmento_id: 'seg-prof',
        numero_inscricao: 'PSS-002',
        submitted_at: '2026-11-29T10:05:00Z',
        source_row_number: 2,
        status_triagem: 'ATIVA',
        status_documental: 'NAO_COMPARECEU_ELIMINADO',
        pss_candidatos: { id: 'cand-2', nome_completo: 'Eliminado Checkin', cpf_mascarado: '***.444.555-**' },
      },
    ];

    renderGradeNotasPanel(
      host,
      edital,
      segmentos,
      etapas,
      criterios,
      inscricoes,
      [{ inscricao_id: 'ins-1', etapa_id: 'et-1', criterio_id: 'cr-pos', valor_numerico: 6, status_item: 'LANCADA' }],
      vi.fn(async () => {}),
    );

    expect(host.textContent).toContain('Maria Lima');
    expect(host.textContent).not.toContain('Eliminado Checkin');

    const totalEl = host.querySelector<HTMLElement>('[data-pss-total="ins-1"]')!;
    expect(totalEl.textContent).toBe('6.00');

    const inputExp = host.querySelector<HTMLInputElement>('input[data-crit-id="cr-exp"]')!;
    inputExp.value = '4';
    inputExp.dispatchEvent(new Event('input', { bubbles: true }));
    expect(totalEl.textContent).toBe('10.00');
  });
});
