import { describe, expect, it, vi } from 'vitest';
import {
  consultarVitrineRedeEscolarPublica,
  filtrarAvisosVitrine,
  filtrarEscolasVitrine,
  formatarAbrangenciaAviso,
  formatarDataCivilBr,
  formatarIntervaloCivilBr,
  montarHrefEmail,
  montarHrefTelefone,
  validarPayloadVitrinePublica,
  type VitrineAvisoPublico,
  type VitrineEscolaPublica,
} from './f20Contratos';

const ESCOLA_A: VitrineEscolaPublica = {
  inep: '01000001',
  nome: 'E.M. Teste Alpha',
  categoria: 'Escola',
  zona: 'Rural',
  bairro_distrito: 'Gravatá',
  polo_territorial: 'POLO_GRAVATA',
  endereco: 'Estrada Principal, s/n',
  latitude: -5.6,
  longitude: -35.4,
  turnos: ['Matutino', 'Vespertino'],
  etapas_ofertadas: ['EDUCACAO_INFANTIL', 'ANOS_INICIAIS'],
  horario_atendimento_secretaria: 'Seg a Sex, 07h30 às 13h30',
  telefone_institucional_publico: '(84) 3274-0001',
  email_institucional_publico: 'em.alpha@smeb.cearamirim.rn.gov.br',
};

const ESCOLA_D: VitrineEscolaPublica = {
  inep: '01000004',
  nome: 'E.M. Teste Delta',
  categoria: 'Escola',
  zona: 'Urbana',
  bairro_distrito: 'Centro',
  polo_territorial: 'SEDE_URBANO',
  endereco: 'Rua Central, 100',
  latitude: -5.63,
  longitude: -35.42,
  turnos: ['Noturno'],
  etapas_ofertadas: ['EJA'],
  horario_atendimento_secretaria: null,
  telefone_institucional_publico: null,
  email_institucional_publico: null,
};

const AVISOS_CAL: VitrineAvisoPublico[] = [
  {
    tipo: 'MATRICULA',
    titulo: 'Matrícula geral da rede',
    resumo: 'Período de confirmação de matrículas.',
    inicio: '2027-01-05',
    fim: '2027-01-20',
    polo_territorial: null,
    etapa: null,
  },
  {
    tipo: 'ANO_LETIVO',
    titulo: 'Encontro Infantil Gravatá',
    resumo: 'Início das atividades para Educação Infantil.',
    inicio: '2027-02-01',
    fim: '2027-02-01',
    polo_territorial: 'POLO_GRAVATA',
    etapa: 'EDUCACAO_INFANTIL',
  },
];

describe('Onda F20.1 (Ciclo 8) — Contratos da Vitrine Pública da Rede Escolar', () => {
  it('valida projeção fechada (14 campos escola / 7 campos aviso), preserva zero inicial no INEP e descarta campos extras', () => {
    const raw = {
      ok: true,
      data_referencia: '2026-12-27',
      escolas: [{ ...ESCOLA_A, diretor: 'Nome Privado', id: 'esc_1', telefone: '84999999999' }],
      calendario: [{ ...AVISOS_CAL[0], homologado_por: 'uuid-privado' }],
      cardapios: [
        {
          tipo: 'CARDAPIO',
          titulo: 'Cardápio semanal',
          resumo: 'Cardápio da semana vigente.',
          inicio: '2026-12-28',
          fim: '2027-01-01',
          polo_territorial: null,
          etapa: 'ANOS_INICIAIS',
          ativo: true,
        },
      ],
    };

    const res = validarPayloadVitrinePublica(raw);
    expect(res).not.toBeNull();
    expect(res!.escolas[0].inep).toBe('01000001');
    expect(Object.keys(res!.escolas[0])).toHaveLength(14);
    expect('diretor' in res!.escolas[0]).toBe(false);
    expect('id' in res!.escolas[0]).toBe(false);
    expect(Object.keys(res!.calendario[0])).toHaveLength(7);
    expect('homologado_por' in res!.calendario[0]).toBe(false);
    expect(Object.keys(res!.cardapios[0])).toHaveLength(7);

    // Payload com escola sem coordenadas (latitude/longitude nulos) permanece válido com 14 campos
    const semCoords = validarPayloadVitrinePublica({
      ...raw,
      escolas: [{ ...ESCOLA_A, latitude: null, longitude: null }],
    });
    expect(semCoords).not.toBeNull();
    expect(Object.keys(semCoords!.escolas[0])).toHaveLength(14);
    expect(semCoords!.escolas[0].latitude).toBeNull();
    expect(semCoords!.escolas[0].longitude).toBeNull();

    // Payload com INEP inválido ou cardápio fora da lista correta é recusado
    expect(validarPayloadVitrinePublica({ ...raw, escolas: [{ ...ESCOLA_A, inep: '1000001' }] })).toBeNull();
    expect(
      validarPayloadVitrinePublica({ ...raw, calendario: [{ ...raw.cardapios[0] }] }),
    ).toBeNull();
  });

  it('formata datas civis AAAA-MM-DD sem deslocamento de fuso', () => {
    expect(formatarDataCivilBr('2026-12-27')).toBe('27/12/2026');
    expect(formatarDataCivilBr('2027-01-01')).toBe('01/01/2027');
    expect(formatarDataCivilBr('invalida')).toBe('—');
    expect(formatarIntervaloCivilBr('2027-02-01', '2027-02-01')).toBe('01/02/2027');
    expect(formatarIntervaloCivilBr('2027-01-05', '2027-01-20')).toBe('05/01/2027 a 20/01/2027');
  });

  it('filtra escolas por bairro/polo/etapa/INEP e preserva avisos de abrangência geral', () => {
    expect(filtrarEscolasVitrine([ESCOLA_A, ESCOLA_D], { termo: '01000001' })).toEqual([ESCOLA_A]);
    expect(filtrarEscolasVitrine([ESCOLA_A, ESCOLA_D], { bairro: 'Centro' })).toEqual([ESCOLA_D]);
    expect(filtrarEscolasVitrine([ESCOLA_A, ESCOLA_D], { polo: 'POLO_GRAVATA' })).toEqual([ESCOLA_A]);
    expect(filtrarEscolasVitrine([ESCOLA_A, ESCOLA_D], { etapa: 'EJA' })).toEqual([ESCOLA_D]);

    // Aviso com polo_territorial/etapa nulos permanece visível em qualquer filtro
    const filtradosGravata = filtrarAvisosVitrine(AVISOS_CAL, { polo: 'POLO_GRAVATA', etapa: 'EDUCACAO_INFANTIL' });
    expect(filtradosGravata).toHaveLength(2);
    const filtradosSede = filtrarAvisosVitrine(AVISOS_CAL, { polo: 'SEDE_URBANO', etapa: 'EJA' });
    expect(filtradosSede).toEqual([AVISOS_CAL[0]]);
    expect(formatarAbrangenciaAviso(AVISOS_CAL[0])).toBe('Toda a rede · Todas as etapas');
    expect(formatarAbrangenciaAviso(AVISOS_CAL[1])).toContain('Agrupamento provisório');
  });

  it('valida links explícitos de telefone e e-mail institucional', () => {
    expect(montarHrefTelefone('(84) 3274-0001')).toBe('tel:8432740001');
    expect(montarHrefTelefone('+55 84 3274-0001')).toBe('tel:+558432740001');
    expect(montarHrefTelefone(null)).toBeNull();
    expect(montarHrefTelefone('javascript:void(0)')).toBeNull();

    expect(montarHrefEmail('em.alpha@smeb.cearamirim.rn.gov.br')).toBe('mailto:em.alpha@smeb.cearamirim.rn.gov.br');
    expect(montarHrefEmail(null)).toBeNull();
    expect(montarHrefEmail('nao-e-email')).toBeNull();
  });

  it('executa GET anônimo sem query params nem credenciais e trata 200 vazio, 429, 503, 403, 405, 422 e abort', async () => {
    const fetcher = vi.fn<typeof fetch>();

    // 200 vazio é válido (não é erro)
    fetcher.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: true, data_referencia: '2026-12-27', escolas: [], calendario: [], cardapios: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const okVazio = await consultarVitrineRedeEscolarPublica({ baseUrl: 'https://exemplo.supabase.co/', fetcher });
    expect(okVazio.ok).toBe(true);
    expect(fetcher).toHaveBeenCalledWith('https://exemplo.supabase.co/functions/v1/rede-escolar-publica', {
      method: 'GET',
      credentials: 'omit',
      signal: undefined,
    });

    // 429 com Retry-After
    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, codigo: 'LIMITE_DE_CONSULTAS' }), {
        status: 429,
        headers: { 'Retry-After': '45' },
      }),
    );
    const r429 = await consultarVitrineRedeEscolarPublica({ baseUrl: 'https://exemplo.supabase.co', fetcher });
    expect(r429.ok).toBe(false);
    if (!r429.ok) {
      expect(r429.status).toBe(429);
      expect(r429.retryAfterSeconds).toBe(45);
    }

    // 503, 403, 405, 422
    for (const [st, cod] of [
      [503, 'VITRINE_INDISPONIVEL'],
      [403, 'ORIGEM_NEGADA'],
      [405, 'METODO_INVALIDO'],
      [422, 'CONSULTA_SEM_PARAMETROS'],
    ] as const) {
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false }), { status: st }));
      const rr = await consultarVitrineRedeEscolarPublica({ baseUrl: 'https://exemplo.supabase.co', fetcher });
      expect(rr.ok).toBe(false);
      if (!rr.ok) {
        expect(rr.status).toBe(st);
        expect(rr.codigo).toBe(cod);
      }
    }

    // AbortError
    const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    fetcher.mockRejectedValueOnce(abortErr);
    const rAbort = await consultarVitrineRedeEscolarPublica({ baseUrl: 'https://exemplo.supabase.co', fetcher });
    expect(rAbort.ok).toBe(false);
    if (!rAbort.ok) expect(rAbort.abortado).toBe(true);
  });
});
