/**
 * Mapa Carto Interativo — Portal do Transporte (/transporte/)
 * Usa Leaflet + MapLibre GL JS + Carto (Light Positron/Voyager & Dark Matter),
 * sem handlers inline (zero onclick=), com captura de coordenadas e CRUD para Fiscais.
 */
import { OlymposCarto } from '../core/cartoConfig';
import { loadMapStack } from '../core/lazyLibs';
import {
  paradaTemCoordenadasValidas,
  type ParadaCatalogoDTO,
  type RotaCatalogoDTO,
} from '../shared/transporte/muralRotasEngine';
import { escapeHtmlPortal } from './cpfUtils';
import { getPortalIconSvg } from './portalIcons';

export interface MapaParadasPortalCallbacks {
  onSelectParada: (paradaId: string) => void;
  onMapClick: (coords: { lat: number; lng: number }) => void;
  onEditarParada: (paradaId: string) => void;
  onRemoverParada: (paradaId: string) => void;
  onCopyCoords: (coordsText: string) => void;
}

export interface AtualizarMapaParadasPortalOpts {
  paradas: readonly ParadaCatalogoDTO[];
  rotas: readonly RotaCatalogoDTO[];
  rotaSelecionadaId: string;
  paradaSelecionadaId: string;
  isFiscal: boolean;
  fitBounds?: boolean;
}

const CENTRO_CEARA_MIRIM: [number, number] = [-5.634, -35.428];

let leafletMap: any = null;
let maplibreLayer: any = null;
let cartoTileLayer: any = null;
let markersLayer: any = null;
let routePathLayer: any = null;
let tempClickMarker: any = null;
let themeObserver: MutationObserver | null = null;
let callbacksAtuais: MapaParadasPortalCallbacks | null = null;
let markerById = new Map<string, any>();
let coordsById = new Map<string, [number, number]>();
let fiscalAtivoNoMapa = false;
let modoCapturaAtivo = false;
let initPromise: Promise<{ pronto: boolean; motivo?: string }> | null = null;

function obterConfigCarto() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    isDark,
    cartoGlStyle: OlymposCarto.getStyleUrl(isDark),
    cartoRasterUrl: OlymposCarto.getRasterTileUrl(isDark),
    transformRequest: OlymposCarto.transformRequest,
    attribution:
      '&copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> • SMEB Ceará-Mirim',
  };
}

export function aplicarCamadaCartoPortal(): void {
  const L = (window as any).L;
  if (!leafletMap || !L) return;
  const cfg = obterConfigCarto();

  if (cartoTileLayer) {
    cartoTileLayer.setUrl(cfg.cartoRasterUrl);
  } else {
    cartoTileLayer = L.tileLayer(cfg.cartoRasterUrl, {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: cfg.attribution,
    }).addTo(leafletMap);
  }

  if (typeof (window as any).maplibregl !== 'undefined' && typeof L.maplibreGL === 'function') {
    try {
      if (maplibreLayer && typeof maplibreLayer.getMaplibreMap === 'function') {
        const glMap = maplibreLayer.getMaplibreMap();
        if (glMap && typeof glMap.setStyle === 'function') {
          glMap.setStyle(cfg.cartoGlStyle);
        }
      } else {
        const layer = L.maplibreGL({
          style: cfg.cartoGlStyle,
          transformRequest: cfg.transformRequest,
          attributionControl: false,
        });
        if (layer) {
          layer.on('error', () => {
            if (maplibreLayer && leafletMap && leafletMap.hasLayer(maplibreLayer)) {
              try {
                leafletMap.removeLayer(maplibreLayer);
              } catch {
                // fallback raster permanece ativo
              }
            }
          });
          maplibreLayer = layer.addTo(leafletMap);
        }
      }
    } catch {
      // Fallback Carto Raster ativo sem WebGL
    }
  }
}

function tratarCliqueNoMapa(e: any): void {
  if (!fiscalAtivoNoMapa || !e?.latlng) return;
  const lat = Number(e.latlng.lat);
  const lng = Number(e.latlng.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  const L = (window as any).L;
  if (leafletMap && L) {
    if (tempClickMarker) {
      leafletMap.removeLayer(tempClickMarker);
    }
    const clickIcon = L.divIcon({
      className: 'portal-map-click-divicon',
      html: '<span class="portal-map-click-pulse"></span>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    tempClickMarker = L.marker([lat, lng], { icon: clickIcon, zIndexOffset: 1000 }).addTo(leafletMap);
    if (!modoCapturaAtivo) {
      window.setTimeout(() => {
        if (tempClickMarker && leafletMap && !modoCapturaAtivo) {
          leafletMap.removeLayer(tempClickMarker);
          tempClickMarker = null;
        }
      }, 6000);
    }
  }

  callbacksAtuais?.onMapClick({ lat, lng });
}

export async function inicializarMapaParadasPortal(
  containerId: string,
  callbacks: MapaParadasPortalCallbacks,
): Promise<{ pronto: boolean; motivo?: string }> {
  callbacksAtuais = callbacks;
  const el = document.getElementById(containerId);
  if (!el) {
    return { pronto: false, motivo: 'Container do mapa indisponível.' };
  }

  if (leafletMap) {
    window.setTimeout(() => leafletMap?.invalidateSize?.(), 120);
    return { pronto: true };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { pronto: false, motivo: 'Sem conexão com a internet para carregar os azulejos do mapa Carto.' };
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await loadMapStack();
      const L = (window as any).L;
      const targetEl = document.getElementById(containerId);
      if (!L || !targetEl) {
        return { pronto: false, motivo: 'Biblioteca de mapas indisponível no momento.' };
      }

      leafletMap = L.map(containerId, {
        center: CENTRO_CEARA_MIRIM,
        zoom: 12,
        zoomControl: true,
        scrollWheelZoom: true,
      });

      aplicarCamadaCartoPortal();
      routePathLayer = L.layerGroup().addTo(leafletMap);
      markersLayer = L.layerGroup().addTo(leafletMap);
      leafletMap.on('click', tratarCliqueNoMapa);

      if (!themeObserver && typeof MutationObserver !== 'undefined') {
        themeObserver = new MutationObserver(() => aplicarCamadaCartoPortal());
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme'],
        });
      }

      window.setTimeout(() => leafletMap?.invalidateSize?.(), 160);
      return { pronto: true };
    } catch {
      return { pronto: false, motivo: 'Não foi possível carregar o mapa Carto agora (lista de pontos disponível ao lado).' };
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export function atualizarMarcadoresMapaParadasPortal(opts: AtualizarMapaParadasPortalOpts): void {
  fiscalAtivoNoMapa = opts.isFiscal;
  const L = (window as any).L;
  if (!leafletMap || !markersLayer || !L) return;

  markersLayer.clearLayers();
  routePathLayer?.clearLayers();
  markerById = new Map<string, any>();
  coordsById = new Map<string, [number, number]>();

  const rotasMap = new Map<string, RotaCatalogoDTO>();
  for (const r of opts.rotas) {
    rotasMap.set(r.id, r);
  }

  const geocoded = opts.paradas
    .filter(paradaTemCoordenadasValidas)
    .sort((a, b) => Number(a.ordem_rota || 0) - Number(b.ordem_rota || 0));

  const boundsCoords: Array<[number, number]> = [];
  if (opts.rotaSelecionadaId && geocoded.length >= 2 && routePathLayer) {
    const linePts = geocoded.map((p) => [Number(p.latitude), Number(p.longitude)] as [number, number]);
    L.polyline(linePts, {
      color: '#2563EB',
      weight: 3.5,
      opacity: 0.78,
      dashArray: '8 6',
    }).addTo(routePathLayer);
  }

  geocoded.forEach((p, idx) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    const active = p.id === opts.paradaSelecionadaId;
    const rota = p.rota_id ? rotasMap.get(p.rota_id) : undefined;
    const ordemLabel = Number(p.ordem_rota || idx + 1);
    const icon = L.divIcon({
      className: 'portal-map-pin-wrap',
      html: `<span class="portal-map-pin-marker${active ? ' is-active' : ''}">${ordemLabel}</span>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
    });

    const marker = L.marker([lat, lng], { icon, zIndexOffset: active ? 500 : 100 });
    const rotaUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;
    const coordsText = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    const turnosTxt = Array.isArray(p.turnos) && p.turnos.length > 0 ? p.turnos.join(', ') : '';

    const fiscalButtons = opts.isFiscal
      ? `<button type="button" class="portal-map-popup-btn is-edit" data-fiscal-editar-parada="${escapeHtmlPortal(p.id)}">${getPortalIconSvg('edit')}Editar</button>` +
        `<button type="button" class="portal-map-popup-btn is-danger" data-fiscal-remover-parada="${escapeHtmlPortal(p.id)}">${getPortalIconSvg('trash')}Remover</button>`
      : '';

    const popupHtml = `
      <div class="portal-leaflet-popup">
        <div class="portal-leaflet-popup-head">
          <span class="portal-code-pill">#${ordemLabel}</span>
          ${rota ? `<span class="portal-badge badge-info">${escapeHtmlPortal(rota.codigo)}</span>` : ''}
        </div>
        <strong class="portal-leaflet-popup-title">${escapeHtmlPortal(p.nome)}</strong>
        ${p.bairro ? `<p class="portal-leaflet-popup-meta">${getPortalIconSvg('mapPin')}<span>Bairro: ${escapeHtmlPortal(p.bairro)}</span></p>` : ''}
        ${p.referencia ? `<p class="portal-leaflet-popup-meta">${escapeHtmlPortal(p.referencia)}</p>` : ''}
        ${turnosTxt ? `<p class="portal-leaflet-popup-meta">Turnos: ${escapeHtmlPortal(turnosTxt)}</p>` : ''}
        <div class="portal-leaflet-popup-coords">${escapeHtmlPortal(coordsText)}</div>
        <div class="portal-leaflet-popup-actions">
          ${fiscalButtons}
          <a href="${rotaUrl}" target="_blank" rel="noopener noreferrer" class="portal-map-popup-btn">${getPortalIconSvg('compass')}Rota</a>
          <button type="button" class="portal-map-popup-btn" data-map-copy-coords="${escapeHtmlPortal(coordsText)}">${getPortalIconSvg('copy')}Copiar</button>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml);
    marker.on('click', () => callbacksAtuais?.onSelectParada(p.id));
    marker.on('popupopen', (evt: any) => {
      const root: HTMLElement | undefined = evt?.popup?.getElement?.();
      if (!root) return;
      root.querySelector<HTMLButtonElement>('[data-fiscal-editar-parada]')?.addEventListener('click', () => {
        callbacksAtuais?.onEditarParada(p.id);
      });
      root.querySelector<HTMLButtonElement>('[data-fiscal-remover-parada]')?.addEventListener('click', () => {
        callbacksAtuais?.onRemoverParada(p.id);
      });
      root.querySelector<HTMLButtonElement>('[data-map-copy-coords]')?.addEventListener('click', () => {
        callbacksAtuais?.onCopyCoords(coordsText);
      });
    });

    markersLayer.addLayer(marker);
    markerById.set(p.id, marker);
    coordsById.set(p.id, [lat, lng]);
    boundsCoords.push([lat, lng]);
  });

  if (opts.fitBounds && boundsCoords.length > 0) {
    if (boundsCoords.length === 1) {
      leafletMap.setView(boundsCoords[0], 15);
    } else {
      leafletMap.fitBounds(boundsCoords, { padding: [36, 36], maxZoom: 15 });
    }
  }
}

export function centralizarParadaNoMapaPortal(paradaId: string): void {
  if (!leafletMap) return;
  const coords = coordsById.get(paradaId);
  const marker = markerById.get(paradaId);
  if (coords) {
    leafletMap.flyTo(coords, 15, { duration: 0.7 });
  }
  if (marker) {
    window.setTimeout(() => marker.openPopup?.(), 260);
  }
}

export function recentralizarMapaParadasPortal(): void {
  if (!leafletMap) return;
  const pts = Array.from(coordsById.values());
  if (pts.length > 1) {
    leafletMap.fitBounds(pts, { padding: [36, 36], maxZoom: 15 });
  } else if (pts.length === 1) {
    leafletMap.flyTo(pts[0], 15, { duration: 0.7 });
  } else {
    leafletMap.flyTo(CENTRO_CEARA_MIRIM, 12, { duration: 0.7 });
  }
}

export function invalidarMapaParadasPortal(): void {
  window.setTimeout(() => leafletMap?.invalidateSize?.(), 120);
}

export function definirModoCapturaMapaPortal(ativo: boolean): void {
  modoCapturaAtivo = ativo;
  const container = leafletMap?.getContainer?.() as HTMLElement | undefined;
  if (container) {
    container.classList.toggle('is-picking-coords', ativo);
  }
}
