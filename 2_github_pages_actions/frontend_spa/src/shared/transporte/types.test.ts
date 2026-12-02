import { describe, expect, it } from 'vitest';
import {
  formatarTurnosLabel,
  mascararCpfTransporte,
  normalizarCodigoSemestre,
  normalizarPlacaVeiculo,
  ordenarSemestres,
  type TransporteSemestre,
  validarCoordenadasParada,
  validarPlacaVeiculo
} from './types';

describe('Transporte Escolar — Helpers de Domínio', () => {
  it('normaliza códigos e ordena semestres mantendo ATUAL no topo', () => {
    expect(normalizarCodigoSemestre('2026.1')).toBe('2026_1');
    expect(normalizarCodigoSemestre('  2026-2  ')).toBe('2026_2');

    const lista: TransporteSemestre[] = [
      {
        id: '1',
        instituicao_codigo: 'SMEB_CEARA_MIRIM',
        codigo: '2025_2',
        label: '2025.2',
        ano: 2025,
        periodo: 2,
        status: 'PASSADO',
        data_inicio: null,
        data_fim: null,
        observacoes: null
      },
      {
        id: '2',
        instituicao_codigo: 'SMEB_CEARA_MIRIM',
        codigo: '2024_1',
        label: '2024.1',
        ano: 2024,
        periodo: 1,
        status: 'ARQUIVADO',
        data_inicio: null,
        data_fim: null,
        observacoes: null
      },
      {
        id: '3',
        instituicao_codigo: 'SMEB_CEARA_MIRIM',
        codigo: '2026_1',
        label: '2026.1',
        ano: 2026,
        periodo: 1,
        status: 'ATUAL',
        data_inicio: '2026-02-01',
        data_fim: '2026-07-10',
        observacoes: null
      }
    ];

    const ordenada = ordenarSemestres(lista);
    expect(ordenada.map((s) => s.codigo)).toEqual(['2026_1', '2025_2', '2024_1']);
  });

  it('valida placas padrão antigo e Mercosul', () => {
    expect(normalizarPlacaVeiculo('abc-1d23')).toBe('ABC1D23');
    expect(validarPlacaVeiculo('ABC1234')).toBe(true);
    expect(validarPlacaVeiculo('ABC1D23')).toBe(true);
    expect(validarPlacaVeiculo('1234567')).toBe(false);
    expect(validarPlacaVeiculo('AB12')).toBe(false);
  });

  it('valida coordenadas geográficas de paradas', () => {
    expect(validarCoordenadasParada('-5.634000', '-35.428000')).toEqual({
      ok: true,
      latitude: -5.634,
      longitude: -35.428
    });
    expect(validarCoordenadasParada('95', '-35.4')).toEqual({
      ok: false,
      erro: 'Latitude deve estar entre -90 e 90.'
    });
    expect(validarCoordenadasParada('-5.6', '-190')).toEqual({
      ok: false,
      erro: 'Longitude deve estar entre -180 e 180.'
    });
    expect(validarCoordenadasParada('', '')).toEqual({
      ok: false,
      erro: 'Informe latitude e longitude válidas.'
    });
  });

  it('mascara CPF e formata turnos', () => {
    expect(mascararCpfTransporte('111.111.111-11')).toBe('***.111.111-**');
    expect(mascararCpfTransporte('123')).toBe('***.***.***-**');
    expect(formatarTurnosLabel(['MATUTINO', 'NOTURNO'])).toBe('Matutino • Noturno');
    expect(formatarTurnosLabel([])).toBe('Não definido');
  });
});
