/**
 * Hub Olympos — Setor de Transporte Escolar (Ponte Segura com Google Drive via GAS HMAC)
 */
import type { TransporteTipoDocumento } from '../../shared/transporte/types';

export interface PastaDriveTransporteStatus {
  ok: boolean;
  configured: boolean;
  folderId: string;
  folderName: string;
  folderUrl: string;
  subpastasCount?: number;
  mensagem?: string;
}

export interface UploadAnexoTransporteParams {
  file: File;
  semestreCodigo: string;
  alunoRef: string;
  tipoDocumento: TransporteTipoDocumento;
  estudanteId?: string | null;
  inscricaoId?: string | null;
  substituirAnexoId?: string | null;
  substituirFileId?: string | null;
  tentativaId?: string | null;
}

const MAX_GAS_UPLOAD_BYTES = 1_450_000;
const MAX_GAS_READ_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);

function chamarGasAction<T = any>(action: string, dados: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const api = (window as any).OlymposApi;
    if (!api || typeof api.chamar !== 'function') {
      reject(new Error('Gateway GAS indisponível neste contexto.'));
      return;
    }
    api.chamar(
      action,
      { dados },
      (res: any) => {
        if (res && res.ok === false) {
          reject(new Error(res.mensagem || res.message || `Falha na operação ${action}.`));
          return;
        }
        resolve(res as T);
      },
      (err: Error) => reject(err || new Error(`Falha ao executar ${action}.`))
    );
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function calcularSha256Hex(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback silencioso
  }
  return '';
}

function carregarImagemHtml(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem selecionada.'));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function prepararArquivoTransporteDrive(file: File): Promise<{
  base64: string;
  mimeType: string;
  nomeArquivo: string;
  tamanhoBytes: number;
  sha256Hex: string;
}> {
  if (!file) throw new Error('Selecione um arquivo válido.');

  const rawMime = String(file.type || '').toLowerCase();
  const safeBaseName = String(file.name || 'anexo_transporte')
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 80);

  if (rawMime === 'application/pdf' || safeBaseName.toLowerCase().endsWith('.pdf')) {
    if (file.size > MAX_GAS_UPLOAD_BYTES) {
      throw new Error('PDF excede o limite de 1,4 MB para transferência segura ao Drive.');
    }
    const buf = await file.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: 'application/pdf',
      nomeArquivo: safeBaseName.toLowerCase().endsWith('.pdf') ? safeBaseName : `${safeBaseName}.pdf`,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await calcularSha256Hex(buf)
    };
  }

  if (!ALLOWED_MIMES.has(rawMime) && !/\.(jpe?g|png|webp)$/i.test(safeBaseName)) {
    throw new Error('Formato não suportado. Envie imagens JPG, PNG, WebP ou PDF.');
  }

  if (file.size <= 1_100_000 && ALLOWED_MIMES.has(rawMime)) {
    const buf = await file.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
      nomeArquivo: safeBaseName,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await calcularSha256Hex(buf)
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await carregarImagemHtml(objectUrl);
    const maxDim = 1600;
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao inicializar compressão da imagem.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = rawMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    let quality = 0.84;
    let blob = await canvasToBlob(canvas, outMime, quality);
    while (blob && blob.size > 1_200_000 && quality > 0.45) {
      quality -= 0.12;
      blob = await canvasToBlob(canvas, outMime, quality);
    }

    if (!blob || blob.size > MAX_GAS_UPLOAD_BYTES) {
      throw new Error('Imagem excede o limite de 1,4 MB após compactação.');
    }

    const buf = await blob.arrayBuffer();
    const stem = safeBaseName.replace(/\.[^.]+$/, '');
    const ext = outMime === 'image/webp' ? 'webp' : 'jpg';
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: outMime,
      nomeArquivo: `${stem}.${ext}`,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await calcularSha256Hex(buf)
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function obterStatusPastaDriveTransporte(): Promise<PastaDriveTransporteStatus> {
  return chamarGasAction<PastaDriveTransporteStatus>('transporte_drive_listar_pasta', {});
}

export interface AnexoDriveBase64Response {
  ok: boolean;
  fileId: string;
  nomeArquivo: string;
  mimeType: string;
  tamanhoBytes: number;
  base64: string;
}

export async function lerAnexoDriveBase64(fileId: string): Promise<AnexoDriveBase64Response> {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) {
    throw new Error('Identificador do arquivo no Drive não informado.');
  }
  return chamarGasAction<AnexoDriveBase64Response>('transporte_drive_ler_base64', { fileId: cleanId });
}

export function criarPreviaAnexoDrive({ base64, mimeType }: AnexoDriveBase64Response): { url: string; pdf: boolean } {
  const mime = String(mimeType || '').trim().toLowerCase();
  if (!ALLOWED_MIMES.has(mime)) throw new Error('Este formato não tem visualização. Use PDF, JPEG, PNG ou WebP.');
  const encoded = base64.replace(/\s+/g, '');
  if (encoded.length > Math.ceil(MAX_GAS_READ_BYTES / 3) * 4) {
    throw new Error('O anexo excede o limite de visualização de 4 MB.');
  }
  const bin = atob(encoded);
  if (bin.length > MAX_GAS_READ_BYTES) throw new Error('O anexo excede o limite de visualização de 4 MB.');
  const pdf = mime === 'application/pdf';
  const assinaturaValida = pdf ? bin.startsWith('%PDF-')
    : mime === 'image/png' ? bin.startsWith('\x89PNG\r\n\x1a\n')
    : mime === 'image/webp' ? bin.startsWith('RIFF') && bin.slice(8, 12) === 'WEBP'
    : bin.startsWith('\xff\xd8\xff');
  if (!assinaturaValida) throw new Error('O conteúdo do arquivo é incompatível com o formato indicado.');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { url: URL.createObjectURL(new Blob([bytes], { type: mime })), pdf };
}

export async function enviarAnexoTransporteDrive(params: UploadAnexoTransporteParams): Promise<Record<string, unknown>> {
  const prepared = await prepararArquivoTransporteDrive(params.file);
  const tentativaId = params.tentativaId || `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const idempotencyKey = `${params.semestreCodigo}:${params.alunoRef}:${params.tipoDocumento}:${tentativaId}`;

  const gasRes = await chamarGasAction<any>('transporte_drive_upload_anexo', {
    contentBase64: prepared.base64,
    mimeType: prepared.mimeType,
    nomeArquivo: prepared.nomeArquivo,
    semestreCodigo: params.semestreCodigo,
    alunoRef: params.alunoRef,
    tipoDocumento: params.tipoDocumento,
    substituirFileId: params.substituirFileId || ''
  });

  const driveFileId = String(gasRes?.fileId || '');
  const driveUrl = String(gasRes?.viewUrl || '');
  if (!driveFileId || !driveUrl) {
    throw new Error('Drive não retornou identificador do arquivo enviado.');
  }

  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) {
    throw new Error('Cliente Supabase indisponível para registrar metadados do anexo.');
  }

  const { data, error } = await sb.rpc('rpc_transporte_registrar_anexo_drive', {
    p_payload: {
      estudante_id: params.estudanteId || null,
      inscricao_id: params.inscricaoId || null,
      tipo_documento: params.tipoDocumento,
      tentativa_id: tentativaId,
      idempotency_key: idempotencyKey,
      substituir_anexo_id: params.substituirAnexoId || null,
      nome_arquivo: String(gasRes?.nomeArquivo || prepared.nomeArquivo),
      mime_type: prepared.mimeType,
      tamanho_bytes: prepared.tamanhoBytes,
      drive_file_id: driveFileId,
      drive_folder_id: String(gasRes?.folderId || ''),
      drive_url: driveUrl,
      sha256_hex: prepared.sha256Hex || String(gasRes?.sha256Hex || '')
    }
  });

  if (error) {
    throw new Error(error.message || 'Falha ao vincular anexo do Drive no Supabase.');
  }
  return data;
}
