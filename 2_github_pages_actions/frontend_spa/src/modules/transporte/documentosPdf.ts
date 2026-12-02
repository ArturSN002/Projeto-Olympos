/**
 * Hub Olympos — Gerador Nativo de PDFs do Transporte Escolar (Carteirinha & Declaração)
 * Onda 28 (V6.8.0) — 100% client-side via pdf-lib + qrcode (ZERO Google Slides)
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import {
  construirPayloadQrCarteira,
  obterVariantePorCodigo,
  type CarteiraDigitalDTO,
} from '../../shared/transporte/carteiraEngine';

export function sanitizarWinAnsi(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hexToRgbFraction(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return {
    r: Number.isFinite(r) ? r : 0.1,
    g: Number.isFinite(g) ? g : 0.3,
    b: Number.isFinite(b) ? b : 0.7,
  };
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function gerarPdfCarteirinhaEstudante(dto: CarteiraDigitalDTO): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  // Formato cartão ampliado paisagem (aprox. 14cm x 9cm em pontos)
  const page = doc.addPage([420, 260]);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const variante = obterVariantePorCodigo(dto.carteiraVarianteTurno, dto.turnos);
  const bannerCor = hexToRgbFraction(variante.corBannerHex);

  // Fundo branco e borda externa
  page.drawRectangle({
    x: 4,
    y: 4,
    width: 412,
    height: 252,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.2, 0.25, 0.35),
    borderWidth: 1.5,
  });

  // Faixa superior com a cor da combinação de turnos
  page.drawRectangle({
    x: 4,
    y: 204,
    width: 412,
    height: 52,
    color: rgb(bannerCor.r, bannerCor.g, bannerCor.b),
  });

  page.drawText(sanitizarWinAnsi('PREFEITURA DE CEARA-MIRIM/RN - SMEB'), {
    x: 16,
    y: 238,
    size: 8,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizarWinAnsi(variante.tituloCartao.toUpperCase()), {
    x: 16,
    y: 220,
    size: 13,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizarWinAnsi(`TURNO: ${variante.sigla}  |  SEMESTRE: ${dto.semestreLabel || dto.semestreCodigo}`), {
    x: 16,
    y: 209,
    size: 8.5,
    font: fontReg,
    color: rgb(0.95, 0.97, 1),
  });

  // Foto 3x4 (se disponível)
  let embeddedFoto = false;
  if (dto.fotoDataUrl && /^data:image\/(jpeg|jpg|png);base64,/i.test(dto.fotoDataUrl)) {
    try {
      const bytes = dataUrlToUint8Array(dto.fotoDataUrl);
      const img = dto.fotoDataUrl.includes('image/png')
        ? await doc.embedPng(bytes)
        : await doc.embedJpg(bytes);
      page.drawImage(img, { x: 16, y: 112, width: 62, height: 80 });
      embeddedFoto = true;
    } catch {
      embeddedFoto = false;
    }
  }
  if (!embeddedFoto) {
    page.drawRectangle({
      x: 16,
      y: 112,
      width: 62,
      height: 80,
      color: rgb(0.92, 0.94, 0.97),
      borderColor: rgb(0.55, 0.6, 0.7),
      borderWidth: 1,
    });
    page.drawText('FOTO 3x4', { x: 26, y: 148, size: 8, font: fontBold, color: rgb(0.35, 0.4, 0.5) });
  }

  // Dados cadastrais
  page.drawText(sanitizarWinAnsi(dto.nomeCompleto).slice(0, 40), {
    x: 90,
    y: 178,
    size: 11,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(sanitizarWinAnsi(`Protocolo: ${dto.idAluno}   |   CPF: ${dto.cpfMascarado}`), {
    x: 90,
    y: 162,
    size: 8.5,
    font: fontReg,
    color: rgb(0.2, 0.25, 0.33),
  });
  page.drawText(sanitizarWinAnsi(`Instituicao: ${dto.instituicaoEnsino || 'Nao informada'}`).slice(0, 48), {
    x: 90,
    y: 148,
    size: 8.5,
    font: fontReg,
    color: rgb(0.2, 0.25, 0.33),
  });
  page.drawText(sanitizarWinAnsi(`Rota: ${dto.rotaNome}`).slice(0, 48), {
    x: 90,
    y: 134,
    size: 8.5,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(sanitizarWinAnsi(`Dias: ${(dto.diasSemana || []).join(', ') || '-'}`), {
    x: 90,
    y: 120,
    size: 8,
    font: fontReg,
    color: rgb(0.2, 0.25, 0.33),
  });

  // QR Code
  const qrPayload = construirPayloadQrCarteira(dto);
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 160, margin: 1 });
  const qrImg = await doc.embedPng(dataUrlToUint8Array(qrDataUrl));
  page.drawImage(qrImg, { x: 326, y: 20, width: 78, height: 78 });

  // Rodapé de validade e verificação
  page.drawText(
    sanitizarWinAnsi(`Valida ate: ${dto.carteiraValidaAte || 'Semestre vigente'}  |  Versao: v${dto.carteiraVersao}`),
    { x: 16, y: 44, size: 8.5, font: fontBold, color: rgb(0.06, 0.09, 0.16) },
  );
  page.drawText(
    sanitizarWinAnsi(`Codigo de Validacao SMEB: ${(dto.hashValidacaoDeclaracao || 'PENDENTE').slice(0, 16)}`),
    { x: 16, y: 28, size: 8, font: fontReg, color: rgb(0.25, 0.3, 0.4) },
  );

  return await doc.save();
}

export async function gerarPdfDeclaracaoTransporte(dto: CarteiraDigitalDTO): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const variante = obterVariantePorCodigo(dto.carteiraVarianteTurno, dto.turnos);

  page.drawText(sanitizarWinAnsi('PREFEITURA MUNICIPAL DE CEARA-MIRIM / RN'), {
    x: 56,
    y: 775,
    size: 13,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(sanitizarWinAnsi('SECRETARIA MUNICIPAL DE EDUCACAO BASICA (SMEB) - TRANSPORTE ESCOLAR'), {
    x: 56,
    y: 757,
    size: 10,
    font: fontReg,
    color: rgb(0.25, 0.3, 0.4),
  });

  page.drawLine({
    start: { x: 56, y: 742 },
    end: { x: 539, y: 742 },
    thickness: 1,
    color: rgb(0.75, 0.8, 0.88),
  });

  page.drawText(sanitizarWinAnsi('DECLARACAO DE CADASTRO NO TRANSPORTE ESCOLAR E UNIVERSITARIO'), {
    x: 56,
    y: 702,
    size: 12,
    font: fontBold,
    color: rgb(0.11, 0.3, 0.72),
  });

  const paragrafos = [
    `Declaramos para os devidos fins que ${dto.nomeCompleto}, portador(a) do CPF ${dto.cpfMascarado}, protocolo estudantil ${dto.idAluno}, encontra-se devidamente cadastrado(a) no Programa de Transporte Escolar e Universitario da SMEB de Ceara-Mirim/RN no semestre letivo ${dto.semestreLabel || dto.semestreCodigo}.`,
    `Instituicao de Ensino: ${dto.instituicaoEnsino || 'Nao informada'}.`,
    `Rota Vinculada: ${dto.rotaNome}.`,
    `Turnos Autorizados: ${(dto.turnos || []).join(', ') || 'A definir'} (${variante.tituloCartao} - Sigla ${variante.sigla}).`,
    `Dias da Semana: ${(dto.diasSemana || []).join(', ') || '-'}.`,
    `Situacao Atual: Atividade ${dto.statusAtividade} | Auditoria ${dto.statusValidacao} | Validade ate ${dto.carteiraValidaAte || 'fim do semestre letivo'}.`,
  ];

  let y = 664;
  for (const p of paragrafos) {
    page.drawText(sanitizarWinAnsi(p), {
      x: 56,
      y,
      size: 10.5,
      font: fontReg,
      color: rgb(0.1, 0.14, 0.2),
      maxWidth: 483,
      lineHeight: 15,
    });
    y -= p.length > 100 ? 54 : 26;
  }

  const qrPayload = construirPayloadQrCarteira(dto);
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 160, margin: 1 });
  const qrImg = await doc.embedPng(dataUrlToUint8Array(qrDataUrl));
  page.drawImage(qrImg, { x: 56, y: 120, width: 96, height: 96 });

  page.drawText(
    sanitizarWinAnsi(`Autenticidade verificavel via QR Code ou Codigo SMEB: ${dto.hashValidacaoDeclaracao || 'PENDENTE'}`),
    { x: 168, y: 170, size: 9.5, font: fontBold, color: rgb(0.06, 0.09, 0.16), maxWidth: 370 },
  );
  page.drawText(
    sanitizarWinAnsi('Documento emitido nativamente pelo Hub Olympos (SMEB Ceara-Mirim/RN).'),
    { x: 168, y: 150, size: 8.5, font: fontReg, color: rgb(0.35, 0.4, 0.5) },
  );

  return await doc.save();
}
