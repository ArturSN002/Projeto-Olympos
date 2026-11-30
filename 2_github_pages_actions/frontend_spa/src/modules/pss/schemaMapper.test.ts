import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PssEdital } from './pssUtils';
import { resolveConditionalMapping } from './pssUtils';
import { renderSchemaMapperPanel } from './schemaMapper';

describe('PSS Motor Niké — schemaMapper (COALESCE N:1)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="mapperHost"></div>';
  });

  it('resolve colunas 1:1 e aplica COALESCE N:1 sem conflitos quando apenas uma condicional está preenchida', () => {
    const res = resolveConditionalMapping(
      {
        Nome: 'João da Silva',
        CPF: '111.222.333-00',
        Cargo_Zona_Urbana: '',
        Cargo_Zona_Rural: 'Professor Anos Iniciais',
        Regiao_1: 'Zona Rural Norte',
        Regiao_2: '',
      },
      {
        nome_completo: 'Nome',
        cpf: 'CPF',
        cargo_cols: ['Cargo_Zona_Urbana', 'Cargo_Zona_Rural'],
        regiao_cols: ['Regiao_1', 'Regiao_2'],
      },
    );

    expect(res.nome_completo).toBe('João da Silva');
    expect(res.cargo_alvo).toBe('Professor Anos Iniciais');
    expect(res.regiao_alvo).toBe('Zona Rural Norte');
    expect(res.hasConflict).toBe(false);
  });

  it('detecta conflito de quarentena quando múltiplas colunas condicionais de cargo são preenchidas', () => {
    const res = resolveConditionalMapping(
      {
        Nome: 'Candidato Duplo',
        Cargo_A: 'Professor',
        Cargo_B: 'Pedagogo',
      },
      {
        nome_completo: 'Nome',
        cargo_cols: ['Cargo_A', 'Cargo_B'],
      },
    );

    expect(res.hasConflict).toBe(true);
    expect(res.conflictReason).toContain('Múltiplas colunas de Cargo');
  });

  it('renderiza formulário e checkboxes condicionais preservando mapping salvo do edital', () => {
    const host = document.getElementById('mapperHost')!;
    const edital: PssEdital = {
      id: 'ed-1',
      numero_edital: '002/2026',
      titulo: 'PSS Apoio Escolar',
      ano: 2026,
      status: 'ABERTO',
      regra_duplicidade: 'POR_EDITAL_CARGO',
      mapping_config_json: {
        nome_completo: 'Nome_Completo',
        cpf: 'CPF_Candidato',
        cargo_cols: ['Cargo_A'],
        regiao_cols: ['Regiao_Sul'],
      },
    };

    renderSchemaMapperPanel(host, edital, vi.fn(async () => {}));
    const selNomeOpt = host.querySelector('#pssMapNome option[selected]');
    const selCpfOpt = host.querySelector('#pssMapCpf option[selected]');
    expect(selNomeOpt?.getAttribute('value')).toBe('Nome_Completo');
    expect(selCpfOpt?.getAttribute('value')).toBe('CPF_Candidato');
    const cargoChk = host.querySelector<HTMLInputElement>('input.pss-map-cargo-chk[value="Cargo_A"]');
    expect(cargoChk?.checked).toBe(true);
  });
});
