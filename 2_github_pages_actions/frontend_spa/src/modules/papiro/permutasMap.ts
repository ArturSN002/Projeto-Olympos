/**
 * Hub Olympos — Módulo Papiro de Cadmo: Mapa Georreferenciado, Secretarias Parceiras e Rotas
 */
import { extrairMunicipioOrigem, normalizarBusca } from './cruzador';

export interface PontoGeorreferenciado {
  id: string;
  nome: string;
  nomeSimples?: string;
  municipio: string;
  regiao?: string;
  tipo: string;
  rede?: string;
  categoria?: string;
  zona?: string;
  segmentos?: string[];
  coords: [number, number];
  cor: string;
  icone: string;
  endereco?: string;
  contato?: string;
  inep?: string;
  isEscolaDinamica?: boolean;
  escolaOriginal?: unknown;
}

export const PONTOS_GEORREFERENCIADOS: PontoGeorreferenciado[] = [
  { id: 'sme_ceara_mirim', nome: 'SMEB Sede (Ceará-Mirim)', municipio: 'Ceará-Mirim', regiao: 'Grande Natal', tipo: 'Sede Administrativa SMEB', coords: [-5.6344, -35.4245], cor: '#D4AF37', icone: 'star', endereco: 'Rua General João Varela, 120, Centro', contato: '(84) 3274-5900' },
  { id: 'sme_natal', nome: 'SME Natal (Polo Natal)', municipio: 'Natal', regiao: 'Grande Natal / Metrópole', tipo: 'Secretaria Municipal Parceira', coords: [-5.7890, -35.2020], cor: '#10B981', icone: 'olymposLogo', endereco: 'Rua Fabrício Pedroza, 915, Petrópolis', contato: '(84) 3232-4700' },
  { id: 'sme_extremoz', nome: 'SME Extremoz (Polo Extremoz)', municipio: 'Extremoz', regiao: 'Grande Natal', tipo: 'Secretaria Municipal Parceira', coords: [-5.7067, -35.3069], cor: '#8B5CF6', icone: 'olymposLogo', endereco: 'Rua Capitão José da Penha, s/n, Centro', contato: '(84) 3279-4910' },
  { id: 'sme_sga', nome: 'SME São Gonçalo do Amarante (Polo SGA)', municipio: 'São Gonçalo do Amarante', regiao: 'Grande Natal', tipo: 'Secretaria Municipal Parceira', coords: [-5.7928, -35.3300], cor: '#F59E0B', icone: 'olymposLogo', endereco: 'Rua Coronel Estevam, s/n, Centro', contato: '(84) 3278-4850' },
  { id: 'sme_macaiba', nome: 'SME Macaíba (Polo Macaíba)', municipio: 'Macaíba', regiao: 'Grande Natal', tipo: 'Secretaria Municipal Parceira', coords: [-5.8569, -35.3531], cor: '#EC4899', icone: 'olymposLogo', endereco: 'Rua Doutor Pedro Velho, s/n, Centro', contato: '(84) 3271-6510' },
  { id: 'sme_parnamirim', nome: 'SEMEC Parnamirim (Polo Parnamirim)', municipio: 'Parnamirim', regiao: 'Grande Natal', tipo: 'Secretaria Municipal Parceira', coords: [-5.9156, -35.2628], cor: '#06B6D4', icone: 'olymposLogo', endereco: 'Rua Tenente Medeiros, 105, Cohabinal', contato: '(84) 3645-1234' },
  { id: 'sme_nisia_floresta', nome: 'SME Nísia Floresta', municipio: 'Nísia Floresta', regiao: 'Litoral Sul / Agreste', tipo: 'Secretaria Municipal Parceira', coords: [-6.0169, -35.2089], cor: '#14B8A6', icone: 'olymposLogo', endereco: 'Rua Cônego Calazans, Centro', contato: '(84) 3277-2200' },
  { id: 'sme_monte_alegre', nome: 'SME Monte Alegre', municipio: 'Monte Alegre', regiao: 'Agreste Potiguar', tipo: 'Secretaria Municipal Parceira', coords: [-6.0644, -35.3325], cor: '#6366F1', icone: 'olymposLogo', endereco: 'Rua Pedro Alves, Centro', contato: '(84) 3276-2215' },
  { id: 'sme_ielmo_marinho', nome: 'SME Ielmo Marinho', municipio: 'Ielmo Marinho', regiao: 'Região Potengi', tipo: 'Secretaria Municipal Parceira', coords: [-5.8211, -35.5314], cor: '#A855F7', icone: 'olymposLogo', endereco: 'Rua Manoel Camilo, Centro', contato: '(84) 3269-0120' },
  { id: 'sme_spp', nome: 'SME São Paulo do Potengi', municipio: 'São Paulo do Potengi', regiao: 'Região Potengi', tipo: 'Secretaria Municipal Parceira', coords: [-5.8947, -35.7628], cor: '#E11D48', icone: 'olymposLogo', endereco: 'Rua Bento Urbano, Centro', contato: '(84) 3251-2250' },
  { id: 'sme_joao_camara', nome: 'SME João Câmara', municipio: 'João Câmara', regiao: 'Região Mato Grande', tipo: 'Secretaria Municipal Parceira', coords: [-5.5375, -35.8197], cor: '#D97706', icone: 'olymposLogo', endereco: 'Rua Vereador José Severiano, Centro', contato: '(84) 3262-2510' },
  { id: 'sme_poco_branco', nome: 'SME Poço Branco', municipio: 'Poço Branco', regiao: 'Região Mato Grande', tipo: 'Secretaria Municipal Parceira', coords: [-5.6239, -35.6606], cor: '#0284C7', icone: 'olymposLogo', endereco: 'Rua Francisco de Assis, Centro', contato: '(84) 3264-0130' },
  { id: 'sme_taipu', nome: 'SME Taipú', municipio: 'Taipú', regiao: 'Região Mato Grande', tipo: 'Secretaria Municipal Parceira', coords: [-5.6217, -35.5358], cor: '#0D9488', icone: 'olymposLogo', endereco: 'Praça 10 de Março, Centro', contato: '(84) 3265-0105' },
  { id: 'sme_touros', nome: 'SME Touros', municipio: 'Touros', regiao: 'Litoral Norte', tipo: 'Secretaria Municipal Parceira', coords: [-5.1989, -35.4608], cor: '#2563EB', icone: 'olymposLogo', endereco: 'Av. 27 de Março, Centro', contato: '(84) 3263-2210' },
  { id: 'sme_rio_do_fogo', nome: 'SME Rio do Fogo', municipio: 'Rio do Fogo', regiao: 'Litoral Norte', tipo: 'Secretaria Municipal Parceira', coords: [-5.2750, -35.3814], cor: '#059669', icone: 'olymposLogo', endereco: 'Rua José Severiano, Centro', contato: '(84) 3694-0112' },
  { id: 'seec_rn', nome: 'SEEC / Governo do Estado do RN', municipio: 'Governo do Estado do RN (SEEC)', regiao: 'Estadual', tipo: 'Secretaria de Estado da Educação (SEEC/RN)', coords: [-5.8278, -35.2156], cor: '#3B82F6', icone: 'globe', endereco: 'Centro Administrativo do Estado, Bloco I, BR-101, Natal/RN', contato: '(84) 3232-1300 / seec@rn.gov.br' },
];

const STORAGE_KEY_SECRETARIAS = 'olympos_secretarias_parceiras';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let leafletMap: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let maplibreLayer: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cartoTileLayer: any = null;
let themeObserverCadmo: MutationObserver | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let markersLayer: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let routeLayer: any = null;

export function podeEditarMapaCadmo(): boolean {
  return Boolean(
    window.OlymposApp && typeof window.OlymposApp.podeEditarMapa === 'function' && window.OlymposApp.podeEditarMapa()
  );
}

export function obterPontosSecretarias(): PontoGeorreferenciado[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SECRETARIAS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return PONTOS_GEORREFERENCIADOS.map((padrao) => {
          const custom = parsed.find((p: PontoGeorreferenciado) => p.id === padrao.id) as PontoGeorreferenciado | undefined;
          if (custom) {
            return {
              id: padrao.id,
              nome: custom.nome || padrao.nome,
              municipio: custom.municipio || padrao.municipio,
              regiao: custom.regiao || padrao.regiao,
              tipo: custom.tipo || padrao.tipo,
              coords:
                Array.isArray(custom.coords) &&
                custom.coords.length === 2 &&
                !isNaN(custom.coords[0]) &&
                !isNaN(custom.coords[1])
                  ? [Number(custom.coords[0]), Number(custom.coords[1])]
                  : padrao.coords,
              cor: custom.cor || padrao.cor,
              icone: custom.icone || padrao.icone,
              endereco: custom.endereco || padrao.endereco,
              contato: custom.contato || padrao.contato,
            };
          }
          return Object.assign({}, padrao);
        });
      }
    }
  } catch (e) {
    console.warn('[PapiroCadmo] Erro ao carregar secretarias do localStorage:', e);
  }
  return PONTOS_GEORREFERENCIADOS.map((p) => Object.assign({}, p));
}

export interface EscolaDinamicaItem {
  id?: string;
  nome?: string;
  lat?: number;
  lng?: number;
  zona?: string;
  categoria?: string;
  rede?: string;
  segmentos?: string[];
  cor?: string;
  endereco?: string;
  inep?: string;
}

export function obterEscolasDinamicasCadmo(): EscolaDinamicaItem[] {
  const escView = window.OlymposViews?.escolas as { obterEscolas?: () => EscolaDinamicaItem[] } | undefined;
  if (escView && typeof escView.obterEscolas === 'function') {
    try {
      const arr = escView.obterEscolas();
      if (Array.isArray(arr) && arr.length > 0) return arr;
    } catch (e) {
      console.warn('[PapiroCadmo] Erro ao obter escolas via módulo:', e);
    }
  }
  try {
    const raw = localStorage.getItem('olympos_escolas_ceara_mirim') || localStorage.getItem('olympos_escolas_municipais');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) return arr as EscolaDinamicaItem[];
    }
  } catch (e) {
    console.warn('[PapiroCadmo] Erro ao analisar localStorage de escolas:', e);
  }
  if (typeof window.BANCO_SEMENTE_ESCOLAS !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)) {
    return window.BANCO_SEMENTE_ESCOLAS as unknown as EscolaDinamicaItem[];
  }
  return [];
}

export function obterTodosPontosMapa(): PontoGeorreferenciado[] {
  const pontos = obterPontosSecretarias();
  const escolas = obterEscolasDinamicasCadmo();

  escolas.forEach((esc) => {
    if (esc.nome && esc.nome.includes('SMEB Sede')) return;
    if (typeof esc.lat !== 'number' || typeof esc.lng !== 'number') return;

    const ehCei = esc.categoria === 'Centro de Educação Infantil' || /^c\.?e\.?i\.?\b/i.test(esc.nome || '');
    const corPadrao = esc.zona === 'Rural' ? '#10B981' : ehCei ? '#F59E0B' : '#38BDF8';
    pontos.push({
      id: esc.id || 'esc_' + Math.random().toString(36).substr(2, 6),
      nome: (esc.nome || 'Escola') + ' (Ceará-Mirim)',
      nomeSimples: esc.nome,
      municipio: 'Ceará-Mirim',
      regiao: 'Ceará-Mirim • ' + (esc.zona || 'Urbana'),
      tipo: esc.categoria || 'Escola Municipal',
      rede: esc.rede || 'Municipal',
      categoria: esc.categoria || 'Escola',
      zona: esc.zona || 'Urbana',
      segmentos: Array.isArray(esc.segmentos) ? esc.segmentos : [],
      coords: [esc.lat, esc.lng],
      cor: esc.cor || corPadrao,
      icone: ehCei ? 'schoolCei' : 'school',
      endereco: esc.endereco || '',
      inep: esc.inep || '',
      isEscolaDinamica: true,
      escolaOriginal: esc,
    });
  });

  return pontos;
}

export function invalidateCadmoMap(): void {
  if (leafletMap && typeof leafletMap.invalidateSize === 'function') {
    leafletMap.invalidateSize();
  }
}

export function plotarMarcadores(): void {
  if (!leafletMap || !markersLayer) return;
  markersLayer.clearLayers();

  const todosPontos = obterTodosPontosMapa();
  const canEdit = podeEditarMapaCadmo();
  const escolasHelper = window.OlymposViews?.escolas as
    | { obterIconeEscola?: (esc: unknown, size: number) => string }
    | undefined;
  const escHtml = (v?: string) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');

  todosPontos.forEach((ponto) => {
    const isSede = ponto.tipo.includes('Sede');
    const isSecretaria = ponto.tipo.includes('Secretaria Municipal') || (ponto.id && ponto.id.startsWith('sme_'));
    const isSeec = ponto.id === 'seec_rn' || ponto.tipo.includes('SEEC');

    let markerHtml = '';
    if (ponto.isEscolaDinamica && escolasHelper && typeof escolasHelper.obterIconeEscola === 'function') {
      markerHtml = escolasHelper.obterIconeEscola(ponto.escolaOriginal || ponto, 26);
    } else {
      const iconKey = isSede ? 'hestia' : isSeec ? 'globe' : isSecretaria ? 'olymposLogo' : ponto.icone || 'school';
      const iconeDisplay = window.OlymposIcons ? window.OlymposIcons.ui(iconKey, 14) : isSede ? 'S' : 'E';
      markerHtml =
        '<div class="cadmo-marker-badge" style="background:' +
        (ponto.cor || '#10B981') +
        '; width: 26px; height: 26px; border-radius: ' +
        (isSede ? '8px' : '50%') +
        '; border: 2px solid #ffffff; box-shadow: 0 2px 8px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; color: #fff;">' +
        iconeDisplay +
        '</div>';
    }

    const customIcon = window.L.divIcon({
      className: 'cadmo-leaflet-divicon',
      html: markerHtml,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -14],
    });

    const badgeTipo = isSede
      ? '<span class="pill-badge pill-gold" style="font-size:10px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('star', 11) : '') +
        ' Sede SMEB</span>'
      : isSecretaria
      ? '<span class="pill-badge pill-green" style="font-size:10px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 11) : '') +
        ' Secretaria Parceira</span>'
      : '<span class="pill-badge pill-blue" style="font-size:10px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('school', 11) : '') +
        ' Rede Municipal</span>';

    const btnEditarSec =
      canEdit && (isSecretaria || isSede)
        ? '<button type="button" class="btn btn-secondary btn-sm" style="font-size:10.5px; padding:3px 8px; border-color: var(--brand-gold, #D4AF37); color: var(--brand-gold, #D4AF37);" onclick="window.OlymposViews.papiroCadmo.abrirModalEdicaoSecretaria(\'' +
          escHtml(ponto.id) +
          '\')">' +
          (window.OlymposIcons ? window.OlymposIcons.ui('edit', 11) : '') +
          ' Editar Polo</button>'
        : '';

    const popupContent =
      '<div class="cadmo-map-popup" style="font-family: var(--font-body, sans-serif); min-width: 230px; padding: 4px;">' +
      '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; gap:6px;">' +
      '<div style="display:flex; align-items:center; gap:6px;">' +
      '<span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:' +
      ponto.cor +
      ';"></span>' +
      '<strong style="font-size:12.5px; color: #0B1120;">' +
      escHtml(ponto.nomeSimples || ponto.nome) +
      '</strong>' +
      '</div>' +
      badgeTipo +
      '</div>' +
      '<div style="font-size:11.5px; color: #475569; margin-bottom:6px;">' +
      'Município: <strong>' +
      escHtml(ponto.municipio) +
      '</strong> • ' +
      escHtml(ponto.tipo) +
      (ponto.inep ? '<br/><span style="color:#64748B;">INEP: ' + escHtml(ponto.inep) + '</span>' : '') +
      (ponto.endereco ? '<br/><span style="color:#64748B;">End: ' + escHtml(ponto.endereco) + '</span>' : '') +
      (ponto.contato ? '<br/><span style="color:#64748B;">Contato: ' + escHtml(ponto.contato) + '</span>' : '') +
      '</div>' +
      '<div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">' +
      '<button type="button" class="btn btn-secondary btn-sm" style="font-size:10.5px; padding:3px 8px;" onclick="window.OlymposViews.papiroCadmo.definirOrigemForm(\'' +
      escHtml(ponto.nome) +
      '\')">Definir Origem</button>' +
      '<button type="button" class="btn btn-primary btn-sm" style="font-size:10.5px; padding:3px 8px;" onclick="window.OlymposViews.papiroCadmo.definirDestinoForm(\'' +
      escHtml(ponto.municipio) +
      '\')">Definir Destino</button>' +
      btnEditarSec +
      '</div>' +
      '</div>';

    const marker = window.L.marker(ponto.coords, { icon: customIcon }).bindPopup(popupContent);
    markersLayer.addLayer(marker);
  });
}

export function inicializarMapa(): void {
  const mapEl = document.getElementById('mapaPermutasCadmo');
  if (!mapEl || typeof window.L === 'undefined') return;

  if (!leafletMap) {
    leafletMap = window.L.map('mapaPermutasCadmo', {
      center: [-5.634, -35.428],
      zoom: 10,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    const aplicarCamadaBaseCadmo = () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const carto = typeof window !== 'undefined' && window.OlymposCarto ? window.OlymposCarto : null;
      const cartoRasterUrl =
        carto && typeof carto.getRasterTileUrl === 'function'
          ? carto.getRasterTileUrl(isDark)
          : isDark
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
      const cartoGlStyle =
        carto && typeof carto.getStyleUrl === 'function'
          ? carto.getStyleUrl(isDark)
          : isDark
          ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
          : 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

      if (cartoTileLayer) {
        cartoTileLayer.setUrl(cartoRasterUrl);
      } else {
        cartoTileLayer = window.L.tileLayer(cartoRasterUrl, {
          subdomains: 'abcd',
          maxZoom: 20,
          attribution:
            '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(leafletMap);
      }

      if (typeof window.maplibregl !== 'undefined' && typeof window.L.maplibreGL === 'function') {
        try {
          if (maplibreLayer && typeof maplibreLayer.getMaplibreMap === 'function') {
            const glMap = maplibreLayer.getMaplibreMap();
            if (glMap && typeof glMap.setStyle === 'function') {
              glMap.setStyle(cartoGlStyle);
            }
          } else {
            const glOpts: Record<string, unknown> = {
              style: cartoGlStyle,
              attributionControl: false,
            };
            if (carto && typeof carto.transformRequest === 'function') {
              glOpts.transformRequest = carto.transformRequest;
            }
            const layer = window.L.maplibreGL(glOpts);
            if (layer) {
              layer.on('error', (err: unknown) => {
                console.warn('[PapiroCadmo] MapLibre GL error, fallback raster mantido:', err);
                if (maplibreLayer && leafletMap && leafletMap.hasLayer(maplibreLayer)) {
                  try {
                    leafletMap.removeLayer(maplibreLayer);
                  } catch (_e) {}
                }
              });
              maplibreLayer = layer.addTo(leafletMap);
            }
          }
        } catch (eGl) {
          console.warn('[PapiroCadmo] Fallback Carto Raster ativo:', eGl);
        }
      }
    };

    aplicarCamadaBaseCadmo();

    if (!themeObserverCadmo && typeof MutationObserver !== 'undefined') {
      themeObserverCadmo = new MutationObserver(() => {
        aplicarCamadaBaseCadmo();
      });
      themeObserverCadmo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    }

    markersLayer = window.L.layerGroup().addTo(leafletMap);
    routeLayer = window.L.layerGroup().addTo(leafletMap);

    plotarMarcadores();
  }

  setTimeout(() => {
    invalidateCadmoMap();
  }, 150);
}

export function tracarRotaPermuta(origemA: string, origemB: string, score: number): void {
  if (!leafletMap || !routeLayer) return;
  routeLayer.clearLayers();

  let coordA: [number, number] | null = null;
  let coordB: [number, number] | null = null;

  const todos = obterTodosPontosMapa();
  todos.forEach((p) => {
    if (!coordA && (p.nome === origemA || origemA.includes(p.nome) || p.nome.includes(origemA))) {
      coordA = p.coords;
    }
    if (!coordB && (p.nome === origemB || origemB.includes(p.nome) || p.nome.includes(origemB))) {
      coordB = p.coords;
    }
  });

  if (!coordA) coordA = [-5.6344, -35.4245];
  if (!coordB) coordB = [-5.755, -35.26];

  const corLinha = score >= 80 ? '#10B981' : score >= 60 ? '#D4AF37' : '#64748B';

  window.L.polyline([coordA, coordB], {
    color: corLinha,
    weight: 4,
    dashArray: '8, 8',
    opacity: 0.95,
  }).addTo(routeLayer);

  const bounds = window.L.latLngBounds([coordA, coordB]);
  leafletMap.fitBounds(bounds, { padding: [50, 50], maxZoom: 13 });

  const mapWrapper = document.getElementById('mapaPermutasCadmo');
  if (mapWrapper) mapWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });

  window.OlymposApp?.showToast?.('Rota de permuta traçada no mapa cartográfico!');
}

export function focarLotacaoServidorNoMapa(lotacao?: string): void {
  if (!leafletMap || !lotacao) return;
  const lotNorm = normalizarBusca(lotacao);
  const pontos = obterTodosPontosMapa();
  let alvo = pontos.find((p) => {
    const pNorm = normalizarBusca(p.nomeSimples || p.nome);
    return Boolean(pNorm && (lotNorm.includes(pNorm) || pNorm.includes(lotNorm)));
  });
  if (!alvo) {
    const munNorm = normalizarBusca(extrairMunicipioOrigem(lotacao));
    alvo = pontos.find((p) => normalizarBusca(p.municipio) === munNorm);
  }
  if (alvo && Array.isArray(alvo.coords)) {
    leafletMap.setView(alvo.coords, 14, { animate: true });
    const mapEl = document.getElementById('mapaPermutasCadmo');
    if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.OlymposApp?.showToast?.('Unidade localizada no mapa: ' + (alvo.nomeSimples || alvo.nome));
  }
}

export function popularSelectsFormularioPermuta(): void {
  const selOrig = document.getElementById('permutaEscolaOrigem') as HTMLSelectElement | null;
  const selDest = document.getElementById('permutaPoloDestino') as HTMLSelectElement | null;
  const secretarias = obterPontosSecretarias();
  const escHtml = (v?: string) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');

  if (selOrig) {
    const valorOrigAtual = selOrig.value;
    const escolas = obterEscolasDinamicasCadmo();

    let htmlOrig = '<optgroup label="Ceará-Mirim — SMEB (Sede &amp; Escolas da Rede)">';
    htmlOrig += '<option value="SMEB Sede (Ceará-Mirim)">SMEB Sede (Ceará-Mirim)</option>';
    escolas.forEach((esc) => {
      if (esc.nome && esc.nome.includes('SMEB Sede')) return;
      const val = (esc.nome || '') + ' (Ceará-Mirim)';
      htmlOrig += '<option value="' + escHtml(val) + '">' + escHtml(val) + '</option>';
    });
    htmlOrig += '</optgroup>';

    htmlOrig += '<optgroup label="Governo do Estado do RN">';
    htmlOrig += '<option value="Governo do Estado do RN (SEEC)">Governo do Estado do RN (SEEC)</option>';
    htmlOrig += '</optgroup>';

    htmlOrig += '<optgroup label="Secretarias Municipais Parceiras (Polos Intermunicipais)">';
    secretarias.forEach((sec) => {
      if (sec.municipio === 'Ceará-Mirim') return;
      htmlOrig += '<option value="' + escHtml(sec.nome) + '">' + escHtml(sec.nome) + '</option>';
    });
    htmlOrig += '</optgroup>';

    selOrig.innerHTML = htmlOrig;
    if (valorOrigAtual) selOrig.value = valorOrigAtual;
  }

  if (selDest) {
    const valorDestAtual = selDest.value;
    let htmlDest = '';
    secretarias.forEach((sec) => {
      let desc = '';
      if (sec.id === 'seec_rn' || sec.municipio.includes('Governo')) {
        desc = 'Governo do Estado do RN (SEEC)';
      } else if (sec.municipio === 'Ceará-Mirim') {
        desc = 'Ceará-Mirim (Rede Municipal SMEB)';
      } else {
        desc = sec.municipio + ' (' + sec.nome.split('(')[0].trim() + ')';
      }
      htmlDest += '<option value="' + escHtml(sec.municipio) + '">' + escHtml(desc) + '</option>';
    });
    selDest.innerHTML = htmlDest;
    if (valorDestAtual) selDest.value = valorDestAtual;
  }
}

export function alternarColapsoHera(forcado?: boolean): void {
  const body = document.getElementById('heraCollapsibleBody');
  const header = document.getElementById('heraCollapsibleHeader');
  const btnToggle = document.getElementById('btnToggleHeraMatching');
  const label = document.getElementById('heraToggleLabel');
  if (!body || !header) return;

  const isCurrentlyCollapsed = body.classList.contains('is-collapsed');
  const newStateCollapsed = typeof forcado === 'boolean' ? forcado : !isCurrentlyCollapsed;

  body.classList.toggle('is-collapsed', newStateCollapsed);
  body.style.display = newStateCollapsed ? 'none' : '';
  header.setAttribute('aria-expanded', String(!newStateCollapsed));
  if (btnToggle) btnToggle.classList.toggle('hera-chevron-rotated', newStateCollapsed);
  if (label) label.textContent = newStateCollapsed ? 'Expandir' : 'Recolher';
}

export function sincronizarEstadoBotaoMapa(): void {
  const body = document.getElementById('cadmoMapCollapsibleBody');
  const header = document.getElementById('cadmoMapCollapsibleHeader');
  const btnToggle = document.getElementById('btnToggleMapaCadmo');
  const label = document.getElementById('mapaCadmoToggleLabel');
  const chevron = document.getElementById('mapaCadmoChevronIcon');
  if (!body) return;

  const isCollapsed = body.classList.contains('is-collapsed') || body.style.display === 'none';
  if (header) header.setAttribute('aria-expanded', String(!isCollapsed));
  if (btnToggle) btnToggle.classList.remove('hera-chevron-rotated');
  if (chevron) chevron.classList.toggle('hera-chevron-rotated', !isCollapsed);
  if (label) label.textContent = isCollapsed ? 'Expandir Mapa' : 'Recolher Mapa';
}

export function alternarColapsoMapa(forcado?: boolean): void {
  const body = document.getElementById('cadmoMapCollapsibleBody');
  if (!body) return;

  const isCurrentlyCollapsed = body.classList.contains('is-collapsed') || body.style.display === 'none';
  const newStateCollapsed = typeof forcado === 'boolean' ? forcado : !isCurrentlyCollapsed;

  body.classList.toggle('is-collapsed', newStateCollapsed);
  if (newStateCollapsed) {
    body.style.display = 'none';
  } else {
    body.style.display = 'block';
    setTimeout(() => {
      invalidateCadmoMap();
    }, 150);
  }
  sincronizarEstadoBotaoMapa();
}

export function fecharModalEdicaoSecretaria(): void {
  const modal = document.getElementById('modalEdicaoSecretaria');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.style.display = 'none';
}

export function atualizarPermissoesMapa(): void {
  const canEdit = podeEditarMapaCadmo();
  const btnGerenciar = document.getElementById('btnGerenciarSecretarias');
  if (btnGerenciar) {
    btnGerenciar.classList.toggle('hidden', !canEdit);
    btnGerenciar.style.display = canEdit ? '' : 'none';
    btnGerenciar.setAttribute('aria-hidden', canEdit ? 'false' : 'true');
  }
  if (!canEdit) {
    fecharModalEdicaoSecretaria();
  }
  if (leafletMap && markersLayer) {
    plotarMarcadores();
  }
}

export function prepararNovaSecretaria(): void {
  if (!podeEditarMapaCadmo()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const inputId = document.getElementById('editSecId') as HTMLInputElement | null;
  const inputNome = document.getElementById('editSecNome') as HTMLInputElement | null;
  const inputMun = document.getElementById('editSecMunicipio') as HTMLInputElement | null;
  const inputContato = document.getElementById('editSecContato') as HTMLInputElement | null;
  const inputLat = document.getElementById('editSecLat') as HTMLInputElement | null;
  const inputLng = document.getElementById('editSecLng') as HTMLInputElement | null;

  const newId = 'sec_' + Date.now();
  if (inputId) inputId.value = newId;
  if (inputNome) {
    inputNome.value = '';
    inputNome.focus();
  }
  if (inputMun) inputMun.value = '';
  if (inputContato) inputContato.value = '';
  if (inputLat) inputLat.value = '-5.6344';
  if (inputLng) inputLng.value = '-35.4245';

  window.OlymposApp?.showToast?.('Informe os dados do novo município e clique em Salvar.');
}

export async function excluirSecretariaSelecionada(): Promise<void> {
  if (!podeEditarMapaCadmo()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const inputId = document.getElementById('editSecId') as HTMLInputElement | null;
  if (!inputId || !inputId.value) return;
  const pontoId = inputId.value;

  if (pontoId === 'sme_ceara_mirim') {
    window.OlymposApp?.showToast?.('A sede SMEB Ceará-Mirim é canônica e não pode ser excluída.', 'error');
    return;
  }

  const okDelSec =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Excluir Ente Conveniado',
          message: 'Deseja realmente excluir este município parceiro da rede de cooperação?',
          confirmLabel: 'Excluir parceiro',
          danger: true,
        })
      : false;
  if (!okDelSec) return;

  const secretarias = obterPontosSecretarias();
  const novaLista = secretarias.filter((p) => p.id !== pontoId);

  try {
    localStorage.setItem(STORAGE_KEY_SECRETARIAS, JSON.stringify(novaLista));
  } catch (err) {
    console.warn('[PapiroCadmo] Erro ao salvar exclusão no localStorage:', err);
  }

  if (window.OlymposSupabase && typeof window.OlymposSupabase.excluirSecretariaParceira === 'function') {
    window.OlymposSupabase.excluirSecretariaParceira(pontoId).catch((eSup: unknown) => {
      console.warn('[PapiroCadmo] Falha na exclusão da secretaria no Supabase:', eSup);
    });
  }

  plotarMarcadores();
  popularSelectsFormularioPermuta();
  fecharModalEdicaoSecretaria();

  window.OlymposApp?.showToast?.('Município parceiro excluído com sucesso!', 'success');
}

export function carregarDadosPontoNoModal(pontoId: string): void {
  const secretarias = obterPontosSecretarias();
  const ponto = secretarias.find((p) => p.id === pontoId) || secretarias[0];
  if (!ponto) return;

  const inputId = document.getElementById('editSecId') as HTMLInputElement | null;
  const inputNome = document.getElementById('editSecNome') as HTMLInputElement | null;
  const inputMun = document.getElementById('editSecMunicipio') as HTMLInputElement | null;
  const inputContato = document.getElementById('editSecContato') as HTMLInputElement | null;
  const inputLat = document.getElementById('editSecLat') as HTMLInputElement | null;
  const inputLng = document.getElementById('editSecLng') as HTMLInputElement | null;
  const selectPonto = document.getElementById('editSecSelectPonto') as HTMLSelectElement | null;

  if (inputId) inputId.value = ponto.id;
  if (inputNome) inputNome.value = ponto.nome || '';
  if (inputMun) inputMun.value = ponto.municipio || '';
  if (inputContato) inputContato.value = ponto.contato || '';
  if (inputLat && Array.isArray(ponto.coords)) inputLat.value = String(ponto.coords[0]);
  if (inputLng && Array.isArray(ponto.coords)) inputLng.value = String(ponto.coords[1]);
  if (selectPonto && selectPonto.value !== ponto.id) selectPonto.value = ponto.id;
}

export function abrirModalEdicaoSecretaria(pontoId?: string): void {
  if (!podeEditarMapaCadmo()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const modal = document.getElementById('modalEdicaoSecretaria');
  if (!modal) return;

  const selectPonto = document.getElementById('editSecSelectPonto') as HTMLSelectElement | null;
  const secretarias = obterPontosSecretarias();
  const escHtml = (v?: string) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');

  if (selectPonto) {
    let optionsHtml = '';
    secretarias.forEach((p) => {
      optionsHtml += '<option value="' + escHtml(p.id) + '">' + escHtml(p.nome) + ' (' + escHtml(p.municipio) + ')</option>';
    });
    selectPonto.innerHTML = optionsHtml;
  }

  const idAlvo = pontoId || (secretarias[0] ? secretarias[0].id : 'sme_ceara_mirim');
  carregarDadosPontoNoModal(idAlvo);

  modal.classList.remove('hidden');
  modal.style.display = 'flex';
}

export function salvarEdicaoSecretaria(e?: Event): void {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!podeEditarMapaCadmo()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }

  const inputId = document.getElementById('editSecId') as HTMLInputElement | null;
  const inputNome = document.getElementById('editSecNome') as HTMLInputElement | null;
  const inputMun = document.getElementById('editSecMunicipio') as HTMLInputElement | null;
  const inputContato = document.getElementById('editSecContato') as HTMLInputElement | null;
  const inputLat = document.getElementById('editSecLat') as HTMLInputElement | null;
  const inputLng = document.getElementById('editSecLng') as HTMLInputElement | null;

  if (!inputId || !inputNome || !inputMun || !inputLat || !inputLng) return;

  const pontoId = inputId.value;
  const nome = inputNome.value.trim();
  const municipio = inputMun.value.trim();
  const contato = inputContato ? inputContato.value.trim() : '';
  const lat = parseFloat(inputLat.value);
  const lng = parseFloat(inputLng.value);

  if (!nome || !municipio) {
    window.OlymposApp?.showToast?.('Preencha o Nome e o Município da secretaria parceira.', 'error');
    return;
  }

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    window.OlymposApp?.showToast?.('Coordenadas de latitude e longitude inválidas.', 'error');
    return;
  }

  const secretarias = obterPontosSecretarias();
  const idx = secretarias.findIndex((p) => p.id === pontoId);
  let targetSec: PontoGeorreferenciado | null = null;
  if (idx === -1) {
    targetSec = {
      id: pontoId || 'sec_' + Date.now(),
      nome,
      municipio,
      contato,
      coords: [lat, lng],
      tipo: 'Secretaria Municipal Parceira',
      cor: '#10B981',
      icone: 'olymposLogo',
    };
    secretarias.push(targetSec);
  } else {
    secretarias[idx].nome = nome;
    secretarias[idx].municipio = municipio;
    secretarias[idx].contato = contato;
    secretarias[idx].coords = [lat, lng];
    if (pontoId === 'sme_ceara_mirim') {
      secretarias[idx].nomeSimples = nome;
    }
    targetSec = secretarias[idx];
  }

  try {
    localStorage.setItem(STORAGE_KEY_SECRETARIAS, JSON.stringify(secretarias));
  } catch (err) {
    console.warn('[PapiroCadmo] Erro ao salvar no localStorage:', err);
  }

  if (window.OlymposSupabase && typeof window.OlymposSupabase.sincronizarSecretariaParceira === 'function') {
    window.OlymposSupabase.sincronizarSecretariaParceira(targetSec).catch((eSup: unknown) => {
      console.warn('[PapiroCadmo] Falha na sincronização assíncrona da secretaria com Supabase:', eSup);
    });
  }

  plotarMarcadores();
  popularSelectsFormularioPermuta();
  fecharModalEdicaoSecretaria();

  window.OlymposApp?.showToast?.('Secretaria parceira "' + nome + '" salva com sucesso!', 'success');
}

export function restaurarPadraoSecretarias(): void {
  if (!podeEditarMapaCadmo()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  try {
    localStorage.removeItem(STORAGE_KEY_SECRETARIAS);
  } catch (err) {
    console.warn('[PapiroCadmo] Erro ao limpar localStorage:', err);
  }

  plotarMarcadores();
  popularSelectsFormularioPermuta();
  fecharModalEdicaoSecretaria();

  window.OlymposApp?.showToast?.('Pontos das 15 secretarias parceiras restaurados para os padrões originais!', 'info');
}

export function definirOrigemForm(nomePonto: string): void {
  const sel = document.getElementById('permutaEscolaOrigem') as HTMLSelectElement | null;
  if (!sel) return;
  let found = false;
  for (let i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value === nomePonto || sel.options[i].text === nomePonto) {
      sel.selectedIndex = i;
      found = true;
      break;
    }
  }
  if (!found) {
    for (let i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value.includes(nomePonto) || nomePonto.includes(sel.options[i].value)) {
        sel.selectedIndex = i;
        found = true;
        break;
      }
    }
  }
  const wrapper = document.getElementById('wrapperFormPermuta');
  if (wrapper && wrapper.classList.contains('hidden')) {
    wrapper.classList.remove('hidden');
  }
  window.OlymposApp?.showToast?.('Origem preenchida: ' + nomePonto);
}

export function definirDestinoForm(municipio: string): void {
  const sel = document.getElementById('permutaPoloDestino') as HTMLSelectElement | null;
  if (!sel) return;
  const mNorm = String(municipio || '').toLowerCase().trim();
  for (let i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value.toLowerCase() === mNorm || sel.options[i].text.toLowerCase().includes(mNorm)) {
      sel.selectedIndex = i;
      break;
    }
  }
  const wrapper = document.getElementById('wrapperFormPermuta');
  if (wrapper && wrapper.classList.contains('hidden')) {
    wrapper.classList.remove('hidden');
  }
  window.OlymposApp?.showToast?.('Destino preenchido: ' + municipio);
}
