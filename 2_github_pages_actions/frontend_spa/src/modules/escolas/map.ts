/**
 * Hub Olympos V5.9 — Submódulo Escolas: Mapa Leaflet + MapLibre GL JS + Popups
 */
import {
  escapeHtml,
  escolasState,
  isModoInternoEscolas,
  normalizarCategoriaInstitucional,
  normalizarSegmentosDeCategoria,
  obterEscolasFiltradas,
  obterIconeEscola,
  podeEditar
} from './list';
import {
  formatarPoloProvisorioVitrine,
  montarHrefEmail,
  montarHrefTelefone
} from '../f20Contratos';
import { obterOpcoesPopupMapa, vincularResponsividadePopupMapa } from './popupMapaLayout';

export type ProvedorCamadaBiMapa = (escola: Record<string, any>) => {
  iconHtml?: string;
  popupExtraHtml?: string;
  ocultarMarcador?: boolean;
} | null;

let leafletMap: any = null;
let maplibreLayer: any = null;
let cartoTileLayer: any = null;
let themeObserverMapa: MutationObserver | null = null;
let markersLayer: any = null;
let tempClickMarker: any = null;
let markerMap: Record<string, any> = {};
let provedorCamadaBi: ProvedorCamadaBiMapa | null = null;

export function registrarProvedorCamadaBiMapa(fn: ProvedorCamadaBiMapa | null): void {
  provedorCamadaBi = fn;
}

function obterConfigEstiloMapa() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const carto = typeof window !== 'undefined' && window.OlymposCarto ? window.OlymposCarto : null;
  return {
    isDark,
    openFreeMapStyle: isDark ? 'https://tiles.openfreemap.org/styles/dark' : 'https://tiles.openfreemap.org/styles/liberty',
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
    attribution:
      '&copy; <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> • SMEB Ceará-Mirim'
  };
}

export function aplicarCamadaBaseMapa(): void {
  if (!leafletMap || typeof window.L === 'undefined') return;
  const cfg = obterConfigEstiloMapa();

  if (cartoTileLayer) {
    cartoTileLayer.setUrl(cfg.cartoRasterUrl);
  } else {
    cartoTileLayer = window.L.tileLayer(cfg.cartoRasterUrl, {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: cfg.attribution
    });
    cartoTileLayer.on('tileerror', () => {
      document.getElementById('escolasMapaAvisoCamada')?.classList.remove('hidden');
    });
    cartoTileLayer.on('tileload', () => {
      document.getElementById('escolasMapaAvisoCamada')?.classList.add('hidden');
    });
    cartoTileLayer.addTo(leafletMap);
  }

  if (typeof window.maplibregl !== 'undefined' && typeof window.L.maplibreGL === 'function') {
    try {
      if (maplibreLayer && typeof maplibreLayer.getMaplibreMap === 'function') {
        const glMap = maplibreLayer.getMaplibreMap();
        if (glMap && typeof glMap.setStyle === 'function') glMap.setStyle(cfg.cartoGlStyle);
      } else {
        const glOpts: Record<string, any> = { style: cfg.cartoGlStyle, attributionControl: false };
        if (typeof cfg.transformRequest === 'function') glOpts.transformRequest = cfg.transformRequest;
        const layer = window.L.maplibreGL(glOpts);
        if (layer) {
          layer.on('error', (err: unknown) => {
            console.warn('[EscolasView] MapLibre GL error, fallback raster mantido:', err);
            if (maplibreLayer && leafletMap && leafletMap.hasLayer(maplibreLayer)) {
              try {
                leafletMap.removeLayer(maplibreLayer);
              } catch {
                // ignora falha ao remover camada
              }
            }
          });
          maplibreLayer = layer.addTo(leafletMap);
        }
      }
    } catch (eGl) {
      console.warn('[EscolasView] Fallback Carto Raster ativo (WebGL indisponível):', eGl);
    }
  }
}

export function inicializarMapa(onMapClickValidar: () => void): void {
  const mapEl = document.getElementById('mapaEscolasCearaMirim') || document.getElementById('mapaEscolas');
  if (!mapEl || typeof window.L === 'undefined') return;

  if (!leafletMap) {
    leafletMap = window.L.map(mapEl.id, {
      center: [-5.634, -35.428],
      zoom: 11,
      zoomControl: false,
      scrollWheelZoom: true
    });
    if (typeof window.L.control?.zoom === 'function') {
      window.L.control.zoom({ position: 'bottomright' }).addTo(leafletMap);
    }

    aplicarCamadaBaseMapa();
    markersLayer = window.L.layerGroup().addTo(leafletMap);
    vincularResponsividadePopupMapa(leafletMap, mapEl);
    leafletMap.on('zoomend', renderizarMarcadores);
    leafletMap.on('click', (e: any) => tratarCliqueMapa(e, onMapClickValidar));

    if (!themeObserverMapa && typeof MutationObserver !== 'undefined') {
      themeObserverMapa = new MutationObserver(() => aplicarCamadaBaseMapa());
      themeObserverMapa.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }

  setTimeout(() => leafletMap?.invalidateSize?.(), 150);
  renderizarMarcadores();
}

export function tratarCliqueMapa(e: any, onMapClickValidar: () => void): void {
  if (!podeEditar()) return;
  const lat = Number(e.latlng.lat);
  const lng = Number(e.latlng.lng);

  const liveDisplay = document.getElementById('escolasCoordLiveDisplay');
  if (liveDisplay) liveDisplay.textContent = `Lat: ${lat.toFixed(6)} | Lng: ${lng.toFixed(6)}`;

  const modal = document.getElementById('modalCadastroEscola') || document.getElementById('modalEscola');
  const isModalAberto = Boolean(modal && !modal.classList.contains('hidden') && modal.style.display !== 'none');

  if (isModalAberto) {
    const inLat = document.getElementById('escolaLatitude') as HTMLInputElement | null;
    const inLng = document.getElementById('escolaLongitude') as HTMLInputElement | null;
    if (inLat && inLng) {
      inLat.value = lat.toFixed(6);
      inLng.value = lng.toFixed(6);
      onMapClickValidar();
    }
    window.OlymposApp?.showToast?.('Coordenadas capturadas do clique no mapa!');
  }

  if (leafletMap) {
    if (tempClickMarker) leafletMap.removeLayer(tempClickMarker);
    const clickIcon = window.L.divIcon({
      className: 'escola-click-divicon',
      html: '<div style="width: 14px; height: 14px; border-radius: 50%; background: #EF4444; border: 2px solid #FFFFFF; box-shadow: 0 0 0 4px rgba(239,68,68,0.35); animation: pulse 1.5s infinite;"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
    tempClickMarker = window.L.marker([lat, lng], { icon: clickIcon, zIndexOffset: 1000 }).addTo(leafletMap);

    if (!isModalAberto) {
      setTimeout(() => {
        if (tempClickMarker && leafletMap) {
          leafletMap.removeLayer(tempClickMarker);
          tempClickMarker = null;
        }
      }, 4000);
    }
  }
}

function sincronizarEstadoVisualMarcadoresEscolas(escolaId: string | null): void {
  if (!markersLayer || typeof markersLayer.eachLayer !== 'function') return;
  markersLayer.eachLayer((layer: any) => {
    const outer = layer?.getElement?.() as HTMLElement | null;
    if (!outer) return;
    const hit = outer.querySelector('.ol-school-pin-hit') as HTMLElement | null;
    if (hit) {
      const ativo = Boolean(escolaId && hit.getAttribute('data-escola-id') === escolaId);
      hit.classList.toggle('is-selected', ativo);
      hit.setAttribute('data-pin-pressed', ativo ? 'true' : 'false');
      outer.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    }
    const cluster = outer.querySelector('.escolas-agrupadas') as HTMLElement | null;
    if (cluster) {
      const clusterIds = String(cluster.getAttribute('data-cluster-ids') || '').split(',');
      cluster.classList.toggle('is-selected', Boolean(escolaId && clusterIds.includes(escolaId)));
    }
  });
}

function sincronizarSelecaoTabelaEscolas(escolaId: string | null, rolar = false): void {
  const tbody = document.getElementById('tabelaEscolasBody');
  if (!tbody) return;
  tbody.querySelectorAll<HTMLTableRowElement>('tr[data-escola-id]').forEach((tr) => {
    const ativo = Boolean(escolaId && tr.getAttribute('data-escola-id') === escolaId);
    tr.classList.toggle('is-selected', ativo);
    if (ativo) {
      tr.setAttribute('aria-current', 'true');
      if (rolar) tr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      tr.removeAttribute('aria-current');
    }
  });
}

export function renderizarMarcadores(): void {
  if (!leafletMap || !markersLayer) return;
  markersLayer.clearLayers();
  markerMap = {};

  const grupos = new Map<string, { marker: any; fichas: string[]; ids: string[]; escolasGrupo: any[] }>();
  const escolas = obterEscolasFiltradas();
  const canEdit = podeEditar();

  escolas.forEach((escola) => {
    if (escola.lat === null || escola.lat === undefined || escola.lng === null || escola.lng === undefined) return;
    const lat = Number(escola.lat);
    const lng = Number(escola.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const rede = String(escola.rede || 'Municipal');
    const catInst = normalizarCategoriaInstitucional(escola.categoria, escola.nome);
    const biDecoracao = provedorCamadaBi ? provedorCamadaBi(escola as unknown as Record<string, any>) : null;
    if (biDecoracao?.ocultarMarcador) return;
    const isSelected = Boolean(escolasState.selectedEscolaId && String(escola.id) === escolasState.selectedEscolaId);
    const markerHtml = biDecoracao?.iconHtml || obterIconeEscola(escola, 36, isSelected);

    const divIcon = window.L.divIcon({
      className: 'cadmo-leaflet-divicon escola-leaflet-divicon',
      html: markerHtml,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
      popupAnchor: [0, -22]
    });

    const marker = window.L.marker([lat, lng], { icon: divIcon, keyboard: true, title: String(escola.nome || '') });
    const rotaUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;
    const segmentos =
      Array.isArray(escola.segmentos) && escola.segmentos.length > 0
        ? escola.segmentos.map(String)
        : normalizarSegmentosDeCategoria(catInst, escola.nome);
    const segmentosHtml = segmentos.map((seg) => `<span class="pill-segmento-mini">${escapeHtml(seg)}</span>`).join(' ');
    const redeClass = `pill-rede-${rede.toLowerCase()}`;

    const icPin = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('mapPin') : '';
    const icUser = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('user') : '';
    const icEdit = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('edit') : '';
    const icTrash = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('trash') : '';
    const icCompass = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('compass') : '';
    const icCopy = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('copyClip') : '';

    const editActionsHtml = canEdit
      ? `<button type="button" class="btn-map-action" onclick="window.OlymposViews.escolas.abrirModalEdicao('${escapeHtml(escola.id)}')">${icEdit} Editar</button>` +
        `<button type="button" class="btn-map-action" onclick="window.OlymposViews.escolas.excluirEscola('${escapeHtml(escola.id)}')">${icTrash} Excluir</button>`
      : '';

    const modoInterno = isModoInternoEscolas();
    const catExibicao = !modoInterno && !String(escola.categoria || '').trim() ? 'Categoria não informada' : catInst;
    const diretorNome = String(escola.diretor || '').trim() || 'Não informado';
    const telPublico = !modoInterno ? String(escola.telefoneInstitucionalPublico || '').trim() : '';
    const emailPublico = !modoInterno ? String(escola.emailInstitucionalPublico || '').trim() : '';
    const hrefTel = telPublico ? montarHrefTelefone(telPublico) : null;
    const hrefEmail = emailPublico ? montarHrefEmail(emailPublico) : null;
    const poloTxt = !modoInterno && escola.poloTerritorial ? formatarPoloProvisorioVitrine(String(escola.poloTerritorial)) : '';
    const horarioTxt = !modoInterno ? String(escola.horarioAtendimentoSecretaria || '').trim() : '';

    const fichaBtnHtml = modoInterno
      ? `<button type="button" class="btn-map-action" onclick="window.OlymposViews.escolas.abrirFicha360('${escapeHtml(escola.id)}')">Ficha 360</button>`
      : `<button type="button" class="btn-map-action" onclick="window.OlymposViews.escolas.abrirFichaPublica('${escapeHtml(escola.inep || '')}')">Ficha pública</button>`;

    const popupContatoHtml = modoInterno
      ? `<div class="escola-popup-detail escola-popup-diretor">${icUser} <strong>Gestor(a) / Diretor(a):</strong> ${escapeHtml(diretorNome)}</div>` +
        (escola.telefone ? `<div class="escola-popup-detail">Tel: ${escapeHtml(escola.telefone)}</div>` : '')
      : (poloTxt ? `<div class="escola-popup-detail"><strong>Polo:</strong> ${escapeHtml(poloTxt)}</div>` : '') +
        (horarioTxt ? `<div class="escola-popup-detail"><strong>Secretaria:</strong> ${escapeHtml(horarioTxt)}</div>` : '') +
        (hrefTel ? `<div class="escola-popup-detail"><a href="${escapeHtml(hrefTel)}" class="f20-contact-link">Ligar: ${escapeHtml(telPublico)}</a></div>` : '') +
        (hrefEmail ? `<div class="escola-popup-detail"><a href="${escapeHtml(hrefEmail)}" class="f20-contact-link">E-mail: ${escapeHtml(emailPublico)}</a></div>` : '');

    const popupHeaderHtml = modoInterno
      ? `<div class="escola-popup-header"><span class="pill-badge pill-rede ${redeClass}">${escapeHtml(rede)}</span><span class="escola-popup-meta-tag">${escapeHtml(catInst)} • ${escapeHtml(escola.zona || 'Urbana')}</span></div>`
      : `<div class="escola-popup-header"><span class="escola-popup-meta-tag">${escapeHtml(catExibicao)} • ${escapeHtml(escola.zona || 'Urbana')}</span></div>`;

    const popupHtml =
      '<div class="cadmo-map-popup escola-map-popup">' +
        popupHeaderHtml +
        `<strong class="escola-popup-title">${escapeHtml(escola.nome)}</strong>` +
        `<div class="escola-popup-segmentos">${segmentosHtml}</div>` +
        popupContatoHtml +
        (escola.bairroDistrito ? `<div class="escola-popup-detail">${icPin} <strong>Bairro/Distrito:</strong> ${escapeHtml(escola.bairroDistrito)}</div>` : '') +
        (escola.endereco ? `<div class="escola-popup-address">${escapeHtml(escola.endereco)}</div>` : '') +
        (escola.inep ? `<div class="escola-popup-detail">INEP: <code>${escapeHtml(escola.inep)}</code></div>` : '') +
        `<div class="escola-popup-coords">${lat.toFixed(6)}, ${lng.toFixed(6)}</div>` +
        (modoInterno && biDecoracao?.popupExtraHtml ? biDecoracao.popupExtraHtml : '') +
        `<div class="escola-popup-actions">${fichaBtnHtml}${editActionsHtml}<a href="${rotaUrl}" target="_blank" rel="noopener" class="btn-map-action">${icCompass} Rota</a><button type="button" class="btn-map-action" onclick="window.OlymposViews.escolas.copiarCoordenadas(${lat}, ${lng})">${icCopy} Copiar</button></div>` +
      '</div>';

    const pixel = leafletMap.project([lat, lng], leafletMap.getZoom());
    const chave = Math.round(pixel.x / 46) + ':' + Math.round(pixel.y / 46);
    const grupo = grupos.get(chave) || { marker, fichas: [], ids: [], escolasGrupo: [] };
    grupo.fichas.push(popupHtml);
    if (escola.id) grupo.ids.push(String(escola.id));
    grupo.escolasGrupo.push(escola);
    grupos.set(chave, grupo);
    if (escola.id) markerMap[String(escola.id)] = grupo.marker;
  });
  grupos.forEach(({ marker, fichas, ids, escolasGrupo }) => {
    if (fichas.length > 1) {
      const temSelecionada = Boolean(escolasState.selectedEscolaId && ids.includes(escolasState.selectedEscolaId));
      const clusterLabel = `Agrupamento com ${fichas.length} unidades escolares`;
      marker.setIcon(
        window.L.divIcon({
          className: 'cadmo-leaflet-divicon escola-leaflet-divicon',
          html: `<div class="escolas-agrupadas${temSelecionada ? ' is-selected' : ''}" data-pin-label="${escapeHtml(clusterLabel)}" data-cluster-ids="${escapeHtml(ids.join(','))}">${fichas.length}</div>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        })
      );
      marker.on('add', () => {
        const outer = marker.getElement?.() as HTMLElement | null;
        outer?.setAttribute('aria-label', clusterLabel);
        if (outer && !outer.dataset.keyBound) {
          outer.dataset.keyBound = '1';
          outer.addEventListener('keydown', (ev: KeyboardEvent) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              marker.openPopup?.();
            }
          });
        }
      });
    } else if (escolasGrupo[0]?.id) {
      const eid = String(escolasGrupo[0].id);
      marker.on('click', () => {
        escolasState.selectedEscolaId = eid;
        sincronizarSelecaoTabelaEscolas(eid, true);
        sincronizarEstadoVisualMarcadoresEscolas(eid);
        marker.openPopup?.();
      });
      marker.on('add', () => {
        const outer = marker.getElement?.() as HTMLElement | null;
        const hit = outer?.querySelector?.('.ol-school-pin-hit') as HTMLElement | null;
        const lbl = hit?.getAttribute('data-pin-label');
        if (outer && lbl) {
          outer.setAttribute('aria-label', lbl);
          outer.setAttribute('aria-pressed', hit?.getAttribute('data-pin-pressed') || 'false');
        }
        if (outer && !outer.dataset.keyBound) {
          outer.dataset.keyBound = '1';
          outer.addEventListener('keydown', (ev: KeyboardEvent) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              escolasState.selectedEscolaId = eid;
              sincronizarSelecaoTabelaEscolas(eid, true);
              sincronizarEstadoVisualMarcadoresEscolas(eid);
              marker.openPopup?.();
            }
          });
        }
      });
    }
    marker.bindPopup(fichas.join('<hr>'), obterOpcoesPopupMapa(leafletMap));
    markersLayer.addLayer(marker);
  });
}

export function centralizarEscola(lat: unknown, lng: unknown, id?: string): void {
  if (!leafletMap) return;
  const nLat = lat === null || lat === undefined ? NaN : Number(lat);
  const nLng = lng === null || lng === undefined ? NaN : Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) {
    window.OlymposApp?.showToast?.('Esta unidade não possui coordenadas cadastradas.', true);
    return;
  }

  if (id) {
    escolasState.selectedEscolaId = String(id);
    sincronizarSelecaoTabelaEscolas(String(id), false);
    sincronizarEstadoVisualMarcadoresEscolas(String(id));
  }
  leafletMap.setView([nLat, nLng], Math.max(16, leafletMap.getZoom()), { animate: false });
  if (id && markerMap[id]) markerMap[id].openPopup();

  const outer = document.querySelector('.escola-map-outer') || document.getElementById('mapaEscolasCearaMirim');
  outer?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

export function recentralizarMapa(): void {
  leafletMap?.flyTo?.([-5.634, -35.428], 11, { duration: 1.0 });
}

export function copiarCoordenadas(lat: number, lng: number): void {
  const texto = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(() => {
      window.OlymposApp?.showToast?.(`Coordenadas copiadas: ${texto}`);
    });
  } else if (window.OlymposDialog?.notificarAviso) {
    void window.OlymposDialog.notificarAviso('Coordenadas da Unidade', `Copie as coordenadas:\n${texto}`);
  }
}

export function invalidarTamanhoMapa(): void {
  leafletMap?.invalidateSize?.();
}

export function mapaPronto(): boolean {
  return Boolean(leafletMap && markersLayer);
}
