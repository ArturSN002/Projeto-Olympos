import { describe, expect, it } from 'vitest';
import type { ContextoAcessoAtual } from '../core/rbacEngine';
import type { TransporteParada, TransporteRota } from '../shared/transporte/types';
import {
  ATENA_DEMANDAS_PAGE_SIZE,
  ATENA_SERVIDORES_PAGE_SIZE,
  avaliarAcessoAtena,
  calcularJanelaPaginacaoAtena,
  compararSequenciaParadas,
  fatiarPaginaAtena,
  filtrarParadasElegiveisRoteirizacao,
  formatarDistanciaMetros,
  formatarDuracaoSegundos,
  formatarRotuloServidorAtena,
  montarLoteCandidatosAtena,
  montarPayloadAplicarOrdemRevisada,
  montarPayloadReverterOrdem,
  normalizarTermoBuscaAtena,
  traduzirErroAtena,
  traduzirErroRoteirizacao,
  validarNovaDemandaAtena,
  validarSelecaoRoteirizacao,
} from './f17Contratos';

const BASE_ROTA: TransporteRota = {
  id: '00000000-0000-4000-8000-000000000100',
  instituicao_codigo: 'SMEB_CEARA_MIRIM',
  codigo: 'CM-01',
  nome: 'Rota Teste',
  turnos: ['MATUTINO', 'VESPERTINO'],
  dias_semana: ['SEG', 'TER'],
  origem: 'Centro',
  destino: 'UFRN',
  instituicoes_atendidas: ['UFRN'],
  capacidade_estimada: 40,
  ativa: true,
  observacoes: null,
};

function makeParada(overrides: Partial<TransporteParada>): TransporteParada {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    instituicao_codigo: 'SMEB_CEARA_MIRIM',
    nome: 'Parada A',
    referencia: null,
    bairro: 'Centro',
    latitude: -5.63,
    longitude: -35.42,
    rota_id: BASE_ROTA.id,
    ordem_rota: 1,
    turnos: [],
    ativa: true,
    atualizado_em: '2026-12-26T12:00:00.123456+00:00',
    ...overrides,
  };
}

function makeCtx(overrides: Partial<ContextoAcessoAtual>): ContextoAcessoAtual {
  return {
    autenticado: true,
    ativo: true,
    setorCodigo: 'RECURSOS_HUMANOS',
    setorNome: 'RH',
    siglaOficio: 'RH',
    cargoSetor: 'MEMBRO',
    roleLegado: 'RH_COMISSAO',
    requerMfa: false,
    isModerador: false,
    isGabinete: false,
    isEncarregado: false,
    permissoes: ['servidores.ver'],
    paginasPermitidas: ['servidores'],
    origem: 'rpc',
    ...overrides,
  };
}

describe('f17Contratos — F17.1 Roteirização Assistida', () => {
  it('filtra paradas elegíveis, inclui turnos vazios, preserva atualizado_em e desempata por id', () => {
    const lista = [
      makeParada({ id: '00000000-0000-4000-8000-00000000000b', nome: 'B', ordem_rota: 2, turnos: ['VESPERTINO'] }),
      makeParada({ id: '00000000-0000-4000-8000-00000000000a', nome: 'A', ordem_rota: 2, turnos: [] }),
      makeParada({ id: '00000000-0000-4000-8000-00000000000c', nome: 'C', ordem_rota: 1, turnos: ['MATUTINO'] }),
      makeParada({ id: '00000000-0000-4000-8000-00000000000d', nome: 'Inativa', ordem_rota: 3, ativa: false }),
      makeParada({ id: '00000000-0000-4000-8000-00000000000e', nome: 'Outra inst', ordem_rota: 4, instituicao_codigo: 'OUTRA' }),
    ];

    const eleg = filtrarParadasElegiveisRoteirizacao(lista, BASE_ROTA.id, 'VESPERTINO');
    expect(eleg.map((p) => p.nome)).toEqual(['A', 'B']);
    expect(eleg[0].atualizado_em).toBe('2026-12-26T12:00:00.123456+00:00');
  });

  it('bloqueia seleção com menos de 2, mais de 30 ou extremos iguais', () => {
    const uma = [makeParada({ id: '00000000-0000-4000-8000-000000000001' })];
    const eleg1 = filtrarParadasElegiveisRoteirizacao(uma, BASE_ROTA.id, 'MATUTINO');
    expect(
      validarSelecaoRoteirizacao({
        rota: BASE_ROTA,
        turno: 'MATUTINO',
        inicioParadaId: eleg1[0].id,
        fimParadaId: eleg1[0].id,
        paradasElegiveis: eleg1,
      }).erro,
    ).toMatch(/Mínimo de 2 paradas/);

    const trintaEUm = Array.from({ length: 31 }, (_, i) =>
      makeParada({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, ordem_rota: i + 1 }),
    );
    const eleg31 = filtrarParadasElegiveisRoteirizacao(trintaEUm, BASE_ROTA.id, 'MATUTINO');
    expect(
      validarSelecaoRoteirizacao({
        rota: BASE_ROTA,
        turno: 'MATUTINO',
        inicioParadaId: eleg31[0].id,
        fimParadaId: eleg31[30].id,
        paradasElegiveis: eleg31,
      }).erro,
    ).toMatch(/30 paradas/);

    const eleg2 = eleg31.slice(0, 2);
    expect(
      validarSelecaoRoteirizacao({
        rota: BASE_ROTA,
        turno: 'MATUTINO',
        inicioParadaId: eleg2[0].id,
        fimParadaId: eleg2[0].id,
        paradasElegiveis: eleg2,
      }).erro,
    ).toMatch(/distintas/);

    expect(
      validarSelecaoRoteirizacao({
        rota: BASE_ROTA,
        turno: 'MATUTINO',
        inicioParadaId: eleg2[0].id,
        fimParadaId: eleg2[1].id,
        paradasElegiveis: eleg2,
      }).ok,
    ).toBe(true);
  });

  it('compara sequências com destaque acima de 80 m e monta payloads 097 exatos', () => {
    const p1 = makeParada({ id: '00000000-0000-4000-8000-000000000001', nome: 'P1', ordem_rota: 1 });
    const p2 = makeParada({ id: '00000000-0000-4000-8000-000000000002', nome: 'P2', ordem_rota: 2 });
    const p3 = makeParada({ id: '00000000-0000-4000-8000-000000000003', nome: 'P3', ordem_rota: 3 });
    const orig = filtrarParadasElegiveisRoteirizacao([p1, p2, p3], BASE_ROTA.id, 'MATUTINO');

    const comp = compararSequenciaParadas(orig, [
      { parada_id: p1.id, nome: 'P1', latitude: -5.63, longitude: -35.42, ordem: 1, distancia_ate_via_metros: 10 },
      { parada_id: p3.id, nome: 'P3', latitude: -5.63, longitude: -35.42, ordem: 2, distancia_ate_via_metros: 81 },
      { parada_id: p2.id, nome: 'P2', latitude: -5.63, longitude: -35.42, ordem: 3, distancia_ate_via_metros: 80 },
    ]);
    expect(comp[0].papel).toBe('INICIO');
    expect(comp[1].alertaDistanciaVia).toBe(true);
    expect(comp[2].alertaDistanciaVia).toBe(false);
    expect(comp[2].papel).toBe('FIM');

    const payload = montarPayloadAplicarOrdemRevisada({
      selecao: {
        rota_id: BASE_ROTA.id,
        turno: 'MATUTINO',
        inicio_parada_id: p1.id,
        fim_parada_id: p2.id,
      },
      paradasOriginais: orig,
      previa: {
        ok: true,
        rota_id: BASE_ROTA.id,
        turno: 'MATUTINO',
        modo: 'PREVIA',
        provedor: 'OSRM',
        distancia_metros: 5335,
        duracao_estimada_segundos: 720,
        paradas: [
          { parada_id: p1.id, nome: 'P1', latitude: -5.63, longitude: -35.42, ordem: 1, distancia_ate_via_metros: 10 },
          { parada_id: p3.id, nome: 'P3', latitude: -5.63, longitude: -35.42, ordem: 2, distancia_ate_via_metros: 81 },
          { parada_id: p2.id, nome: 'P2', latitude: -5.63, longitude: -35.42, ordem: 3, distancia_ate_via_metros: 80 },
        ],
        geometria: { type: 'LineString', coordinates: [[-35.42, -5.63], [-35.43, -5.64]] },
      },
      observacao: '   Ajuste revisado em campo   ',
    });

    expect(payload.acao).toBe('APLICAR');
    expect(payload.confirmado).toBe(true);
    expect(payload.observacao_operacional).toBe('Ajuste revisado em campo');
    expect(payload.ordem_anterior[0]).toEqual({
      parada_id: p1.id,
      ordem_rota: 1,
      atualizado_em: '2026-12-26T12:00:00.123456+00:00',
    });
    expect(montarPayloadReverterOrdem('hist-123')).toEqual({
      acao: 'REVERTER',
      confirmado: true,
      historico_id: 'hist-123',
    });
  });

  it('formata métricas e traduz erros 429, PT409, 23514 e 42501', () => {
    expect(formatarDistanciaMetros(850)).toBe('850 m');
    expect(formatarDistanciaMetros(5335)).toBe('5,34 km');
    expect(formatarDuracaoSegundos(720)).toBe('12min');
    expect(formatarDuracaoSegundos(389)).toBe('6min 29s');
    expect(traduzirErroRoteirizacao({ code: 'RATE_LIMIT', mensagem: 'Aguarde 8 s antes de repetir.' }, 429)).toContain('8 s');
    expect(traduzirErroRoteirizacao({ code: 'PT409' })).toMatch(/recarregados/);
    expect(traduzirErroRoteirizacao({ code: '23514' })).toMatch(/outro turno/);
    expect(traduzirErroRoteirizacao({ code: '42501' })).toMatch(/transporte\.operar/);
  });
});

describe('f17Contratos — F17.2 Pincel de Atena', () => {
  it('avalia acesso por setor, cargo, servidores.ver e MFA', () => {
    expect(avaliarAcessoAtena(makeCtx({ setorCodigo: 'RECURSOS_HUMANOS', cargoSetor: 'MEMBRO' }))).toMatchObject({
      permitido: true,
      somenteAtivos: false,
      requerMfaAal2: false,
    });
    expect(avaliarAcessoAtena(makeCtx({ setorCodigo: 'RECURSOS_HUMANOS', cargoSetor: 'ENCARREGADO' }))).toMatchObject({
      permitido: true,
      somenteAtivos: false,
      requerMfaAal2: true,
    });
    expect(avaliarAcessoAtena(makeCtx({ setorCodigo: 'PEDAGOGICO', cargoSetor: 'ENCARREGADO' }))).toMatchObject({
      permitido: true,
      somenteAtivos: true,
      requerMfaAal2: false,
    });
    expect(avaliarAcessoAtena(makeCtx({ setorCodigo: 'PEDAGOGICO', cargoSetor: 'MEMBRO' })).permitido).toBe(false);
    expect(avaliarAcessoAtena(makeCtx({ setorCodigo: 'TRANSPORTE_ESCOLAR', cargoSetor: 'ENCARREGADO' })).permitido).toBe(false);
    expect(avaliarAcessoAtena(makeCtx({ permissoes: [] })).permitido).toBe(false);
  });

  it('preserva zero inicial do INEP e valida limites da demanda', () => {
    const ok = validarNovaDemandaAtena({
      ano_letivo: 2027,
      codigo_inep: '01234567',
      componente_curricular: 'Matemática',
      turno: 'MATUTINO',
      carga_horaria_semanal: 10,
    });
    expect(ok.ok).toBe(true);
    expect(ok.payload?.p_codigo_inep).toBe('01234567');

    expect(
      validarNovaDemandaAtena({
        ano_letivo: 2027,
        codigo_inep: '1234567',
        componente_curricular: 'Matemática',
        turno: 'MATUTINO',
        carga_horaria_semanal: 10,
      }).ok,
    ).toBe(false);

    expect(
      validarNovaDemandaAtena({
        ano_letivo: 2027,
        codigo_inep: '01234567',
        componente_curricular: 'Matemática',
        turno: 'MATUTINO',
        carga_horaria_semanal: 41,
      }).ok,
    ).toBe(false);
  });

  it('monta lote com whitelist estrita de 8 chaves, impede duplicados e valida turnos/coordenadas', () => {
    const sid1 = '11111111-1111-4111-8111-111111111111';
    const sid2 = '22222222-2222-4222-8222-222222222222';
    const res = montarLoteCandidatosAtena([
      {
        servidor_id: sid1,
        nome_exibicao_local: 'Docente Sintético',
        componente_curricular: 'Matemática',
        carga_atual_smeb: 0,
        carga_externa_declarada: 0,
        turnos_ocupados: [],
        tem_janela: false,
        latitude_origem: null,
        longitude_origem: null,
      },
      {
        servidor_id: sid2,
        componente_curricular: 'Matemática',
        carga_atual_smeb: 20,
        carga_externa_declarada: 30,
        turnos_ocupados: ['VESPERTINO', 'NOTURNO'],
        tem_janela: true,
        latitude_origem: -5.62,
        longitude_origem: -35.42,
      },
    ]);
    expect(res.ok).toBe(true);
    expect(res.candidatos).toHaveLength(2);
    expect(Object.keys(res.candidatos![0]).sort()).toEqual([
      'carga_atual_smeb',
      'carga_externa_declarada',
      'componente_curricular',
      'latitude_origem',
      'longitude_origem',
      'servidor_id',
      'tem_janela',
      'turnos_ocupados',
    ]);
    expect(res.candidatos![0].latitude_origem).toBeNull();
    expect(res.candidatos![0].longitude_origem).toBeNull();

    // Duplicado
    expect(
      montarLoteCandidatosAtena([
        { ...res.candidatos![0] },
        { ...res.candidatos![0] },
      ]).erro,
    ).toMatch(/repetido/);

    // Carga positiva sem turno
    expect(
      montarLoteCandidatosAtena([
        {
          servidor_id: sid1,
          componente_curricular: 'Matemática',
          carga_atual_smeb: 10,
          carga_externa_declarada: 0,
          turnos_ocupados: [],
          tem_janela: false,
          latitude_origem: -5.62,
          longitude_origem: -35.42,
        },
      ]).erro,
    ).toMatch(/turno ocupado/);

    // Apenas uma coordenada
    expect(
      montarLoteCandidatosAtena([
        {
          servidor_id: sid1,
          componente_curricular: 'Matemática',
          carga_atual_smeb: 0,
          carga_externa_declarada: 0,
          turnos_ocupados: [],
          tem_janela: false,
          latitude_origem: -5.62,
          longitude_origem: null,
        },
      ]).erro,
    ).toMatch(/juntas/);

    expect(traduzirErroAtena({ code: '42501' })).toMatch(/AAL2/);
    expect(traduzirErroAtena({ code: 'PT409' })).toMatch(/Recarregue/);
  });

  it('normaliza busca remota, diferencia homônimos e calcula janela lookahead de paginação', () => {
    expect(ATENA_SERVIDORES_PAGE_SIZE).toBe(50);
    expect(ATENA_DEMANDAS_PAGE_SIZE).toBe(25);

    expect(normalizarTermoBuscaAtena('   ')).toEqual({ raw: '', tipo: 'vazio', valor: '' });
    expect(normalizarTermoBuscaAtena('  AAAA1111-1111-4111-8111-111111111111  ')).toEqual({
      raw: 'AAAA1111-1111-4111-8111-111111111111',
      tipo: 'uuid',
      valor: 'aaaa1111-1111-4111-8111-111111111111',
    });
    expect(normalizarTermoBuscaAtena('01234567')).toEqual({ raw: '01234567', tipo: 'inep', valor: '01234567' });
    expect(normalizarTermoBuscaAtena('2027')).toEqual({ raw: '2027', tipo: 'ano', valor: '2027' });
    expect(normalizarTermoBuscaAtena('  Maria %_*(),\\  Silva  ')).toEqual({
      raw: 'Maria %_*(),\\ Silva',
      tipo: 'texto',
      valor: 'Maria Silva',
    });
    expect(normalizarTermoBuscaAtena('%_*(),\\')).toEqual({ raw: '%_*(),\\', tipo: 'vazio', valor: '' });

    const r1 = formatarRotuloServidorAtena({
      id: '11111111-2222-4333-8444-555555555555',
      nome: 'Maria Homônima',
      cargo: 'Professor',
      status: 'ATIVO',
    });
    const r2 = formatarRotuloServidorAtena({
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      nome: 'Maria Homônima',
      cargo: 'Professor',
      status: 'ATIVO',
    });
    expect(r1).toContain('ID 11111111');
    expect(r2).toContain('ID aaaaaaaa');
    expect(r1).not.toBe(r2);

    expect(calcularJanelaPaginacaoAtena(-3, 50)).toEqual({ paginaSegura: 0, from: 0, to: 50 });
    expect(calcularJanelaPaginacaoAtena(1, 50)).toEqual({ paginaSegura: 1, from: 50, to: 100 });
    expect(calcularJanelaPaginacaoAtena(2, 25)).toEqual({ paginaSegura: 2, from: 50, to: 75 });

    const cheios = Array.from({ length: 51 }, (_, i) => i);
    expect(fatiarPaginaAtena(cheios, 50)).toEqual({ itens: cheios.slice(0, 50), temProxima: true });
    expect(fatiarPaginaAtena(cheios.slice(0, 50), 50)).toEqual({ itens: cheios.slice(0, 50), temProxima: false });
  });
});
