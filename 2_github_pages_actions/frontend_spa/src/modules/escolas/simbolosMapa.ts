/**
 * Onda F21 (Lote 3 — UI V2): Símbolos e legenda compartilhados entre
 * `#comunidade` (vitrine pública) e `#escolas` (gestão / catálogo).
 *
 * Padrão visual:
 *  - Símbolo visível de 36 px dentro de alvo interativo de 44×44 px.
 *  - 5 categorias identificáveis + marcador neutro para categoria desconhecida.
 *  - Zona rural sinalizada com selo "R" + borda tracejada + nome acessível.
 */

export type SimboloEscolaTipo = 'escola' | 'cei' | 'apoio' | 'tecnico' | 'sede' | 'neutro';

export interface SimboloEscolaMeta {
  tipo: SimboloEscolaTipo;
  label: string;
  descricao: string;
  bg: string;
  ink: string;
  shape: 'circle' | 'rounded' | 'diamond' | 'square' | 'shield' | 'hex';
  svgPath: string;
}

export const SIMBOLOS_ESCOLA_ORDER: SimboloEscolaTipo[] = [
  'escola',
  'cei',
  'apoio',
  'tecnico',
  'sede',
  'neutro',
];

export const SIMBOLOS_ESCOLA_META: Record<SimboloEscolaTipo, SimboloEscolaMeta> = {
  escola: {
    tipo: 'escola',
    label: 'Escola',
    descricao: 'Ensino Fundamental, Médio ou EJA',
    bg: '#1E3A8A',
    ink: '#FFFFFF',
    shape: 'circle',
    svgPath:
      '<path d="M3 10l9-6 9 6v10H3V10z"/><path d="M9 20v-6h6v6"/>',
  },
  cei: {
    tipo: 'cei',
    label: 'Centro infantil',
    descricao: 'Creche / CEI (Educação Infantil)',
    bg: '#B45309',
    ink: '#FFFFFF',
    shape: 'rounded',
    svgPath:
      '<rect x="3" y="11" width="8" height="9" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/><path d="M8 11V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v7"/>',
  },
  apoio: {
    tipo: 'apoio',
    label: 'Apoio especializado',
    descricao: 'Atendimento Educacional Especializado / Inclusão',
    bg: '#6D28D9',
    ink: '#FFFFFF',
    shape: 'diamond',
    svgPath:
      '<path d="M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c1.9 0 3.2 1 4 2.2C12.8 5 14.1 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5z"/><path d="M12 9v4M10 11h4"/>',
  },
  tecnico: {
    tipo: 'tecnico',
    label: 'Ensino técnico',
    descricao: 'Formação técnica e profissional',
    bg: '#0F766E',
    ink: '#FFFFFF',
    shape: 'hex',
    svgPath:
      '<polygon points="12 2 19 6 19 18 12 22 5 18 5 6"/><circle cx="12" cy="12" r="2.5"/>',
  },
  sede: {
    tipo: 'sede',
    label: 'Sede',
    descricao: 'Sede administrativa / instituição',
    bg: '#334155',
    ink: '#FFFFFF',
    shape: 'square',
    svgPath:
      '<path d="M3 10L12 4l9 6"/><path d="M5 10h14M6 20h12M7.5 10v10M12 10v10M16.5 10v10"/>',
  },
  neutro: {
    tipo: 'neutro',
    label: 'Categoria não informada',
    descricao: 'Categoria desconhecida ou pendente de revisão',
    bg: '#475467',
    ink: '#FFFFFF',
    shape: 'circle',
    svgPath:
      '<circle cx="12" cy="12" r="6"/><path d="M12 9v3M12 15h.01"/>',
  },
};

const REDES_LEGENDA: Array<{ label: string; cor: string; ink: string }> = [
  { label: 'Municipal', cor: '#166534', ink: '#FFFFFF' },
  { label: 'Estadual', cor: '#CA8A04', ink: '#181D27' },
  { label: 'Federal', cor: '#1E40AF', ink: '#FFFFFF' },
  { label: 'Privada', cor: '#9F1239', ink: '#FFFFFF' },
];

function escHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function norm(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isZonaRural(zona?: string | null): boolean {
  return norm(zona).includes('rural');
}

export function classificarSimboloEscola(input: {
  categoria?: string | null;
  nome?: string | null;
  segmentos?: string[] | null;
  etapas?: string[] | null;
}): SimboloEscolaTipo {
  const cat = norm(input.categoria);
  const nome = norm(input.nome);
  const segs = [
    ...(Array.isArray(input.segmentos) ? input.segmentos : []),
    ...(Array.isArray(input.etapas) ? input.etapas : []),
  ].map(norm);
  const segBlob = segs.join(' ');

  if (
    /\b(cei|cmei|creche)\b/.test(cat) ||
    cat.includes('centro de educacao infantil') ||
    cat.includes('centro infantil') ||
    /\b(cei|cmei|creche)\b/.test(nome) ||
    nome.includes('centro de educacao infantil')
  ) {
    return 'cei';
  }

  if (
    nome.includes('cemai') ||
    cat.includes('apoio especializado') ||
    cat.includes('educacao especial') ||
    cat.includes('inclus') ||
    segBlob.includes('educacao especial') ||
    segBlob.includes('educacao_especial') ||
    segBlob.includes('inclus')
  ) {
    return 'apoio';
  }

  if (
    nome.includes('ifrn') ||
    cat.includes('tecnico') ||
    segBlob.includes('tecnico')
  ) {
    return 'tecnico';
  }

  if (
    nome.includes('smeb sede') ||
    cat.includes('sede administrativa') ||
    cat.includes('secretaria') ||
    cat.includes('instituicao') ||
    segBlob.includes('sede administrativa') ||
    segBlob.includes('sede')
  ) {
    return 'sede';
  }

  if (
    cat === 'escola' ||
    cat.includes('ensino fundamental') ||
    cat.includes('ensino medio') ||
    cat.includes('eja') ||
    /\b(e\.m\.|e\.e\.|colegio|escola)\b/.test(cat) ||
    segBlob.includes('anos_iniciais') ||
    segBlob.includes('anos_finais') ||
    segBlob.includes('ensino_medio') ||
    segBlob.includes('fundamental') ||
    segBlob.includes('ensino medio') ||
    segBlob.includes('eja')
  ) {
    return 'escola';
  }

  // Categoria vazia ou desconhecida sem pista explícita -> marcador neutro
  return 'neutro';
}

export function renderGlyphSvg(tipo: SimboloEscolaTipo, sizePx = 18): string {
  const meta = SIMBOLOS_ESCOLA_META[tipo] || SIMBOLOS_ESCOLA_META.neutro;
  return `<svg viewBox="0 0 24 24" width="${sizePx}" height="${sizePx}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.svgPath}</svg>`;
}

export interface RenderMarcadorEscolaOpcoes {
  nome?: string | null;
  categoria?: string | null;
  zona?: string | null;
  segmentos?: string[] | null;
  etapas?: string[] | null;
  rede?: string | null;
  corOverride?: string | null;
  modo?: 'mapa' | 'lista';
  selecionado?: boolean;
  inep?: string | null;
  id?: string | null;
}

export function renderMarcadorEscolaHtml(opcoes: RenderMarcadorEscolaOpcoes): string {
  const tipo = classificarSimboloEscola(opcoes);
  const meta = SIMBOLOS_ESCOLA_META[tipo];
  const rural = isZonaRural(opcoes.zona);
  const zonaLabel = rural ? 'Zona Rural' : 'Zona Urbana';
  const nome = String(opcoes.nome || meta.label).trim();
  const modo = opcoes.modo === 'lista' ? 'lista' : 'mapa';
  const cor = opcoes.corOverride ? String(opcoes.corOverride) : meta.bg;
  const ink = cor.toUpperCase() === '#FACC15' ? '#181D27' : meta.ink;
  const shapeClass = `is-shape-${meta.shape}`;
  const ruralClass = rural ? ' is-rural' : '';
  const selectedClass = opcoes.selecionado ? ' is-selected' : '';
  const ruralBadge = rural
    ? '<span class="ol-school-pin-rural-badge" aria-hidden="true">R</span>'
    : '';
  const dataCat = opcoes.categoria ? ` data-cat="${escHtml(opcoes.categoria)}"` : '';
  const dataRede = opcoes.rede ? ` data-rede="${escHtml(opcoes.rede)}"` : '';
  const dataInep = opcoes.inep ? ` data-inep="${escHtml(opcoes.inep)}"` : '';
  const dataId = opcoes.id ? ` data-escola-id="${escHtml(opcoes.id)}"` : '';
  const ariaLabel = `${nome} — ${meta.label}, ${zonaLabel}${opcoes.selecionado ? ' (selecionada)' : ''}`;

  if (modo === 'lista') {
    return (
      `<span class="ol-school-pin-glyph is-compact ${shapeClass}${ruralClass}"` +
      ` data-simbolo-tipo="${tipo}" data-zona="${rural ? 'Rural' : 'Urbana'}"${dataCat}${dataRede}` +
      ` role="img" aria-label="${escHtml(meta.label + ', ' + zonaLabel)}"` +
      ` style="--pin-bg:${escHtml(cor)};--pin-ink:${escHtml(ink)};">` +
      renderGlyphSvg(tipo, 15) +
      ruralBadge +
      '</span>'
    );
  }

  return (
    `<div class="ol-school-pin-hit${selectedClass}"` +
    ` data-simbolo-tipo="${tipo}" data-zona="${rural ? 'Rural' : 'Urbana'}"` +
    ` data-pin-label="${escHtml(ariaLabel)}" data-pin-pressed="${opcoes.selecionado ? 'true' : 'false'}"${dataCat}${dataRede}${dataInep}${dataId}>` +
    `<span class="ol-school-pin-glyph ${shapeClass}${ruralClass}" style="--pin-bg:${escHtml(cor)};--pin-ink:${escHtml(ink)};">` +
    renderGlyphSvg(tipo, 18) +
    ruralBadge +
    '</span>' +
    '</div>'
  );
}

export function renderLegendaSimbolosEscolasHtml(opcoes?: { incluirRedes?: boolean }): string {
  const itens = SIMBOLOS_ESCOLA_ORDER.map((tipo) => {
    const meta = SIMBOLOS_ESCOLA_META[tipo];
    return (
      `<span class="ol-school-legend-item" role="listitem">` +
      `<span class="ol-school-pin-glyph is-legend is-shape-${meta.shape}" style="--pin-bg:${meta.bg};--pin-ink:${meta.ink};" aria-hidden="true">${renderGlyphSvg(tipo, 14)}</span>` +
      `<span class="ol-school-legend-text"><strong>${escHtml(meta.label)}</strong><small>${escHtml(meta.descricao)}</small></span>` +
      `</span>`
    );
  }).join('');

  const ruralItem =
    '<span class="ol-school-legend-item" role="listitem">' +
    '<span class="ol-school-pin-glyph is-legend is-shape-circle is-rural" style="--pin-bg:#334155;--pin-ink:#FFFFFF;" aria-hidden="true">' +
    renderGlyphSvg('escola', 12) +
    '<span class="ol-school-pin-rural-badge">R</span></span>' +
    '<span class="ol-school-legend-text"><strong>Zona rural (R)</strong><small>Borda tracejada e selo R acessível</small></span>' +
    '</span>';

  const redesRow = opcoes?.incluirRedes
    ? '<div class="ol-school-legend-redes" aria-label="Cores por rede na gestão interna">' +
      '<span class="ol-map-legend-label">Rede (gestão interna):</span>' +
      REDES_LEGENDA.map(
        (r) =>
          `<span class="ol-map-legend-item"><span class="ol-map-dot" style="background:${r.cor};border:1px solid ${r.ink === '#181D27' ? '#475467' : 'transparent'};"></span>${escHtml(r.label)}</span>`,
      ).join('') +
      '</div>'
    : '';

  return (
    `<div class="ol-school-legend-grid" role="list" aria-label="Legenda de símbolos das unidades escolares">` +
    `${itens}${ruralItem}` +
    `</div>${redesRow}`
  );
}
