/**
 * OlymposCertificadosCrypto — Motor Criptográfico de Assinatura Assimétrica ECDSA P-256
 * Hub Olympos V5.9 — SMEB Ceará-Mirim/RN
 */
export const SMEB_PUBLIC_KEY_JWK: JsonWebKey = {
  kty: 'EC',
  crv: 'P-256',
  x: 'V-D6-vXeV_ZTJpe9oBdqxh35HvNeTy3EUBwpKvZ0mW4',
  y: 'ahFp_ltmGzq_X0SVKFnts5t5oqiTG2DvVpeZWz5l0e8',
  ext: true,
  key_ops: ['verify']
};

export interface CertificadoPayloadCanonico {
  cert_id: string;
  event_date: string;
  event_name: string;
  event_type: string;
  hours: number;
  issued_at: string;
  issuer: string;
  recipient_id_hash: string;
  recipient_name: string;
}

export interface VerificacaoCertificadoResultado {
  valido: boolean;
  certificado: Record<string, unknown> | null;
  canonicalJson: string;
  tempoMs: number;
  erro?: string;
}

export function bufferToBase64Url(buffer: ArrayBuffer | ArrayBufferView): string {
  const bytes = buffer instanceof Uint8Array
    ? buffer
    : ArrayBuffer.isView(buffer)
      ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBuffer(base64Url: string): Uint8Array {
  let b64 = String(base64Url || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) {
    b64 += '=';
  }
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function textToBase64Url(text: string): string {
  const encoder = new TextEncoder();
  return bufferToBase64Url(encoder.encode(text));
}

export function base64UrlToText(base64Url: string): string {
  const bytes = base64UrlToBuffer(base64Url);
  const decoder = new TextDecoder();
  return decoder.decode(bytes);
}

export function canonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalStringify).join(',') + ']';
  }
  const record = obj as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const parts: string[] = [];
  for (let i = 0; i < sortedKeys.length; i++) {
    const key = sortedKeys[i];
    const val = record[key];
    if (val !== undefined) {
      parts.push(JSON.stringify(key) + ':' + canonicalStringify(val));
    }
  }
  return '{' + parts.join(',') + '}';
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle;
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  if (typeof crypto !== 'undefined' && crypto && crypto.subtle) {
    return crypto.subtle;
  }
  throw new Error('WebCrypto API (crypto.subtle) indisponível no ambiente de execução.');
}

function extrairHorasNumericas(valor: unknown, fallback: unknown): number {
  if (typeof valor === 'number' && !isNaN(valor)) {
    return Math.round(valor * 10) / 10;
  }
  if (valor) {
    const match = String(valor).match(/\d+(?:[.,]\d+)?/);
    if (match) {
      const parsed = parseFloat(match[0].replace(',', '.'));
      if (!isNaN(parsed) && parsed > 0) return Math.round(parsed * 10) / 10;
    }
  }
  if (fallback) {
    const matchFb = String(fallback).match(/\d+(?:[.,]\d+)?/);
    if (matchFb) {
      const parsedFb = parseFloat(matchFb[0].replace(',', '.'));
      if (!isNaN(parsedFb) && parsedFb > 0) return Math.round(parsedFb * 10) / 10;
    }
  }
  return 40;
}

export function gerarPayloadCanonico(dados?: Record<string, unknown>): CertificadoPayloadCanonico {
  const d = dados || {};
  const rawHours =
    d.hours !== undefined
      ? d.hours
      : d.carga_horaria !== undefined
        ? d.carga_horaria
        : d.cargaHoraria !== undefined
          ? d.cargaHoraria
          : d.frequencia !== undefined
            ? d.frequencia
            : d.periodo;
  return {
    cert_id: String(d.cert_id || d.codigo || d.id || 'SMEB-2026-CERT').trim(),
    event_date: String(d.event_date || d.data_evento || d.dataEvento || '2026-11-07').trim(),
    event_name: String(d.event_name || d.evento || d.nome_evento || 'Formação SMEB').trim(),
    event_type: String(d.event_type || d.tipo || 'CERTIFICADO').trim().toUpperCase(),
    hours: extrairHorasNumericas(rawHours, 40),
    issued_at: String(d.issued_at || d.data_emissao || new Date().toISOString()).trim(),
    issuer: 'SMEB Ceará-Mirim/RN',
    recipient_id_hash: String(d.recipient_id_hash || d.hash_aluno || d.cpf_hash || 'ANON_ID').trim(),
    recipient_name: String(d.recipient_name || d.aluno || d.nome || 'Participante').trim()
  };
}

export async function importarChavePublica(jwkOpt?: JsonWebKey): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const jwk = jwkOpt || SMEB_PUBLIC_KEY_JWK;
  return subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
}

export async function assinarPayload(payloadObj: unknown, privateKeyJwk: JsonWebKey): Promise<string> {
  const subtle = getSubtleCrypto();
  const canonicalText = canonicalStringify(payloadObj);
  const enc = new TextEncoder();
  const dataBytes = enc.encode(canonicalText);

  const privateKey = await subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await subtle.sign({ name: 'ECDSA', hash: { name: 'SHA-256' } }, privateKey, dataBytes);

  const payloadB64 = textToBase64Url(canonicalText);
  const signatureB64 = bufferToBase64Url(signatureBuffer);
  return payloadB64 + '.' + signatureB64;
}

export async function verificarCertificadoOffline(
  tokenString: string,
  publicKeyJwkOverride?: JsonWebKey
): Promise<VerificacaoCertificadoResultado> {
  const startTime = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  try {
    if (!tokenString || typeof tokenString !== 'string') {
      throw new Error('Token de certificado não informado ou malformado.');
    }

    const cleanToken = tokenString.trim();
    const parts = cleanToken.split('.');
    if (parts.length !== 2) {
      throw new Error('Formato de token inválido. Esperado: <payload>.<assinatura>.');
    }

    const payloadText = base64UrlToText(parts[0]);
    let certObj: Record<string, unknown> | null = null;
    try {
      certObj = JSON.parse(payloadText);
    } catch (eParse) {
      const msg = eParse instanceof Error ? eParse.message : String(eParse);
      throw new Error('Payload do certificado não é um JSON válido: ' + msg, { cause: eParse });
    }

    const canonicalText = canonicalStringify(certObj);
    const enc = new TextEncoder();
    const dataBytes = enc.encode(canonicalText);
    const signatureBytes = base64UrlToBuffer(parts[1]);

    const publicKey = await importarChavePublica(publicKeyJwkOverride);
    const subtle = getSubtleCrypto();

    const isValid = await subtle.verify(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      publicKey,
      signatureBytes as BufferSource,
      dataBytes as BufferSource
    );

    const endTime = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    return {
      valido: Boolean(isValid),
      certificado: certObj,
      canonicalJson: canonicalText,
      tempoMs: Math.round((endTime - startTime) * 100) / 100
    };
  } catch (err) {
    const endTime = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const msg = err instanceof Error ? err.message : String(err);
    return {
      valido: false,
      certificado: null,
      canonicalJson: '',
      tempoMs: Math.round((endTime - startTime) * 100) / 100,
      erro: msg
    };
  }
}

export const OlymposCertificadosCrypto = {
  SMEB_PUBLIC_KEY_JWK,
  bufferToBase64Url,
  base64UrlToBuffer,
  textToBase64Url,
  base64UrlToText,
  canonicalStringify,
  serializarCanonico: canonicalStringify,
  gerarPayloadCanonico,
  importarChavePublica,
  assinarPayload,
  verificarCertificadoOffline,
  verificarToken: verificarCertificadoOffline
};

if (typeof window !== 'undefined') {
  window.OlymposCertificadosCrypto = OlymposCertificadosCrypto;
  window.CertificadosCrypto = OlymposCertificadosCrypto;
}

export default OlymposCertificadosCrypto;
