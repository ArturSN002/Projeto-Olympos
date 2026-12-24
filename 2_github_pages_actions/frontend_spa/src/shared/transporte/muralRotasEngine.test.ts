import { describe, expect, it } from 'vitest';
import {
  agruparParadasPorRota,
  calcularSemanaIsoAtual,
  construirNosDiagramaParadas,
  construirPathSvgTrajeto,
  filtrarAvisosMuralVigentes,
  filtrarRotasCatalogo,
  isAvisoMuralVigente,
  OFFLINE_ROTAS_MURAL_KEY,
  ordenarAvisosMural,
  paradaTemCoordenadasValidas,
  rotuloOrigemCalendarioAviso,
  sanitizarTextoMural,
  type AvisoMuralDTO,
  type ParadaCatalogoDTO,
  type RotaCatalogoDTO,
} from './muralRotasEngine';

describe('muralRotasEngine (Onda 30)', () => {
  it('remove tags HTML, colapsa espaços e respeita o limite máximo', () => {
    const sujo = '  <b>Aviso</b>   urgente <script>xssPayload()</script>   na   UFRN  ';
    expect(sanitizarTextoMural(sujo, 100)).toBe('Aviso urgente xssPayload() na UFRN');
    expect(sanitizarTextoMural('ABCDEFGHIJ', 5)).toBe('ABCDE');
  });

  it('calcula semana ISO-8601 UTC de forma determinística', () => {
    expect(calcularSemanaIsoAtual(new Date('2026-12-02T12:00:00Z'))).toBe('2026-W49');
    expect(OFFLINE_ROTAS_MURAL_KEY).toBe('olympos_transp_rotas_mural_v1');
  });

  it('filtra rotas por turno e busca textual em instituições atendidas', () => {
    const rotas: RotaCatalogoDTO[] = [
      {
        id: 'r1',
        codigo: 'RT-01',
        nome: 'Ceará-Mirim -> Natal Campus Central',
        turnos: ['MATUTINO', 'VESPERTINO'],
        dias_semana: ['SEG', 'QUA'],
        origem: 'Rodoviária',
        destino: 'UFRN',
        instituicoes_atendidas: ['UFRN', 'IFRN'],
      },
      {
        id: 'r2',
        codigo: 'RT-02',
        nome: 'Muriú -> Natal Zona Norte',
        turnos: ['NOTURNO'],
        dias_semana: ['TER', 'QUI'],
        origem: 'Muriú',
        destino: 'UNP',
        instituicoes_atendidas: ['UNP'],
      },
    ];

    expect(filtrarRotasCatalogo(rotas, 'NOTURNO', '')).toHaveLength(1);
    expect(filtrarRotasCatalogo(rotas, '', 'ifrn').map((r) => r.codigo)).toEqual(['RT-01']);
    expect(filtrarRotasCatalogo(rotas, 'MATUTINO', 'UNP')).toEqual([]);
  });

  it('agrupa paradas por rota ordenadas por ordem_rota', () => {
    const paradas: ParadaCatalogoDTO[] = [
      { id: 'p2', rota_id: 'r1', nome: 'Praça Barão', ordem_rota: 20 },
      { id: 'p1', rota_id: 'r1', nome: 'Terminal SMEB', ordem_rota: 10 },
      { id: 'p3', rota_id: 'r2', nome: 'Muriú Centro', ordem_rota: 1 },
    ];
    const mapa = agruparParadasPorRota(paradas);
    expect(mapa.get('r1')?.map((p) => p.nome)).toEqual(['Terminal SMEB', 'Praça Barão']);
    expect(mapa.get('r2')?.map((p) => p.nome)).toEqual(['Muriú Centro']);
  });

  it('ordena avisos priorizando fixados e depois data mais recente', () => {
    const avisos: AvisoMuralDTO[] = [
      {
        id: 'a1',
        semana_id: '2026-W49',
        categoria: 'AVISO_GERAL',
        titulo: 'Normal mais recente',
        texto: 'Texto',
        autor_papel: 'OPERADOR',
        autor_exibicao: 'SMEB',
        fixado: false,
        votos_positivos: 1,
        votos_negativos: 0,
        criado_em: '2026-12-02T10:00:00Z',
      },
      {
        id: 'a2',
        semana_id: '2026-W49',
        categoria: 'URGENTE',
        titulo: 'Fixado antigo',
        texto: 'Texto fixado',
        autor_papel: 'COORDENADOR',
        autor_exibicao: 'Coordenação',
        fixado: true,
        votos_positivos: 4,
        votos_negativos: 0,
        criado_em: '2026-12-01T08:00:00Z',
      },
    ];
    expect(ordenarAvisosMural(avisos).map((a) => a.id)).toEqual(['a2', 'a1']);
  });

  it('constrói nós esquemáticos ordenados por ordem_rota e gera path SVG válido', () => {
    expect(construirNosDiagramaParadas([])).toEqual([]);
    expect(construirPathSvgTrajeto([])).toBe('');

    const umNo = construirNosDiagramaParadas([
      { id: 'u1', rota_id: 'r1', nome: 'Ponto Único', ordem_rota: 5 },
    ]);
    expect(umNo).toHaveLength(1);
    expect(umNo[0]).toMatchObject({ id: 'u1', tipo: 'origem', xPct: 50, yPct: 50, indice: 1 });
    expect(construirPathSvgTrajeto(umNo)).toBe('');

    const paradas: ParadaCatalogoDTO[] = [
      { id: 'p4', rota_id: 'r1', nome: 'Campus UFRN', ordem_rota: 4 },
      { id: 'p2', rota_id: 'r1', nome: 'Estação', ordem_rota: 2, bairro: 'Centro' },
      { id: 'p1', rota_id: 'r1', nome: 'Praça Matriz', ordem_rota: 1, referencia: 'Igreja' },
      { id: 'p3', rota_id: 'r1', nome: 'Trevo BR-406', ordem_rota: 3 },
    ];
    const nos = construirNosDiagramaParadas(paradas);
    expect(nos.map((n) => n.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(nos.map((n) => n.tipo)).toEqual(['origem', 'intermediaria', 'intermediaria', 'destino']);
    for (const n of nos) {
      expect(n.xPct).toBeGreaterThanOrEqual(14);
      expect(n.xPct).toBeLessThanOrEqual(86);
      expect(n.yPct).toBeGreaterThanOrEqual(20);
      expect(n.yPct).toBeLessThanOrEqual(74);
    }
    const path = construirPathSvgTrajeto(nos, 800, 300);
    expect(path.startsWith('M ')).toBe(true);
    expect(path).toContain(' C ');
  });

  it('valida coordenadas geográficas opcionais das paradas para renderização no mapa Carto', () => {
    expect(
      paradaTemCoordenadasValidas({ id: 'p-ok', rota_id: 'r1', nome: 'Matriz', latitude: -5.634, longitude: -35.428, ordem_rota: 1 }),
    ).toBe(true);
    expect(
      paradaTemCoordenadasValidas({ id: 'p-null', rota_id: 'r1', nome: 'Sem Coord', latitude: null, longitude: null, ordem_rota: 2 }),
    ).toBe(false);
    expect(
      paradaTemCoordenadasValidas({ id: 'p-oor', rota_id: 'r1', nome: 'Inválida', latitude: -95, longitude: 10, ordem_rota: 3 }),
    ).toBe(false);
  });

  it('filtra avisos expirados por operacao_volta_normal_em e rotula origem de calendário (Onda F16)', () => {
    const agora = new Date('2026-12-24T12:00:00-03:00');
    expect(rotuloOrigemCalendarioAviso('UNIVERSITARIO')).toBe('Calendário Universitário');
    expect(rotuloOrigemCalendarioAviso('FERIADO_MUNICIPAL')).toBe('Feriado Municipal');
    expect(isAvisoMuralVigente({ operacao_volta_normal_em: '2026-12-24T11:00:00-03:00' }, agora)).toBe(false);
    expect(isAvisoMuralVigente({ operacao_volta_normal_em: '2026-12-24T13:00:00-03:00' }, agora)).toBe(true);
    const filtrados = filtrarAvisosMuralVigentes(
      [
        { id: '1', operacao_volta_normal_em: '2026-12-20T07:00:00-03:00', expira_em: '2026-12-30' },
        { id: '2', operacao_volta_normal_em: '2026-12-28T07:00:00-03:00', expira_em: '2026-12-28' },
      ],
      agora,
    );
    expect(filtrados.map((a) => a.id)).toEqual(['2']);
  });
});
