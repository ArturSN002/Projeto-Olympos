/**
 * Hub Olympos — Submódulo Transporte: Mapa Georreferenciado de Paradas (Leaflet + MapLibre + Carto)
 */
import { loadMapStack } from '../../core/lazyLibs';
import { escapeHtml } from '../../core/navigationShell';
import type { TransporteParada, TransporteRota } from '../../shared/transporte/types';
import { sanitizeHref } from '../../core/safeUrl';
import type {
  AtribuicaoRoteirizacao,
  GeometriaLineString,
  ParadaPreviaRoteirizacao,
} from '../f17Contratos';

let mapInstance: any = null;
let rasterLayer: any = null;
let glLayer: any = null;
let markersGroup: any = null;
let routePreviewGroup: any = null;
let clickMarker: any = null;
let themeObserver: MutationObserver | null = null;

function getMapStyleConfig() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const carto = typeof window !== 'undefined' ? (window as any).OlymposCarto : null;
  return {
    cartoGlStyle:
      carto && typeof carto.getStyleUrl === 'function'
        ? carto.getStyleUrl(isDark)
        : isDark
          ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
          : 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    cartoRasterUrl:
      carto && typeof carto.getRasterTileUrl === 'function'
        ? carto.getRasterTileUrl(isDark)
        : isDark
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    transformRequest: carto && typeof carto.transformRequest === 'function' ? carto.transformRequest : undefined,
    attribution: '&copy; CARTO &copy; OpenStreetMap • Transporte SMEB Ceará-Mirim'
  };
}

function aplicarCamadaBase(): void {
  const L = (window as any).L;
  if (!mapInstance || !L) return;
  const cfg = getMapStyleConfig();

  if (rasterLayer) {
    rasterLayer.setUrl(cfg.cartoRasterUrl);
  } else {
    rasterLayer = L.tileLayer(cfg.cartoRasterUrl, {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: cfg.attribution
    }).addTo(mapInstance);
  }

  const maplibre = (window as any).maplibregl;
  if (maplibre && typeof L.maplibreGL === 'function') {
    try {
      if (glLayer && typeof glLayer.getMaplibreMap === 'function') {
        glLayer.getMaplibreMap()?.setStyle?.(cfg.cartoGlStyle);
      } else {
        const opts: Record<string, any> = { style: cfg.cartoGlStyle, attributionControl: false };
        if (typeof cfg.transformRequest === 'function') opts.transformRequest = cfg.transformRequest;
        const layer = L.maplibreGL(opts);
        if (layer) {
          layer.on('error', () => {
            if (glLayer && mapInstance?.hasLayer?.(glLayer)) {
              try {
                mapInstance.removeLayer(glLayer);
              } catch {
                // ignora erro ao remover camada WebGL
              }
            }
          });
          glLayer = layer.addTo(mapInstance);
        }
      }
    } catch {
      // mantém raster Carto fallback
    }
  }
}

export async function inicializarMapaParadas(
  containerId: string,
  onPickCoords: (lat: number, lng: number) => void
): Promise<boolean> {
  const el = document.getElementById(containerId);
  if (!el) return false;

  try {
    await loadMapStack();
  } catch {
    el.innerHTML =
      '<div class="transp-map-fallback">Mapa interativo indisponível offline. Você ainda pode cadastrar e editar coordenadas diretamente na tabela ao lado.</div>';
    return false;
  }

  const L = (window as any).L;
  if (!L) return false;

  if (!mapInstance) {
    mapInstance = L.map(containerId, {
      center: [-5.634, -35.428],
      zoom: 12,
      zoomControl: true
    });
    aplicarCamadaBase();
    markersGroup = L.layerGroup().addTo(mapInstance);
    routePreviewGroup = L.layerGroup().addTo(mapInstance);

    mapInstance.on('click', (evt: any) => {
      const lat = Number(evt?.latlng?.lat);
      const lng = Number(evt?.latlng?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      if (clickMarker) mapInstance.removeLayer(clickMarker);
      const icon = L.divIcon({
        className: 'transp-click-pin',
        html: '<div class="transp-pin-pulse"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7]
      });
      clickMarker = L.marker([lat, lng], { icon }).addTo(mapInstance);
      onPickCoords(lat, lng);
    });

    if (!themeObserver && typeof MutationObserver !== 'undefined') {
      themeObserver = new MutationObserver(() => aplicarCamadaBase());
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }

  setTimeout(() => mapInstance?.invalidateSize?.(), 150);
  return true;
}

export function renderizarMarcadoresParadas(paradas: TransporteParada[], rotas: TransporteRota[]): void {
  const L = (window as any).L;
  if (!mapInstance || !markersGroup || !L) return;
  markersGroup.clearLayers();

  const rotaById = new Map(rotas.map((r) => [r.id, r]));
  paradas.forEach((p) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const rota = p.rota_id ? rotaById.get(p.rota_id) : undefined;
    const icon = L.divIcon({
      className: 'transp-stop-divicon',
      html: `<span class="transp-stop-pin ${p.ativa ? 'is-active' : 'is-inactive'}">${escapeHtml(String(p.ordem_rota || '•'))}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });

    const marker = L.marker([lat, lng], { icon });
    marker.bindPopup(
      `<div style="min-width:180px;">` +
        `<strong>${escapeHtml(p.nome)}</strong>` +
        `${p.bairro ? `<div style="font-size:12px;opacity:.85;">${escapeHtml(p.bairro)}</div>` : ''}` +
        `${rota ? `<div style="font-size:12px;margin-top:4px;">Rota: <strong>${escapeHtml(rota.nome)}</strong></div>` : ''}` +
        `<div style="font-size:11px;margin-top:4px;font-family:monospace;">${lat.toFixed(6)}, ${lng.toFixed(6)}</div>` +
      `</div>`
    );
    markersGroup.addLayer(marker);
  });
}

export function centralizarMapaParada(lat: number, lng: number): void {
  if (!mapInstance || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  mapInstance.setView([lat, lng], 15);
  setTimeout(() => mapInstance?.invalidateSize?.(), 120);
}

export function invalidarMapaParadas(): void {
  setTimeout(() => mapInstance?.invalidateSize?.(), 120);
}

function atualizarAtribuicaoMapa(atribuicao?: AtribuicaoRoteirizacao | null): void {
  const host = document.getElementById('transpMapaAtribuicaoOsrm');
  if (!host) return;
  if (!atribuicao) {
    host.replaceChildren();
    host.classList.add('hidden');
    return;
  }
  const licencaHref = sanitizeHref(atribuicao.licenca, 'https://www.openstreetmap.org/copyright');
  const corrigirHref = sanitizeHref(atribuicao.corrigir_mapa, 'https://www.openstreetmap.org/fixthemap');
  host.innerHTML =
    `Roteamento: <strong>${escapeHtml(atribuicao.roteamento)}</strong> · ` +
    `${escapeHtml(atribuicao.dados)} ` +
    `(<a href="${escapeHtml(licencaHref)}" target="_blank" rel="noopener noreferrer">Licença</a> · ` +
    `<a href="${escapeHtml(corrigirHref)}" target="_blank" rel="noopener noreferrer">Corrigir mapa</a>)`;
  host.classList.remove('hidden');
}

export function limparPreviaItinerarioNoMapa(): void {
  routePreviewGroup?.clearLayers?.();
  atualizarAtribuicaoMapa(null);
}

export function renderizarPreviaItinerarioNoMapa(
  geometria: GeometriaLineString,
  paradasSugeridas: readonly ParadaPreviaRoteirizacao[],
  atribuicao?: AtribuicaoRoteirizacao | null,
): void {
  const L = (window as any).L;
  if (!mapInstance || !L) {
    atualizarAtribuicaoMapa(atribuicao);
    return;
  }
  if (!routePreviewGroup) {
    routePreviewGroup = L.layerGroup().addTo(mapInstance);
  }
  routePreviewGroup.clearLayers();

  const geoLayer = L.geoJSON(geometria as any, {
    style: {
      color: '#203887',
      weight: 4,
      opacity: 0.9,
      dashArray: '8 6',
    },
  });
  routePreviewGroup.addLayer(geoLayer);

  const ordenadas = [...paradasSugeridas].sort((a, b) => a.ordem - b.ordem);
  ordenadas.forEach((p, idx) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const isExtremo = idx === 0 || idx === ordenadas.length - 1;
    const papel = idx === 0 ? 'Início' : idx === ordenadas.length - 1 ? 'Fim' : `Parada ${p.ordem}`;
    const icon = L.divIcon({
      className: 'transp-stop-divicon',
      html: `<span class="f17-route-preview-pin${isExtremo ? ' is-end' : ''}">${escapeHtml(String(p.ordem))}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    const marker = L.marker([lat, lng], { icon, interactive: true });
    marker.bindPopup(
      `<div style="min-width:180px;">` +
        `<strong>${escapeHtml(p.ordem)}. ${escapeHtml(p.nome)}</strong>` +
        `<div style="font-size:12px;margin-top:2px;">${escapeHtml(papel)} · Via: ${escapeHtml(String(p.distancia_ate_via_metros))} m</div>` +
      `</div>`,
    );
    routePreviewGroup.addLayer(marker);
  });

  try {
    const bounds = geoLayer.getBounds?.();
    if (bounds?.isValid?.()) {
      mapInstance.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    }
  } catch {
    // mantém enquadramento atual se bounds não estiver pronto
  }

  atualizarAtribuicaoMapa(atribuicao);
  setTimeout(() => mapInstance?.invalidateSize?.(), 120);
}
