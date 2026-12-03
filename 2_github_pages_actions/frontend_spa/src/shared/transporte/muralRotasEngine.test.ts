import { describe, expect, it } from 'vitest';
import {
  agruparParadasPorRota,
  calcularSemanaIsoAtual,
  filtrarRotasCatalogo,
  OFFLINE_ROTAS_MURAL_KEY,
  ordenarAvisosMural,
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
});
