import { describe, expect, it } from 'vitest';
import {
  gerarHashSha256Hex,
  normalizarRegistroMaestroV12,
  parsearCsvMaestro,
  prepararLoteMigracaoMaestro,
  validarCpfModulo11Maestro,
} from './maestroMigracaoEngine';

function gerarCpfSinteticoRuntime(base9: string): string {
  const digits = base9.replace(/\D/g, '').slice(0, 9).padEnd(9, '1').split('').map(Number);
  let s1 = 0;
  for (let i = 0; i < 9; i++) s1 += digits[i] * (10 - i);
  const d1 = (s1 * 10) % 11 === 10 ? 0 : (s1 * 10) % 11;
  digits.push(d1);

  let s2 = 0;
  for (let i = 0; i < 10; i++) s2 += digits[i] * (11 - i);
  const d2 = (s2 * 10) % 11 === 10 ? 0 : (s2 * 10) % 11;
  digits.push(d2);
  return digits.join('');
}

describe('maestroMigracaoEngine (Onda 32)', () => {
  it('valida CPFs sintéticos pelo Módulo 11 e rejeita sequências inválidas', () => {
    const cpfValido = gerarCpfSinteticoRuntime('123456789');
    expect(validarCpfModulo11Maestro(cpfValido)).toBe(true);
    expect(validarCpfModulo11Maestro('00000000000')).toBe(false);
    expect(validarCpfModulo11Maestro('123')).toBe(false);
  });

  it('normaliza documento aninhado do Firestore System Maestro V12 preservando as 3 dimensões de status', () => {
    const cpfSintetico = gerarCpfSinteticoRuntime('246813579');
    const norm = normalizarRegistroMaestroV12({
      dados_pessoais: {
        nome_aluno: '  Marcos   Vinícius  ',
        cpf_aluno: cpfSintetico,
        email_aluno: 'MARCOS@EXEMPLO.EDU.BR',
        contato_aluno: '(84) 99999-0001',
        data_nascimento: '2004-05-19T00:00:00Z',
      },
      dados_academicos: {
        instituicao_aluno: 'UFRN',
        matricula_aluno: '2026012345',
      },
      logistica: {
        rota_aluno: 'Rota 01 - Natal Central',
        turno_aluno: ['Matutino', 'Vespertino'],
        dias_aluno: ['SEG', 'QUA', 'SEX'],
      },
      status_sistema: {
        status_atividade: 'ATIVO',
        status_validacao: 'APROVADO_MANUAL',
        status_docs: 'OK',
      },
      metadados: {
        id_aluno: 'm12_001',
        hash_validacao_declaracao: 'abc123hash',
      },
    });

    expect(norm.id_aluno).toBe('M12_001');
    expect(norm.cpf_digits).toBe(cpfSintetico);
    expect(norm.nome_completo).toBe('Marcos Vinícius');
    expect(norm.email).toBe('marcos@exemplo.edu.br');
    expect(norm.data_nascimento).toBe('2004-05-19');
    expect(norm.turnos).toEqual(['MATUTINO', 'VESPERTINO']);
    expect(norm.carteira_variante_turno).toBe('MAT_VESP');
    expect(norm.status_atividade).toBe('ATIVO');
    expect(norm.status_validacao).toBe('APROVADO_MANUAL');
    expect(norm.status_docs).toBe('GERADO');
  });

  it('faz parsing de CSV legado e executa Dry-Run separando válidos, inválidos e duplicados', async () => {
    const cpf1 = gerarCpfSinteticoRuntime('357924680');
    const csv = [
      'ID_ALUNO;CPF_ALUNO;NOME_ALUNO;ROTA_ALUNO;TURNO_ALUNO;STATUS_ATIVIDADE;STATUS_VALIDACAO;STATUS_DOCS',
      `A1;${cpf1};Joana Darc;Rota 02;NOTURNO;ATIVO;APROVADO;GERADO`,
      `A2;${cpf1};Joana Duplicada;Rota 02;NOTURNO;ATIVO;APROVADO;GERADO`,
      'A3;11111111111;CPF Invalido;Rota 02;NOTURNO;PENDENTE;PENDENTE;PENDENTE',
    ].join('\n');

    const rows = parsearCsvMaestro(csv);
    expect(rows).toHaveLength(3);

    const dry = prepararLoteMigracaoMaestro(rows);
    expect(dry.totalLidos).toBe(3);
    expect(dry.validos).toHaveLength(1);
    expect(dry.invalidos).toHaveLength(2);
    expect(dry.duplicadosCpf).toHaveLength(1);

    const hash = await gerarHashSha256Hex(cpf1);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
