/**
 * Onda F18.2 (Ciclo 6) — Rota pública `#verificar-ato` (sem sessão obrigatória).
 * Aceita código UUID (via URL/QR ou digitado), PDF local (SHA-256 calculado no dispositivo)
 * ou ambos (compara resumo local contra o manifesto oficial retornado pela Edge).
 */

import '../styles/f18Integracao.css';
import verificarAtoHtml from '../templates/pages/verificar-ato.html?raw';
import { escapeHtml } from '../core/navigationShell';
import {
  avaliarVerificacaoPublicaAto,
  SHA256_HEX_REGEX,
  UUID_F18_REGEX,
} from './f18Contratos';
import {
  calcularSha256ArquivoLocal,
  consultarManifestoPublicoAtos,
} from './documentos/assinaturaVerificavelBridge';

export const routeId = 'verificar-ato';
export const htmlTemplate = verificarAtoHtml;

let sha256Local = '';
let hashListenerBound = false;
let consultaSeq = 0;
let consultaEmCursoCodigo = '';
let ultimoCodigoConsultadoAutomaticamente = '';

function extrairCodigoDaHash(): string {
  const raw = String(window.location.hash || '');
  const qIdx = raw.indexOf('?');
  if (qIdx < 0) return '';
  try {
    const params = new URLSearchParams(raw.slice(qIdx + 1));
    return String(params.get('codigo_verificacao') || '').trim();
  } catch {
    return '';
  }
}

function setBanner(texto: string, tipo: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById('f18VerifStatusBanner');
  if (!el) return;
  el.className = 'f18-status-banner';
  if (tipo !== 'info') el.classList.add(`is-${tipo}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function limparResultado(): void {
  const card = document.getElementById('f18VerifResultadoCard');
  card?.classList.add('hidden');
  card?.classList.remove('is-ok', 'is-warn', 'is-error');
}

function fmtDataHoraBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('pt-BR');
}

async function executarVerificacao(): Promise<void> {
  const codigoInp = document.getElementById('f18VerifCodigoInput') as HTMLInputElement | null;
  const codigo = String(codigoInp?.value || '').trim().toLowerCase();

  limparResultado();

  if (codigo && !UUID_F18_REGEX.test(codigo)) {
    setBanner('Informe um código de verificação UUID válido.', 'warn');
    return;
  }
  if (!codigo && !SHA256_HEX_REGEX.test(sha256Local)) {
    setBanner('Informe o código de verificação ou selecione o arquivo PDF original.', 'warn');
    return;
  }

  const seq = ++consultaSeq;
  const btn = document.getElementById('btnF18VerificarAto') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  if (codigo) consultaEmCursoCodigo = codigo;
  setBanner('Consultando manifesto público...', 'info');

  try {
    // Se ambos foram informados, consulta pelo código e compara o SHA-256 local com o retornado
    const res = codigo
      ? await consultarManifestoPublicoAtos({ codigoVerificacao: codigo })
      : await consultarManifestoPublicoAtos({ pdfSha256: sha256Local });
    if (seq !== consultaSeq) return;
    if (codigo) ultimoCodigoConsultadoAutomaticamente = codigo;

    if (!res.ok || !res.dados) {
      setBanner(
        res.erroMensagem || 'Não foi possível verificar este ato.',
        res.offline ? 'warn' : 'error',
      );
      return;
    }

    setBanner('', 'info');
    const aval = avaliarVerificacaoPublicaAto(res.dados, sha256Local || null);
    const card = document.getElementById('f18VerifResultadoCard');
    const tituloEl = document.getElementById('f18VerifVereditoTitulo');
    const badgeEl = document.getElementById('f18VerifEstadoBadge');
    const descEl = document.getElementById('f18VerifVereditoDesc');
    const dlEl = document.getElementById('f18VerifMetaDl');

    if (card) {
      card.classList.remove('hidden', 'is-ok', 'is-warn', 'is-error');
      if (aval.veredito === 'conferido') card.classList.add('is-ok');
      else if (aval.veredito === 'registro_valido') card.classList.add('is-warn');
      else card.classList.add('is-error');
    }
    if (tituloEl) tituloEl.textContent = aval.titulo;
    if (descEl) descEl.textContent = aval.descricao;
    if (badgeEl) {
      badgeEl.className = 'f18-badge';
      if (aval.veredito === 'conferido') {
        badgeEl.classList.add('f18-badge--ok');
        badgeEl.textContent = 'Arquivo conferido';
      } else if (aval.veredito === 'registro_valido') {
        badgeEl.classList.add('f18-badge--warn');
        badgeEl.textContent = 'Chave ativa';
      } else if (aval.veredito === 'chave_inativa') {
        badgeEl.classList.add('f18-badge--danger');
        badgeEl.textContent = 'CHAVE_INATIVA';
      } else {
        badgeEl.classList.add('f18-badge--danger');
        badgeEl.textContent = 'Divergente';
      }
    }

    if (dlEl) {
      dlEl.innerHTML = `
        <div><dt>Código de verificação</dt><dd class="f18-mono">${escapeHtml(res.dados.codigo_verificacao)}</dd></div>
        <div><dt>Tipo do ato</dt><dd>${escapeHtml(res.dados.tipo)}</dd></div>
        <div><dt>Modalidade</dt><dd class="f18-mono">${escapeHtml(res.dados.modalidade_assinatura)}</dd></div>
        <div><dt>Registrado em</dt><dd>${escapeHtml(fmtDataHoraBr(res.dados.assinado_em))}</dd></div>
        <div><dt>SHA-256 registrado</dt><dd class="f18-mono">${escapeHtml(res.dados.pdf_sha256)}</dd></div>
        ${sha256Local ? `<div><dt>SHA-256 do arquivo local</dt><dd class="f18-mono">${escapeHtml(sha256Local)}</dd></div>` : ''}
      `;
    }
  } finally {
    if (seq === consultaSeq) {
      consultaEmCursoCodigo = '';
      if (btn) btn.disabled = false;
    }
  }
}

async function sincronizarCodigoDaUrl(forcar = false): Promise<void> {
  const codigoUrl = extrairCodigoDaHash();
  const codigoNorm = codigoUrl.toLowerCase();
  const codigoInp = document.getElementById('f18VerifCodigoInput') as HTMLInputElement | null;
  if (!codigoUrl || !codigoInp) return;
  codigoInp.value = codigoUrl;
  if (!forcar && (consultaEmCursoCodigo === codigoNorm || ultimoCodigoConsultadoAutomaticamente === codigoNorm)) {
    return;
  }
  await executarVerificacao();
}

export async function mount(): Promise<void> {
  const form = document.getElementById('formF18VerificarAto') as (HTMLFormElement & { _bound?: boolean }) | null;
  const pdfInp = document.getElementById('f18VerifPdfInput') as (HTMLInputElement & { _bound?: boolean }) | null;
  const limparBtn = document.getElementById('btnF18LimparVerificacao') as (HTMLButtonElement & { _bound?: boolean }) | null;
  const codigoInp = document.getElementById('f18VerifCodigoInput') as HTMLInputElement | null;

  if (form && !form._bound) {
    form._bound = true;
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void executarVerificacao();
    });
  }

  if (pdfInp && !pdfInp._bound) {
    pdfInp._bound = true;
    pdfInp.addEventListener('change', (ev) => {
      const file = (ev.target as HTMLInputElement).files?.[0] || null;
      const info = document.getElementById('f18VerifHashLocalInfo');
      if (!file) {
        sha256Local = '';
        if (info) info.textContent = '';
        return;
      }
      void calcularSha256ArquivoLocal(file)
        .then((hash) => {
          sha256Local = hash;
          if (info) info.textContent = `Arquivo local: ${file.name} · SHA-256: ${hash}`;
        })
        .catch(() => {
          sha256Local = '';
          if (info) info.textContent = 'Não foi possível ler os bytes do arquivo.';
        });
    });
  }

  if (limparBtn && !limparBtn._bound) {
    limparBtn._bound = true;
    limparBtn.addEventListener('click', () => {
      sha256Local = '';
      if (codigoInp) codigoInp.value = '';
      if (pdfInp) pdfInp.value = '';
      const info = document.getElementById('f18VerifHashLocalInfo');
      if (info) info.textContent = '';
      setBanner('', 'info');
      ultimoCodigoConsultadoAutomaticamente = '';
      consultaEmCursoCodigo = '';
      limparResultado();
    });
  }

  if (!hashListenerBound) {
    hashListenerBound = true;
    window.addEventListener('hashchange', () => {
      if (String(window.location.hash || '').startsWith('#verificar-ato')) {
        void sincronizarCodigoDaUrl(true);
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.OlymposViews = window.OlymposViews || {};
    window.OlymposViews.verificarAto = {
      init: () => {
        void sincronizarCodigoDaUrl(false);
      },
    };
  }

  await sincronizarCodigoDaUrl(true);
}
