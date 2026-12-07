/**
 * Cliente HTTP Isolado do Portal /transporte/ — Comunicação exclusiva com Edge Functions
 * Não importa o cliente autenticado do Backoffice SMEB para manter bundle enxuto e zero vazamento.
 */

import { fetchWithTimeout } from '../core/fetchTimeout';

const DEFAULT_SUPABASE_URL = 'https://rbwizevjvbvjwtbwwyif.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJid2l6ZXZqdmJ2and0Ynd3eWlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0NjA1NDgsImV4cCI6MjEwOTAzNjU0OH0.R5WH_n4EXZqO7x1GMIhH1LV4F5DvYnMMsnsdzoQGjIk';

const SESSION_STORAGE_KEY = 'olympos_transporte_campo_session';
export const EVENTO_SESSAO_CAMPO_ENCERRADA = 'olympos:transporte-sessao-encerrada';
const MAX_UPLOAD_BYTES = 1_450_000;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);

export interface SessaoCampoArmazenada {
  token: string;
  expiraEm: string;
  conta: {
    id: string;
    papel: 'ESTUDANTE' | 'FISCAL';
    estudanteId: string | null;
    identificadorMascarado: string;
    nomeExibicao: string;
    primeiroAcesso: boolean;
  };
}

function getEndpointConfig(): { url: string; anonKey: string } {
  let url = DEFAULT_SUPABASE_URL;
  let anonKey = DEFAULT_SUPABASE_ANON_KEY;
  try {
    const customUrl = localStorage.getItem('olympos_supabase_url');
    const customKey = localStorage.getItem('olympos_supabase_anon_key');
    if (customUrl && customUrl.startsWith('https://')) {
      url = customUrl.replace(/\/+$/, '');
    }
    if (customKey && customKey.length > 20) {
      anonKey = customKey.trim();
    }
  } catch {
    // ignore
  }
  return { url, anonKey };
}

export function obterSessaoCampoLocal(incluirExpirada = false): SessaoCampoArmazenada | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessaoCampoArmazenada;
    if (!parsed?.token || !parsed.conta?.id) return null;
    if (!incluirExpirada && !(Date.parse(parsed.expiraEm) > Date.now())) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function salvarSessaoCampoLocal(sessao: SessaoCampoArmazenada | null): void {
  try {
    if (!sessao) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessao));
    }
  } catch {
    // ignore
  }
}

async function chamarEdgePortal<T = any>(
  slug: 'transporte-publico' | 'transporte-auth',
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const cfg = getEndpointConfig();
  const sessao = obterSessaoCampoLocal();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
  };
  if (sessao?.token) {
    headers['x-transporte-session'] = sessao.token;
  }

  const timeoutMs = /Anexo/i.test(action) ? 45_000 : 20_000;
  const resp = await fetchWithTimeout(`${cfg.url}/functions/v1/${slug}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, payload }),
  }, timeoutMs);

  const data = await resp.json().catch(() => ({
    ok: false,
    mensagem: `Resposta inválida do servidor (${resp.status}).`,
  }));

  if (!resp.ok || (data && data.ok === false)) {
    const acessoPrivadoRecusado = data?.code === 'AUTH_REQUIRED' &&
      ['obterCarteiraDigital', 'listarNotificacoesEstudante'].includes(action);
    const sessaoRecusada = acessoPrivadoRecusado || ['SESSION_INVALID', 'ACCOUNT_INACTIVE'].includes(data?.code) ||
      (sessao?.conta.papel === 'ESTUDANTE' && action !== 'submeterInscricaoNativa' &&
        data?.code === 'STUDENT_SESSION_REQUIRED');
    if (resp.status === 401 && sessao && sessaoRecusada) {
      window.dispatchEvent(new CustomEvent(EVENTO_SESSAO_CAMPO_ENCERRADA, { detail: sessao.token }));
    }
    const err: any = new Error(String(data?.mensagem || data?.error || `Falha em ${action}.`));
    err.code = data?.code;
    err.duplicado = Boolean(data?.duplicado);
    err.status = resp.status;
    throw err;
  }

  return data as T;
}

export function chamarTransportePublico<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return chamarEdgePortal<T>('transporte-publico', action, payload);
}

export function chamarTransporteAuth<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return chamarEdgePortal<T>('transporte-auth', action, payload);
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

async function sha256HexBuffer(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const d = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(d))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // ignore
  }
  return '';
}

function carregarImagemHtml(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function comprimirArquivoPortal(file: File): Promise<{
  contentBase64: string;
  mimeType: string;
  nomeArquivo: string;
  tamanhoBytes: number;
  sha256Hex: string;
}> {
  if (!file) throw new Error('Selecione um arquivo válido.');
  const rawMime = String(file.type || '').toLowerCase();
  const safeName = String(file.name || 'documento')
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 80);

  if (rawMime === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf')) {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('O PDF excede o limite de 1,4 MB.');
    }
    const buf = await file.arrayBuffer();
    if (new TextDecoder().decode(buf.slice(0, 5)) !== '%PDF-') {
      throw new Error('O arquivo selecionado não é um PDF válido.');
    }
    return {
      contentBase64: arrayBufferToBase64(buf),
      mimeType: 'application/pdf',
      nomeArquivo: safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await sha256HexBuffer(buf),
    };
  }

  if (!ALLOWED_MIMES.has(rawMime) && !/\.(jpe?g|png|webp)$/i.test(safeName)) {
    throw new Error('Formato não suportado. Envie JPG, PNG, WebP ou PDF.');
  }

  if (file.size <= 1_050_000 && ALLOWED_MIMES.has(rawMime)) {
    const buf = await file.arrayBuffer();
    return {
      contentBase64: arrayBufferToBase64(buf),
      mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
      nomeArquivo: safeName,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await sha256HexBuffer(buf),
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
    if (!ctx) throw new Error('Falha ao compactar imagem.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = rawMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    let quality = 0.84;
    let blob = await canvasToBlob(canvas, outMime, quality);
    while (blob && blob.size > 1_200_000 && quality > 0.45) {
      quality -= 0.12;
      blob = await canvasToBlob(canvas, outMime, quality);
    }
    if (!blob || blob.size > MAX_UPLOAD_BYTES) {
      throw new Error('Imagem excede 1,4 MB mesmo após compressão.');
    }
    const buf = await blob.arrayBuffer();
    const stem = safeName.replace(/\.[^.]+$/, '');
    const ext = outMime === 'image/webp' ? 'webp' : 'jpg';
    return {
      contentBase64: arrayBufferToBase64(buf),
      mimeType: outMime,
      nomeArquivo: `${stem}.${ext}`,
      tamanhoBytes: buf.byteLength,
      sha256Hex: await sha256HexBuffer(buf),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
