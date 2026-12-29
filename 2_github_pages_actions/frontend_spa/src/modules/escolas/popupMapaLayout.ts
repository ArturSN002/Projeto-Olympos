/**
 * Onda F21 (Pós-e7bcf15): Layout responsivo de popups Leaflet compartilhado
 * entre `#comunidade` e `#escolas`.
 *
 * Garantias:
 *   - Com `zoomControl` posicionado em `bottomright`, libera 100% da faixa superior
 *     para a ficha abrir com largura confortável em 320–520 px.
 *   - Mantém 100% da ficha visível dentro dos limites do mapa após abertura direta,
 *     redimensionamento (`1280 → 390 → 1920 px`) ou mudança de orientação.
 *   - Evita sobreposição de texto da ficha sob `.leaflet-control-zoom` ou atribuição.
 */

const BOUND_MAPS = new WeakSet<object>();

export function obterOpcoesPopupMapa(map: any): Record<string, any> {
  const size = map?.getSize?.();
  const width = Number(size?.x || 0);
  const height = Number(size?.y || 0);
  const L = typeof window !== 'undefined' ? window.L : undefined;

  if (width > 0 && width <= 520) {
    const maxOuter = Math.max(180, Math.floor(width - 24));
    const maxWidth = Math.max(136, Math.min(272, maxOuter - 48));
    const maxHeight = Math.max(150, Math.min(215, Math.floor((height || 340) - 118)));
    return {
      maxWidth,
      maxHeight,
      autoPan: true,
      keepInView: true,
      autoPanPaddingTopLeft: L?.point ? L.point(12, 12) : [12, 12],
      autoPanPaddingBottomRight: L?.point ? L.point(12, 96) : [12, 96],
    };
  }

  const maxHeight = Math.max(150, Math.min(220, Math.floor((height || 340) - 115)));
  return {
    maxWidth: 300,
    maxHeight,
    autoPan: true,
    keepInView: true,
    autoPanPaddingTopLeft: L?.point ? L.point(16, 14) : [16, 14],
    autoPanPaddingBottomRight: L?.point ? L.point(16, 96) : [16, 96],
  };
}

export function ajustarPopupDentroDoMapa(map: any): void {
  const popup = map?._popup;
  if (!map || !popup || (typeof popup.isOpen === 'function' && !popup.isOpen())) return;

  const container = map.getContainer?.() as HTMLElement | null;
  if (!container) return;

  const opts = obterOpcoesPopupMapa(map);
  if (popup.options) {
    popup.options.maxWidth = opts.maxWidth;
    popup.options.maxHeight = opts.maxHeight;
    popup.options.autoPanPaddingTopLeft = opts.autoPanPaddingTopLeft;
    popup.options.autoPanPaddingBottomRight = opts.autoPanPaddingBottomRight;
  }
  popup.update?.();

  let popupEl = popup.getElement?.() as HTMLElement | null;
  if (!popupEl) return;
  let cardEl = (popupEl.querySelector('.leaflet-popup-content-wrapper') || popupEl) as HTMLElement;
  let contentEl = popupEl.querySelector('.leaflet-popup-content') as HTMLElement | null;

  const mapRect = container.getBoundingClientRect();
  if (mapRect.width <= 0 || mapRect.height <= 0) return;

  const safeLeftBase = mapRect.left + 12;
  const safeRight = mapRect.right - 12;
  const maxOuter = Math.floor(safeRight - safeLeftBase);

  let cardRect = cardEl.getBoundingClientRect();
  if (cardRect.width <= 0 || cardRect.height <= 0) return;

  if (maxOuter > 0 && cardRect.width > maxOuter && popup.options) {
    const contentRect = contentEl?.getBoundingClientRect();
    const overheadW = contentRect
      ? Math.max(40, Math.ceil(cardRect.width - contentRect.width))
      : 48;
    popup.options.maxWidth = Math.max(120, Math.floor(maxOuter - overheadW - 2));
    popup.update?.();
    popupEl = popup.getElement?.() as HTMLElement | null;
    if (!popupEl) return;
    cardEl = (popupEl.querySelector('.leaflet-popup-content-wrapper') || popupEl) as HTMLElement;
    contentEl = popupEl.querySelector('.leaflet-popup-content') as HTMLElement | null;
    cardRect = cardEl.getBoundingClientRect();
  }

  const closeEl = popupEl.querySelector('.leaflet-popup-close-button') as HTMLElement | null;
  const closeRect = closeEl?.getBoundingClientRect();
  const effLeft = closeRect && closeRect.width > 0 ? Math.min(cardRect.left, closeRect.left) : cardRect.left;
  const effRight = closeRect && closeRect.width > 0 ? Math.max(cardRect.right, closeRect.right) : cardRect.right;
  const effTop = closeRect && closeRect.height > 0 ? Math.min(cardRect.top, closeRect.top) : cardRect.top;
  const effBottom = closeRect && closeRect.height > 0 ? Math.max(cardRect.bottom, closeRect.bottom) : cardRect.bottom;
  const effWidth = effRight - effLeft;
  const effHeight = effBottom - effTop;

  const zoomRect = container.querySelector('.leaflet-control-zoom')?.getBoundingClientRect();
  const attrRect = container.querySelector('.leaflet-control-attribution')?.getBoundingClientRect();

  let safeLeft = safeLeftBase;
  let safeTop = mapRect.top + 8;
  let safeBottom =
    attrRect && attrRect.height > 0 ? Math.min(mapRect.bottom - 8, attrRect.top - 6) : mapRect.bottom - 24;

  if (zoomRect && zoomRect.width > 0 && zoomRect.height > 0) {
    const zoomEmbaixo = zoomRect.top >= mapRect.top + mapRect.height / 2;
    if (zoomEmbaixo) {
      const cruzaHorizontal = effRight > zoomRect.left - 4 && effLeft < zoomRect.right + 4;
      if (cruzaHorizontal) {
        safeBottom = Math.min(safeBottom, zoomRect.top - 8);
      }
    } else {
      const cabeADireita = effWidth <= safeRight - (zoomRect.right + 8);
      const cabeAbaixo = effHeight <= safeBottom - (zoomRect.bottom + 8);
      if (cabeADireita) {
        safeLeft = Math.max(safeLeft, zoomRect.right + 8);
      } else if (cabeAbaixo) {
        safeTop = Math.max(safeTop, zoomRect.bottom + 8);
      }
    }
  }

  let dx = 0;
  let dy = 0;

  if (effLeft < safeLeft) {
    dx = effLeft - safeLeft;
  } else if (effRight > safeRight) {
    dx = effRight - safeRight;
  }

  if (effTop < safeTop) {
    dy = effTop - safeTop;
  } else if (effBottom > safeBottom) {
    dy = effBottom - safeBottom;
  }

  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
    map.panBy?.([Math.round(dx), Math.round(dy)], { animate: false });
  }
}

export function vincularResponsividadePopupMapa(map: any, containerEl: HTMLElement): void {
  if (!map || !containerEl || BOUND_MAPS.has(map)) return;
  BOUND_MAPS.add(map);

  let ultimoAcionadorPopup: HTMLElement | null = null;
  let focoEstavaNoPopup = false;

  const reajustarPopup = () => {
    map.invalidateSize?.(false);
    const popup = map._popup;
    if (popup && (typeof popup.isOpen !== 'function' || popup.isOpen())) {
      const latlng = popup.getLatLng?.();
      if (latlng && typeof map.setView === 'function' && typeof map.getZoom === 'function') {
        map.setView(latlng, map.getZoom(), { animate: false });
      }
      ajustarPopupDentroDoMapa(map);
      requestAnimationFrame(() => ajustarPopupDentroDoMapa(map));
      window.setTimeout(() => ajustarPopupDentroDoMapa(map), 120);
    }
  };

  map.on?.('popupopen', (evt: any) => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !containerEl.querySelector('.leaflet-popup')?.contains(active)) {
      ultimoAcionadorPopup = active;
    } else if (evt?.popup?._source?.getElement?.()) {
      ultimoAcionadorPopup = evt.popup._source.getElement();
    }
    focoEstavaNoPopup = false;
    const closeBtn = evt?.popup?.getElement?.()?.querySelector?.('.leaflet-popup-close-button') as HTMLElement | null;
    if (closeBtn) {
      closeBtn.setAttribute('aria-label', 'Fechar ficha da escola');
    }
    ajustarPopupDentroDoMapa(map);
    requestAnimationFrame(() => ajustarPopupDentroDoMapa(map));
    window.setTimeout(() => ajustarPopupDentroDoMapa(map), 120);
  });

  map.on?.('popupclose', () => {
    const active = document.activeElement as HTMLElement | null;
    const devolveFoco =
      focoEstavaNoPopup ||
      !active ||
      active === document.body ||
      active === document.documentElement;
    if (devolveFoco && ultimoAcionadorPopup && ultimoAcionadorPopup.isConnected) {
      try {
        ultimoAcionadorPopup.focus({ preventScroll: true });
      } catch {
        // ignore
      }
    }
    focoEstavaNoPopup = false;
  });

  document.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    if (document.querySelector('dialog[open]')) return;
    const popup = map?._popup;
    if (!popup || (typeof popup.isOpen === 'function' && !popup.isOpen())) return;
    const popupEl = popup.getElement?.() as HTMLElement | null;
    if (popupEl && popupEl.contains(document.activeElement)) {
      focoEstavaNoPopup = true;
    }
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    ev.stopPropagation();
    map.closePopup?.();
  });

  if (typeof ResizeObserver !== 'undefined') {
    let ultimoW = Math.round(containerEl.getBoundingClientRect().width);
    let ultimoH = Math.round(containerEl.getBoundingClientRect().height);
    const ro = new ResizeObserver(() => {
      const rect = containerEl.getBoundingClientRect();
      const nw = Math.round(rect.width);
      const nh = Math.round(rect.height);
      if (nw <= 0 || nh <= 0) return;
      if (nw === ultimoW && nh === ultimoH) return;
      ultimoW = nw;
      ultimoH = nh;
      reajustarPopup();
    });
    ro.observe(containerEl);
  }

  window.addEventListener('resize', reajustarPopup);
  window.addEventListener('orientationchange', reajustarPopup);
}
