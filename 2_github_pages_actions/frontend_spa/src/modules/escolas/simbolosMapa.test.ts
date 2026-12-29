import { describe, expect, it } from 'vitest';
import {
  classificarSimboloEscola,
  isZonaRural,
  renderLegendaSimbolosEscolasHtml,
  renderMarcadorEscolaHtml,
  SIMBOLOS_ESCOLA_ORDER,
} from './simbolosMapa';

describe('Lote 3 — Símbolos e legenda compartilhados (#comunidade e #escolas)', () => {
  it('classifica as 5 categorias e usa marcador neutro para categoria desconhecida', () => {
    expect(classificarSimboloEscola({ categoria: 'Escola', nome: 'E.M. Alpha' })).toBe('escola');
    expect(classificarSimboloEscola({ categoria: 'Centro de Educação Infantil', nome: 'CEI Sol' })).toBe('cei');
    expect(classificarSimboloEscola({ categoria: 'Instituição', nome: 'CEMAI Esperança' })).toBe('apoio');
    expect(classificarSimboloEscola({ categoria: 'Instituição', nome: 'IFRN Ceará-Mirim' })).toBe('tecnico');
    expect(classificarSimboloEscola({ categoria: 'Instituição', nome: 'SMEB Sede' })).toBe('sede');
    expect(classificarSimboloEscola({ categoria: 'Categoria Futura X', nome: 'Unidade Alfa' })).toBe('neutro');
    expect(classificarSimboloEscola({ categoria: null, nome: 'Unidade Sem Tipo' })).toBe('neutro');
  });

  it('identifica zona rural com selo R, classe tracejada e nome acessível', () => {
    expect(isZonaRural('Rural')).toBe(true);
    expect(isZonaRural('Zona Rural')).toBe(true);
    expect(isZonaRural('Urbana')).toBe(false);

    const html = renderMarcadorEscolaHtml({
      nome: 'E.M. Gravatá',
      categoria: 'Escola',
      zona: 'Rural',
      modo: 'mapa',
      selecionado: true,
      inep: '01000001',
    });
    expect(html).toContain('ol-school-pin-hit is-selected');
    expect(html).toContain('data-pin-label="E.M. Gravatá — Escola, Zona Rural (selecionada)"');
    expect(html).toContain('data-pin-pressed="true"');
    expect(html).toContain('ol-school-pin-rural-badge');
    expect(html).toContain('>R<');
  });

  it('renderiza legenda compartilhada com todos os 6 símbolos e oculta rede fora da gestão interna', () => {
    const publica = renderLegendaSimbolosEscolasHtml({ incluirRedes: false });
    const interna = renderLegendaSimbolosEscolasHtml({ incluirRedes: true });

    expect(SIMBOLOS_ESCOLA_ORDER).toHaveLength(6);
    for (const label of [
      'Escola',
      'Centro infantil',
      'Apoio especializado',
      'Ensino técnico',
      'Sede',
      'Categoria não informada',
      'Zona rural (R)',
    ]) {
      expect(publica).toContain(label);
      expect(interna).toContain(label);
    }

    expect(publica).not.toContain('Rede (gestão interna):');
    expect(interna).toContain('Rede (gestão interna):');
    expect(interna).toContain('Municipal');
    expect(interna).toContain('Estadual');
    expect(interna).toContain('Federal');
    expect(interna).toContain('Privada');
  });
});
