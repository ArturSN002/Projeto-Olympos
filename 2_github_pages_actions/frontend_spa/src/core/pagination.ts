/**
 * Hub Olympos — Helper Reutilizável de Paginação
 */
export interface PaginacaoResultado<T> {
  items: T[];
  paginaAtual: number;
  totalPaginas: number;
  totalItens: number;
  itensPorPagina: number;
  inicio: number;
  fim: number;
  inicioIndice: number;
}

export interface ControlesPaginacaoConfig {
  totalItens?: number;
  itensPorPagina?: number;
  paginaAtual?: number;
  rotuloItem?: string;
  rotuloVazio?: string;
  statusEl?: string | HTMLElement | null;
  statusId?: string | HTMLElement | null;
  infoEl?: string | HTMLElement | null;
  infoId?: string | HTMLElement | null;
  barEl?: string | HTMLElement | null;
  barId?: string | HTMLElement | null;
  ocultarSePaginaUnica?: boolean;
  containers?: Array<string | HTMLElement | null> | string | HTMLElement | null;
  containerIds?: Array<string | HTMLElement | null> | string | HTMLElement | null;
  container?: string | HTMLElement | null;
  containerId?: string | HTMLElement | null;
  maxBotoes?: number;
  onPageChange?: (novaPagina: number) => void;
}

function resolverElemento(ref: string | HTMLElement | null | undefined): HTMLElement | null {
  if (!ref) return null;
  if (typeof ref === 'string') {
    return typeof document !== 'undefined' ? document.getElementById(ref) : null;
  }
  return ref;
}

export function calcularJanela(paginaAtual: number, totalPaginas: number, maxBotoes?: number): { startPage: number; endPage: number } {
  const max = typeof maxBotoes === 'number' && maxBotoes > 0 ? maxBotoes : 5;
  const total = Math.max(1, parseInt(String(totalPaginas), 10) || 1);
  const atual = Math.min(Math.max(1, parseInt(String(paginaAtual), 10) || 1), total);
  let startPage = Math.max(1, atual - Math.floor(max / 2));
  const endPage = Math.min(total, startPage + max - 1);
  if (endPage - startPage < max - 1) {
    startPage = Math.max(1, endPage - max + 1);
  }
  return { startPage, endPage };
}

export function paginarLista<T>(lista: T[], paginaAtual: number, itensPorPagina?: number): PaginacaoResultado<T> {
  const arr = Array.isArray(lista) ? lista : [];
  const perPage = Math.max(1, parseInt(String(itensPorPagina ?? 20), 10) || 20);
  const totalItens = arr.length;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / perPage));
  let pag = parseInt(String(paginaAtual), 10) || 1;
  if (pag < 1) pag = 1;
  if (pag > totalPaginas) pag = totalPaginas;

  const inicioIndice = (pag - 1) * perPage;
  const items = arr.slice(inicioIndice, inicioIndice + perPage);
  const inicio = totalItens === 0 ? 0 : inicioIndice + 1;
  const fim = Math.min(pag * perPage, totalItens);

  return {
    items,
    paginaAtual: pag,
    totalPaginas,
    totalItens,
    itensPorPagina: perPage,
    inicio,
    fim,
    inicioIndice
  };
}

function gerarBotoesHtml(paginaAtual: number, totalPaginas: number, maxBotoes?: number): string {
  const iconLeft = (typeof window !== 'undefined' && window.OlymposIcons && typeof window.OlymposIcons.ui === 'function')
    ? window.OlymposIcons.ui('arrowLeft')
    : '&laquo;';
  const iconRight = (typeof window !== 'undefined' && window.OlymposIcons && typeof window.OlymposIcons.ui === 'function')
    ? window.OlymposIcons.ui('arrowRight')
    : '&raquo;';

  const janela = calcularJanela(paginaAtual, totalPaginas, maxBotoes);
  const isFirst = paginaAtual <= 1;
  const isLast = paginaAtual >= totalPaginas;

  const parts: string[] = [];
  parts.push(
    `<button type="button" class="btn-mini${isFirst ? ' disabled' : ''}"${
      isFirst ? ' disabled="disabled" aria-disabled="true"' : ''
    } data-ir-pag="ant" title="Página Anterior">${iconLeft} Ant</button>`
  );

  for (let p = janela.startPage; p <= janela.endPage; p++) {
    parts.push(
      `<button type="button" class="btn-mini${p === paginaAtual ? ' active' : ''}"${
        p === paginaAtual ? ' aria-current="page"' : ''
      } data-ir-pag="${p}">${p}</button>`
    );
  }

  parts.push(
    `<button type="button" class="btn-mini${isLast ? ' disabled' : ''}"${
      isLast ? ' disabled="disabled" aria-disabled="true"' : ''
    } data-ir-pag="prox" title="Próxima Página">Próx ${iconRight}</button>`
  );

  return parts.join('');
}

export function renderizarControles(config?: ControlesPaginacaoConfig) {
  const cfg = config || {};
  const totalItens = Math.max(0, parseInt(String(cfg.totalItens ?? 0), 10) || 0);
  const itensPorPagina = Math.max(1, parseInt(String(cfg.itensPorPagina ?? 20), 10) || 20);
  const totalPaginas = Math.max(1, Math.ceil(totalItens / itensPorPagina));
  const paginaAtual = Math.min(Math.max(1, parseInt(String(cfg.paginaAtual ?? 1), 10) || 1), totalPaginas);
  const inicio = totalItens === 0 ? 0 : (paginaAtual - 1) * itensPorPagina + 1;
  const fim = Math.min(paginaAtual * itensPorPagina, totalItens);
  const rotuloItem = cfg.rotuloItem || 'registros';
  const rotuloVazio = cfg.rotuloVazio || 'Nenhum registro localizado';

  const statusEl = resolverElemento(cfg.statusEl || cfg.statusId);
  if (statusEl) {
    statusEl.textContent = totalItens === 0
      ? rotuloVazio
      : `Exibindo ${inicio}–${fim} de ${totalItens} ${rotuloItem}`;
  }

  const infoEl = resolverElemento(cfg.infoEl || cfg.infoId);
  if (infoEl) {
    infoEl.textContent = `Página ${paginaAtual} de ${totalPaginas} (${totalItens} resultados)`;
  }

  const barEl = resolverElemento(cfg.barEl || cfg.barId);
  const esconderBarra = totalItens === 0 || (Boolean(cfg.ocultarSePaginaUnica) && totalPaginas <= 1);
  if (barEl && barEl.classList) {
    barEl.classList.toggle('hidden', esconderBarra);
  }

  const sourceContainers = cfg.containers || cfg.containerIds;
  const rawContainers = Array.isArray(sourceContainers)
    ? sourceContainers
    : sourceContainers
      ? [sourceContainers]
      : cfg.container
        ? [cfg.container]
        : cfg.containerId
          ? [cfg.containerId]
          : [];

  const botoesHtml = esconderBarra ? '' : gerarBotoesHtml(paginaAtual, totalPaginas, cfg.maxBotoes || 5);

  rawContainers.forEach((ref) => {
    const container = resolverElemento(ref);
    if (!container) return;
    container.innerHTML = botoesHtml;
    if (!botoesHtml) return;

    container.querySelectorAll('button[data-ir-pag]').forEach((btn) => {
      btn.addEventListener('click', function (this: HTMLButtonElement) {
        const target = this.getAttribute('data-ir-pag');
        let nextPage = paginaAtual;
        if (target === 'ant') {
          if (paginaAtual > 1) nextPage = paginaAtual - 1;
        } else if (target === 'prox') {
          if (paginaAtual < totalPaginas) nextPage = paginaAtual + 1;
        } else if (target) {
          const parsed = parseInt(target, 10);
          if (!isNaN(parsed)) nextPage = parsed;
        }

        if (nextPage !== paginaAtual && typeof cfg.onPageChange === 'function') {
          cfg.onPageChange(nextPage);
        }
      });
    });
  });

  return {
    paginaAtual,
    totalPaginas,
    totalItens,
    inicio,
    fim
  };
}

export const OlymposPagination = {
  calcularJanela,
  paginarLista,
  renderizarControles
};

if (typeof window !== 'undefined') {
  window.OlymposPagination = OlymposPagination;
}

export default OlymposPagination;
