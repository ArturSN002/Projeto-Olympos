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
    const maxWidth = Math.max(200, Math.min(272, Math.floor(width - 52)));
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

  const popupEl = popup.getElement?.() as HTMLElement | null;
  if (!popupEl) return;
  const cardEl = (popupEl.querySelector('.leaflet-popup-content-wrapper') || popupEl) as HTMLElement;

  const mapRect = container.getBoundingClientRect();
  const popupRect = cardEl.getBoundingClientRect();
  if (mapRect.width <= 0 || mapRect.height <= 0 || popupRect.width <= 0 || popupRect.height <= 0) return;

  const zoomRect = container.querySelector('.leaflet-control-zoom')?.getBoundingClientRect();
  const attrRect = container.querySelector('.leaflet-control-attribution')?.getBoundingClientRect();

  let safeLeft = mapRect.left + 8;
  const safeRight = mapRect.right - 8;
  let safeTop = mapRect.top + 8;
  let safeBottom =
    attrRect && attrRect.height > 0 ? Math.min(mapRect.bottom - 8, attrRect.top - 6) : mapRect.bottom - 24;

  if (zoomRect && zoomRect.width > 0 && zoomRect.height > 0) {
    const zoomEmbaixo = zoomRect.top >= mapRect.top + mapRect.height / 2;
    if (zoomEmbaixo) {
      const cruzaHorizontal = popupRect.right > zoomRect.left - 4 && popupRect.left < zoomRect.right + 4;
      if (cruzaHorizontal) {
        safeBottom = Math.min(safeBottom, zoomRect.top - 8);
      }
    } else {
      const cabeADireita = popupRect.width <= safeRight - (zoomRect.right + 8);
      const cabeAbaixo = popupRect.height <= safeBottom - (zoomRect.bottom + 8);
      if (cabeADireita) {
        safeLeft = Math.max(safeLeft, zoomRect.right + 8);
      } else if (cabeAbaixo) {
        safeTop = Math.max(safeTop, zoomRect.bottom + 8);
      }
    }
  }

  let dx = 0;
  let dy = 0;

  if (popupRect.left < safeLeft) {
    dx = popupRect.left - safeLeft;
  } else if (popupRect.right > safeRight) {
    dx = popupRect.right - safeRight;
  }

  if (popupRect.top < safeTop) {
    dy = popupRect.top - safeTop;
  } else if (popupRect.bottom > safeBottom) {
    dy = popupRect.bottom - safeBottom;
  }

  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
    map.panBy?.([Math.round(dx), Math.round(dy)], { animate: false });
  }
}

export function vincularResponsividadePopupMapa(map: any, containerEl: HTMLElement): void {
  if (!map || !containerEl || BOUND_MAPS.has(map)) return;
  BOUND_MAPS.add(map);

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

  map.on?.('popupopen', () => {
    ajustarPopupDentroDoMapa(map);
    requestAnimationFrame(() => ajustarPopupDentroDoMapa(map));
    window.setTimeout(() => ajustarPopupDentroDoMapa(map), 120);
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
