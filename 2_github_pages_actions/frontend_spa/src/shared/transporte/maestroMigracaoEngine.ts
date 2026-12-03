/**
 * Motor puro de normalização e validação Dry-Run para migração histórica do System Maestro V12 (Onda 32 — V7.0.0).
 * Suporta documentos aninhados do Firestore (`dados_pessoais.*`, `logistica.*`, `status_sistema.*`)
 * e planilhas/JSONs planos com cabeçalhos legados (`CPF_ALUNO`, `NOME_ALUNO`, `ROTA_ALUNO`, etc.).
 */

import { resolverVarianteTurnoCarteira } from './carteiraEngine';

export interface RegistroMaestroNormalizado {
  id_aluno: string;
  cpf_digits: string;
  cpf_mascarado: string;
  cpf_hash?: string;
  nome_completo: string;
  email: string;
  telefone: string;
  data_nascimento: string;
  instituicao_ensino: string;
  matricula_academica: string;
  rota_nome: string;
  turnos: string[];
  dias_semana: string[];
  carteira_variante_turno: string;
  status_atividade: 'PENDENTE' | 'ATIVO' | 'SUSPENSO' | 'CANCELADO' | 'INATIVO';
  status_validacao: string;
  status_docs: 'PENDENTE' | 'GERADO' | 'ERRO' | 'ANALISE_HUMANA';
  hash_validacao_declaracao: string;
}

export interface ResultadoDryRunMaestro {
  totalLidos: number;
  validos: RegistroMaestroNormalizado[];
  invalidos: Array<{ linha: number; motivo: string; idAluno?: string }>;
  duplicadosCpf: string[];
}

function normalizarCpfDigits(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export function validarCpfModulo11Maestro(raw: unknown): boolean {
  const d = normalizarCpfDigits(raw);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;

  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * (10 - i);
  let r = (s * 10) % 11;
  if (r === 10) r = 0;
  if (r !== Number(d[9])) return false;

  s = 0;
  for (let i = 0; i < 10; i++) s += Number(d[i]) * (11 - i);
  r = (s * 10) % 11;
  if (r === 10) r = 0;
  return r === Number(d[10]);
}

function mascararCpf(d: string): string {
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

function getPath(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function pickFirst(obj: Record<string, unknown>, paths: string[], fallback: unknown = ''): unknown {
  for (const p of paths) {
    const v = getPath(obj, p);
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return fallback;
}

function parseListaStringOuArray(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
  }
  return String(valor ?? '')
    .split(/[,;|/]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
}

function normalizarStatusAtividadeMaestro(raw: unknown): RegistroMaestroNormalizado['status_atividade'] {
  const s = String(raw ?? '').trim().toUpperCase();
  if (['ATIVO', 'APROVADO', 'OK'].includes(s)) return 'ATIVO';
  if (s === 'SUSPENSO') return 'SUSPENSO';
  if (s === 'CANCELADO') return 'CANCELADO';
  if (s === 'INATIVO') return 'INATIVO';
  return 'PENDENTE';
}

function normalizarStatusValidacaoMaestro(raw: unknown): string {
  const s = String(raw ?? '').trim().toUpperCase();
  if (['OK', 'APROVADO', 'APROVADO_MANUAL'].includes(s)) return s === 'OK' ? 'APROVADO' : s;
  if (['PENDENTE', 'EM_ANALISE', 'ANALISE_HUMANA', 'PENDENCIA', 'ALERTA_FRAUDE', 'REJEITADO'].includes(s)) return s;
  return 'PENDENTE';
}

function normalizarStatusDocsMaestro(raw: unknown): RegistroMaestroNormalizado['status_docs'] {
  const s = String(raw ?? '').trim().toUpperCase();
  if (['GERADO', 'ERRO', 'ANALISE_HUMANA', 'PENDENTE'].includes(s)) {
    return s as RegistroMaestroNormalizado['status_docs'];
  }
  if (s === 'OK' || s === 'EMITIDO') return 'GERADO';
  return 'PENDENTE';
}

/**
 * Achata e normaliza um registro bruto vindo do Maestro V12 (Firestore JSON ou CSV legado).
 */
export function normalizarRegistroMaestroV12(raw: Record<string, unknown>): RegistroMaestroNormalizado {
  const cpfDigits = normalizarCpfDigits(
    pickFirst(raw, ['dados_pessoais.cpf_aluno', 'dados_pessoais.cpf', 'CPF_ALUNO', 'cpf_aluno', 'cpf']),
  );
  const turnos = parseListaStringOuArray(
    pickFirst(raw, ['logistica.turno_aluno', 'logistica.turnos', 'TURNO_ALUNO', 'turnos', 'turno'], []),
  );
  const diasSemana = parseListaStringOuArray(
    pickFirst(raw, ['logistica.dias_aluno', 'logistica.dias', 'DIAS_ALUNO', 'dias_semana'], []),
  );

  const rawDataNasc = String(
    pickFirst(raw, ['dados_pessoais.data_nascimento', 'DATA_NASCIMENTO', 'data_nascimento']),
  ).trim();
  const dataNascIso = /^\d{4}-\d{2}-\d{2}/.test(rawDataNasc) ? rawDataNasc.slice(0, 10) : '';

  const variante = resolverVarianteTurnoCarteira(turnos).id;

  return {
    id_aluno: String(pickFirst(raw, ['metadados.id_aluno', 'ID_ALUNO', 'id_aluno'])).trim().toUpperCase(),
    cpf_digits: cpfDigits,
    cpf_mascarado: mascararCpf(cpfDigits),
    nome_completo: String(
      pickFirst(raw, ['dados_pessoais.nome_aluno', 'dados_pessoais.nome', 'NOME_ALUNO', 'nome_completo', 'nome']),
    )
      .replace(/\s+/g, ' ')
      .trim(),
    email: String(pickFirst(raw, ['dados_pessoais.email_aluno', 'dados_pessoais.email', 'EMAIL_ALUNO', 'email']))
      .trim()
      .toLowerCase(),
    telefone: String(
      pickFirst(raw, ['dados_pessoais.contato_aluno', 'dados_pessoais.telefone', 'CONTATO_ALUNO', 'telefone']),
    ).trim(),
    data_nascimento: dataNascIso,
    instituicao_ensino: String(
      pickFirst(raw, ['dados_academicos.instituicao_aluno', 'dados_academicos.instituicao', 'INSTITUICAO_ALUNO', 'instituicao_ensino']),
    ).trim(),
    matricula_academica: String(
      pickFirst(raw, ['dados_academicos.matricula_aluno', 'MATRICULA_ALUNO', 'matricula_academica']),
    ).trim(),
    rota_nome: String(pickFirst(raw, ['logistica.rota_aluno', 'logistica.rota', 'ROTA_ALUNO', 'rota_nome'])).trim(),
    turnos,
    dias_semana: diasSemana,
    carteira_variante_turno: variante,
    status_atividade: normalizarStatusAtividadeMaestro(
      pickFirst(raw, ['status_sistema.status_atividade', 'STATUS_ATIVIDADE', 'status_atividade']),
    ),
    status_validacao: normalizarStatusValidacaoMaestro(
      pickFirst(raw, ['status_sistema.status_validacao', 'STATUS_VALIDACAO', 'status_validacao']),
    ),
    status_docs: normalizarStatusDocsMaestro(
      pickFirst(raw, ['status_sistema.status_docs', 'STATUS_DOCS', 'status_docs']),
    ),
    hash_validacao_declaracao: String(
      pickFirst(raw, ['metadados.hash_validacao_declaracao', 'HASH_VALIDACAO_DECLARACAO', 'hash_validacao_declaracao']),
    ).trim(),
  };
}

/**
 * Faz parsing simples de CSV (separado por vírgula ou ponto-e-vírgula, com suporte a aspas).
 */
export function parsearCsvMaestro(csvText: string): Record<string, string>[] {
  const linhas = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (linhas.length < 2) return [];

  const delim = linhas[0].includes(';') && !linhas[0].includes(',') ? ';' : ',';
  const splitLinha = (linha: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delim && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLinha(linhas[0]);
  return linhas.slice(1).map((line) => {
    const cols = splitLinha(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

/**
 * Executa pré-validação Dry-Run preservando unicidade por CPF dentro do lote e Módulo 11.
 */
export function prepararLoteMigracaoMaestro(rows: readonly Record<string, unknown>[]): ResultadoDryRunMaestro {
  const validos: RegistroMaestroNormalizado[] = [];
  const invalidos: Array<{ linha: number; motivo: string; idAluno?: string }> = [];
  const vistos = new Set<string>();
  const duplicadosCpf: string[] = [];

  rows.forEach((row, index) => {
    const norm = normalizarRegistroMaestroV12(row);
    const linhaNum = index + 1;

    if (!validarCpfModulo11Maestro(norm.cpf_digits)) {
      invalidos.push({ linha: linhaNum, motivo: 'CPF ausente ou inválido pelo Módulo 11', idAluno: norm.id_aluno || undefined });
      return;
    }
    if (norm.nome_completo.length < 3) {
      invalidos.push({ linha: linhaNum, motivo: 'Nome do estudante ausente ou muito curto', idAluno: norm.id_aluno || undefined });
      return;
    }
    if (vistos.has(norm.cpf_digits)) {
      duplicadosCpf.push(norm.cpf_mascarado);
      invalidos.push({ linha: linhaNum, motivo: 'CPF duplicado dentro do mesmo arquivo de lote', idAluno: norm.id_aluno || undefined });
      return;
    }

    vistos.add(norm.cpf_digits);
    validos.push(norm);
  });

  return {
    totalLidos: rows.length,
    validos,
    invalidos,
    duplicadosCpf,
  };
}

/**
 * Gera hash SHA-256 hexadecimal do CPF ou identificador (para indexação cega no lote).
 */
export async function gerarHashSha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
