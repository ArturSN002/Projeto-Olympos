/**
 * Hub Olympos V5.9 — Camada Shell Visual, Tema, Toast, Ícones & Utilitários Globais
 */
import { pushToast } from '../components/olymposToastStack';
import { detachAllFloatingDropdowns } from './floatingOverlay';
import { closeAllSearchableSelects } from './searchableSelect';

export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(msg: string, isError?: boolean): void {
  const t = document.getElementById('globalToast') as (HTMLElement & { _timer?: ReturnType<typeof setTimeout> }) | null;
  if (window.OlymposShortcuts && typeof window.OlymposShortcuts.anunciarLeitorTela === 'function') {
    window.OlymposShortcuts.anunciarLeitorTela(msg, Boolean(isError));
  }
  const hasStack = Boolean(document.querySelector('olympos-toast-stack'));
  pushToast(msg, Boolean(isError));
  if (!t) return;
  t.textContent = msg;
  t.classList.toggle('error', Boolean(isError));
  // Evita exibir dois toasts visuais simultâneos quando o toast-stack nativo está ativo.
  if (hasStack) {
    t.classList.add('hidden');
    if (document.body) document.body.classList.remove('has-active-toast');
    return;
  }
  t.classList.remove('hidden');
  if (document.body) document.body.classList.add('has-active-toast');
  if (t._timer) clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.classList.add('hidden');
    if (document.body) document.body.classList.remove('has-active-toast');
  }, 4200);
}

export function hydrateVectorIcons(): void {
  if (!window.OlymposIcons) return;
  const uiFn = typeof window.OlymposIcons.ui === 'function' ? window.OlymposIcons.ui : window.OlymposIcons.get;
  const setHtml = (id: string, svg: string) => {
    const el = document.getElementById(id);
    if (el && svg) el.innerHTML = svg;
  };

  if (typeof uiFn === 'function') {
    setHtml('brandMarkSvg', uiFn('olymposMark'));
    setHtml('topQuickSearchBtn', uiFn('search'));
    setHtml('mobileMenuToggleBtn', uiFn('menu'));
    setHtml('closeModalBtn', uiFn('close'));
    setHtml('closeContadoresModalBtn', uiFn('close'));
    setHtml('closeLoginScreenXBtn', uiFn('close'));
    setHtml('closeUserProfileModalBtn', uiFn('close'));
    setHtml('pincelDoneCheckSvg', uiFn('check'));
  }

  document.querySelectorAll('[data-persona-icon]').forEach((badge) => {
    const key = badge.getAttribute('data-persona-icon');
    badge.innerHTML = window.OlymposIcons.get(key);
  });

  if (typeof window.OlymposIcons.hydrateAll === 'function') {
    window.OlymposIcons.hydrateAll();
  }
}

export function syncMetaColorScheme(scheme?: 'light' | 'dark' | 'light dark'): void {
  if (typeof document === 'undefined') return;
  const isHighContrast = document.documentElement.getAttribute('data-contrast') === 'high';
  const resolved =
    scheme ||
    (isHighContrast
      ? 'dark'
      : document.documentElement.getAttribute('data-theme') === 'dark'
        ? 'dark'
        : 'light');
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta && document.head) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  if (meta) {
    meta.content = resolved;
  }
  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = isHighContrast ? '#000000' : resolved === 'dark' ? '#14171F' : '#F2F4F7';
  }
}

export function definirTema(theme: string): void {
  const target = theme === 'dark' ? 'dark' : 'light';
  const root = document.documentElement;
  root.classList.add('ol-trocando-tema');
  root.setAttribute('data-theme', target);
  syncMetaColorScheme(root.getAttribute('data-contrast') === 'high' ? 'dark' : target);
  void root.offsetHeight;
  const liberar = () => root.classList.remove('ol-trocando-tema');
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(liberar);
  } else {
    liberar();
  }
  try {
    localStorage.setItem('olympos_theme', target);
  } catch {
    // ignore
  }

  const btn = document.getElementById('themeToggleBtn');
  if (btn && window.OlymposIcons) {
    btn.innerHTML = target === 'dark' ? window.OlymposIcons.ui('sunMode') : window.OlymposIcons.ui('moonMode');
  }

  const sel = document.getElementById('configTemaSelect') as HTMLSelectElement | null;
  if (sel) sel.value = target;
}

export function initTheme(): void {
  let saved = 'light';
  try {
    saved =
      localStorage.getItem('olympos_theme') ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch {
    saved = 'light';
  }
  definirTema(saved);
}

export function alternarTema(): void {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  definirTema(current === 'dark' ? 'light' : 'dark');
}

export function definirMenuMovel(aberto: boolean): void {
  const gaveta = document.getElementById('mobileSidebar');
  const botao = document.getElementById('mobileMenuToggleBtn');
  if (!gaveta || !botao || document.body.classList.contains('nav-drawer-open') === aberto) return;
  gaveta.inert = !aberto;
  gaveta.setAttribute('aria-hidden', String(!aberto));
  botao.setAttribute('aria-expanded', String(aberto));
  botao.setAttribute('aria-label', aberto ? 'Fechar navegação' : 'Abrir navegação');
  document.body.classList.toggle('nav-drawer-open', aberto);
  if (aberto) {
    const firstFocusable = gaveta.querySelector<HTMLElement>('.drawer-close-btn, .nav-link, button, a[href]');
    firstFocusable?.focus({ preventScroll: true });
  } else if (getComputedStyle(botao).display !== 'none') {
    botao.focus({ preventScroll: true });
  }
}

export function fecharDropdowns(): void {
  document.querySelectorAll('.nav-dropdown').forEach((dd) => {
    dd.classList.remove('open');
  });
  document.querySelectorAll('.nav-dropdown-trigger').forEach((btn) => {
    btn.setAttribute('aria-expanded', 'false');
  });
  document.querySelectorAll('.dropdown-menu.is-floating-positioned').forEach((menu) => {
    const el = menu as HTMLElement;
    el.classList.remove('is-floating-positioned', 'is-anchor-positioned');
    delete el.dataset.anchorAlign;
    el.style.left = '';
    el.style.top = '';
    el.style.position = '';
  });
  if (document.querySelector('.dropdown-menu.is-floating-positioned') || document.querySelector('.nav-dropdown')) {
    detachAllFloatingDropdowns();
  }
  closeAllSearchableSelects();
}

export function atualizarStatusConexao(isOnline: boolean): void {
  const pill = document.getElementById('apiStatusPill');
  if (pill) {
    pill.innerHTML = `<span>${isOnline ? 'Serviço disponível' : 'Sem resposta do serviço'}</span>`;
    pill.className = 'status-pill ' + (isOnline ? 'status-online' : 'status-offline');
  }
}

export function verificarStatusConexaoInicial(): void {
  if (window.OlymposApi && typeof window.OlymposApi.testarConexao === 'function') {
    window.OlymposApi.testarConexao((res: { ok?: boolean }) => {
      atualizarStatusConexao(Boolean(res && res.ok));
    });
  }
}

export function renderSkeletonTable(
  tbodyElement: HTMLElement | null,
  rows = 4,
  cols = 4,
  colWidths: string[] = ['15%', '25%', '45%', '15%']
): void {
  if (!tbodyElement) return;
  tbodyElement.replaceChildren();
  for (let r = 0; r < rows; r++) {
    const tr = document.createElement('tr');
    tr.className = 'skeleton-table-row skeleton-row';
    for (let c = 0; c < cols; c++) {
      const td = document.createElement('td');
      td.className = 'skeleton-cell';
      const w = colWidths[c % colWidths.length] || '100%';
      td.innerHTML = `<span class="skeleton-shimmer" style="max-width: ${w};"></span>`;
      tr.appendChild(td);
    }
    tbodyElement.appendChild(tr);
  }
}

export function copiarTexto(texto: string, rotulo?: string): void {
  if (!texto || !navigator.clipboard) return;
  navigator.clipboard.writeText(texto).then(() => {
    showToast((rotulo || 'Link') + ' copiado para a área de transferência!');
  });
}

export function copiarKpi(elemId: string, rotulo?: string): void {
  const el = document.getElementById(elemId);
  if (!el) return;
  const txt = (el.textContent || '').trim();
  if (txt === '--' || txt.includes('--')) {
    showToast('Aguardando carregamento da numeração oficial...', true);
    return;
  }
  copiarTexto(txt, rotulo);
}

export function renderizarItensLinksGerados(listContainer: HTMLElement | null, arquivos: Array<Record<string, any>>): void {
  if (!listContainer) return;
  listContainer.replaceChildren();

  if (!arquivos || arquivos.length === 0) {
    listContainer.innerHTML =
      '<div style="font-size:12.5px; color:var(--text-muted);">Processamento concluído. Consulte a pasta oficial para visualizar os documentos anteriores.</div>';
    return;
  }

  arquivos.forEach((arq) => {
    const row = document.createElement('div');
    row.className = 'job-link-item';

    const titulo =
      arq.titulo || (arq.portaria ? 'Portaria Nº ' + arq.portaria + '/2026' : arq.identificador || arq.nome || 'Documento Gerado');
    const subtituloPartes: string[] = [];
    if (arq.identificador && titulo !== arq.identificador) subtituloPartes.push(arq.identificador);
    if (arq.matricula) subtituloPartes.push('Mat. ' + arq.matricula);
    if (arq.detalhe) subtituloPartes.push(arq.detalhe);
    if (arq.hash) subtituloPartes.push('Hash ' + arq.hash);

    const url = arq.url || arq.urlPdf || arq.urlArquivo || '';

    row.innerHTML =
      `<div class="job-link-info"><span class="job-link-name">${escapeHtml(titulo)}</span>` +
      (subtituloPartes.length ? `<span class="job-link-meta">${escapeHtml(subtituloPartes.join(' • '))}</span>` : '') +
      '</div><div class="button-group">' +
      (url ? '<button type="button" class="btn btn-secondary btn-sm btn-copy-single">Copiar Link</button>' : '') +
      (url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Abrir Arquivo ↗</a>` : '') +
      '</div>';

    const copyBtn = row.querySelector('.btn-copy-single');
    if (copyBtn && url) {
      copyBtn.addEventListener('click', () => {
        copiarTexto(url, 'Link de ' + titulo);
      });
    }

    listContainer.appendChild(row);
  });
}

export function abrirJanelaGeminiCompanion(): void {
  const width = 520;
  const height = 780;
  const availWidth = window.screen && window.screen.availWidth ? window.screen.availWidth : window.innerWidth;
  const availHeight = window.screen && window.screen.availHeight ? window.screen.availHeight : window.innerHeight;
  const left = Math.max(0, availWidth - 540);
  const top = Math.max(20, Math.round((availHeight - height) / 2));

  const windowFeatures = [
    'width=' + width,
    'height=' + height,
    'left=' + left,
    'top=' + top,
    'resizable=yes',
    'scrollbars=yes',
    'status=no',
    'toolbar=no',
    'menubar=no',
    'location=yes',
    'noopener',
    'noreferrer'
  ].join(',');

  const geminiWin = window.open('https://gemini.google.com/', 'GeminiOlympos', windowFeatures);
  if (geminiWin && !geminiWin.closed) {
    geminiWin.focus();
  }
}

export async function resetMobileApp(): Promise<void> {
  showToast('Resetando cache e atualizando aplicação...', false);
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((r) => r.unregister()));
    }
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem('olympos_sw_purged_v260');
      localStorage.removeItem('olympos_sw_purged_v203');
      localStorage.removeItem('olympos_session_rbac');
      localStorage.removeItem('olympos_rbac_profile_cache');
    } catch {
      // ignore
    }

    showToast('Cache limpo com sucesso! Recarregando sistema...', false);
    setTimeout(() => {
      const bustUrl = window.location.origin + window.location.pathname + '?v=5.9.0&t=' + Date.now() + window.location.hash;
      window.location.replace(bustUrl);
    }, 300);
  } catch (err) {
    console.error('[PWA-Reset] Erro durante o reset:', err);
    window.location.reload();
  }
}

export const OlymposNavigationShell = {
  escapeHtml,
  showToast,
  hydrateVectorIcons,
  initTheme,
  definirTema,
  alternarTema,
  fecharDropdowns,
  atualizarStatusConexao,
  verificarStatusConexaoInicial,
  renderSkeletonTable,
  copiarTexto,
  copiarKpi,
  renderizarItensLinksGerados,
  abrirJanelaGeminiCompanion,
  resetMobileApp
};

if (typeof window !== 'undefined') {
  window.OlymposNavigationShell = OlymposNavigationShell;
}
