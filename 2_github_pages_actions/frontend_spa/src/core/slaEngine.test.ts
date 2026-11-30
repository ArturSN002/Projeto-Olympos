import { describe, expect, it } from 'vitest';
import { SlaEngine } from './slaEngine';

describe('slaEngine (Expediente Útil 08h–15h · 420 min/dia · 90 min/tarefa)', () => {
  it('mantém constantes canônicas do expediente SMEB', () => {
    expect(SlaEngine.HORA_INICIO).toBe(8);
    expect(SlaEngine.HORA_FIM).toBe(15);
    expect(SlaEngine.MINUTOS_DIA_UTIL).toBe(420);
    expect(SlaEngine.MINUTOS_POR_TAREFA).toBe(90);
  });

  it('normaliza entradas antes das 08h, após 15h e em finais de semana', () => {
    // Segunda 16/11/2026 às 06:30 -> 08:00 do mesmo dia
    const cedo = SlaEngine.normalizarInicioExpediente(new Date(2026, 10, 16, 6, 30, 0));
    expect(cedo.getDate()).toBe(16);
    expect(cedo.getHours()).toBe(8);

    // Sexta 20/11/2026 às 16:00 -> Segunda 23/11/2026 às 08:00
    const sextaTarde = SlaEngine.normalizarInicioExpediente(new Date(2026, 10, 20, 16, 0, 0));
    expect(sextaTarde.getDate()).toBe(23);
    expect(sextaTarde.getDay()).toBe(1);
    expect(sextaTarde.getHours()).toBe(8);

    // Sábado 21/11/2026 às 10:00 -> Segunda 23/11/2026 às 08:00
    const sabado = SlaEngine.normalizarInicioExpediente(new Date(2026, 10, 21, 10, 0, 0));
    expect(sabado.getDate()).toBe(23);
    expect(sabado.getHours()).toBe(8);
  });

  it('calcula previsão com fila vazia e com virada de expediente/fim de semana', () => {
    // 16/11/2026 (segunda) 09:00 + 90 min = 10:30 do mesmo dia
    const r1 = SlaEngine.calcularSla(new Date(2026, 10, 16, 9, 0, 0), 0);
    expect(r1.slaMinutos).toBe(90);
    expect(r1.dataEntregaEstimada.getDate()).toBe(16);
    expect(r1.dataEntregaEstimada.getHours()).toBe(10);
    expect(r1.dataEntregaEstimada.getMinutes()).toBe(30);
    expect(r1.textoFormatado).toContain('1h30min');

    // Sexta 20/11/2026 às 14:30 (30 min disponíveis) + 1 tarefa (90 min) -> resta 60 min na segunda 23/11 às 09:00
    const rFds = SlaEngine.calcularSla(new Date(2026, 10, 20, 14, 30, 0), 0);
    expect(rFds.dataEntregaEstimada.getDate()).toBe(23);
    expect(rFds.dataEntregaEstimada.getDay()).toBe(1);
    expect(rFds.dataEntregaEstimada.getHours()).toBe(9);
    expect(rFds.dataEntregaEstimada.getMinutes()).toBe(0);
  });
});
