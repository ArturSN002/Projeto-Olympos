/**
 * Hub Olympos — Onda F16 (Interação 7): Agenda de Formações ↔ Certificados
 * Alinhado às migrações 095 e 096 + Edge Function `POST /functions/v1/formacoes-certificados`.
 *
 * Guardrails:
 *  - Não exige redigitação de título, data nem carga horária (herdados do evento FORMACAO_PEDAGOGICA).
 *  - Nunca confunde inscrição (`INSCRITO`) com participação validada (`PRESENTE_VALIDADO`).
 *  - Bloqueia validação/emissão para `LISTA_ESPERA` e `CANCELADO`.
 *  - Chave privada ECDSA P-256 (JWK) mantida APENAS em memória (nunca em localStorage).
 */
import '../../styles/f16Integracao.css';
import { assinarPayload, bufferToBase64Url } from '../../core/certificadosCrypto';
import {
  type EventoFormacaoResumo,
  type ParticipacaoFormacaoItem,
  type ParticipanteEmissaoFormacao,
  type StatusPresencaFormacao,
  montarPayloadQrFormacao,
  parseListaInscricoesFormacao,
  particionarEmLotes,
  resumirParticipacoesFormacao,
  traduzirErroSqlB5,
} from '../f16Contratos';

interface EventoFormacaoOption {
  id: string;
  titulo: string;
  dataInicio: string;
  dataFim: string;
  cargaHorariaHoras: number | null;
  setor?: string;
}

interface PdfGeradoLocal {
  certId: string;
  nomeParticipante: string;
  bytes: Uint8Array;
  registrado: boolean;
}

const SESSION_PREFILL_KEY = 'olympos_f16_evento_formacao_id';

let eventos: EventoFormacaoOption[] = [];
let eventoSelecionadoId = '';
let participacoes: ParticipacaoFormacaoItem[] = [];
let loteElegivel: { evento: EventoFormacaoResumo; participantes: ParticipanteEmissaoFormacao[] } | null = null;
let pdfsGeradosLocais: PdfGeradoLocal[] = [];
let privateKeyJwkMemoria: JsonWebKey | null = null;
let backendPendente = false;
let lastStatus: { msg: string; tipo: 'info' | 'ok' | 'err' } | null = null;

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSb(): any {
  return window.OlymposSupabase?.getClient?.() || null;
}

function setStatus(msg: string, tipo: 'info' | 'ok' | 'err' = 'info'): void {
  lastStatus = msg ? { msg, tipo } : null;
  const el = document.getElementById('f16FormStatus');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden', 'is-error', 'is-success');
  if (!msg) el.classList.add('hidden');
  if (tipo === 'err') el.classList.add('is-error');
  if (tipo === 'ok') el.classList.add('is-success');
}

function formatarDataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || '--';
}

function obterEventoSelecionado(): EventoFormacaoOption | null {
  return eventos.find((e) => e.id === eventoSelecionadoId) || null;
}

function obterChavePrivadaAtiva(): JsonWebKey | null {
  if (privateKeyJwkMemoria) return privateKeyJwkMemoria;
  const globalJwk = (window as any).__OLYMPOS_F16_SIGNING_JWK__;
  if (globalJwk && typeof globalJwk === 'object' && globalJwk.kty === 'EC') {
    return globalJwk as JsonWebKey;
  }
  return null;
}

function bytesParaBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ParaBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function dispararDownload(bytes: Uint8Array, nomeArquivo: string, mime: string): void {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mime,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizarNomeArquivo(nome: string): string {
  return String(nome || 'certificado')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'certificado';
}

async function carregarEventosFormacao(): Promise<void> {
  const encontrados: EventoFormacaoOption[] = [];
  const seen = new Set<string>();
  const sb = getSb();

  if (sb) {
    try {
      const { data, error } = await sb
        .from('calendario_agenda')
        .select('id, titulo, data_inicio, data_fim, carga_horaria_horas, setor, tipo_impacto_operacional')
        .eq('tipo_impacto_operacional', 'FORMACAO_PEDAGOGICA')
        .order('data_inicio', { ascending: false });
      if (!error && Array.isArray(data)) {
        for (const r of data) {
          if (!r?.id || seen.has(r.id)) continue;
          seen.add(r.id);
          encontrados.push({
            id: String(r.id),
            titulo: String(r.titulo || 'Formação pedagógica'),
            dataInicio: String(r.data_inicio || ''),
            dataFim: String(r.data_fim || r.data_inicio || ''),
            cargaHorariaHoras:
              r.carga_horaria_horas !== null && r.carga_horaria_horas !== undefined
                ? Number(r.carga_horaria_horas)
                : null,
            setor: r.setor || 'Pedagógico',
          });
        }
      }
    } catch {
      // fallback local abaixo
    }
  }

  const locais = window.OlymposViews?.calendario?.obterEventosAgendaCustom?.() || [];
  for (const ev of locais as any[]) {
    if (String(ev?.tipoImpactoOperacional || '').toUpperCase() !== 'FORMACAO_PEDAGOGICA') continue;
    if (!ev?.id || seen.has(ev.id)) continue;
    seen.add(ev.id);
    encontrados.push({
      id: String(ev.id),
      titulo: String(ev.titulo || 'Formação pedagógica'),
      dataInicio: String(ev.dataInicio || ''),
      dataFim: String(ev.dataFim || ev.dataInicio || ''),
      cargaHorariaHoras:
        ev.cargaHorariaHoras !== null && ev.cargaHorariaHoras !== undefined ? Number(ev.cargaHorariaHoras) : null,
      setor: ev.setor || 'Pedagógico',
    });
  }

  eventos = encontrados;
  let prefill = '';
  try {
    prefill = sessionStorage.getItem(SESSION_PREFILL_KEY) || '';
    if (prefill) sessionStorage.removeItem(SESSION_PREFILL_KEY);
  } catch {
    prefill = '';
  }

  if (prefill && eventos.some((e) => e.id === prefill)) {
    eventoSelecionadoId = prefill;
  } else if (!eventoSelecionadoId || !eventos.some((e) => e.id === eventoSelecionadoId)) {
    eventoSelecionadoId = eventos[0]?.id || '';
  }
}

async function carregarParticipacoes(): Promise<void> {
  if (!eventoSelecionadoId) {
    participacoes = [];
    loteElegivel = null;
    renderizar();
    return;
  }
  const sb = getSb();
  if (!sb) {
    renderizar();
    return;
  }
  try {
    const { data, error } = await sb.rpc('rpc_formacao_listar_participacoes', {
      p_evento_id: eventoSelecionadoId,
    });
    if (error) throw error;
    backendPendente = false;
    participacoes = Array.isArray(data?.participacoes) ? (data.participacoes as ParticipacaoFormacaoItem[]) : [];
    loteElegivel = null;
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Listar participações da formação');
    backendPendente = tr.backendPendente;
    participacoes = [];
    loteElegivel = null;
    setStatus(tr.mensagem, 'err');
  }
  renderizar();
}

async function registrarInscricoesLote(): Promise<void> {
  if (!eventoSelecionadoId) return;
  const textarea = document.getElementById('f16FormInscricoesInput') as HTMLTextAreaElement | null;
  const bruto = textarea?.value || '';
  const parsed = parseListaInscricoesFormacao(bruto);
  if (parsed.itens.length === 0) {
    setStatus('Informe pelo menos um participante válido (formato: Nome; E-mail; INEP; Status opcional).', 'err');
    return;
  }

  const sb = getSb();
  if (!sb) {
    setStatus('Cliente Supabase não inicializado.', 'err');
    return;
  }
  setStatus(`Registrando ${parsed.itens.length} inscrição(ões)...`, 'info');
  try {
    const lotes = particionarEmLotes(parsed.itens, 250);
    let total = 0;
    for (const p_inscricoes of lotes) {
      const { data, error } = await sb.rpc('rpc_formacao_registrar_inscricoes_lote', {
        p_evento_id: eventoSelecionadoId,
        p_inscricoes,
      });
      if (error) throw error;
      total += Number(data?.processadas ?? p_inscricoes.length);
    }
    if (textarea) textarea.value = '';
    const extra = parsed.ignorados.length > 0 ? ` (${parsed.ignorados.length} linha(s) ignorada(s))` : '';
    setStatus(`${total} inscrição(ões) registrada(s) com sucesso${extra}.`, 'ok');
    await carregarParticipacoes();
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Registrar inscrições');
    backendPendente = tr.backendPendente;
    setStatus(tr.mensagem, 'err');
    renderizar();
  }
}

function coletarPresencasEditadas(somenteTodosPresentes = false): Array<{
  id: string;
  status_presenca: StatusPresencaFormacao;
  frequencia_percentual: number | null;
}> {
  const out: Array<{
    id: string;
    status_presenca: StatusPresencaFormacao;
    frequencia_percentual: number | null;
  }> = [];

  for (const p of participacoes) {
    if (String(p.status_inscricao || '').toUpperCase() !== 'INSCRITO') continue;
    if (p.cert_id) continue; // Trava pós-emissão (23514)

    if (somenteTodosPresentes) {
      out.push({ id: p.id, status_presenca: 'PRESENTE_VALIDADO', frequencia_percentual: 100 });
      continue;
    }

    const sel = document.querySelector<HTMLSelectElement>(`[data-f16-presenca-select="${p.id}"]`);
    const freqIn = document.querySelector<HTMLInputElement>(`[data-f16-freq-input="${p.id}"]`);
    const status = (sel?.value || p.status_presenca || 'PENDENTE_VALIDACAO') as StatusPresencaFormacao;
    const freqRaw = freqIn?.value?.trim() || '';
    const freqVal = freqRaw !== '' ? Math.max(0, Math.min(100, Number(freqRaw.replace(',', '.')))) : null;
    out.push({
      id: p.id,
      status_presenca: status,
      frequencia_percentual: freqVal !== null && Number.isFinite(freqVal) ? freqVal : null,
    });
  }
  return out;
}

async function salvarPresencas(somenteTodosPresentes = false): Promise<void> {
  if (!eventoSelecionadoId) return;
  const itens = coletarPresencasEditadas(somenteTodosPresentes);
  if (itens.length === 0) {
    setStatus('Nenhum participante inscrito elegível para validação de presença.', 'err');
    return;
  }
  const sb = getSb();
  if (!sb) return;
  setStatus(`Validando presença de ${itens.length} participante(s)...`, 'info');
  try {
    const lotes = particionarEmLotes(itens, 250);
    for (const p_participacoes of lotes) {
      const { error } = await sb.rpc('rpc_formacao_validar_presenca_lote', {
        p_evento_id: eventoSelecionadoId,
        p_participacoes,
      });
      if (error) throw error;
    }
    setStatus(`Presenças atualizadas (${itens.length} inscrito(s)).`, 'ok');
    await carregarParticipacoes();
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Validar presenças');
    backendPendente = tr.backendPendente;
    setStatus(tr.mensagem, 'err');
    renderizar();
  }
}

async function prepararEmissao(): Promise<void> {
  if (!eventoSelecionadoId) return;
  const sb = getSb();
  if (!sb) return;
  setStatus('Consultando participantes com presença validada elegíveis para emissão...', 'info');
  try {
    const { data, error } = await sb.rpc('rpc_formacao_preparar_emissao_certificados', {
      p_evento_id: eventoSelecionadoId,
    });
    if (error) throw error;
    const evt = data?.evento as EventoFormacaoResumo | undefined;
    const parts = Array.isArray(data?.participantes) ? (data.participantes as ParticipanteEmissaoFormacao[]) : [];
    if (!evt) {
      setStatus('Resposta inválida ao preparar lote de certificados.', 'err');
      return;
    }
    loteElegivel = { evento: evt, participantes: parts };
    if (parts.length === 0) {
      setStatus('Nenhum participante elegível pendente de emissão. Valide as presenças antes de emitir.', 'info');
    } else {
      setStatus(`${parts.length} certificado(s) prontos para geração de PDF + QR Code.`, 'ok');
    }
    renderizar();
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Preparar emissão de certificados');
    backendPendente = tr.backendPendente;
    setStatus(tr.mensagem, 'err');
    renderizar();
  }
}

async function gerarPdfCertificadoComQr(
  evento: EventoFormacaoResumo,
  participante: ParticipanteEmissaoFormacao,
  validationUrl: string,
  certId: string,
): Promise<Uint8Array> {
  const [{ PDFDocument, StandardFonts, rgb }, QRCode] = await Promise.all([
    import('pdf-lib'),
    import('qrcode'),
  ]);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([842, 595]); // A4 paisagem
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Moldura institucional limpa
  page.drawRectangle({ x: 24, y: 24, width: 794, height: 547, borderColor: rgb(0.06, 0.09, 0.16), borderWidth: 2 });
  page.drawRectangle({ x: 34, y: 34, width: 774, height: 527, borderColor: rgb(0.85, 0.47, 0.02), borderWidth: 1 });

  page.drawText('PREFEITURA MUNICIPAL DE CEARA-MIRIM/RN', { x: 64, y: 505, size: 12, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
  page.drawText('SECRETARIA MUNICIPAL DE EDUCACAO BASICA - SMEB', { x: 64, y: 486, size: 11, font: fontRegular, color: rgb(0.28, 0.33, 0.41) });

  page.drawText('CERTIFICADO DE FORMACAO PEDAGOGICA', { x: 64, y: 425, size: 24, font: fontBold, color: rgb(0.06, 0.09, 0.16) });

  page.drawText('Certificamos que', { x: 64, y: 365, size: 13, font: fontRegular, color: rgb(0.28, 0.33, 0.41) });
  page.drawText(participante.nome_participante.slice(0, 72), { x: 64, y: 332, size: 22, font: fontBold, color: rgb(0.06, 0.09, 0.16) });

  const periodo =
    evento.data_inicio === evento.data_fim
      ? formatarDataBr(evento.data_inicio)
      : `${formatarDataBr(evento.data_inicio)} a ${formatarDataBr(evento.data_fim)}`;
  page.drawText(`participou da formacao "${evento.titulo.slice(0, 68)}",`, { x: 64, y: 280, size: 13, font: fontRegular, color: rgb(0.15, 0.2, 0.28) });
  page.drawText(`realizada no periodo de ${periodo}, com carga horaria total de ${evento.carga_horaria_horas}h.`, { x: 64, y: 256, size: 13, font: fontRegular, color: rgb(0.15, 0.2, 0.28) });

  page.drawText(`Codigo oficial: ${certId}`, { x: 64, y: 118, size: 10, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
  page.drawText('Verifique a autenticidade lendo o QR Code ao lado.', { x: 64, y: 100, size: 9, font: fontRegular, color: rgb(0.39, 0.45, 0.55) });

  const qrDataUrl = await QRCode.toDataURL(validationUrl, { margin: 1, width: 220, errorCorrectionLevel: 'M' });
  const qrBytes = base64ParaBytes(qrDataUrl.split(',')[1] || '');
  const qrImage = await pdfDoc.embedPng(qrBytes);
  page.drawImage(qrImage, { x: 632, y: 84, width: 136, height: 136 });

  return pdfDoc.save();
}

async function emitirERegistrarLote(): Promise<void> {
  if (!loteElegivel || loteElegivel.participantes.length === 0) {
    setStatus('Prepare primeiro o lote elegível.', 'err');
    return;
  }

  const jwk = obterChavePrivadaAtiva();
  if (!jwk) {
    setStatus(
      'Informe a chave privada institucional ECDSA P-256 (JWK) em memória para assinar e registrar os certificados.',
      'err',
    );
    return;
  }

  const { evento, participantes } = loteElegivel;
  const sb = getSb();
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const gerados: Array<{ participacao_id: string; cert_id: string; nome: string; cert_token_ecdsa: string; bytes: Uint8Array }> = [];

  setStatus(`Gerando e assinando ${participantes.length} PDF(s) com QR Code...`, 'info');
  try {
    for (const part of participantes) {
      const payload = montarPayloadQrFormacao(evento, part);
      const token = await assinarPayload(payload, jwk);
      const validationUrl = `${baseUrl}#certificados?cert_token=${encodeURIComponent(token)}`;
      const bytes = await gerarPdfCertificadoComQr(evento, part, validationUrl, part.cert_id);
      gerados.push({
        participacao_id: part.participacao_id,
        cert_id: part.cert_id,
        nome: part.nome_participante,
        cert_token_ecdsa: token,
        bytes,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Falha ao assinar/gerar PDF: ${msg}`, 'err');
    return;
  }

  pdfsGeradosLocais = gerados.map((g) => ({
    certId: g.cert_id,
    nomeParticipante: g.nome,
    bytes: g.bytes,
    registrado: false,
  }));

  // Registrar em lotes de no máximo 15 via Edge Function formacoes-certificados
  const supaCfg =
    window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function'
      ? window.OlymposSupabase.getConfig()
      : null;
  const supaUrl = (supaCfg && supaCfg.url) || (window as any).OLYMPOS_CONFIG?.SUPABASE_URL || '';
  const anonKey = (supaCfg && supaCfg.anonKey) || (window as any).OLYMPOS_CONFIG?.SUPABASE_ANON_KEY || '';
  let accessToken = '';
  try {
    const sessDirect =
      window.OlymposSupabase && typeof window.OlymposSupabase.getSession === 'function'
        ? await window.OlymposSupabase.getSession()
        : null;
    accessToken = sessDirect?.access_token || '';
    if (!accessToken) {
      const sessRes = await sb?.auth?.getSession?.();
      accessToken = sessRes?.data?.session?.access_token || '';
    }
  } catch {
    accessToken = '';
  }

  if (!supaUrl || !accessToken) {
    setStatus(`${gerados.length} PDF(s) gerados localmente para download ZIP. Sessão Supabase indisponível para registro oficial.`, 'info');
    renderizar();
    return;
  }

  const endpoint = `${String(supaUrl).replace(/\/+$/, '')}/functions/v1/formacoes-certificados`;
  const blocos = particionarEmLotes(gerados, 15);
  let registradosCount = 0;

  try {
    for (const bloco of blocos) {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          ...(anonKey ? { apikey: anonKey } : {}),
        },
        body: JSON.stringify({
          evento_calendario_id: evento.id,
          certificados: bloco.map((g) => ({
            participacao_id: g.participacao_id,
            cert_token_ecdsa: g.cert_token_ecdsa,
            pdf_base64: bytesParaBase64(g.bytes),
          })),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const errObj = { code: json?.code || resp.status, message: json?.error || json?.message || `HTTP ${resp.status}` };
        throw errObj;
      }
      const listaRes = Array.isArray(json?.certificados) ? json.certificados : [];
      const okIds = new Set(listaRes.map((c: any) => String(c.cert_id)));
      for (const localPdf of pdfsGeradosLocais) {
        if (okIds.has(localPdf.certId)) localPdf.registrado = true;
      }
      registradosCount += listaRes.length || bloco.length;
    }
    setStatus(
      `${registradosCount} certificado(s) registrados oficialmente com QR Code! Presença travada para integridade documental.`,
      'ok',
    );
    window.OlymposApp?.showToast?.(`${registradosCount} certificado(s) emitidos e registrados!`);
    await carregarParticipacoes();
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Registrar certificados na Edge Function');
    backendPendente = tr.backendPendente;
    setStatus(
      `${tr.mensagem} Os ${gerados.length} PDF(s) gerados continuam disponíveis para download em ZIP abaixo.`,
      'err',
    );
    renderizar();
  }
}

async function baixarZipPdfsLocais(): Promise<void> {
  if (pdfsGeradosLocais.length === 0) return;
  const { zipSync } = await import('fflate');
  const arquivos: Record<string, Uint8Array> = {};
  for (const item of pdfsGeradosLocais) {
    const fname = `${sanitizarNomeArquivo(item.nomeParticipante)}_${item.certId}.pdf`;
    arquivos[fname] = item.bytes;
  }
  const zipped = zipSync(arquivos);
  dispararDownload(zipped, `Certificados_Formacao_${new Date().toISOString().slice(0, 10)}.zip`, 'application/zip');
}

async function baixarCertificadoRegistrado(certId: string): Promise<void> {
  const sb = getSb();
  if (!sb || !certId) return;
  try {
    const { data, error } = await sb.rpc('rpc_formacao_obter_certificado', { p_cert_id: certId });
    if (error) throw error;
    if (!data?.pdf_base64) throw new Error('PDF não retornado pelo servidor.');
    const bytes = base64ParaBytes(String(data.pdf_base64));
    dispararDownload(bytes, `${certId}.pdf`, 'application/pdf');
    window.OlymposApp?.showToast?.(`Download iniciado: ${certId}.pdf`);
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Baixar certificado registrado');
    setStatus(tr.mensagem, 'err');
    window.OlymposApp?.showToast?.(tr.mensagem, true);
  }
}

function renderizar(): void {
  const host = document.getElementById('f16FormacoesMount');
  if (!host) return;

  const ev = obterEventoSelecionado();
  const resumo = resumirParticipacoesFormacao(participacoes);
  const temChave = Boolean(obterChavePrivadaAtiva());

  const opcoesEventos = eventos
    .map(
      (item) =>
        `<option value="${esc(item.id)}"${item.id === eventoSelecionadoId ? ' selected' : ''}>${esc(item.titulo)} (${formatarDataBr(item.dataInicio)} • ${item.cargaHorariaHoras ?? '--'}h)</option>`,
    )
    .join('');

  const linhasTabela = participacoes
    .map((p) => {
      const stInsc = String(p.status_inscricao || 'INSCRITO').toUpperCase();
      const stPres = String(p.status_presenca || 'PENDENTE_VALIDACAO').toUpperCase();
      const isInscrito = stInsc === 'INSCRITO';
      const temCert = Boolean(p.cert_id);
      const travado = !isInscrito || temCert;
      const isPresente = stPres === 'PRESENTE_VALIDADO';

      return `
        <tr>
          <td>
            <strong>${esc(p.nome_participante)}</strong>
            ${p.email_institucional_ou_contato ? `<br /><small class="text-muted">${esc(p.email_institucional_ou_contato)}</small>` : ''}
            ${p.codigo_inep_lotacao ? `<br /><small class="text-muted">INEP ${esc(p.codigo_inep_lotacao)}</small>` : ''}
          </td>
          <td>
            <span class="pill-badge ${isInscrito ? 'pill-blue' : 'pill-amber'}">${esc(stInsc)}</span>
          </td>
          <td>
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
              <button type="button" role="switch" aria-checked="${isPresente ? 'true' : 'false'}"
                aria-label="Marcar presença validada para ${esc(p.nome_participante)}"
                class="f16-switch-btn" data-f16-switch-presenca="${esc(p.id)}" ${travado ? 'disabled' : ''}>
                ${isPresente ? 'Presente' : 'Pendente'}
              </button>
              <select class="input-clean" style="min-width:155px; font-size:0.8rem;" data-f16-presenca-select="${esc(p.id)}" aria-label="Status de presença de ${esc(p.nome_participante)}" ${travado ? 'disabled' : ''}>
                <option value="PENDENTE_VALIDACAO"${stPres === 'PENDENTE_VALIDACAO' ? ' selected' : ''}>Pendente validação</option>
                <option value="PRESENTE_VALIDADO"${stPres === 'PRESENTE_VALIDADO' ? ' selected' : ''}>Presente validado</option>
                <option value="AUSENTE"${stPres === 'AUSENTE' ? ' selected' : ''}>Ausente</option>
                <option value="PARCIAL_INSUFICIENTE"${stPres === 'PARCIAL_INSUFICIENTE' ? ' selected' : ''}>Parcial insuficiente</option>
              </select>
            </div>
          </td>
          <td>
            <input type="number" class="input-clean" style="width:76px; font-size:0.8rem;" min="0" max="100" step="1"
              data-f16-freq-input="${esc(p.id)}" aria-label="Frequência percentual de ${esc(p.nome_participante)}"
              value="${p.frequencia_percentual !== null && p.frequencia_percentual !== undefined ? esc(p.frequencia_percentual) : ''}"
              placeholder="%" ${travado ? 'disabled' : ''} />
          </td>
          <td>
            ${
              temCert
                ? `<button type="button" class="btn btn-secondary btn-sm" data-f16-download-cert="${esc(p.cert_id)}">Baixar PDF (${esc(String(p.cert_id).slice(-6))})</button>`
                : !isInscrito
                  ? '<span class="text-muted">Bloqueado (não inscrito)</span>'
                  : isPresente
                    ? '<span class="pill-badge pill-green">Elegível</span>'
                    : '<span class="text-muted">Aguardando presença</span>'
            }
          </td>
        </tr>`;
    })
    .join('');

  host.innerHTML = `
    <div class="field-group">
      <label for="f16EventoFormacaoSelect">Formação registrada no Calendário Escolar</label>
      <div class="f16-toolbar-row" style="margin:4px 0 0;">
        <select id="f16EventoFormacaoSelect" class="input-clean" style="flex:1; min-width:240px;">
          ${eventos.length === 0 ? '<option value="">Nenhuma formação pedagógica cadastrada</option>' : opcoesEventos}
        </select>
        <button type="button" id="f16RecarregarFormacoesBtn" class="btn btn-secondary btn-sm">Atualizar</button>
      </div>
    </div>

    ${
      backendPendente
        ? `<div class="f16-guardrail-banner" role="alert"><strong>Backend B5 pendente:</strong><span>As migrações 095/096 e a Edge Function <code>formacoes-certificados</code> ainda não estão ativas neste ambiente. O fluxo legado de planilhas abaixo segue funcionando normalmente.</span></div>`
        : ''
    }

    ${
      ev
        ? `
      <div class="f16-formacao-meta-bar" aria-label="Metadados bloqueados da formação">
        <div class="f16-meta-item"><span>Título (somente leitura)</span><strong>${esc(ev.titulo)}</strong></div>
        <div class="f16-meta-item"><span>Período oficial</span><strong>${formatarDataBr(ev.dataInicio)}${ev.dataFim && ev.dataFim !== ev.dataInicio ? ` a ${formatarDataBr(ev.dataFim)}` : ''}</strong></div>
        <div class="f16-meta-item"><span>Carga horária</span><strong>${ev.cargaHorariaHoras ?? '--'}h</strong></div>
        <div class="f16-meta-item"><span>Setor</span><strong>${esc(ev.setor || 'Pedagógico')}</strong></div>
      </div>

      <div class="f16-kpi-strip" role="group" aria-label="Resumo de inscrições e presenças">
        <div class="f16-kpi-card"><small>Inscritos</small><strong>${resumo.inscritos}</strong></div>
        <div class="f16-kpi-card"><small>Espera / Cancel.</small><strong>${resumo.listaEspera + resumo.cancelados}</strong></div>
        <div class="f16-kpi-card"><small>Presença Validada</small><strong>${resumo.presentesValidados}</strong></div>
        <div class="f16-kpi-card"><small>Emitidos</small><strong>${resumo.jaCertificados}</strong></div>
        <div class="f16-kpi-card"><small>Prontos p/ Emitir</small><strong>${resumo.elegiveisPendentesEmissao}</strong></div>
      </div>

      <div class="field-group" style="margin-top:12px;">
        <label for="f16FormInscricoesInput">Registrar inscrições em lote (Nome; E-mail; INEP 8 dígitos; Status opcional)</label>
        <textarea id="f16FormInscricoesInput" class="input-clean" rows="3" placeholder="Maria da Silva; maria@smeb.rn.gov.br; 24012345; INSCRITO&#10;João Souza; joao@smeb.rn.gov.br; 24098765; LISTA_ESPERA"></textarea>
        <div class="f16-toolbar-row" style="margin:6px 0 0;">
          <button type="button" id="f16BtnRegistrarInscricoes" class="btn btn-secondary btn-sm">Registrar inscrições</button>
        </div>
      </div>

      <div class="f16-toolbar-row">
        <button type="button" id="f16BtnValidarTodos" class="btn btn-secondary btn-sm">Marcar todos inscritos presentes</button>
        <button type="button" id="f16BtnSalvarPresencas" class="btn btn-secondary btn-sm">Salvar presenças</button>
        <button type="button" id="f16BtnPrepararLote" class="btn btn-primary btn-sm">Preparar lote elegível</button>
        ${pdfsGeradosLocais.length > 0 ? `<button type="button" id="f16BtnBaixarZip" class="btn btn-secondary btn-sm">Baixar ZIP (${pdfsGeradosLocais.length} PDF)</button>` : ''}
      </div>

      <div class="table-wrapper table-responsive">
        <table class="clean-table" id="f16TabelaParticipacoes">
          <thead>
            <tr>
              <th scope="col">Participante</th>
              <th scope="col">Inscrição</th>
              <th scope="col">Presença</th>
              <th scope="col">Freq. (%)</th>
              <th scope="col">Certificado</th>
            </tr>
          </thead>
          <tbody>
            ${
              participacoes.length === 0
                ? '<tr><td colspan="5" class="text-muted text-center">Nenhuma participação registrada para esta formação.</td></tr>'
                : linhasTabela
            }
          </tbody>
        </table>
      </div>

      ${
        loteElegivel
          ? `
        <div class="f16-jwk-details" style="margin-top:14px;">
          <strong>Lote preparado: ${loteElegivel.participantes.length} participante(s) elegível(is)</strong>
          <p class="section-desc" style="margin:4px 0 8px;">Chave privada ECDSA P-256 em memória: <strong>${temChave ? 'carregada nesta aba' : 'não informada'}</strong>.</p>
          <details class="f16-jwk-details" style="margin:6px 0;" ${temChave ? '' : 'open'}>
            <summary>Configurar chave privada ECDSA P-256 (JWK — apenas memória)</summary>
            <textarea id="f16JwkInput" class="input-clean" rows="2" style="margin-top:6px; font-family:monospace; font-size:0.78rem;" placeholder='{"kty":"EC","crv":"P-256","d":"...","x":"...","y":"..."}'></textarea>
            <div class="f16-toolbar-row" style="margin:6px 0 0;">
              <button type="button" id="f16BtnCarregarJwk" class="btn btn-secondary btn-sm">Carregar chave na memória</button>
              <button type="button" id="f16BtnLimparJwk" class="btn btn-ghost btn-sm">Limpar chave</button>
            </div>
          </details>
          <div class="f16-toolbar-row" style="margin-bottom:0;">
            <button type="button" id="f16BtnEmitirRegistrar" class="btn btn-primary btn-sm" ${loteElegivel.participantes.length === 0 ? 'disabled' : ''}>Emitir PDF + QR e registrar lote</button>
          </div>
        </div>`
          : ''
      }
    `
        : '<p class="section-desc">Cadastre um evento no Calendário Escolar com impacto operacional "Formação pedagógica (Certificados)" para iniciar a chamada e emissão em lote.</p>'
    }

    <div id="f16FormStatus" class="f16-inline-status${lastStatus ? (lastStatus.tipo === 'err' ? ' is-error' : lastStatus.tipo === 'ok' ? ' is-success' : '') : ' hidden'}" role="status" aria-live="polite">${lastStatus ? esc(lastStatus.msg) : ''}</div>
  `;

  // Bind events
  host.querySelector<HTMLSelectElement>('#f16EventoFormacaoSelect')?.addEventListener('change', (e) => {
    eventoSelecionadoId = (e.target as HTMLSelectElement).value;
    pdfsGeradosLocais = [];
    lastStatus = null;
    void carregarParticipacoes();
  });
  host.querySelector('#f16RecarregarFormacoesBtn')?.addEventListener('click', () => {
    void (async () => {
      await carregarEventosFormacao();
      await carregarParticipacoes();
    })();
  });
  host.querySelector('#f16BtnRegistrarInscricoes')?.addEventListener('click', () => {
    void registrarInscricoesLote();
  });
  host.querySelector('#f16BtnValidarTodos')?.addEventListener('click', () => {
    void salvarPresencas(true);
  });
  host.querySelector('#f16BtnSalvarPresencas')?.addEventListener('click', () => {
    void salvarPresencas(false);
  });
  host.querySelector('#f16BtnPrepararLote')?.addEventListener('click', () => {
    void prepararEmissao();
  });
  host.querySelector('#f16BtnBaixarZip')?.addEventListener('click', () => {
    void baixarZipPdfsLocais();
  });
  host.querySelector('#f16BtnEmitirRegistrar')?.addEventListener('click', () => {
    void emitirERegistrarLote();
  });
  host.querySelector('#f16BtnCarregarJwk')?.addEventListener('click', () => {
    const raw = (document.getElementById('f16JwkInput') as HTMLTextAreaElement | null)?.value || '';
    try {
      const parsed = JSON.parse(raw) as JsonWebKey;
      if (parsed?.kty !== 'EC' || parsed?.crv !== 'P-256' || !parsed?.d) {
        throw new Error('Informe um objeto JWK ECDSA P-256 com chave privada ("d").');
      }
      privateKeyJwkMemoria = parsed;
      setStatus('Chave privada carregada apenas em memória desta aba.', 'ok');
      renderizar();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'JWK inválido.', 'err');
    }
  });
  host.querySelector('#f16BtnLimparJwk')?.addEventListener('click', () => {
    privateKeyJwkMemoria = null;
    setStatus('Chave privada removida da memória.', 'info');
    renderizar();
  });

  host.querySelectorAll<HTMLButtonElement>('[data-f16-switch-presenca]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const pid = sw.dataset.f16SwitchPresenca || '';
      const sel = host.querySelector<HTMLSelectElement>(`[data-f16-presenca-select="${pid}"]`);
      const nextChecked = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(nextChecked));
      sw.textContent = nextChecked ? 'Presente' : 'Pendente';
      if (sel) sel.value = nextChecked ? 'PRESENTE_VALIDADO' : 'PENDENTE_VALIDACAO';
    });
  });

  host.querySelectorAll<HTMLSelectElement>('[data-f16-presenca-select]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const pid = sel.dataset.f16PresencaSelect || '';
      const sw = host.querySelector<HTMLButtonElement>(`[data-f16-switch-presenca="${pid}"]`);
      if (sw) {
        const isPres = sel.value === 'PRESENTE_VALIDADO';
        sw.setAttribute('aria-checked', String(isPres));
        sw.textContent = isPres ? 'Presente' : 'Pendente';
      }
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-f16-download-cert]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void baixarCertificadoRegistrado(btn.dataset.f16DownloadCert || '');
    });
  });
}

// Exposição de utilitário para depuração/auditoria sem poluir o escopo
export function getEstadoFormacoesDebug(): { eventoSelecionadoId: string; totalParticipacoes: number } {
  return { eventoSelecionadoId, totalParticipacoes: participacoes.length };
}

export async function initFormacoesAgendaBridge(): Promise<void> {
  const host = document.getElementById('f16FormacoesMount');
  if (!host) return;
  await carregarEventosFormacao();
  await carregarParticipacoes();
}

// Mantém referência de helper caso seja reutilizado futuramente
export { bufferToBase64Url };
