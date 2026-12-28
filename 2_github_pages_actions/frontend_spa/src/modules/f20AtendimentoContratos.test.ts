import { describe, expect, it, vi } from 'vitest';
import {
  avaliarElegibilidadeConsoleAtendimento,
  CATALOGO_ATENDIMENTO_PADRAO,
  consultarAtendimentoPublico,
  interpretarComandoLocal,
  isAtendimentoPublicoAtivo,
  montarComandoGuiado,
  simularAtendimentoLocal,
  validarMensagemAtendimento,
  validarOrientacaoEditorial,
} from './f20AtendimentoContratos';

describe('Atendimento Conversacional Oficial — Contratos, Cliente Anônimo e Simulador', () => {
  it('mantém o widget público inativo por padrão no Hub publicado', () => {
    delete (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__;
    expect(isAtendimentoPublicoAtivo()).toBe(false);

    (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__ = true;
    expect(isAtendimentoPublicoAtivo()).toBe(true);
    delete (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__;
  });

  it('valida limites de mensagem (128 chars, controle, 1024 bytes) e construtores guiados preservando zero inicial no INEP', () => {
    expect(validarMensagemAtendimento('menu')).toEqual({ ok: true, valor: 'menu' });
    expect(validarMensagemAtendimento('').ok).toBe(false);
    expect(validarMensagemAtendimento('a'.repeat(129)).ok).toBe(false);
    expect(validarMensagemAtendimento('menu\n').ok).toBe(false);

    expect(montarComandoGuiado('MENU')).toEqual({ ok: true, mensagem: 'menu' });
    expect(montarComandoGuiado('TRANSPORTE')).toEqual({ ok: true, mensagem: '3' });
    expect(montarComandoGuiado('ESCOLAS', '')).toEqual({ ok: true, mensagem: '1' });
    expect(montarComandoGuiado('ESCOLAS', '01000001')).toEqual({ ok: true, mensagem: '1 01000001' });
    expect(montarComandoGuiado('ESCOLAS', '1000001').ok).toBe(false);

    expect(montarComandoGuiado('AUTENTICIDADE_ATO', '11111111-2222-4333-8444-555555555555')).toEqual({
      ok: true,
      mensagem: '2 11111111-2222-4333-8444-555555555555',
    });
    expect(montarComandoGuiado('AUTENTICIDADE_CERTIFICADO', 'SMEB-FORM-0123456789ABCDEF0123456789ABCDEF')).toEqual({
      ok: true,
      mensagem: '2 SMEB-FORM-0123456789abcdef0123456789abcdef',
    });
    expect(montarComandoGuiado('AUTENTICIDADE_CERTIFICADO', 'SMEB-FORM-123').ok).toBe(false);

    expect(montarComandoGuiado('DIARIO', 'abcdef12')).toEqual({ ok: true, mensagem: '4 ABCDEF12' });
    expect(montarComandoGuiado('PROTOCOLO', 'pend-2026-100001-123')).toEqual({
      ok: true,
      mensagem: '/status PEND-2026-100001-123',
    });
    expect(montarComandoGuiado('PROTOCOLO', '12345').ok).toBe(false);
  });

  it('espelha a regra editorial de orientação da migração 104', () => {
    expect(validarOrientacaoEditorial('Consulte a unidade pelo INEP.').ok).toBe(true);
    expect(validarOrientacaoEditorial('').ok).toBe(false);
    expect(validarOrientacaoEditorial('a'.repeat(241)).ok).toBe(false);
    expect(validarOrientacaoEditorial('Fale com teste@exemplo.org').ok).toBe(false);
    expect(validarOrientacaoEditorial('Acesse https://exemplo.org').ok).toBe(false);
    expect(validarOrientacaoEditorial('Use <b>negrito</b>').ok).toBe(false);
    expect(validarOrientacaoEditorial('Ligue 84 99999-0000').ok).toBe(false);
    expect(validarOrientacaoEditorial('Linha 1\nLinha 2').ok).toBe(false);
  });

  it('executa POST anônimo estrito e trata 200, NAO_RECONHECIDA, 400/413/415/422, 429, 503 e abort', async () => {
    const fetcher = vi.fn<typeof fetch>();

    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, intencao: 'MENU', resposta: 'Atendimento oficial da SMEB' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const ok = await consultarAtendimentoPublico({
      mensagem: 'menu',
      baseUrl: 'https://exemplo.supabase.co/',
      fetcher,
    });
    expect(ok).toEqual({
      ok: true,
      status: 200,
      intencao: 'MENU',
      resposta: 'Atendimento oficial da SMEB',
    });
    expect(fetcher).toHaveBeenCalledWith('https://exemplo.supabase.co/functions/v1/atendimento-conversacional', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mensagem: 'menu' }),
      signal: undefined,
    });

    // 429 com Retry-After
    fetcher.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, codigo: 'LIMITE_DE_CONSULTAS' }), {
        status: 429,
        headers: { 'Retry-After': '14' },
      }),
    );
    const r429 = await consultarAtendimentoPublico({
      mensagem: '3',
      baseUrl: 'https://exemplo.supabase.co',
      fetcher,
    });
    expect(r429.ok).toBe(false);
    if (!r429.ok) {
      expect(r429.status).toBe(429);
      expect(r429.retryAfterSeconds).toBe(14);
    }

    for (const status of [400, 413, 415, 422] as const) {
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false }), { status }));
      const r = await consultarAtendimentoPublico({
        mensagem: 'menu',
        baseUrl: 'https://exemplo.supabase.co',
        fetcher,
      });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.status).toBe(status);
        expect(r.codigo).toBe('ENTRADA_INVALIDA');
      }
    }

    // 503 sem fallback interno
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false }), { status: 503 }));
    const r503 = await consultarAtendimentoPublico({
      mensagem: '4',
      baseUrl: 'https://exemplo.supabase.co',
      fetcher,
    });
    expect(r503.ok).toBe(false);
    if (!r503.ok) {
      expect(r503.status).toBe(503);
      expect(r503.codigo).toBe('ATENDIMENTO_INDISPONIVEL');
    }

    // Payload inválido cai em indisponível
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, intencao: 'INVALIDA' }), { status: 200 }));
    const rBad = await consultarAtendimentoPublico({
      mensagem: 'menu',
      baseUrl: 'https://exemplo.supabase.co',
      fetcher,
    });
    expect(rBad.ok).toBe(false);
    if (!rBad.ok) expect(rBad.status).toBe(503);

    // AbortError
    fetcher.mockRejectedValueOnce(Object.assign(new Error('Abortado'), { name: 'AbortError' }));
    const rAbort = await consultarAtendimentoPublico({
      mensagem: 'menu',
      baseUrl: 'https://exemplo.supabase.co',
      fetcher,
    });
    expect(rAbort.ok).toBe(false);
    if (!rAbort.ok) expect(rAbort.abortado).toBe(true);
  });

  it('interpreta e simula localmente distinguindo certificado e assinatura de ato sem rede', () => {
    expect(interpretarComandoLocal('1 01000001')).toEqual({ intencao: 'ESCOLAS', codigo: '01000001' });
    expect(interpretarComandoLocal('texto livre qualquer')).toEqual({ intencao: 'NAO_RECONHECIDA', codigo: null });

    const menuSim = simularAtendimentoLocal('menu', CATALOGO_ATENDIMENTO_PADRAO);
    expect(menuSim.intencao).toBe('MENU');
    expect(menuSim.resposta).toContain('1 · Escolas e matrículas');

    const certSim = simularAtendimentoLocal(
      '2 SMEB-FORM-0123456789abcdef0123456789abcdef',
      CATALOGO_ATENDIMENTO_PADRAO,
    );
    expect(certSim.resposta).toContain('Cadastro de certificado localizado');
    expect(certSim.resposta).toContain('QR');

    const atoSim = simularAtendimentoLocal('2 11111111-2222-4333-8444-555555555555', CATALOGO_ATENDIMENTO_PADRAO);
    expect(atoSim.resposta).toContain('Assinatura conferida');
    expect(atoSim.resposta).toContain('PDF no Hub');

    const catalogoDesativado = CATALOGO_ATENDIMENTO_PADRAO.map((c) =>
      c.intencao === 'DIARIO' ? { ...c, ativo: false } : c,
    );
    expect(simularAtendimentoLocal('4', catalogoDesativado).resposta).toContain('desativada');
  });

  it('aplica a elegibilidade estrita do console (origem RPC + encarregado ativo do Gabinete + mural.publicar + AAL2)', () => {
    expect(
      avaliarElegibilidadeConsoleAtendimento(
        {
          autenticado: true,
          ativo: true,
          setorCodigo: 'GABINETE',
          cargoSetor: 'ENCARREGADO',
          permissoes: ['mural.publicar'],
          origem: 'rpc',
        },
        'aal2',
      ),
    ).toBe('AUTORIZADO');

    expect(
      avaliarElegibilidadeConsoleAtendimento(
        {
          autenticado: true,
          ativo: true,
          setorCodigo: 'GABINETE',
          cargoSetor: 'ENCARREGADO',
          permissoes: ['mural.publicar'],
          origem: 'rpc',
        },
        'aal1',
      ),
    ).toBe('REQUER_AAL2');

    // Fail-closed: fallback local ou origem ausente não libera o console nem consulta tabelas
    for (const origem of ['fallback_legado', undefined, null] as const) {
      expect(
        avaliarElegibilidadeConsoleAtendimento(
          {
            autenticado: true,
            ativo: true,
            setorCodigo: 'GABINETE',
            cargoSetor: 'ENCARREGADO',
            permissoes: ['mural.publicar'],
            origem,
          },
          'aal2',
        ),
      ).toBe('PERMISSOES_NAO_CONFIRMADAS');
    }

    const negados = [
      { autenticado: false, ativo: true, setorCodigo: 'GABINETE', cargoSetor: 'ENCARREGADO', permissoes: ['mural.publicar'], origem: 'rpc' },
      { autenticado: true, ativo: false, setorCodigo: 'GABINETE', cargoSetor: 'ENCARREGADO', permissoes: ['mural.publicar'], origem: 'rpc' },
      { autenticado: true, ativo: true, setorCodigo: 'MODERADOR', cargoSetor: 'MODERADOR', permissoes: ['mural.publicar'], origem: 'rpc' },
      { autenticado: true, ativo: true, setorCodigo: 'NUTRICAO', cargoSetor: 'ENCARREGADO', permissoes: ['mural.publicar'], origem: 'rpc' },
      { autenticado: true, ativo: true, setorCodigo: 'NUTRICAO', cargoSetor: 'ENCARREGADO', permissoes: ['mural.publicar'], origem: 'fallback_legado' },
      { autenticado: true, ativo: true, setorCodigo: 'GABINETE', cargoSetor: 'MEMBRO', permissoes: ['mural.publicar'], origem: 'rpc' },
      { autenticado: true, ativo: true, setorCodigo: 'GABINETE', cargoSetor: 'ENCARREGADO', permissoes: [], origem: 'rpc' },
    ];
    for (const ctx of negados) {
      expect(avaliarElegibilidadeConsoleAtendimento(ctx, 'aal2')).toBe('NEGADO');
    }
  });
});
