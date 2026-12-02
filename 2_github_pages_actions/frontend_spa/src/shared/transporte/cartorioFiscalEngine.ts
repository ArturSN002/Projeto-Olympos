/**
 * Motor puro Zero-PII do Cartório Digital Público e Leitor QR do Fiscal (Onda 29 — V6.9.0).
 * Compartilhado entre Dual-PWA offline e testes unitários (sem I/O nem dependências pesadas).
 */

export type VereditoFiscal =
  | 'VALIDA'
  | 'SUSPENSA'
  | 'VENCIDA'
  | 'HASH_DIVERGENTE'
  | 'NAO_ENCONTRADA';

export interface PayloadQrCarteiraParseado {
  versao: string;
  idAluno: string;
  semestreCodigo: string;
  varianteSigla: string;
  validaAte: string;
  hashPrefixo: string;
}

export interface ConsultaCartorioNormalizada {
  tipo: 'QR' | 'PROTOCOLO' | 'HASH' | 'INVALIDO';
  codigoLimpo: string;
  qr?: PayloadQrCarteiraParseado;
}

export interface RegistroSnapshotFiscal {
  id_aluno: string;
  nome_abreviado: string;
  semestre_codigo: string;
  rota_nome: string;
  carteira_variante_turno: string;
  carteira_valida_ate: string | null;
  carteira_versao: number;
  status_atividade: string;
  status_validacao: string;
  hash_prefixo: string;
}

export interface ResultadoValidacaoOffline {
  resultado: VereditoFiscal;
  mensagem: string;
  idAlunoInformado: string | null;
  semestreCodigo: string | null;
  registro?: RegistroSnapshotFiscal;
}

/**
 * Converte nome completo em abreviatura pública Zero-PII:
 * Ex.: "Maria Fernanda Souza" -> "Maria F. S."
 */
export function abreviarNomeZeroPii(nomeCompleto: string | null | undefined): string {
  const limpo = String(nomeCompleto ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!limpo) return 'Estudante';

  const partes = limpo.split(' ');
  const primeiro = partes[0];
  if (partes.length === 1) return primeiro;

  const iniciais = partes
    .slice(1)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => `${p[0].toUpperCase()}.`);

  return [primeiro, ...iniciais].join(' ');
}

/**
 * Faz o parse estrito do payload QR gerado por `construirPayloadQrCarteira`:
 * `OLYMPOS-CM|v1|<idAluno>|<semestreCodigo>|<variante.sigla>|<validaAte>|<hashPrefix16>`
 */
export function parsearQrCarteira(raw: string | null | undefined): PayloadQrCarteiraParseado | null {
  const texto = String(raw ?? '').trim();
  if (!texto) return null;

  const partes = texto.split('|');
  if (partes.length < 7) return null;
  if (partes[0].trim().toUpperCase() !== 'OLYMPOS-CM') return null;

  const versao = partes[1].trim().toLowerCase();
  const idAluno = partes[2].trim().toUpperCase();
  const semestreCodigo = partes[3].trim().toUpperCase();
  const varianteSigla = partes[4].trim().toUpperCase();
  const validaAte = partes[5].trim();
  const hashPrefixo = partes[6].trim().toLowerCase().replace(/[^0-9a-f]/g, '');

  if (!idAluno || !semestreCodigo || hashPrefixo.length < 12) return null;

  return {
    versao,
    idAluno,
    semestreCodigo,
    varianteSigla,
    validaAte,
    hashPrefixo,
  };
}

/**
 * Normaliza entrada do usuário/câmera no Cartório Digital Público ou Leitor Fiscal.
 */
export function normalizarConsultaCartorio(raw: string | null | undefined): ConsultaCartorioNormalizada {
  const texto = String(raw ?? '').trim();
  const qr = parsearQrCarteira(texto);
  if (qr) {
    return {
      tipo: 'QR',
      codigoLimpo: texto,
      qr,
    };
  }

  const upper = texto.toUpperCase();
  if (/^CM-\d{4}-\d{3,6}$/.test(upper)) {
    return {
      tipo: 'PROTOCOLO',
      codigoLimpo: upper,
    };
  }

  const hex = texto.toLowerCase();
  if (/^[0-9a-f]{12,64}$/.test(hex)) {
    return {
      tipo: 'HASH',
      codigoLimpo: hex,
    };
  }

  return {
    tipo: 'INVALIDO',
    codigoLimpo: texto,
  };
}

function compararDataIso(dataValidadeIso: string | null | undefined, referenciaIso: string): boolean {
  if (!dataValidadeIso || !/^\d{4}-\d{2}-\d{2}/.test(dataValidadeIso)) return false;
  const val = dataValidadeIso.slice(0, 10);
  return val < referenciaIso.slice(0, 10);
}

/**
 * Valida um QR code, protocolo ou hash 100% offline contra o snapshot baixado pelo Fiscal.
 */
export function validarQrContraSnapshotOffline(
  codigoRaw: string,
  registros: readonly RegistroSnapshotFiscal[],
  dataReferenciaIso?: string,
): ResultadoValidacaoOffline {
  const hojeIso = (dataReferenciaIso ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const consulta = normalizarConsultaCartorio(codigoRaw);

  if (consulta.tipo === 'INVALIDO') {
    return {
      resultado: 'NAO_ENCONTRADA',
      mensagem: 'Código não reconhecido como QR OLYMPOS-CM, protocolo CM-AAAA-NNNN ou hash hexadecimal.',
      idAlunoInformado: null,
      semestreCodigo: null,
    };
  }

  let encontrado: RegistroSnapshotFiscal | undefined;
  if (consulta.tipo === 'QR' && consulta.qr) {
    encontrado = registros.find(
      (r) =>
        r.id_aluno.toUpperCase() === consulta.qr?.idAluno &&
        r.semestre_codigo.toUpperCase() === consulta.qr?.semestreCodigo,
    );
    if (!encontrado) {
      encontrado = registros.find((r) => r.id_aluno.toUpperCase() === consulta.qr?.idAluno);
    }
  } else if (consulta.tipo === 'PROTOCOLO') {
    encontrado = registros.find((r) => r.id_aluno.toUpperCase() === consulta.codigoLimpo);
  } else if (consulta.tipo === 'HASH') {
    encontrado = registros.find((r) =>
      r.hash_prefixo.toLowerCase().startsWith(consulta.codigoLimpo.slice(0, 16)),
    );
  }

  if (!encontrado) {
    return {
      resultado: 'NAO_ENCONTRADA',
      mensagem: 'Estudante não encontrado no snapshot offline deste semestre.',
      idAlunoInformado: consulta.qr?.idAluno ?? (consulta.tipo === 'PROTOCOLO' ? consulta.codigoLimpo : null),
      semestreCodigo: consulta.qr?.semestreCodigo ?? null,
    };
  }

  if (consulta.tipo === 'QR' && consulta.qr) {
    const hashSnapshot = String(encontrado.hash_prefixo ?? '').toLowerCase();
    const tamMin = Math.min(hashSnapshot.length, consulta.qr.hashPrefixo.length);
    if (tamMin < 12 || hashSnapshot.slice(0, tamMin) !== consulta.qr.hashPrefixo.slice(0, tamMin)) {
      return {
        resultado: 'HASH_DIVERGENTE',
        mensagem: 'Assinatura do QR divergente da credencial ativa no snapshot da SMEB.',
        idAlunoInformado: encontrado.id_aluno,
        semestreCodigo: encontrado.semestre_codigo,
        registro: encontrado,
      };
    }
  }

  const ativ = String(encontrado.status_atividade ?? '').toUpperCase();
  const valid = String(encontrado.status_validacao ?? '').toUpperCase();

  if (['SUSPENSO', 'CANCELADO', 'INATIVO'].includes(ativ) || valid === 'REJEITADO') {
    return {
      resultado: 'SUSPENSA',
      mensagem: 'Credencial suspensa ou inativa na SMEB.',
      idAlunoInformado: encontrado.id_aluno,
      semestreCodigo: encontrado.semestre_codigo,
      registro: encontrado,
    };
  }

  const validadeEfetiva = encontrado.carteira_valida_ate ?? consulta.qr?.validaAte ?? null;
  if (compararDataIso(validadeEfetiva, hojeIso)) {
    return {
      resultado: 'VENCIDA',
      mensagem: `Credencial vencida em ${validadeEfetiva}.`,
      idAlunoInformado: encontrado.id_aluno,
      semestreCodigo: encontrado.semestre_codigo,
      registro: encontrado,
    };
  }

  if (ativ === 'ATIVO' && ['APROVADO', 'APROVADO_MANUAL'].includes(valid)) {
    return {
      resultado: 'VALIDA',
      mensagem: 'Embarque autorizado — credencial válida no snapshot offline.',
      idAlunoInformado: encontrado.id_aluno,
      semestreCodigo: encontrado.semestre_codigo,
      registro: encontrado,
    };
  }

  return {
    resultado: 'SUSPENSA',
    mensagem: 'Credencial ainda pendente de aprovação pela auditoria SMEB.',
    idAlunoInformado: encontrado.id_aluno,
    semestreCodigo: encontrado.semestre_codigo,
    registro: encontrado,
  };
}
