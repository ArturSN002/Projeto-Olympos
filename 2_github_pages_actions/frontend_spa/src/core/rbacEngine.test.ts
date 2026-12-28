import { describe, expect, it, vi } from 'vitest';
import {
  SETORES_ORGANIZACIONAIS,
  carregarContextoAcesso,
  computarRequerMfa,
  construirFallbackPorPerfil,
  formatarCargoSetorBadge,
  inferirCargoPorRoleLegado,
  inferirSetorPorRoleLegado,
  isContextoConfirmadoRpc,
  limparContextoAcesso,
  podeAcessarPagina,
  temPermissao,
} from './rbacEngine';

describe('rbacEngine (10 Setores x 5 Níveis)', () => {
  it('expõe os 10 setores organizacionais canônicos da SMEB', () => {
    expect(SETORES_ORGANIZACIONAIS).toHaveLength(10);
    const codigos = SETORES_ORGANIZACIONAIS.map((s) => s.codigo);
    expect(codigos).toContain('MODERADOR');
    expect(codigos).toContain('GABINETE');
    expect(codigos).toContain('PEDAGOGICO');
    expect(codigos).toContain('ADMINISTRATIVO');
    expect(codigos).toContain('ENGENHARIA');
  });

  it('infere setor e cargo a partir de roles legados e campos explícitos', () => {
    expect(inferirSetorPorRoleLegado('MODERADOR')).toBe('MODERADOR');
    expect(inferirSetorPorRoleLegado('ADMIN_GABINETE')).toBe('GABINETE');
    expect(inferirSetorPorRoleLegado('RH_COMISSAO')).toBe('RECURSOS_HUMANOS');
    expect(inferirSetorPorRoleLegado('JURIDICO')).toBe('JURIDICO');
    expect(inferirSetorPorRoleLegado('PEDAGOGICO_EVENTOS', 'TRANSPORTE_ESCOLAR')).toBe('TRANSPORTE_ESCOLAR');

    expect(inferirCargoPorRoleLegado('MODERADOR')).toBe('MODERADOR');
    expect(inferirCargoPorRoleLegado('ADMIN_GABINETE')).toBe('ENCARREGADO');
    expect(inferirCargoPorRoleLegado('PEDAGOGICO_EVENTOS')).toBe('MEMBRO');
    expect(inferirCargoPorRoleLegado('PEDAGOGICO_EVENTOS', 'ENCARREGADO')).toBe('ENCARREGADO');
  });

  it('aplica obrigatoriedade de 2FA para Moderador, Gabinete e Encarregado Jurídico', () => {
    expect(computarRequerMfa('MODERADOR', 'MODERADOR')).toBe(true);
    expect(computarRequerMfa('GABINETE', 'MEMBRO')).toBe(true);
    expect(computarRequerMfa('JURIDICO', 'ENCARREGADO')).toBe(true);
    expect(computarRequerMfa('JURIDICO', 'MEMBRO')).toBe(false);
    expect(computarRequerMfa('PEDAGOGICO', 'ENCARREGADO')).toBe(false);
  });

  it('constrói fallback seguro para Visitante e aplica exclusividades', () => {
    const visit = construirFallbackPorPerfil('VISITANTE');
    expect(visit.autenticado).toBe(false);
    expect(podeAcessarPagina('visao-geral', visit)).toBe(true);
    expect(podeAcessarPagina('diario-oficial', visit)).toBe(true);
    expect(podeAcessarPagina('escolas', visit)).toBe(true);
    expect(podeAcessarPagina('configuracoes', visit)).toBe(true);
    expect(podeAcessarPagina('oficios', visit)).toBe(false);
    expect(podeAcessarPagina('portarias', visit)).toBe(false);

    const pedCtx = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'PEDAGOGICO',
      cargo_setor: 'MEMBRO',
    });
    expect(pedCtx.autenticado).toBe(true);
    expect(podeAcessarPagina('portarias', pedCtx)).toBe(false);
    expect(podeAcessarPagina('licencas', pedCtx)).toBe(false);
    expect(podeAcessarPagina('pendencias', pedCtx)).toBe(true);
    expect(temPermissao('rbac.gerir', pedCtx)).toBe(false);

    const modCtx = construirFallbackPorPerfil('MODERADOR');
    expect(temPermissao('rbac.gerir', modCtx)).toBe(true);
    expect(podeAcessarPagina('portarias', modCtx)).toBe(true);
    expect(podeAcessarPagina('pss', modCtx)).toBe(true);
  });

  it('formata badge orgânico de cargo e setor corretamente', () => {
    expect(formatarCargoSetorBadge('MODERADOR', 'MODERADOR')).toBe('Moderador');
    expect(formatarCargoSetorBadge('RECURSOS_HUMANOS', 'ENCARREGADO')).toBe('Encarregado • Recursos Humanos');
    expect(formatarCargoSetorBadge('NUTRICAO', 'MEMBRO')).toBe('Membro • Nutrição');
  });

  it('aplica matriz de permissões do módulo Transporte Escolar', () => {
    const transpEnc = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'TRANSPORTE_ESCOLAR',
      cargo_setor: 'ENCARREGADO',
    });
    expect(podeAcessarPagina('transporte', transpEnc)).toBe(true);
    expect(temPermissao('transporte.ver', transpEnc)).toBe(true);
    expect(temPermissao('transporte.gerir_semestres', transpEnc)).toBe(true);
    expect(temPermissao('transporte.auditar', transpEnc)).toBe(true);
    expect(temPermissao('transporte.operar', transpEnc)).toBe(true);
    expect(temPermissao('transporte.revelar_pii', transpEnc)).toBe(true);
    expect(temPermissao('transporte.lgpd_excluir', transpEnc)).toBe(false);

    const transpMem = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'TRANSPORTE_ESCOLAR',
      cargo_setor: 'MEMBRO',
    });
    expect(podeAcessarPagina('transporte', transpMem)).toBe(true);
    expect(temPermissao('transporte.ver', transpMem)).toBe(true);
    expect(temPermissao('transporte.operar', transpMem)).toBe(true);
    expect(temPermissao('transporte.gerir_semestres', transpMem)).toBe(false);
    expect(temPermissao('transporte.revelar_pii', transpMem)).toBe(false);

    const nutEnc = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'NUTRICAO',
      cargo_setor: 'ENCARREGADO',
    });
    expect(podeAcessarPagina('transporte', nutEnc)).toBe(false);
    expect(temPermissao('transporte.ver', nutEnc)).toBe(false);
  });

  it('aplica segregação RBAC da Onda F15 (Engenharia reserva/vincula, sem baixa patrimonial)', () => {
    const engEnc = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'ENGENHARIA',
      cargo_setor: 'ENCARREGADO',
    });
    expect(podeAcessarPagina('inventario', engEnc)).toBe(true);
    expect(temPermissao('inventario.ver', engEnc)).toBe(true);
    expect(temPermissao('inventario.reservar_chamado', engEnc)).toBe(true);
    expect(temPermissao('inventario.baixar_ajustar', engEnc)).toBe(false);
    expect(temPermissao('inventario.cadastrar', engEnc)).toBe(false);
    expect(temPermissao('inventario.excluir', engEnc)).toBe(false);

    const engMem = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'ENGENHARIA',
      cargo_setor: 'MEMBRO',
    });
    expect(temPermissao('inventario.ver', engMem)).toBe(true);
    expect(temPermissao('inventario.reservar_chamado', engMem)).toBe(true);
    expect(temPermissao('inventario.baixar_ajustar', engMem)).toBe(false);

    const admEnc = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'ADMINISTRATIVO',
      cargo_setor: 'ENCARREGADO',
    });
    expect(temPermissao('inventario.reservar_chamado', admEnc)).toBe(true);
    expect(temPermissao('inventario.baixar_ajustar', admEnc)).toBe(true);

    const admMem = construirFallbackPorPerfil({
      role: 'PEDAGOGICO_EVENTOS',
      setor_codigo: 'ADMINISTRATIVO',
      cargo_setor: 'MEMBRO',
    });
    expect(temPermissao('inventario.reservar_chamado', admMem)).toBe(true);
    expect(temPermissao('inventario.baixar_ajustar', admMem)).toBe(false);
  });

  it('distingue contexto confirmado pela RPC de fallback local e deduplica chamadas concorrentes', async () => {
    const prevApp = (window as any).OlymposApp;
    const prevSupa = (window as any).OlymposSupabase;
    try {
      limparContextoAcesso();
      (window as any).OlymposApp = {
        getSession: () => ({
          perfil: { id: 'ADMIN_GABINETE' },
          profile: { role: 'ADMIN_GABINETE', setor_codigo: 'GABINETE', cargo_setor: 'ENCARREGADO', ativo: true },
        }),
      };

      // Falha da RPC -> origem fallback_legado e não confirmado
      const rpcFalha = vi.fn().mockRejectedValue(new Error('indisponível'));
      (window as any).OlymposSupabase = { obterContextoAcessoAtual: rpcFalha };
      const ctxFallback = await carregarContextoAcesso(true);
      expect(ctxFallback.origem).toBe('fallback_legado');
      expect(isContextoConfirmadoRpc(ctxFallback)).toBe(false);
      expect(isContextoConfirmadoRpc()).toBe(false);

      // Recuperação da RPC -> deduplica chamadas simultâneas e confirma origem 'rpc'
      let resolveRpc!: (v: any) => void;
      const rpcPendente = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveRpc = resolve;
          }),
      );
      (window as any).OlymposSupabase = { obterContextoAcessoAtual: rpcPendente };
      const p1 = carregarContextoAcesso(false);
      const p2 = carregarContextoAcesso(false);
      expect(rpcPendente).toHaveBeenCalledTimes(1);
      resolveRpc({
        autenticado: true,
        ativo: true,
        setor_codigo: 'GABINETE',
        cargo_setor: 'ENCARREGADO',
        legacy_role: 'ADMIN_GABINETE',
        permissoes: ['visao_geral.ver'],
        paginas_permitidas: ['visao-geral', 'configuracoes'],
      });
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.origem).toBe('rpc');
      expect(r2.origem).toBe('rpc');
      expect(isContextoConfirmadoRpc(r1)).toBe(true);
      expect(r1.permissoes).toEqual(['visao_geral.ver']);
    } finally {
      limparContextoAcesso();
      (window as any).OlymposApp = prevApp;
      (window as any).OlymposSupabase = prevSupa;
    }
  });
});
