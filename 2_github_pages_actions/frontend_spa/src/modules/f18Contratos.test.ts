import { describe, expect, it } from 'vitest';
import type { ContextoAcessoAtual } from '../core/rbacEngine';
import {
  avaliarAcessoAssinaturaAtos,
  avaliarAcessoAuditoriaFolha,
  avaliarVerificacaoPublicaAto,
  bytesParaBase64Url,
  bytesParaHexMinusculo,
  contarEmEsclarecimento,
  documentoElegivelAssinaturaPiloto,
  extrairPublicJwkPermitida,
  montarMensagemAtoV1,
  montarRascunhoMinutaEsclarecimento,
  montarUrlVerificacaoPublicaAto,
  normalizarParecerSaneamento,
  statusPermitidosParaTransicao,
  traduzirErroAssinaturaAtos,
  traduzirErroAuditoriaFolha,
  validarCompetenciaAuditoria,
  validarSaneamentoFolha,
} from './f18Contratos';

function makeCtx(overrides: Partial<ContextoAcessoAtual> = {}): ContextoAcessoAtual {
  return {
    autenticado: true,
    ativo: true,
    setorCodigo: 'RECURSOS_HUMANOS',
    setorNome: 'Recursos Humanos',
    siglaOficio: 'RH',
    cargoSetor: 'ENCARREGADO',
    roleLegado: 'RH_COMISSAO',
    requerMfa: true,
    isModerador: false,
    isGabinete: false,
    isEncarregado: true,
    permissoes: ['servidores.ver'],
    paginasPermitidas: ['visao-geral', 'servidores'],
    origem: 'rpc',
    ...overrides,
  };
}

describe('f18Contratos — F18.1 Auditoria Preventiva da Folha (099)', () => {
  it('avalia acesso estritamente para encarregados ativos de RH/Jurídico/Gabinete em AAL2 e bloqueia moderador', () => {
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'RECURSOS_HUMANOS' }), 'aal2').permitido).toBe(true);
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'JURIDICO' }), 'aal2').permitido).toBe(true);
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'GABINETE', isGabinete: true }), 'aal2').permitido).toBe(true);

    // Jurídico sem AAL2 é bloqueado
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'JURIDICO' }), 'aal1').permitido).toBe(false);
    // Moderador global é bloqueado pela 099/038
    expect(
      avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'MODERADOR', cargoSetor: 'MODERADOR', isModerador: true }), 'aal2').permitido,
    ).toBe(false);
    // Membro ou outro setor ou sem servidores.ver
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ cargoSetor: 'MEMBRO', isEncarregado: false }), 'aal2').permitido).toBe(false);
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ setorCodigo: 'PEDAGOGICO' }), 'aal2').permitido).toBe(false);
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ permissoes: [] }), 'aal2').permitido).toBe(false);
    expect(avaliarAcessoAuditoriaFolha(makeCtx({ ativo: false }), 'aal2').permitido).toBe(false);
  });

  it('valida competência, parecer normalizado, transições de status e minuta sem PII', () => {
    expect(validarCompetenciaAuditoria('2026-12')).toEqual({ ok: true, valor: '2026-12' });
    expect(validarCompetenciaAuditoria('2026-13').ok).toBe(false);
    expect(validarCompetenciaAuditoria('26-12').ok).toBe(false);

    expect(normalizarParecerSaneamento('  Parecer   com \n espaços  ')).toBe('Parecer com espaços');

    expect(statusPermitidosParaTransicao('PENDENTE_VERIFICACAO')).toEqual([
      'NOTIFICADO_ESCLARECIMENTO',
      'REGULARIDADE_COMPROVADA',
      'OPCAO_FORMALIZADA',
      'ARQUIVADO_JUSTIFICADO',
    ]);
    expect(statusPermitidosParaTransicao('NOTIFICADO_ESCLARECIMENTO')).toEqual([
      'REGULARIDADE_COMPROVADA',
      'OPCAO_FORMALIZADA',
      'ARQUIVADO_JUSTIFICADO',
    ]);
    expect(statusPermitidosParaTransicao('ARQUIVADO_JUSTIFICADO')).toEqual([]);

    const id = '10000000-0000-4000-8000-000000000001';
    expect(
      validarSaneamentoFolha({
        achadoId: id,
        statusAtual: 'PENDENTE_VERIFICACAO',
        statusDestino: 'NOTIFICADO_ESCLARECIMENTO',
        parecer: '  curto  ',
      }).ok,
    ).toBe(false);
    expect(
      validarSaneamentoFolha({
        achadoId: id,
        statusAtual: 'NOTIFICADO_ESCLARECIMENTO',
        statusDestino: 'NOTIFICADO_ESCLARECIMENTO',
        parecer: 'Tentativa repetida com texto suficiente.',
      }).ok,
    ).toBe(false);
    expect(
      validarSaneamentoFolha({
        achadoId: id,
        statusAtual: 'NOTIFICADO_ESCLARECIMENTO',
        statusDestino: 'REGULARIDADE_COMPROVADA',
        parecer: 'Documentação conferida pela equipe.',
      }).ok,
    ).toBe(true);

    expect(
      contarEmEsclarecimento([
        {
          id,
          nome_exibicao_mascarado: 'Vínculo ABC',
          tipologia: 'ACUMULO_ACIMA_60H',
          severidade: 'OBSERVACAO',
          soma_carga_horaria: 61,
          entes_envolvidos: ['Ceará-Mirim'],
          status_saneamento: 'NOTIFICADO_ESCLARECIMENTO',
          atualizado_em: '2026-12-27T00:00:00Z',
        },
      ]),
    ).toBe(1);

    const minuta = montarRascunhoMinutaEsclarecimento(
      { id, nome_exibicao_mascarado: 'Vínculo ABC123', tipologia: 'TRIPLICE_VINCULO', entes_envolvidos: ['Ceará-Mirim', 'Natal'] },
      '2099-02',
    );
    expect(minuta.assunto).toContain('Três ou mais vínculos');
    expect(minuta.corpo).toContain('rascunho');
    expect(minuta.corpo).toContain('Ceará-Mirim, Natal');
    expect(traduzirErroAuditoriaFolha({ code: 'PT409' })).toMatch(/recarregado/);
    expect(traduzirErroAuditoriaFolha({ code: '42501' })).toMatch(/AAL2/);
  });
});

describe('f18Contratos — F18.2 Assinatura Institucional Verificável (100)', () => {
  it('avalia acesso AAL2 para Moderador e Encarregado do Gabinete com permissões por tipo de ato', () => {
    expect(
      avaliarAcessoAssinaturaAtos(
        makeCtx({ setorCodigo: 'GABINETE', isGabinete: true, permissoes: ['oficios.emitir'] }),
        'aal2',
      ),
    ).toMatchObject({ podeGerirChaves: true, podeAssinarOficio: true, podeAssinarPortaria: false, podeRevogarQualquerChave: false });

    expect(
      avaliarAcessoAssinaturaAtos(
        makeCtx({ setorCodigo: 'GABINETE', isGabinete: true, permissoes: ['portarias.emitir_lote'] }),
        'aal2',
      ),
    ).toMatchObject({ podeGerirChaves: true, podeAssinarOficio: false, podeAssinarPortaria: true });

    expect(
      avaliarAcessoAssinaturaAtos(makeCtx({ setorCodigo: 'GABINETE', isGabinete: true }), 'aal1').podeGerirChaves,
    ).toBe(false);

    expect(
      avaliarAcessoAssinaturaAtos(
        makeCtx({ setorCodigo: 'MODERADOR', cargoSetor: 'MODERADOR', isModerador: true, permissoes: [] }),
        'aal2',
      ),
    ).toMatchObject({ podeGerirChaves: true, podeAssinarOficio: true, podeAssinarPortaria: true, podeRevogarQualquerChave: true });
  });

  it('valida elegibilidade de documentos, mensagem OLYMPOS-ATO-V1 e JWK pública sem campo privado d', () => {
    expect(
      documentoElegivelAssinaturaPiloto({ id: '123456', tipo: 'OFICIO', orgao_emissor: 'SMEB', setor_codigo: 'GABINETE' }),
    ).toEqual({ elegivel: true, documentoId: '123456' });
    expect(
      documentoElegivelAssinaturaPiloto({ id: '123456', tipo: 'PORTARIA', orgao_emissor: null, setor_codigo: 'GABINETE' }).elegivel,
    ).toBe(false);
    expect(
      documentoElegivelAssinaturaPiloto({ id: '123456', tipo: 'OFICIO', orgao_emissor: 'OUTRA', setor_codigo: 'GABINETE' }).elegivel,
    ).toBe(false);
    expect(
      documentoElegivelAssinaturaPiloto({ id: '9223372036854775808', tipo: 'OFICIO', orgao_emissor: 'SMEB', setor_codigo: 'GABINETE' }).elegivel,
    ).toBe(false);

    const msg = new TextDecoder().decode(montarMensagemAtoV1('42', 'kid-1', 'a'.repeat(64)));
    expect(msg).toBe(JSON.stringify(['OLYMPOS-ATO-V1', '42', 'kid-1', 'a'.repeat(64)]));

    expect(bytesParaHexMinusculo(new Uint8Array([0x0a, 0xff]))).toBe('0aff');
    expect(bytesParaBase64Url(new Uint8Array([251, 255]))).toBe('-_8');

    const x = 'A'.repeat(43);
    const y = 'B'.repeat(43);
    const pub = extrairPublicJwkPermitida({ kty: 'EC', crv: 'P-256', x, y, d: 'SEGREDO', ext: true });
    expect(pub).toEqual({ kty: 'EC', crv: 'P-256', x, y });
    expect('d' in pub).toBe(false);
  });

  it('distingue conferido, registro válido sem PDF, arquivo divergente e chave inativa', () => {
    const hash = 'a'.repeat(64);
    const base = {
      codigo_verificacao: '10000000-0000-4000-8000-000000000001',
      pdf_sha256: hash,
      tipo: 'OFICIO',
      modalidade_assinatura: 'ECDSA_P256_INSTITUCIONAL',
      assinado_em: '2026-12-27T01:00:00Z',
      assinatura_confirmada: true,
      estado: 'ASSINATURA_CONFERIDA',
    };
    expect(avaliarVerificacaoPublicaAto(base, hash).veredito).toBe('conferido');
    expect(avaliarVerificacaoPublicaAto(base, null).veredito).toBe('registro_valido');
    expect(avaliarVerificacaoPublicaAto(base, 'b'.repeat(64)).veredito).toBe('divergente');
    expect(avaliarVerificacaoPublicaAto({ ...base, assinatura_confirmada: false, estado: 'CHAVE_INATIVA' }, hash).veredito).toBe(
      'chave_inativa',
    );
    expect(montarUrlVerificacaoPublicaAto('https://artursn002.github.io/Projeto-Olympos/#oficios', base.codigo_verificacao)).toBe(
      `https://artursn002.github.io/Projeto-Olympos/#verificar-ato?codigo_verificacao=${base.codigo_verificacao}`,
    );
    expect(traduzirErroAssinaturaAtos({ code: 'MANIFESTO_AUSENTE' }, 404)).toMatch(/manifesto/);
    expect(traduzirErroAssinaturaAtos({ code: 'LIMITE_EXCEDIDO' }, 429)).toMatch(/Limite/);
    expect(traduzirErroAssinaturaAtos({ code: 'MODALIDADE_NAO_HABILITADA' }, 422)).toMatch(/ECDSA_P256_INSTITUCIONAL/);
  });
});
