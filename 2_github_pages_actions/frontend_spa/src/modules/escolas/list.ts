/**
 * Hub Olympos V5.9 — Submódulo Escolas: Dados, Sanitização e Listagem/KPIs/Tabela
 */
import type { EscolaSeedRecord } from '../../data/escolasCearaMirim';

export const STORAGE_KEY = 'olympos_escolas_municipais';
export const CATEGORIAS_INSTITUCIONAIS = ['Escola', 'Centro de Educação Infantil', 'Instituição'] as const;
export const BOUNDS_CEARA_MIRIM = { minLat: -5.75, maxLat: -5.46, minLng: -35.6, maxLng: -35.21 };

let escolasPublicasVitrine: EscolaSeedRecord[] = [];

export function isModoInternoEscolas(): boolean {
  if (typeof window === 'undefined') return false;
  const app = window.OlymposApp;
  if (app && typeof app.getSession === 'function') {
    const sess = app.getSession();
    return Boolean(sess && (sess.perfil || sess.profile));
  }
  const rbac = (window as any).OlymposRbac;
  if (rbac && typeof rbac.getContextoAtual === 'function') {
    const ctx = rbac.getContextoAtual();
    return Boolean(ctx && ctx.autenticado && ctx.ativo !== false);
  }
  return false;
}

export function definirEscolasPublicasVitrine(lista: EscolaSeedRecord[]): void {
  escolasPublicasVitrine = Array.isArray(lista) ? lista.slice() : [];
}

export function limparEscolasPublicasVitrine(): void {
  escolasPublicasVitrine = [];
}

export function limparArmazenamentoInternoEscolas(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('olympos_escolas_ceara_mirim_v1');
    localStorage.removeItem('olympos_escolas_ceara_mirim');
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined') {
      (window as any).BANCO_SEMENTE_ESCOLAS = undefined;
    }
  } catch {
    // ignore
  }
}

export interface EscolasState {
  activeCategoryFilter: string;
  activeZonaFilter: string;
  activeRedeFilter: string;
  activeSegmentFilter: string;
  activeSegmentsMulti: string[];
  currentSearchTerm: string;
  sortModeEscolas: string;
  paginaTabelaAtual: number;
  itensTabelaPorPagina: number;
  supabaseInicialCarregado: boolean;
}

export const escolasState: EscolasState = {
  activeCategoryFilter: 'todas',
  activeZonaFilter: 'todas',
  activeRedeFilter: 'todas',
  activeSegmentFilter: 'todos',
  activeSegmentsMulti: [],
  currentSearchTerm: '',
  sortModeEscolas: 'nome_asc',
  paginaTabelaAtual: 1,
  itensTabelaPorPagina: 15,
  supabaseInicialCarregado: false
};

export function escapeHtml(str: unknown): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function podeEditar(): boolean {
  return Boolean(window.OlymposApp && typeof window.OlymposApp.podeEditarMapa === 'function' && window.OlymposApp.podeEditarMapa());
}

export function estaEmCearaMirim(lat: unknown, lng: unknown): boolean {
  const nLat = parseFloat(String(lat));
  const nLng = parseFloat(String(lng));
  if (isNaN(nLat) || isNaN(nLng)) return false;
  return (
    nLat >= BOUNDS_CEARA_MIRIM.minLat &&
    nLat <= BOUNDS_CEARA_MIRIM.maxLat &&
    nLng >= BOUNDS_CEARA_MIRIM.minLng &&
    nLng <= BOUNDS_CEARA_MIRIM.maxLng
  );
}

export function normalizarCategoriaInstitucional(cat: unknown, nome?: unknown): string {
  const c = String(cat || '').trim();
  const cLow = c.toLowerCase();
  const nLow = String(nome || '').trim().toLowerCase();

  if (
    c === 'Instituição' ||
    cLow === 'instituicao' ||
    cLow.includes('institui') ||
    cLow.includes('sede') ||
    nLow.includes('smeb sede') ||
    nLow.includes('secretaria') ||
    nLow.includes('ifrn')
  ) {
    return 'Instituição';
  }

  if (
    c === 'Centro de Educação Infantil' ||
    c === 'Educação Infantil' ||
    c === 'Educação Infantil (CEI)' ||
    cLow === 'cei' ||
    cLow === 'cmei' ||
    cLow === 'creche' ||
    /^c\.?e\.?i\.?\b/i.test(nLow) ||
    /^cmei\b/i.test(nLow) ||
    nLow.includes('centro de educação infantil')
  ) {
    return 'Centro de Educação Infantil';
  }

  return 'Escola';
}

export function normalizarSegmentosDeCategoria(cat: unknown, nome?: unknown): string[] {
  const catInst = normalizarCategoriaInstitucional(cat, nome);
  const cLow = String(cat || '').toLowerCase();

  if (catInst === 'Centro de Educação Infantil') return ['Ed. Infantil'];
  if (catInst === 'Instituição') {
    if (String(nome || '').toLowerCase().includes('ifrn')) return ['Ensino Médio', 'Ensino Técnico'];
    return ['Sede Administrativa'];
  }
  if (cLow.includes('especial')) return ['Educação Especial'];
  if (cLow.includes('medio') || cLow.includes('médio')) return ['Ensino Médio'];
  return ['Ens. Fundamental I', 'Ens. Fundamental II'];
}

export function obterCorPorCategoria(categoria: unknown, zona: unknown, nome?: unknown): string {
  const catInst = normalizarCategoriaInstitucional(categoria, nome);
  const zon = String(zona || '').toLowerCase();
  if (catInst === 'Instituição') return '#D4AF37';
  if (catInst === 'Centro de Educação Infantil') return '#F59E0B';
  if (zon.includes('rural')) return '#10B981';
  return '#38BDF8';
}

export function obterIconePorCategoria(categoria: unknown, zona: unknown, nome?: unknown): string {
  const catInst = normalizarCategoriaInstitucional(categoria, nome);
  const zon = String(zona || '').toLowerCase();
  if (catInst === 'Instituição') return '★';
  if (catInst === 'Centro de Educação Infantil') return 'C';
  if (zon.includes('rural')) return 'R';
  return 'U';
}

export function obterCorPorRedeECategoria(rede: unknown, _categoria?: unknown, zona?: unknown, _nome?: unknown): string {
  const r = String(rede || 'Municipal').toLowerCase();
  const isRural = String(zona || 'Urbana').toLowerCase().includes('rural');
  if (r === 'estadual') return isRural ? '#EA580C' : '#FACC15';
  if (r === 'federal') return isRural ? '#1E40AF' : '#38BDF8';
  if (r === 'privada') return isRural ? '#EC4899' : '#EF4444';
  return isRural ? '#166534' : '#22C55E';
}

export function obterIconePorRedeECategoria(
  _rede: unknown,
  categoria: unknown,
  _zona: unknown,
  nome: unknown,
  segmentos?: unknown[]
): string {
  const nLow = String(nome || '').toLowerCase();
  if (nLow.includes('smeb sede') || nLow.includes('cemai')) return '★';

  let segs = Array.isArray(segmentos) ? segmentos.map(String) : [];
  if (segs.length === 0) segs = normalizarSegmentosDeCategoria(categoria, nome);

  const validSegs = segs.filter((s) => !s.includes('Sede') && !s.includes('Especial'));
  if (validSegs.length > 1) return 'X';
  if (validSegs.length === 1) {
    const s = validSegs[0].toLowerCase();
    if (s.includes('infantil') || s.includes('creche') || s.includes('cei')) return 'C';
    if (s.includes('fundamental i') || s.includes('anos iniciais')) return 'I';
    if (s.includes('fundamental ii') || s.includes('anos finais')) return 'II';
    if (s.includes('médio') || s.includes('medio') || s.includes('técnico') || s.includes('tecnico')) return 'M';
  }

  const catInst = normalizarCategoriaInstitucional(categoria, nome);
  if (catInst === 'Centro de Educação Infantil') return 'C';
  if (catInst === 'Instituição') return '★';
  return 'I';
}

const MAP_GLYPHS_SVGS: Record<string, string> = {
  cei: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="8" height="9" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/><path d="M8 11V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v7"/><circle cx="12" cy="7.5" r="1"/></svg>',
  inst_sede: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10L12 4l9 6"/><path d="M5 10h14M6 20h12M7.5 10v10M12 10v10M16.5 10v10"/></svg>',
  inst_especial: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c1.9 0 3.2 1 4 2.2C12.8 5 14.1 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5z"/><path d="M12 9v4M10 11h4"/></svg>',
  inst_tecnico: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  inst_generic: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="11" r="2.2"/></svg>',
  seg_infantil: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c2 2.5 4 4.5 4 7a4 4 0 0 1-8 0c0-2.5 2-4.5 4-7z"/><path d="M12 14v7M8 18h8"/></svg>',
  seg_fund1: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M12 7v6"/></svg>',
  seg_fund2: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M10 7v6M14 7v6"/></svg>',
  seg_medio: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
  seg_eja: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 8.5 8.5A9 9 0 1 1 12 3z"/><path d="M15 7h4M17 5v4"/></svg>',
  seg_especial: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-4-8.5-8.5A5 5 0 0 1 12 6.5a5 5 0 0 1 8.5 6C18.5 17 12 21 12 21z"/></svg>',
  seg_tecnico: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 19 6 19 18 12 22 5 18 5 6"/><circle cx="12" cy="12" r="2.5"/></svg>',
  combo_infantil_fund1: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10l9-6 9 6v10H3V10z"/><circle cx="9.5" cy="14" r="1.5"/><path d="M14.5 12v4"/></svg>',
  combo_infantil_fund1_fund2: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16M6 15h12M8 10h8M10 5h4"/></svg>',
  combo_fund1_fund2: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/><path d="M7 9v6M17 9v6"/></svg>',
  combo_fund2_medio: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-4 9 4-9 4-9-4z"/><path d="M7 13v5h10v-5"/><path d="M10 15.5h4"/></svg>',
  combo_eja_fund1_fund2: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4a5 5 0 0 0 6 7A7 7 0 1 1 9 4z"/><path d="M14 14h7v6h-7z"/></svg>',
  combo_multi: '<svg viewBox="0 0 24 24" width="__SZ__" height="__SZ__" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>'
};

function normalizarChaveSegmento(seg: string): string {
  const s = String(seg || '').toLowerCase();
  if (s.includes('sede')) return 'sede';
  if (s.includes('especial') || s.includes('inclus')) return 'especial';
  if (s.includes('infantil') || s.includes('creche') || s.includes('cei')) return 'infantil';
  if (s.includes('fundamental ii') || s.includes('anos finais')) return 'fund2';
  if (s.includes('fundamental i') || s.includes('anos iniciais')) return 'fund1';
  if (s.includes('técnico') || s.includes('tecnico')) return 'tecnico';
  if (s.includes('médio') || s.includes('medio')) return 'medio';
  if (s.includes('eja')) return 'eja';
  return 'fund1';
}

function resolverGlyphKeyEscola(escola: EscolaSeedRecord, catInst: string, segmentos: string[]): { key: string; sig: string } {
  const nLow = String((escola && escola.nome) || '').toLowerCase();
  if (catInst === 'Centro de Educação Infantil') return { key: 'cei', sig: 'cei' };
  if (nLow.includes('smeb sede') || segmentos.some((s) => s.toLowerCase().includes('sede'))) {
    return { key: 'inst_sede', sig: 'inst_sede' };
  }
  if (nLow.includes('cemai') || (catInst === 'Instituição' && segmentos.some((s) => s.toLowerCase().includes('especial')))) {
    return { key: 'inst_especial', sig: 'inst_especial' };
  }
  if (catInst === 'Instituição') {
    if (segmentos.some((s) => { const l = s.toLowerCase(); return l.includes('técnico') || l.includes('tecnico'); })) {
      return { key: 'inst_tecnico', sig: 'inst_tecnico' };
    }
    return { key: 'inst_generic', sig: 'inst_generic' };
  }

  const uniq: string[] = [];
  segmentos.forEach((s) => {
    const k = normalizarChaveSegmento(s);
    if (uniq.indexOf(k) === -1) uniq.push(k);
  });
  uniq.sort();
  const sig = uniq.join('+');

  if (uniq.length <= 1) {
    const single = uniq[0] || 'fund1';
    return { key: `seg_${single}`, sig: sig || 'fund1' };
  }
  if (sig === 'fund1+infantil') return { key: 'combo_infantil_fund1', sig };
  if (sig === 'fund1+fund2+infantil') return { key: 'combo_infantil_fund1_fund2', sig };
  if (sig === 'fund1+fund2') return { key: 'combo_fund1_fund2', sig };
  if (sig === 'fund2+medio') return { key: 'combo_fund2_medio', sig };
  if (sig === 'eja+fund1+fund2') return { key: 'combo_eja_fund1_fund2', sig };
  return { key: 'combo_multi', sig };
}

export function obterIconeEscola(escola: EscolaSeedRecord, sizePx?: number): string {
  const esc = escola || {};
  const redeRaw = String(esc.rede || 'Municipal').trim();
  const redeNorm = ['Municipal', 'Estadual', 'Federal', 'Privada'].includes(redeRaw) ? redeRaw : 'Municipal';
  const zonaNorm = String(esc.zona || 'Urbana').toLowerCase().includes('rural') ? 'Rural' : 'Urbana';
  const catInst = normalizarCategoriaInstitucional(esc.categoria, esc.nome);
  const segs = Array.isArray(esc.segmentos) && esc.segmentos.length > 0 ? esc.segmentos.map(String) : normalizarSegmentosDeCategoria(catInst, esc.nome);

  const cor = obterCorPorRedeECategoria(redeNorm, catInst, zonaNorm, esc.nome);
  const ink = cor === '#FACC15' ? '#1E293B' : '#FFFFFF';
  const sz = typeof sizePx === 'number' && sizePx >= 18 && sizePx <= 32 ? sizePx : 28;
  const svgSz = Math.max(12, Math.round(sz * 0.54));

  const resolved = resolverGlyphKeyEscola(esc, catInst, segs);
  const rawSvg = MAP_GLYPHS_SVGS[resolved.key] || MAP_GLYPHS_SVGS.seg_fund1;
  const svgHtml = rawSvg.replace(/__SZ__/g, String(svgSz));

  const radius = catInst === 'Centro de Educação Infantil' ? '8px' : catInst === 'Instituição' ? '6px' : '50%';
  const borderStyle = zonaNorm === 'Rural' ? `border: 2px dashed #FFFFFF; outline: 1.5px solid ${cor};` : 'border: 2.5px solid #FFFFFF;';
  const ringShadow = catInst === 'Instituição' ? 'box-shadow: 0 0 0 1.5px #D4AF37, 0 2px 6px rgba(0,0,0,0.4);' : 'box-shadow: 0 2px 6px rgba(0,0,0,0.38);';

  const titleText = escapeHtml(`${catInst} • ${redeNorm} (${zonaNorm}) — ${segs.join(', ')}`);
  return `<div class="escola-marker-badge" data-cat="${escapeHtml(catInst)}" data-rede="${escapeHtml(redeNorm)}" data-zona="${escapeHtml(zonaNorm)}" data-combo="${escapeHtml(resolved.sig)}" title="${titleText}" style="background:${cor}; width:${sz}px; height:${sz}px; border-radius:${radius}; ${borderStyle} ${ringShadow} color:${ink}; cursor:pointer;">${svgHtml}</div>`;
}

export function sanitizarRegistroEscola(esc: any): EscolaSeedRecord {
  if (!esc) return esc;
  const copia: EscolaSeedRecord = Object.assign({}, esc);

  if (typeof copia.nome === 'string' && copia.nome.includes('CMEI')) {
    copia.nome = copia.nome.replace(/\bCMEI\b/g, 'CEI');
  }
  if (!copia.rede || !['Municipal', 'Estadual', 'Federal', 'Privada'].includes(String(copia.rede))) {
    copia.rede = 'Municipal';
  }

  const catAntiga = copia.categoria;
  copia.categoria = normalizarCategoriaInstitucional(catAntiga, copia.nome);

  if (!Array.isArray(copia.segmentos) || copia.segmentos.length === 0) {
    copia.segmentos = normalizarSegmentosDeCategoria(catAntiga, copia.nome);
  }

  const corEsperada = obterCorPorRedeECategoria(copia.rede, copia.categoria, copia.zona, copia.nome);
  const iconeEsperado = obterIconePorRedeECategoria(copia.rede, copia.categoria, copia.zona, copia.nome, copia.segmentos);

  if (copia.categoria === 'Escola' && Array.isArray(copia.segmentos) && copia.segmentos.length > 1) {
    if (copia.icone === 'C') copia.icone = iconeEsperado;
    if (copia.cor === '#F59E0B') copia.cor = corEsperada;
  }

  copia.cor = copia.cor || corEsperada;
  copia.icone = copia.icone || iconeEsperado;
  copia.diretor = String(copia.diretor || '').trim();

  if (!copia.diretor && typeof window !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)) {
    const nomeNormEsc = String(copia.nome || '').toLowerCase().trim();
    const sementeMatch = window.BANCO_SEMENTE_ESCOLAS.find((s: any) => {
      if (!s || !s.diretor) return false;
      if (copia.id && s.id === copia.id) return true;
      if (copia.inep && s.inep && String(s.inep) === String(copia.inep)) return true;
      return nomeNormEsc && String(s.nome || '').toLowerCase().trim() === nomeNormEsc;
    });
    if (sementeMatch && sementeMatch.diretor) copia.diretor = String(sementeMatch.diretor).trim();
  }

  return copia;
}

export function garantirBancoInicial(): void {
  if (!isModoInternoEscolas()) return;
  try {
    const gravado = localStorage.getItem(STORAGE_KEY);
    if (!gravado || gravado === '[]') {
      const legado = localStorage.getItem('olympos_escolas_ceara_mirim_v1') || localStorage.getItem('olympos_escolas_ceara_mirim');
      if (legado && legado !== '[]') {
        try {
          const arrLeg = JSON.parse(legado);
          if (Array.isArray(arrLeg) && arrLeg.length > 0) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(arrLeg.filter(Boolean).map(sanitizarRegistroEscola)));
            return;
          }
        } catch {
          // ignora legado inválido
        }
      }
      const semente = typeof window.BANCO_SEMENTE_ESCOLAS !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)
        ? window.BANCO_SEMENTE_ESCOLAS.map(sanitizarRegistroEscola)
        : [];
      if (semente.length > 0) localStorage.setItem(STORAGE_KEY, JSON.stringify(semente));
    } else {
      try {
        const arr = JSON.parse(gravado);
        if (Array.isArray(arr)) {
          const antesStr = JSON.stringify(arr);
          const depoisStr = JSON.stringify(arr.filter(Boolean).map(sanitizarRegistroEscola));
          if (antesStr !== depoisStr) localStorage.setItem(STORAGE_KEY, depoisStr);
        }
      } catch (eMig) {
        console.warn('[EscolasView] Erro na auto-migração de escolas:', eMig);
      }
    }
  } catch (e) {
    console.warn('[EscolasView] LocalStorage inacessível:', e);
  }
}

export function obterEscolas(): EscolaSeedRecord[] {
  if (!isModoInternoEscolas()) {
    return escolasPublicasVitrine.slice();
  }
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('olympos_escolas_ceara_mirim_v1') ||
      localStorage.getItem('olympos_escolas_ceara_mirim');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) return arr.filter(Boolean).map(sanitizarRegistroEscola);
    }
  } catch (e) {
    console.warn('[EscolasView] Erro ao ler escolas do localStorage:', e);
  }
  if (typeof window.BANCO_SEMENTE_ESCOLAS !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)) {
    return window.BANCO_SEMENTE_ESCOLAS.slice();
  }
  return [];
}

export function salvarEscolas(arr: EscolaSeedRecord[]): boolean {
  if (!isModoInternoEscolas()) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
    return true;
  } catch (e) {
    console.error('[EscolasView] Erro ao salvar escolas:', e);
    window.OlymposApp?.showToast?.('Erro ao salvar dados no armazenamento local.', true);
    return false;
  }
}

export function obterEscolasFiltradas(): EscolaSeedRecord[] {
  const todas = obterEscolas();
  const termo = (escolasState.currentSearchTerm || '').trim().toLowerCase();
  const filtroCat = String(escolasState.activeCategoryFilter || 'todas').toLowerCase();
  const filtroZona = String(escolasState.activeZonaFilter || 'todas').toLowerCase();
  const filtroRede = escolasState.activeRedeFilter;
  const filtroSeg = escolasState.activeSegmentFilter;
  const termoAlt = termo === 'cmei' ? 'cei' : termo === 'cei' ? 'cmei' : null;

  return todas.filter((item) => {
    const catInst = normalizarCategoriaInstitucional(item.categoria, item.nome);
    const catLow = catInst.toLowerCase();
    const zon = String(item.zona || 'Urbana').toLowerCase();
    const rede = String(item.rede || 'Municipal');
    const segmentos =
      Array.isArray(item.segmentos) && item.segmentos.length > 0
        ? item.segmentos.map(String)
        : normalizarSegmentosDeCategoria(catInst, item.nome);

    const filtroSegMulti = Array.isArray(escolasState.activeSegmentsMulti) ? escolasState.activeSegmentsMulti : [];
    if (filtroRede && filtroRede !== 'todas' && rede.toLowerCase() !== filtroRede.toLowerCase()) return false;
    if (filtroSegMulti.length > 0) {
      const segsLower = segmentos.map((s) => s.toLowerCase());
      const hasAny = filtroSegMulti.some((sel) => segsLower.includes(String(sel).toLowerCase()));
      if (!hasAny) return false;
    } else if (filtroSeg && filtroSeg !== 'todos' && !segmentos.some((s) => s.toLowerCase() === filtroSeg.toLowerCase())) {
      return false;
    }

    if (filtroCat && filtroCat !== 'todas') {
      if (filtroCat === 'escola' || filtroCat === 'escolas') {
        if (catInst !== 'Escola') return false;
      } else if (filtroCat === 'cei' || filtroCat === 'cmei' || filtroCat === 'centro de educação infantil') {
        if (catInst !== 'Centro de Educação Infantil') return false;
      } else if (filtroCat === 'instituicao' || filtroCat === 'instituição' || filtroCat === 'sede') {
        if (catInst !== 'Instituição') return false;
      } else if (filtroCat === 'urbana') {
        if (zon !== 'urbana') return false;
      } else if (filtroCat === 'rural') {
        if (zon !== 'rural') return false;
      }
    }

    if (filtroZona && filtroZona !== 'todas' && zon !== filtroZona) return false;

    if (termo) {
      const modoInterno = isModoInternoEscolas();
      const blobMatch =
        String(item.nome || '').toLowerCase().includes(termo) ||
        String(item.bairroDistrito || '').toLowerCase().includes(termo) ||
        String(item.endereco || '').toLowerCase().includes(termo) ||
        String(item.inep || '').toLowerCase().includes(termo) ||
        (modoInterno && String(item.diretor || '').toLowerCase().includes(termo)) ||
        rede.toLowerCase().includes(termo) ||
        segmentos.join(' ').toLowerCase().includes(termo) ||
        catLow.includes(termo);
      const altMatch = termoAlt ? String(item.nome || '').toLowerCase().includes(termoAlt) || catLow.includes(termoAlt) : false;
      if (!blobMatch && !altMatch) return false;
    }

    return true;
  });
}

export function renderizarKpis(): void {
  const todas = obterEscolas();
  let totalMunicipal = 0;
  let urbanasMun = 0;
  let ruraisMun = 0;
  let ceisMun = 0;
  let estaduais = 0;
  let federais = 0;
  let privadas = 0;

  todas.forEach((item) => {
    const rede = String(item.rede || 'Municipal').toLowerCase();
    const catInst = normalizarCategoriaInstitucional(item.categoria, item.nome);
    const zon = String(item.zona || '').toLowerCase();

    if (rede === 'estadual') estaduais++;
    else if (rede === 'federal') federais++;
    else if (rede === 'privada') privadas++;
    else {
      totalMunicipal++;
      if (catInst === 'Centro de Educação Infantil') ceisMun++;
      else if (zon === 'rural') ruraisMun++;
      else urbanasMun++;
    }
  });

  const setNum = (id: string, val: number) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setNum('kpiEscolasTotal', totalMunicipal);
  setNum('kpiEscolasUrbanas', urbanasMun);
  setNum('kpiEscolasRurais', ruraisMun);
  const elCeis = document.getElementById('kpiEscolasCeis') || document.getElementById('kpiEscolasCmeis');
  if (elCeis) elCeis.textContent = String(ceisMun);
  setNum('kpiEscolasEstaduais', estaduais);
  setNum('kpiEscolasFederais', federais);
  setNum('kpiEscolasPrivadas', privadas);
}

export function ordenarListaEscolas(lista: EscolaSeedRecord[]): EscolaSeedRecord[] {
  const modoInterno = isModoInternoEscolas();
  const modoRaw = String(escolasState.sortModeEscolas || 'nome_asc');
  const modo = !modoInterno && modoRaw === 'diretor_asc' ? 'nome_asc' : modoRaw;
  const cmp = (a: unknown, b: unknown) =>
    String(a || '').localeCompare(String(b || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
  const copia = lista.slice();
  copia.sort((a, b) => {
    if (modo === 'nome_desc') return cmp(b.nome, a.nome);
    if (modo === 'rede_asc') return cmp(a.rede || 'Municipal', b.rede || 'Municipal') || cmp(a.nome, b.nome);
    if (modo === 'rede_desc') return cmp(b.rede || 'Municipal', a.rede || 'Municipal') || cmp(a.nome, b.nome);
    if (modo === 'segmentos_asc') return cmp((a.segmentos || []).join(', '), (b.segmentos || []).join(', ')) || cmp(a.nome, b.nome);
    if (modo === 'segmentos_desc') return cmp((b.segmentos || []).join(', '), (a.segmentos || []).join(', ')) || cmp(a.nome, b.nome);
    if (modo === 'zona_asc') return cmp(a.zona || 'Urbana', b.zona || 'Urbana') || cmp(a.nome, b.nome);
    if (modo === 'zona_desc') return cmp(b.zona || 'Urbana', a.zona || 'Urbana') || cmp(a.nome, b.nome);
    if (modo === 'bairro_asc') return cmp(a.bairroDistrito || '', b.bairroDistrito || '') || cmp(a.nome, b.nome);
    if (modo === 'bairro_desc') return cmp(b.bairroDistrito || '', a.bairroDistrito || '') || cmp(a.nome, b.nome);
    if (modo === 'diretor_asc') return cmp(a.diretor || '', b.diretor || '') || cmp(a.nome, b.nome);
    return cmp(a.nome, b.nome);
  });
  return copia;
}

export function atualizarIndicadoresSortEscolas(): void {
  const tbl = document.getElementById('tabelaEscolas');
  if (!tbl) return;
  const [activeCol, dirRaw] = String(escolasState.sortModeEscolas || 'nome_asc').split('_');
  const activeDir = dirRaw === 'desc' ? 'descending' : 'ascending';
  tbl.querySelectorAll<HTMLElement>('th[data-escola-sort]').forEach((th) => {
    const col = th.getAttribute('data-escola-sort');
    const ind = th.querySelector('.th-sort-indicator');
    if (col === activeCol) {
      th.setAttribute('aria-sort', activeDir);
      if (ind) ind.textContent = activeDir === 'ascending' ? '▲' : '▼';
    } else {
      th.setAttribute('aria-sort', 'none');
      if (ind) ind.textContent = '↕';
    }
  });
}

export function renderizarTabela(): void {
  const tbody = document.getElementById('tabelaEscolasBody');
  const contagem = document.getElementById('escolasContagemExibida');
  const pagBar = document.getElementById('escolasPaginacaoBar');
  if (!tbody) return;

  const lista = ordenarListaEscolas(obterEscolasFiltradas());
  atualizarIndicadoresSortEscolas();
  const totalAcervo = obterEscolas().length;

  if (lista.length === 0) {
    if (contagem) contagem.textContent = `Exibindo 0 de ${totalAcervo} unidades cadastradas`;
    if (pagBar) pagBar.classList.add('hidden');
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center" style="padding: 32px;">Nenhuma unidade escolar encontrada com os filtros aplicados.</td></tr>';
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(lista, escolasState.paginaTabelaAtual, escolasState.itensTabelaPorPagina)
      : { items: lista, paginaAtual: 1, totalPaginas: 1, totalItens: lista.length, inicio: 1, fim: lista.length };
  escolasState.paginaTabelaAtual = pag.paginaAtual;

  if (contagem) {
    contagem.textContent = `${pag.inicio}–${pag.fim} de ${lista.length} ${lista.length === 1 ? "escola" : "escolas"}`;
  }

  const canEdit = podeEditar();
  const modoInterno = isModoInternoEscolas();
  const sortSel = document.getElementById('escolaSortSelect') as HTMLSelectElement | null;
  if (sortSel) {
    const optDir = sortSel.querySelector<HTMLOptionElement>('option[value="diretor_asc"]');
    if (optDir) {
      optDir.hidden = !modoInterno;
      optDir.disabled = !modoInterno;
    }
    if (!modoInterno && sortSel.value === 'diretor_asc') {
      sortSel.value = 'nome_asc';
      escolasState.sortModeEscolas = 'nome_asc';
    }
  }
  let html = '';
  const mapaDisponivel = Boolean(document.getElementById('mapaEscolasCearaMirim'));
  pag.items.forEach((escola: EscolaSeedRecord) => {
    const lat = parseFloat(String(escola.lat));
    const lng = parseFloat(String(escola.lng));
    const rede = String(escola.rede || 'Municipal');
    const catInst = normalizarCategoriaInstitucional(escola.categoria, escola.nome);
    const redeClass = `pill-rede-${rede.toLowerCase()}`;
    const segmentos =
      Array.isArray(escola.segmentos) && escola.segmentos.length > 0
        ? escola.segmentos.map(String)
        : normalizarSegmentosDeCategoria(catInst, escola.nome);
    const segsHtml = segmentos.map((s) => `<span class="pill-segmento">${escapeHtml(s)}</span>`).join('');
    const iconBadgeHtml = obterIconeEscola(escola, 22);
    const icPinRow = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('mapPin') : '';
    const icEditRow = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('edit') : '';
    const icTrashRow = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('trash') : '';
    const diretorMeta = modoInterno && escola.diretor ? ` • Gestor(a): ${escapeHtml(escola.diretor)}` : '';
    const acaoFichaHtml = modoInterno
      ? `<button type="button" class="btn btn-primary btn-mini" title="Abrir Ficha Escola 360" onclick="window.OlymposViews.escolas.abrirFicha360('${escapeHtml(escola.id)}')">Ficha 360</button>`
      : `<button type="button" class="btn btn-primary btn-mini" title="Abrir Ficha pública" onclick="window.OlymposViews.escolas.abrirFichaPublica('${escapeHtml(escola.inep || '')}')">Ficha pública</button>`;

    html += `<tr data-escola-id="${escapeHtml(escola.id)}">`;
    html += `<td data-label="Unidade Escolar"><div style="display: flex; align-items: center; gap: 8px;">${iconBadgeHtml}<div><strong style="color: var(--text-main); font-size: 13px;">${escapeHtml(escola.nome)}</strong><div style="font-size: 11px; color: var(--text-muted);">${escapeHtml(catInst)}${escola.inep ? ` • INEP: <code>${escapeHtml(escola.inep)}</code>` : ''}${diretorMeta}</div></div></div></td>`;
    html += `<td data-label="Rede"><span class="pill-badge pill-rede ${redeClass}">${escapeHtml(rede)}</span></td>`;
    html += `<td data-label="Segmentos Atendidos">${segsHtml}</td>`;
    html += `<td data-label="Zona"><span style="font-size: 12px; font-weight: 600;">${escapeHtml(escola.zona || 'Urbana')}</span></td>`;
    html += `<td data-label="Bairro / Distrito">${escapeHtml(escola.bairroDistrito || '—')}</td>`;
    html += `<td data-label="Coordenadas"><span style="font-family: var(--font-mono); font-size: 11.5px; color: var(--text-secondary);">${lat.toFixed(6)}, ${lng.toFixed(6)}</span></td>`;
    html += '<td data-label="Ações" class="text-right" style="white-space: nowrap;"><div class="escola-row-actions" style="display: inline-flex; gap: 6px; flex-wrap: wrap;">';
    html += acaoFichaHtml;
    if (mapaDisponivel) html += `<button type="button" class="btn btn-secondary btn-mini" title="Visualizar e centralizar no mapa" onclick="window.OlymposViews.escolas.centralizarEscola(${lat}, ${lng}, '${escapeHtml(escola.id)}')">${icPinRow} Mapa</button>`;
    if (canEdit) {
      html += `<button type="button" class="btn btn-secondary btn-mini" title="Editar informações cadastrais" onclick="window.OlymposViews.escolas.abrirModalEdicao('${escapeHtml(escola.id)}')">${icEditRow} Editar</button>`;
      html += `<button type="button" class="btn btn-ghost btn-mini" aria-label="Excluir escola" title="Excluir escola" onclick="window.OlymposViews.escolas.excluirEscola('${escapeHtml(escola.id)}')">${icTrashRow}</button>`;
    }
    html += '</div></td></tr>';
  });

  tbody.innerHTML = html;

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'escolasPaginacaoBar',
      containers: 'escolasPaginacaoControles',
      infoEl: 'escolasPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual: escolasState.paginaTabelaAtual,
      itensPorPagina: escolasState.itensTabelaPorPagina,
      rotuloItem: 'unidades escolares',
      onPageChange: (novaPagina: number) => {
        escolasState.paginaTabelaAtual = novaPagina;
        renderizarTabela();
      }
    });
    escolasState.paginaTabelaAtual = pagRes.paginaAtual;
  }
}
