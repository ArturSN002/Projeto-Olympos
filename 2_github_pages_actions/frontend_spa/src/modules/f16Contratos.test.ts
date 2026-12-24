import { describe, expect, it } from 'vitest';
import {
  calcularOperacaoVoltaNormalPadraoIso,
  converterDatetimeLocalParaFortalezaIso,
  filtrarAvisosMuralVigentes,
  formatarIsoParaDatetimeLocal,
  gerarRascunhoAvisoTransporte,
  isAvisoMuralVigente,
  isEventoFormacao,
  isImpactoTransporte,
  montarPayloadQrFormacao,
  parseCodigosInepTexto,
  parseListaInscricoesFormacao,
  particionarEmLotes,
  resumirParticipacoesFormacao,
  rotuloOrigemCalendario,
  traduzirErroSqlB5,
} from './f16Contratos';

describe('f16Contratos (Onda F16 — Ciclo 4)', () => {
  it('classifica corretamente tipos de impacto operacional', () => {
    expect(isImpactoTransporte('MUDANCA_HORARIO')).toBe(true);
    expect(isImpactoTransporte('DIA_SEM_AULA')).toBe(true);
    expect(isImpactoTransporte('FERIADO_MUNICIPAL')).toBe(true);
    expect(isImpactoTransporte('CALENDARIO_UNIVERSITARIO')).toBe(true);
    expect(isImpactoTransporte('FORMACAO_PEDAGOGICA')).toBe(false);
    expect(isImpactoTransporte('NENHUM')).toBe(false);
    expect(isEventoFormacao('FORMACAO_PEDAGOGICA')).toBe(true);
    expect(rotuloOrigemCalendario('UNIVERSITARIO')).toBe('Calendário Universitário');
    expect(rotuloOrigemCalendario('FERIADO_MUNICIPAL')).toBe('Feriado Municipal');
  });

  it('filtra avisos expirados por operacao_volta_normal_em e por expira_em', () => {
    const agora = new Date('2026-12-24T15:00:00-03:00');
    expect(
      isAvisoMuralVigente({ operacao_volta_normal_em: '2026-12-24T14:59:59-03:00' }, agora),
    ).toBe(false);
    expect(
      isAvisoMuralVigente({ operacao_volta_normal_em: '2026-12-24T15:00:01-03:00' }, agora),
    ).toBe(true);
    expect(isAvisoMuralVigente({ expira_em: '2026-12-23' }, agora)).toBe(false);
    expect(isAvisoMuralVigente({ expira_em: '2026-12-24' }, agora)).toBe(true);
    expect(isAvisoMuralVigente({}, agora)).toBe(true);

    const lista = [
      { id: 'expirado', operacao_volta_normal_em: '2026-12-20T07:00:00-03:00' },
      { id: 'vigente', operacao_volta_normal_em: '2026-12-26T07:00:00-03:00' },
      { id: 'sem-data' },
    ];
    expect(filtrarAvisosMuralVigentes(lista, agora).map((a) => a.id)).toEqual([
      'vigente',
      'sem-data',
    ]);
  });

  it('gera ISO -03:00 futuro e converte datetime-local corretamente', () => {
    const agora = new Date('2026-12-24T10:00:00-03:00');
    expect(calcularOperacaoVoltaNormalPadraoIso('2026-12-25', null, agora)).toBe(
      '2026-12-26T07:00:00-03:00',
    );
    expect(calcularOperacaoVoltaNormalPadraoIso('2026-12-25', '2026-12-29', agora)).toBe(
      '2026-12-29T07:00:00-03:00',
    );
    // Data passada recua para o dia seguinte a agora
    expect(calcularOperacaoVoltaNormalPadraoIso('2026-12-20', null, agora)).toBe(
      '2026-12-25T07:00:00-03:00',
    );

    const iso = converterDatetimeLocalParaFortalezaIso('2026-12-28T06:30');
    expect(iso).toBe('2026-12-28T06:30:00-03:00');
    expect(formatarIsoParaDatetimeLocal(iso)).toBe('2026-12-28T06:30');

    const rascunho = gerarRascunhoAvisoTransporte(
      {
        id: 'age_1',
        titulo: 'Feriado Municipal de Emancipação',
        dataInicio: '2026-12-28',
        dataFim: '2026-12-28',
        tipoImpactoOperacional: 'FERIADO_MUNICIPAL',
      },
      agora,
    );
    expect(rascunho.titulo.length).toBeGreaterThanOrEqual(3);
    expect(rascunho.titulo.length).toBeLessThanOrEqual(120);
    expect(rascunho.texto).toContain('28/12/2026');
    expect(rascunho.operacaoVoltaNormalEm).toBe('2026-12-29T07:00:00-03:00');
  });

  it('parseia lista INEP e CSV/linhas de inscrições com UUIDs estáveis', () => {
    expect(parseCodigosInepTexto('24012345, 24098765; inválido 123, 24012345')).toEqual([
      '24012345',
      '24098765',
    ]);

    let seq = 0;
    const gen = () => `00000000-0000-4000-8000-00000000000${++seq}`;
    const res = parseListaInscricoesFormacao(
      [
        'Nome;Email;INEP;Status',
        'Maria Silva;maria@smeb.rn.gov.br;24012345;INSCRITO',
        'João Souza;joao@smeb.rn.gov.br;24098765;LISTA_ESPERA',
        'x',
      ].join('\n'),
      gen,
    );
    expect(res.itens).toHaveLength(2);
    expect(res.ignorados).toEqual(['x']);
    expect(res.itens[0]).toMatchObject({
      id: '00000000-0000-4000-8000-000000000001',
      nome_participante: 'Maria Silva',
      codigo_inep_lotacao: '24012345',
      status_inscricao: 'INSCRITO',
    });
    expect(res.itens[1].status_inscricao).toBe('LISTA_ESPERA');
  });

  it('separa inscrição de presença validada e ignora lista de espera/cancelados nos elegíveis', () => {
    const resumo = resumirParticipacoesFormacao([
      { id: '1', nome_participante: 'A', status_inscricao: 'INSCRITO', status_presenca: 'PRESENTE_VALIDADO' },
      { id: '2', nome_participante: 'B', status_inscricao: 'INSCRITO', status_presenca: 'PRESENTE_VALIDADO', cert_id: 'SMEB-FORM-2' },
      { id: '3', nome_participante: 'C', status_inscricao: 'INSCRITO', status_presenca: 'PENDENTE_VALIDACAO' },
      { id: '4', nome_participante: 'D', status_inscricao: 'LISTA_ESPERA', status_presenca: 'PRESENTE_VALIDADO' },
      { id: '5', nome_participante: 'E', status_inscricao: 'CANCELADO', status_presenca: 'AUSENTE' },
    ]);
    expect(resumo).toEqual({
      total: 5,
      inscritos: 3,
      listaEspera: 1,
      cancelados: 1,
      presentesValidados: 2,
      pendentesValidacao: 1,
      ausentes: 0,
      parciais: 0,
      jaCertificados: 1,
      elegiveisPendentesEmissao: 1,
    });
  });

  it('monta payload QR exato da migração 096 preservando carga horária decimal', () => {
    const payload = montarPayloadQrFormacao(
      {
        id: 'evt_form_1',
        titulo: 'Oficina BNCC Computação',
        data_inicio: '2026-12-20',
        data_fim: '2026-12-20',
        carga_horaria_horas: 4.5,
      },
      {
        participacao_id: '11111111-2222-3333-4444-555555555555',
        cert_id: 'SMEB-FORM-11111111222233334444555555555555',
        nome_participante: 'Ana Paula',
        identificador_hash: 'HASH_ANA_01',
      },
      '2026-12-24T18:00:00.000Z',
    );
    expect(payload).toEqual({
      cert_id: 'SMEB-FORM-11111111222233334444555555555555',
      event_type: 'CERTIFICADO',
      event_name: 'Oficina BNCC Computação',
      event_date: '2026-12-20',
      hours: 4.5,
      recipient_name: 'Ana Paula',
      recipient_id_hash: 'HASH_ANA_01',
      issued_at: '2026-12-24T18:00:00.000Z',
      issuer: 'SMEB Ceará-Mirim/RN',
    });
  });

  it('traduz erros B5 SQLSTATE/PostgREST e particiona lotes de até 15 itens', () => {
    expect(traduzirErroSqlB5({ code: 'PGRST202', message: 'not found' }, 'Formação').backendPendente).toBe(true);
    expect(traduzirErroSqlB5({ code: '42501', message: 'Sem permissão' }, 'Aviso').naoAutorizado).toBe(true);
    expect(traduzirErroSqlB5({ code: '23505', message: 'Aviso duplicado' }, 'Aviso').duplicado).toBe(true);
    expect(traduzirErroSqlB5({ code: '23514', message: 'Presença travada' }, 'Presença').codigo).toBe('23514');
    const lotes = particionarEmLotes(Array.from({ length: 32 }, (_, i) => i), 15);
    expect(lotes.map((l) => l.length)).toEqual([15, 15, 2]);
  });
});
