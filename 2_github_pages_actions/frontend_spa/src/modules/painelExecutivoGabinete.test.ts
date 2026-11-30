import { describe, expect, it } from 'vitest';
import { calcularResumoExecutivoGabinete, gerarBoletimExecutivoPdfBytes } from './painelExecutivoGabinete';

describe('painelExecutivoGabinete', () => {
  it('computa indicadores de SLA, Diário Oficial, Cotas IA e DR corretamente', () => {
    const pastIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const recentIso = new Date().toISOString();

    const resumo = calcularResumoExecutivoGabinete({
      chamados: [
        { status: 'ABERTO', prioridade: 'URGENTE', criado_em: pastIso },
        { status: 'EM_ANALISE', prioridade: 'NORMAL', criado_em: recentIso },
        { status: 'CONCLUIDO', prioridade: 'NORMAL', criado_em: pastIso },
      ],
      diarioExecucoes: [{ status: 'SUCESSO', executado_em: '2026-11-29T12:00:00Z', salvos: 14 }],
      syncJobs: [{ status: 'SUCESSO' }, { status: 'ERRO' }],
      backupRuns: [{ status: 'CONCLUIDO', executado_em: '2026-11-29T03:00:00Z' }],
      cotasIa: { gemini_diario_usado: 80, gemini_diario_limite: 100 },
      offlineTimestampMs: Date.UTC(2026, 10, 29, 10, 30),
    });

    expect(resumo.chamadosAbertos).toBe(2);
    expect(resumo.chamadosAtrasados).toBe(1);
    expect(resumo.chamadosNoPrazo).toBe(1);
    expect(resumo.diarioUltimoStatus).toBe('SUCESSO');
    expect(resumo.diarioTotalSalvos).toBe(14);
    expect(resumo.iaResumo).toContain('80/100');
    expect(resumo.iaNivelAlerta).toBe('warn');
    expect(resumo.syncFalhasRecentes).toBe(1);
    expect(resumo.drUltimoStatus).toBe('CONCLUIDO');
  });

  it('gera PDF válido (%PDF-) via pdf-lib com textos higienizados para WinAnsi', async () => {
    const resumo = calcularResumoExecutivoGabinete({
      chamados: [],
      diarioExecucoes: [],
      syncJobs: [],
      backupRuns: [],
      cotasIa: null,
    });
    const bytes = await gerarBoletimExecutivoPdfBytes(resumo, '11/2026');
    expect(bytes.byteLength).toBeGreaterThan(500);
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });
});
