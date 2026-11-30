import { describe, expect, it } from 'vitest';
import {
  SETORES_ORGANIZACIONAIS,
  computarRequerMfa,
  construirFallbackPorPerfil,
  formatarCargoSetorBadge,
  inferirCargoPorRoleLegado,
  inferirSetorPorRoleLegado,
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
});
