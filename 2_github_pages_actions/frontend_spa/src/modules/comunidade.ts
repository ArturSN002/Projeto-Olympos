/**
 * Onda F20.1 (Ciclo 8) — Rota pública `#comunidade` (Vitrine da Rede Escolar).
 *
 * Garantias:
 *   - Consome EXCLUSIVAMENTE `GET /functions/v1/rede-escolar-publica` (sem login, sem token,
 *     sem query params, sem cache local interno, sem espelho, sem semente, sem BI).
 *   - Renderiza todo conteúdo da Edge como texto (sem HTML bruto).
 *   - Agrupamentos territoriais exibidos como "Agrupamento provisório".
 *   - Datas civis (`AAAA-MM-DD`) exibidas sem deslocamento de fuso.
 *   - Contatos ausentes omitidos; telefone e e-mail apenas como links explícitos (`tel:`/`mailto:`).
 *   - Lista totalmente funcional mesmo quando o mapa estiver indisponível.
 *   - Em 429, respeita `Retry-After` com contagem regressiva e desabilita nova consulta até zerar.
 *   - Em 503/erro, limpa estado visual e exibe alerta sem recorrer a dados internos.
 */

import '../styles/f20Vitrine.css';
import comunidadeHtml from '../templates/pages/comunidade.html?raw';
import { OlymposCarto } from '../core/cartoConfig';
import { loadMapStack } from '../core/lazyLibs';
import { closeModal, openModal } from '../core/modalManager';
import { escapeHtml } from '../core/navigationShell';
import {
  renderLegendaSimbolosEscolasHtml,
  renderMarcadorEscolaHtml,
} from './escolas/simbolosMapa';
import {
  obterOpcoesPopupMapa,
  vincularResponsividadePopupMapa,
} from './escolas/popupMapaLayout';
import { isAtendimentoPublicoAtivo } from './f20AtendimentoContratos';
import {
  consultarVitrineRedeEscolarPublica,
  extrairOpcoesFiltroVitrine,
  filtrarAvisosVitrine,
  filtrarEscolasVitrine,
  formatarAbrangenciaAviso,
  formatarDataCivilBr,
  formatarEtapaVitrine,
  formatarIntervaloCivilBr,
  formatarPoloProvisorioVitrine,
  montarHrefEmail,
  montarHrefTelefone,
  TIPO_AVISO_VITRINE_LABELS,
  type VitrineAvisoPublico,
  type VitrineEscolaPublica,
  type VitrinePublicaPayload,
} from './f20Contratos';

export const routeId = 'comunidade';
export const htmlTemplate = comunidadeHtml;

type ComunidadeTab = 'escolas' | 'calendario' | 'cardapios';

let payloadAtual: VitrinePublicaPayload | null = null;
let abaAtiva: ComunidadeTab = 'escolas';
let consultaSeq = 0;
let consultaAbort: AbortController | null = null;
let retryTimer: number | null = null;
let mapaComunidade: any = null;
let tileLayerComunidade: any = null;
let themeObserverComunidade: MutationObserver | null = null;
let markersLayerComunidade: any = null;
let markerByInepComunidade = new Map<string, any>();
let selectedInepComunidade: string | null = null;
let lastFilterSignatureComunidade = '';
let ultimasEscolasComunidade: VitrineEscolaPublica[] = [];
let mapaIndisponivel = false;
let listenersBound = false;
let limparWidgetAtendimento: (() => void) | null = null;

function temCoordenadasValidas(esc: Pick<VitrineEscolaPublica, 'latitude' | 'longitude'>): boolean {
  return (
    esc.latitude !== null &&
    esc.longitude !== null &&
    Number.isFinite(esc.latitude) &&
    Number.isFinite(esc.longitude)
  );
}

function obterUrlTilesComunidade(): string {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  try {
    if (OlymposCarto && typeof OlymposCarto.getRasterTileUrl === 'function') {
      return OlymposCarto.getRasterTileUrl(isDark);
    }
  } catch {
    // Fallback neutro sem chave
  }
  return isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
}

function sincronizarSelecaoCardComunidade(inep: string | null, rolar = false): void {
  const lista = document.getElementById('comunidadeEscolasLista');
  if (!lista) return;
  lista.querySelectorAll<HTMLElement>('article[data-escola-inep]').forEach((card) => {
    const ativo = Boolean(inep && card.dataset.escolaInep === inep);
    card.classList.toggle('is-selected', ativo);
    if (ativo) {
      card.setAttribute('aria-current', 'true');
      if (rolar) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      card.removeAttribute('aria-current');
    }
  });
}

function sincronizarEstadoVisualMarcadoresComunidade(inepSelecionado: string | null): void {
  if (!markersLayerComunidade || typeof markersLayerComunidade.eachLayer !== 'function') return;
  markersLayerComunidade.eachLayer((layer: any) => {
    const outer = layer?.getElement?.() as HTMLElement | null;
    if (!outer) return;
    const hit = outer.querySelector('.ol-school-pin-hit') as HTMLElement | null;
    if (hit) {
      const ativo = Boolean(inepSelecionado && hit.getAttribute('data-inep') === inepSelecionado);
      hit.classList.toggle('is-selected', ativo);
      hit.setAttribute('data-pin-pressed', ativo ? 'true' : 'false');
      outer.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    }
    const cluster = outer.querySelector('.escolas-agrupadas') as HTMLElement | null;
    if (cluster) {
      const clusterIneps = String(cluster.getAttribute('data-cluster-ineps') || '').split(',');
      cluster.classList.toggle('is-selected', Boolean(inepSelecionado && clusterIneps.includes(inepSelecionado)));
    }
  });
}

function selecionarUnidadeComunidade(inep: string, opcoes?: { focarMapa?: boolean; rolarLista?: boolean }): void {
  selectedInepComunidade = inep;
  sincronizarSelecaoCardComunidade(inep, Boolean(opcoes?.rolarLista));
  sincronizarEstadoVisualMarcadoresComunidade(inep);
  if (opcoes?.focarMapa && mapaComunidade) {
    const alvo = ultimasEscolasComunidade.find((e) => e.inep === inep);
    if (alvo && temCoordenadasValidas(alvo)) {
      mapaComunidade.closePopup?.();
      mapaComunidade.setView([alvo.latitude, alvo.longitude], Math.max(15, mapaComunidade.getZoom()), {
        animate: false,
      });
      atualizarMarcadoresMapa(ultimasEscolasComunidade, false);
      markerByInepComunidade.get(inep)?.openPopup?.();
      document.getElementById('comunidadeMapaOuter')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function limparRetryTimer(): void {
  if (retryTimer !== null) {
    window.clearInterval(retryTimer);
    retryTimer = null;
  }
}

function cancelarConsultaPendente(): void {
  consultaSeq++;
  limparRetryTimer();
  if (consultaAbort) {
    consultaAbort.abort();
    consultaAbort = null;
  }
}

function setStatusBanner(
  texto: string,
  tom: 'info' | 'ok' | 'warn' | 'error' = 'info',
  opcoes?: { alerta?: boolean; mostrarRetry?: boolean; retryDisabled?: boolean; retryLabel?: string },
): void {
  const banner = document.getElementById('comunidadeStatusBanner');
  const txtEl = document.getElementById('comunidadeStatusTexto');
  const retryBtn = document.getElementById('btnComunidadeTentarNovamente') as HTMLButtonElement | null;
  if (!banner || !txtEl) return;

  if (!texto) {
    banner.className = 'f20-status-banner hidden';
    txtEl.textContent = '';
    banner.setAttribute('role', 'status');
    retryBtn?.classList.add('hidden');
    return;
  }

  banner.className = `f20-status-banner${tom !== 'info' ? ` is-${tom}` : ''}`;
  banner.setAttribute('role', opcoes?.alerta ? 'alert' : 'status');
  banner.setAttribute('aria-live', opcoes?.alerta ? 'assertive' : 'polite');
  txtEl.textContent = texto;
  if (retryBtn) {
    retryBtn.classList.toggle('hidden', !opcoes?.mostrarRetry);
    retryBtn.disabled = Boolean(opcoes?.retryDisabled);
    retryBtn.textContent = opcoes?.retryLabel || 'Tentar novamente';
  }
}

function obterFiltrosAtuais(): { termo: string; bairro: string; polo: string; etapa: string } {
  const termo = String((document.getElementById('comunidadeBuscaInput') as HTMLInputElement | null)?.value || '');
  const bairro = String((document.getElementById('comunidadeFiltroBairroSelect') as HTMLSelectElement | null)?.value || '');
  const polo = String((document.getElementById('comunidadeFiltroPoloSelect') as HTMLSelectElement | null)?.value || '');
  const etapa = String((document.getElementById('comunidadeFiltroEtapaSelect') as HTMLSelectElement | null)?.value || '');
  return { termo, bairro, polo, etapa };
}

function preencherSelectOpcoes(
  id: string,
  placeholder: string,
  itens: Array<{ value: string; label: string }>,
): void {
  const sel = document.getElementById(id) as HTMLSelectElement | null;
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '';
  const opt0 = document.createElement('option');
  opt0.value = '';
  opt0.textContent = placeholder;
  sel.appendChild(opt0);

  for (const item of itens) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    sel.appendChild(opt);
  }
  if (atual && itens.some((i) => i.value === atual)) {
    sel.value = atual;
  } else {
    sel.value = '';
  }
}

function atualizarOpcoesFiltro(): void {
  const escolas = payloadAtual?.escolas || [];
  const opcoes = extrairOpcoesFiltroVitrine(escolas);
  preencherSelectOpcoes(
    'comunidadeFiltroBairroSelect',
    'Todos os bairros e distritos',
    opcoes.bairros.map((b) => ({ value: b, label: b })),
  );
  preencherSelectOpcoes(
    'comunidadeFiltroPoloSelect',
    'Todos os agrupamentos (provisório)',
    opcoes.polos.map((p) => ({ value: p, label: formatarPoloProvisorioVitrine(p) })),
  );
}

function construirContatosDom(esc: VitrineEscolaPublica): HTMLElement | null {
  const hrefTel = montarHrefTelefone(esc.telefone_institucional_publico);
  const hrefEmail = montarHrefEmail(esc.email_institucional_publico);
  if (!hrefTel && !hrefEmail) return null;

  const wrap = document.createElement('div');
  wrap.className = 'f20-contact-list';
  if (hrefTel && esc.telefone_institucional_publico) {
    const a = document.createElement('a');
    a.href = hrefTel;
    a.className = 'f20-contact-link';
    a.textContent = `Ligar: ${esc.telefone_institucional_publico}`;
    wrap.appendChild(a);
  }
  if (hrefEmail && esc.email_institucional_publico) {
    const a = document.createElement('a');
    a.href = hrefEmail;
    a.className = 'f20-contact-link';
    a.textContent = `E-mail: ${esc.email_institucional_publico}`;
    wrap.appendChild(a);
  }
  return wrap;
}

function criarCardAviso(aviso: VitrineAvisoPublico): HTMLElement {
  const card = document.createElement('article');
  card.className = 'f20-card';

  const meta = document.createElement('div');
  meta.className = 'f20-card-meta';

  const badgeTipo = document.createElement('span');
  badgeTipo.className = aviso.tipo === 'CARDAPIO' ? 'f20-badge f20-badge--ok' : 'f20-badge f20-badge--info';
  badgeTipo.textContent = TIPO_AVISO_VITRINE_LABELS[aviso.tipo];
  meta.appendChild(badgeTipo);

  const badgePeriodo = document.createElement('span');
  badgePeriodo.className = 'f20-badge f20-badge--neutral';
  badgePeriodo.textContent = formatarIntervaloCivilBr(aviso.inicio, aviso.fim);
  meta.appendChild(badgePeriodo);

  const h = document.createElement('h3');
  h.className = 'f20-card-title';
  h.textContent = aviso.titulo;

  const resumo = document.createElement('p');
  resumo.className = 'f20-card-line';
  resumo.textContent = aviso.resumo;

  const abrang = document.createElement('p');
  abrang.className = 'f20-card-line f20-card-muted';
  abrang.textContent = `Abrangência: ${formatarAbrangenciaAviso(aviso)}`;

  card.append(meta, h, resumo, abrang);
  return card;
}

function fecharDetalheEscola(): void {
  const dlg = document.getElementById('comunidadeDetalheEscolaDialog') as HTMLDialogElement | null;
  if (dlg) closeModal(dlg);
}

function abrirDetalheEscola(esc: VitrineEscolaPublica): void {
  const dlg = document.getElementById('comunidadeDetalheEscolaDialog') as HTMLDialogElement | null;
  const titulo = document.getElementById('comunidadeDetalheTitulo');
  const body = document.getElementById('comunidadeDetalheBody');
  if (!dlg || !titulo || !body) return;

  titulo.textContent = esc.nome;
  body.replaceChildren();

  const meta = document.createElement('div');
  meta.className = 'f20-card-meta';
  const bInep = document.createElement('span');
  bInep.className = 'f20-badge f20-badge--info f20-mono';
  bInep.textContent = `INEP ${esc.inep}`;
  meta.appendChild(bInep);

  if (esc.categoria) {
    const bCat = document.createElement('span');
    bCat.className = 'f20-badge f20-badge--neutral';
    bCat.textContent = esc.categoria;
    meta.appendChild(bCat);
  }
  if (esc.zona) {
    const bZona = document.createElement('span');
    bZona.className = 'f20-badge f20-badge--neutral';
    bZona.textContent = esc.zona;
    meta.appendChild(bZona);
  }
  const bPolo = document.createElement('span');
  bPolo.className = 'f20-badge f20-badge--warn';
  bPolo.textContent = formatarPoloProvisorioVitrine(esc.polo_territorial);
  meta.appendChild(bPolo);
  body.appendChild(meta);

  const dl = document.createElement('dl');
  dl.className = 'f20-detail-dl';
  const addDef = (label: string, val: string) => {
    const box = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = val;
    box.append(dt, dd);
    dl.appendChild(box);
  };
  addDef('Bairro / Distrito', esc.bairro_distrito || 'Não informado');
  addDef('Endereço', esc.endereco || 'Não informado');
  addDef(
    'Etapas ofertadas',
    esc.etapas_ofertadas.length > 0 ? esc.etapas_ofertadas.map(formatarEtapaVitrine).join(', ') : 'Não informado',
  );
  addDef('Turnos', esc.turnos.length > 0 ? esc.turnos.join(', ') : 'Não informado');
  if (esc.horario_atendimento_secretaria) {
    addDef('Atendimento da secretaria', esc.horario_atendimento_secretaria);
  }
  body.appendChild(dl);

  const contatos = construirContatosDom(esc);
  if (contatos) body.appendChild(contatos);

  const filtrosEscola = { polo: esc.polo_territorial || '', etapa: '' };
  const marcosAplicaveis = filtrarAvisosVitrine(payloadAtual?.calendario || [], filtrosEscola).filter(
    (av) => av.etapa === null || esc.etapas_ofertadas.includes(av.etapa),
  );
  const cardapiosAplicaveis = filtrarAvisosVitrine(payloadAtual?.cardapios || [], filtrosEscola).filter(
    (av) => av.etapa === null || esc.etapas_ofertadas.includes(av.etapa),
  );

  if (marcosAplicaveis.length > 0) {
    const sec = document.createElement('div');
    sec.style.cssText = 'display:grid;gap:0.45rem;';
    const sh = document.createElement('h4');
    sh.className = 'f20-card-title';
    sh.textContent = 'Marcos de matrícula e ano letivo aplicáveis';
    sec.appendChild(sh);
    for (const av of marcosAplicaveis) sec.appendChild(criarCardAviso(av));
    body.appendChild(sec);
  }

  if (cardapiosAplicaveis.length > 0) {
    const sec = document.createElement('div');
    sec.style.cssText = 'display:grid;gap:0.45rem;';
    const sh = document.createElement('h4');
    sh.className = 'f20-card-title';
    sh.textContent = 'Cardápios vigentes aplicáveis';
    sec.appendChild(sh);
    for (const av of cardapiosAplicaveis) sec.appendChild(criarCardAviso(av));
    body.appendChild(sec);
  }

  openModal(dlg);
}

function atualizarMarcadoresMapa(escolas: VitrineEscolaPublica[], ajustarEnquadramento = true): void {
  const mapOuter = document.getElementById('comunidadeMapaOuter');
  const mapFallback = document.getElementById('comunidadeMapaFallback');
  if (mapaIndisponivel) {
    mapOuter?.classList.add('hidden');
    mapFallback?.classList.remove('hidden');
    return;
  }
  if (!window.L || !mapaComunidade || !markersLayerComunidade) {
    // Mapa ainda carregando: mantém container visível para evitar inicialização 0x0
    return;
  }
  mapOuter?.classList.remove('hidden');
  mapFallback?.classList.add('hidden');
  mapaComunidade.invalidateSize?.(false);
  markersLayerComunidade.clearLayers();
  markerByInepComunidade = new Map();

  const bounds: Array<[number, number]> = [];
  const grupos = new Map<string, { marker: any; escolasGrupo: VitrineEscolaPublica[]; popups: string[] }>();

  for (const esc of escolas) {
    if (!temCoordenadasValidas(esc)) continue;
    const lat = esc.latitude as number;
    const lng = esc.longitude as number;
    bounds.push([lat, lng]);

    const hrefTel = montarHrefTelefone(esc.telefone_institucional_publico);
    const hrefEmail = montarHrefEmail(esc.email_institucional_publico);
    const popupHtml =
      `<div class="escola-map-popup">` +
        `<strong class="escola-popup-title">${escapeHtml(esc.nome)}</strong>` +
        `<div class="escola-popup-detail">INEP: <code>${escapeHtml(esc.inep)}</code></div>` +
        `<div class="escola-popup-detail">${escapeHtml(formatarPoloProvisorioVitrine(esc.polo_territorial))}</div>` +
        (esc.bairro_distrito ? `<div class="escola-popup-detail">${escapeHtml(esc.bairro_distrito)}</div>` : '') +
        (esc.horario_atendimento_secretaria ? `<div class="escola-popup-detail">${escapeHtml(esc.horario_atendimento_secretaria)}</div>` : '') +
        (hrefTel ? `<div class="escola-popup-detail"><a href="${escapeHtml(hrefTel)}" class="f20-contact-link">Ligar: ${escapeHtml(esc.telefone_institucional_publico)}</a></div>` : '') +
        (hrefEmail ? `<div class="escola-popup-detail"><a href="${escapeHtml(hrefEmail)}" class="f20-contact-link">E-mail: ${escapeHtml(esc.email_institucional_publico)}</a></div>` : '') +
      `</div>`;

    const pixel = mapaComunidade.project([lat, lng], mapaComunidade.getZoom());
    const chave = `${Math.round(pixel.x / 46)}:${Math.round(pixel.y / 46)}`;
    let grupo = grupos.get(chave);
    if (!grupo) {
      const iconHtml = renderMarcadorEscolaHtml({
        nome: esc.nome,
        categoria: esc.categoria,
        zona: esc.zona,
        etapas: esc.etapas_ofertadas,
        modo: 'mapa',
        selecionado: esc.inep === selectedInepComunidade,
        inep: esc.inep,
      });
      const icon = window.L.divIcon({
        className: 'f20-leaflet-divicon',
        html: iconHtml,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
        popupAnchor: [0, -22],
      });
      const marker = window.L.marker([lat, lng], { icon, keyboard: true, title: esc.nome });
      grupo = { marker, escolasGrupo: [], popups: [] };
      grupos.set(chave, grupo);
    }
    grupo.escolasGrupo.push(esc);
    grupo.popups.push(popupHtml);
    markerByInepComunidade.set(esc.inep, grupo.marker);
  }

  grupos.forEach(({ marker, escolasGrupo, popups }) => {
    if (escolasGrupo.length > 1) {
      const contemSelecionada = escolasGrupo.some((e) => e.inep === selectedInepComunidade);
      const clusterIneps = escolasGrupo.map((e) => e.inep).join(',');
      const clusterLabel = `Agrupamento com ${escolasGrupo.length} unidades escolares`;
      marker.setIcon(
        window.L.divIcon({
          className: 'f20-leaflet-divicon',
          html: `<div class="escolas-agrupadas${contemSelecionada ? ' is-selected' : ''}" data-pin-label="${escapeHtml(clusterLabel)}" data-cluster-ineps="${escapeHtml(clusterIneps)}">${escolasGrupo.length}</div>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        }),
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
      marker.bindPopup(popups.join('<hr>'), obterOpcoesPopupMapa(mapaComunidade));
    } else {
      const unica = escolasGrupo[0];
      marker.bindPopup(popups[0], obterOpcoesPopupMapa(mapaComunidade));
      marker.on('click', () => {
        selectedInepComunidade = unica.inep;
        sincronizarSelecaoCardComunidade(unica.inep, true);
        sincronizarEstadoVisualMarcadoresComunidade(unica.inep);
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
              selecionarUnidadeComunidade(unica.inep, { rolarLista: true });
              marker.openPopup?.();
            }
          });
        }
      });
    }
    markersLayerComunidade.addLayer(marker);
  });

  if (ajustarEnquadramento) {
    if (bounds.length === 1) {
      mapaComunidade.setView(bounds[0], 14, { animate: false });
    } else if (bounds.length > 1) {
      mapaComunidade.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    } else {
      mapaComunidade.setView([-5.634, -35.428], 11, { animate: false });
    }
  }
}

async function inicializarMapaComunidade(): Promise<void> {
  const legendaEl = document.getElementById('comunidadeMapaLegenda');
  if (legendaEl && !legendaEl.dataset.rendered) {
    legendaEl.innerHTML = renderLegendaSimbolosEscolasHtml({ incluirRedes: false });
    legendaEl.dataset.rendered = '1';
  }
  const mapEl = document.getElementById('comunidadeMapaCanvas');
  const mapOuter = document.getElementById('comunidadeMapaOuter');
  const mapFallback = document.getElementById('comunidadeMapaFallback');
  if (!mapEl) return;

  try {
    await loadMapStack();
  } catch {
    mapaIndisponivel = true;
    mapOuter?.classList.add('hidden');
    mapFallback?.classList.remove('hidden');
    return;
  }

  if (!window.L || typeof window.L.map !== 'function') {
    mapaIndisponivel = true;
    mapOuter?.classList.add('hidden');
    mapFallback?.classList.remove('hidden');
    return;
  }

  mapaIndisponivel = false;
  if (!mapaComunidade) {
    mapOuter?.classList.remove('hidden');
    mapFallback?.classList.add('hidden');
    mapaComunidade = window.L.map(mapEl.id, {
      center: [-5.634, -35.428],
      zoom: 11,
      zoomControl: false,
      scrollWheelZoom: true,
    });
    if (typeof window.L.control?.zoom === 'function') {
      window.L.control.zoom({ position: 'bottomright' }).addTo(mapaComunidade);
    }
    tileLayerComunidade = window.L.tileLayer(obterUrlTilesComunidade(), {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    });
    tileLayerComunidade.on('tileerror', () => {
      document.getElementById('comunidadeMapaAvisoCamada')?.classList.remove('hidden');
    });
    tileLayerComunidade.on('tileload', () => {
      document.getElementById('comunidadeMapaAvisoCamada')?.classList.add('hidden');
    });
    tileLayerComunidade.addTo(mapaComunidade);
    markersLayerComunidade = window.L.layerGroup().addTo(mapaComunidade);
    vincularResponsividadePopupMapa(mapaComunidade, mapEl);
    mapaComunidade.on('zoomend', () => {
      if (ultimasEscolasComunidade.length > 0) {
        atualizarMarcadoresMapa(ultimasEscolasComunidade, false);
      }
    });
    if (!themeObserverComunidade && typeof MutationObserver !== 'undefined') {
      themeObserverComunidade = new MutationObserver(() => {
        // Troca de tema preserva zoom, centro e unidade selecionada
        tileLayerComunidade?.setUrl?.(obterUrlTilesComunidade());
      });
      themeObserverComunidade.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    }
  }
  setTimeout(() => mapaComunidade?.invalidateSize?.(), 120);
}

function renderizarConteudo(): void {
  const escolasLista = document.getElementById('comunidadeEscolasLista');
  const contagemEl = document.getElementById('comunidadeContagemEscolas');
  const calLista = document.getElementById('comunidadeCalendarioLista');
  const cardLista = document.getElementById('comunidadeCardapiosLista');
  const refBadge = document.getElementById('comunidadeDataReferencia');
  if (!escolasLista || !calLista || !cardLista) return;

  if (!payloadAtual) {
    if (refBadge) refBadge.textContent = 'Referência: indisponível';
    if (contagemEl) contagemEl.textContent = '0 unidades exibidas.';
    escolasLista.replaceChildren();
    calLista.replaceChildren();
    cardLista.replaceChildren();
    atualizarMarcadoresMapa([]);
    return;
  }

  if (refBadge) {
    refBadge.textContent = `Referência: ${formatarDataCivilBr(payloadAtual.data_referencia)} (Fortaleza)`;
  }

  const filtros = obterFiltrosAtuais();
  const escolasFiltradas = filtrarEscolasVitrine(payloadAtual.escolas, filtros);
  ultimasEscolasComunidade = escolasFiltradas;
  const filterSignature = JSON.stringify({
    f: filtros,
    n: escolasFiltradas.length,
    ids: escolasFiltradas.map((e) => e.inep),
  });
  const filtrosMudaram = filterSignature !== lastFilterSignatureComunidade;
  lastFilterSignatureComunidade = filterSignature;
  if (selectedInepComunidade && !escolasFiltradas.some((e) => e.inep === selectedInepComunidade)) {
    selectedInepComunidade = null;
  }
  const calFiltrado = filtrarAvisosVitrine(payloadAtual.calendario, { polo: filtros.polo, etapa: filtros.etapa });
  const cardFiltrado = filtrarAvisosVitrine(payloadAtual.cardapios, { polo: filtros.polo, etapa: filtros.etapa });

  if (contagemEl) {
    const n = escolasFiltradas.length;
    contagemEl.textContent = `${n} ${n === 1 ? 'unidade exibida' : 'unidades exibidas'} de ${payloadAtual.escolas.length} homologadas.`;
  }

  escolasLista.replaceChildren();
  if (escolasFiltradas.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'f20-empty-box';
    empty.textContent =
      payloadAtual.escolas.length === 0
        ? 'Nenhuma unidade escolar homologada está publicada na vitrine neste momento.'
        : 'Nenhuma unidade encontrada com os filtros selecionados.';
    escolasLista.appendChild(empty);
  } else {
    for (const esc of escolasFiltradas) {
      const card = document.createElement('article');
      const isSelected = esc.inep === selectedInepComunidade;
      card.className = `f20-card${isSelected ? ' is-selected' : ''}`;
      card.dataset.escolaInep = esc.inep;
      if (isSelected) card.setAttribute('aria-current', 'true');

      const meta = document.createElement('div');
      meta.className = 'f20-card-meta';
      const glyphWrap = document.createElement('span');
      glyphWrap.innerHTML = renderMarcadorEscolaHtml({
        nome: esc.nome,
        categoria: esc.categoria,
        zona: esc.zona,
        etapas: esc.etapas_ofertadas,
        modo: 'lista',
      });
      if (glyphWrap.firstElementChild) meta.appendChild(glyphWrap.firstElementChild);

      const bInep = document.createElement('span');
      bInep.className = 'f20-badge f20-badge--info f20-mono';
      bInep.textContent = `INEP ${esc.inep}`;
      meta.appendChild(bInep);
      if (esc.zona) {
        const bZ = document.createElement('span');
        bZ.className = 'f20-badge f20-badge--neutral';
        bZ.textContent = esc.zona;
        meta.appendChild(bZ);
      }
      const bPolo = document.createElement('span');
      bPolo.className = 'f20-badge f20-badge--warn';
      bPolo.textContent = formatarPoloProvisorioVitrine(esc.polo_territorial);
      meta.appendChild(bPolo);
      if (!temCoordenadasValidas(esc)) {
        const bSemCoord = document.createElement('span');
        bSemCoord.className = 'f20-badge f20-badge--neutral';
        bSemCoord.textContent = 'Sem coordenadas no mapa';
        meta.appendChild(bSemCoord);
      }

      const title = document.createElement('h3');
      title.className = 'f20-card-title';
      title.textContent = esc.nome;

      const endLine = document.createElement('p');
      endLine.className = 'f20-card-line';
      const partesLocal = [esc.bairro_distrito, esc.endereco].filter(Boolean);
      endLine.textContent = partesLocal.length > 0 ? partesLocal.join(' · ') : 'Localização não informada';

      const etapasLine = document.createElement('p');
      etapasLine.className = 'f20-card-line f20-card-muted';
      etapasLine.textContent =
        esc.etapas_ofertadas.length > 0
          ? `Etapas: ${esc.etapas_ofertadas.map(formatarEtapaVitrine).join(', ')}`
          : 'Etapas: não informado';

      card.append(meta, title, endLine, etapasLine);

      if (esc.horario_atendimento_secretaria) {
        const horLine = document.createElement('p');
        horLine.className = 'f20-card-line f20-card-muted';
        horLine.textContent = `Secretaria: ${esc.horario_atendimento_secretaria}`;
        card.appendChild(horLine);
      }

      const contatos = construirContatosDom(esc);
      if (contatos) card.appendChild(contatos);

      const actions = document.createElement('div');
      actions.className = 'f20-contact-list';
      const btnDetalhe = document.createElement('button');
      btnDetalhe.type = 'button';
      btnDetalhe.className = 'btn btn-primary btn-sm f20-card-action';
      btnDetalhe.textContent = 'Ver ficha e avisos';
      btnDetalhe.addEventListener('click', () => {
        selecionarUnidadeComunidade(esc.inep);
        abrirDetalheEscola(esc);
      });
      actions.appendChild(btnDetalhe);
      if (temCoordenadasValidas(esc) && !mapaIndisponivel) {
        const btnMapa = document.createElement('button');
        btnMapa.type = 'button';
        btnMapa.className = 'btn btn-secondary btn-sm f20-card-action';
        btnMapa.textContent = 'Ver no mapa';
        btnMapa.addEventListener('click', () => selecionarUnidadeComunidade(esc.inep, { focarMapa: true }));
        actions.appendChild(btnMapa);
      }
      card.appendChild(actions);

      escolasLista.appendChild(card);
    }
  }

  calLista.replaceChildren();
  if (calFiltrado.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'f20-empty-box';
    empty.textContent =
      payloadAtual.calendario.length === 0
        ? 'Nenhum marco de matrícula ou ano letivo está publicado neste momento.'
        : 'Nenhum marco encontrado para o polo ou etapa selecionados.';
    calLista.appendChild(empty);
  } else {
    for (const av of calFiltrado) calLista.appendChild(criarCardAviso(av));
  }

  cardLista.replaceChildren();
  if (cardFiltrado.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'f20-empty-box';
    empty.textContent =
      payloadAtual.cardapios.length === 0
        ? 'Nenhum cardápio está publicado para a semana vigente.'
        : 'Nenhum cardápio encontrado para o polo ou etapa selecionados.';
    cardLista.appendChild(empty);
  } else {
    for (const av of cardFiltrado) cardLista.appendChild(criarCardAviso(av));
  }

  atualizarMarcadoresMapa(escolasFiltradas, filtrosMudaram);
}

function alternarAba(tab: ComunidadeTab): void {
  abaAtiva = tab;
  const panes: Record<ComunidadeTab, string> = {
    escolas: 'paneComunidadeEscolas',
    calendario: 'paneComunidadeCalendario',
    cardapios: 'paneComunidadeCardapios',
  };
  (Object.keys(panes) as ComunidadeTab[]).forEach((k) => {
    document.getElementById(panes[k])?.classList.toggle('hidden', k !== tab);
  });
  document.querySelectorAll<HTMLButtonElement>('#comunidadeTabs [data-comunidade-tab]').forEach((btn) => {
    const sel = btn.dataset.comunidadeTab === tab;
    btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    btn.tabIndex = sel ? 0 : -1;
  });
  if (tab === 'escolas' && mapaComunidade) {
    setTimeout(() => mapaComunidade?.invalidateSize?.(), 100);
  }
}

function iniciarContagemRetry(segundos: number): void {
  limparRetryTimer();
  const atualizarBtn = document.getElementById('btnComunidadeAtualizar') as HTMLButtonElement | null;
  let restante = Math.max(1, segundos);

  const tick = () => {
    if (restante <= 0) {
      limparRetryTimer();
      if (atualizarBtn) atualizarBtn.disabled = false;
      setStatusBanner('Limite temporário encerrado. Você já pode consultar novamente.', 'warn', {
        alerta: false,
        mostrarRetry: true,
        retryDisabled: false,
        retryLabel: 'Tentar novamente',
      });
      return;
    }
    if (atualizarBtn) atualizarBtn.disabled = true;
    setStatusBanner(
      `Muitas consultas em sequência. Aguarde ${restante}s para tentar novamente.`,
      'warn',
      {
        alerta: true,
        mostrarRetry: true,
        retryDisabled: true,
        retryLabel: `Aguardar (${restante}s)`,
      },
    );
    restante--;
  };

  tick();
  retryTimer = window.setInterval(tick, 1000);
}

async function carregarVitrine(): Promise<void> {
  cancelarConsultaPendente();
  const seq = consultaSeq;
  const ctrl = new AbortController();
  consultaAbort = ctrl;

  const atualizarBtn = document.getElementById('btnComunidadeAtualizar') as HTMLButtonElement | null;
  if (atualizarBtn) atualizarBtn.disabled = true;

  payloadAtual = null;
  fecharDetalheEscola();
  atualizarOpcoesFiltro();
  renderizarConteudo();
  setStatusBanner('Consultando vitrine pública da rede escolar...', 'info');

  const res = await consultarVitrineRedeEscolarPublica({ signal: ctrl.signal });
  if (seq !== consultaSeq) return;
  consultaAbort = null;

  if (!res.ok) {
    if (res.abortado) return;
    payloadAtual = null;
    renderizarConteudo();
    if (res.status === 429) {
      iniciarContagemRetry(res.retryAfterSeconds || 60);
      return;
    }
    if (atualizarBtn) atualizarBtn.disabled = false;
    setStatusBanner(res.mensagem, 'error', {
      alerta: true,
      mostrarRetry: true,
      retryDisabled: false,
      retryLabel: 'Tentar novamente',
    });
    return;
  }

  if (atualizarBtn) atualizarBtn.disabled = false;
  payloadAtual = res.dados;
  atualizarOpcoesFiltro();
  renderizarConteudo();

  const totalItens = res.dados.escolas.length + res.dados.calendario.length + res.dados.cardapios.length;
  if (totalItens === 0) {
    setStatusBanner(
      'Consulta concluída. Nenhum registro homologado está publicado na vitrine neste momento.',
      'warn',
    );
  } else {
    setStatusBanner(
      `Vitrine atualizada: ${res.dados.escolas.length} unidade(s), ${res.dados.calendario.length} marco(s) e ${res.dados.cardapios.length} cardápio(s).`,
      'ok',
    );
  }
}

function vincularEventos(): void {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('btnComunidadeAtualizar')?.addEventListener('click', () => void carregarVitrine());
  document.getElementById('btnComunidadeTentarNovamente')?.addEventListener('click', () => void carregarVitrine());
  document.getElementById('btnFecharComunidadeDetalhe')?.addEventListener('click', fecharDetalheEscola);

  document.getElementById('comunidadeBuscaInput')?.addEventListener('input', renderizarConteudo);
  ['comunidadeFiltroBairroSelect', 'comunidadeFiltroPoloSelect', 'comunidadeFiltroEtapaSelect'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', renderizarConteudo);
  });

  document.getElementById('btnComunidadeLimparFiltros')?.addEventListener('click', () => {
    const busca = document.getElementById('comunidadeBuscaInput') as HTMLInputElement | null;
    if (busca) busca.value = '';
    ['comunidadeFiltroBairroSelect', 'comunidadeFiltroPoloSelect', 'comunidadeFiltroEtapaSelect'].forEach((id) => {
      const sel = document.getElementById(id) as HTMLSelectElement | null;
      if (sel) sel.value = '';
    });
    renderizarConteudo();
    busca?.focus();
  });

  const tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#comunidadeTabs [data-comunidade-tab]'));
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => alternarAba((btn.dataset.comunidadeTab || 'escolas') as ComunidadeTab));
    btn.addEventListener('keydown', (ev: KeyboardEvent) => {
      const nextIdx =
        ev.key === 'ArrowRight'
          ? (idx + 1) % tabBtns.length
          : ev.key === 'ArrowLeft'
            ? (idx - 1 + tabBtns.length) % tabBtns.length
            : ev.key === 'Home'
              ? 0
              : ev.key === 'End'
                ? tabBtns.length - 1
                : -1;
      if (nextIdx < 0) return;
      ev.preventDefault();
      const target = tabBtns[nextIdx];
      alternarAba((target.dataset.comunidadeTab || 'escolas') as ComunidadeTab);
      target.focus();
    });
  });

  window.addEventListener('olympos:auth-changed', () => {
    cancelarConsultaPendente();
    fecharDetalheEscola();
    limparWidgetAtendimento?.();
    payloadAtual = null;
    renderizarConteudo();
    const page = document.getElementById('page-comunidade');
    if (page && !page.classList.contains('hidden')) {
      void carregarVitrine();
    }
  });
}

function init(): void {
  vincularEventos();
  alternarAba(abaAtiva);
  const widgetHost = document.getElementById('comunidadeAtendimentoHost');
  if (isAtendimentoPublicoAtivo() && widgetHost) {
    widgetHost.classList.remove('hidden');
    void import('./comunicacao/widgetAtendimentoPublico').then((mod) => {
      limparWidgetAtendimento = mod.limparEstadoWidgetAtendimentoPublico;
      mod.mountWidgetAtendimentoPublico('comunidadeAtendimentoHost');
    });
  } else if (widgetHost) {
    widgetHost.classList.add('hidden');
    widgetHost.replaceChildren();
  }
  void inicializarMapaComunidade().then(() => {
    if (payloadAtual) {
      renderizarConteudo();
    }
  });
  void carregarVitrine();
}

export async function mount(): Promise<void> {
  vincularEventos();
  if (typeof window !== 'undefined') {
    window.OlymposViews = window.OlymposViews || {};
    window.OlymposViews.comunidade = { init };
  }
}
