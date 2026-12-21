import { describe, expect, it } from 'vitest';
import {
  avaliarVigenciaCarteira,
  construirPayloadQrCarteira,
  obterVariantePorCodigo,
  renderizarHtmlCarteiraDigital,
  resolverVarianteTurnoCarteira,
  type CarteiraDigitalDTO,
} from './carteiraEngine';
import { gerarPdfCarteirinhaEstudante, gerarPdfDeclaracaoTransporte } from '../../modules/transporte/documentosPdf';

const DEMO_DTO: CarteiraDigitalDTO = {
  idAluno: 'CM-2026-0007',
  inscricaoId: 'insc-e2e-7',
  nomeCompleto: 'Maria Eduarda Silva',
  cpfMascarado: '***.111.222-**',
  semestreCodigo: '2026_1',
  semestreLabel: '2026.1',
  rotaNome: 'Rota Natal — Campus Central',
  instituicaoEnsino: 'UFRN',
  turnos: ['MATUTINO', 'NOTURNO'],
  diasSemana: ['SEG', 'QUA', 'SEX'],
  transporte23h: true,
  pcd: false,
  estagioAtivo: true,
  statusAtividade: 'ATIVO',
  statusValidacao: 'APROVADO',
  statusDocs: 'GERADO',
  carteiraVarianteTurno: 'MAT_NOT',
  carteiraVersao: 2,
  carteiraValidaAte: '2026-12-31',
  hashValidacaoDeclaracao: 'ABCDEF1234567890ABCDEF1234567890',
};

describe('shared/transporte/carteiraEngine & documentosPdf', () => {
  it('resolve todas as 7 variações de turno e combinações independente da ordem', () => {
    expect(resolverVarianteTurnoCarteira(['MATUTINO']).id).toBe('MATUTINO');
    expect(resolverVarianteTurnoCarteira(['VESPERTINO']).id).toBe('VESPERTINO');
    expect(resolverVarianteTurnoCarteira(['NOTURNO']).id).toBe('NOTURNO');
    expect(resolverVarianteTurnoCarteira(['MATUTINO', 'VESPERTINO']).id).toBe('MAT_VESP');
    expect(resolverVarianteTurnoCarteira(['NOTURNO', 'MATUTINO']).id).toBe('MAT_NOT');
    expect(resolverVarianteTurnoCarteira(['NOTURNO', 'VESPERTINO']).id).toBe('VESP_NOT');
    expect(resolverVarianteTurnoCarteira(['NOTURNO', 'MATUTINO', 'VESPERTINO']).id).toBe('INTEGRAL_3');
    expect(resolverVarianteTurnoCarteira([]).id).toBe('INDEFINIDO');
    expect(obterVariantePorCodigo('MAT_NOT').sigla).toBe('M+N');
  });

  it('inclui todo o último dia de validade em Ceará-Mirim', () => {
    expect(avaliarVigenciaCarteira(DEMO_DTO, new Date('2027-01-01T02:59:59.999Z')).statusBadge).toBe('VALIDA');
    expect(avaliarVigenciaCarteira(DEMO_DTO, new Date('2027-01-01T03:00:00Z')).statusBadge).toBe('VENCIDA');
  });

  it('constrói payload QR determinístico e avalia vigência', () => {
    const qr = construirPayloadQrCarteira(DEMO_DTO);
    expect(qr).toBe('OLYMPOS-CM|v1|CM-2026-0007|2026_1|M+N|2026-12-31|ABCDEF1234567890');

    expect(avaliarVigenciaCarteira(DEMO_DTO, new Date('2026-06-01T12:00:00Z')).statusBadge).toBe('VALIDA');
    expect(avaliarVigenciaCarteira(DEMO_DTO, new Date('2027-01-02T12:00:00Z')).statusBadge).toBe('VENCIDA');
    expect(avaliarVigenciaCarteira({ ...DEMO_DTO, statusAtividade: 'SUSPENSO' }).statusBadge).toBe('SUSPENSA');
    expect(avaliarVigenciaCarteira({ ...DEMO_DTO, statusValidacao: 'PENDENCIA' }).statusBadge).toBe('PENDENTE');
  });

  it('renderiza HTML seguro da carteirinha com variante M+N e selo offline', () => {
    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const html = renderizarHtmlCarteiraDigital(
      { ...DEMO_DTO, nomeCompleto: 'Ana <img src=x onerror=1>' },
      'data:image/png;base64,AAAA',
      esc,
      { offlineMode: true, salvaEmIso: '2026-12-02T17:00:00Z' }
    );
    expect(html).toContain('data-variante="MAT_NOT"');
    expect(html).toContain('M+N');
    expect(html).toContain('Modo Offline');
    expect(html).toContain('Ana &lt;img src=x onerror=1&gt;');
  });

  it('gera PDFs nativos válidos (%PDF-) de Carteirinha e Declaração sem Google Slides', async () => {
    const pdfCarteira = await gerarPdfCarteirinhaEstudante(DEMO_DTO);
    const pdfDeclaracao = await gerarPdfDeclaracaoTransporte(DEMO_DTO);
    expect(new TextDecoder().decode(pdfCarteira.slice(0, 5))).toBe('%PDF-');
    expect(new TextDecoder().decode(pdfDeclaracao.slice(0, 5))).toBe('%PDF-');
  });
});
