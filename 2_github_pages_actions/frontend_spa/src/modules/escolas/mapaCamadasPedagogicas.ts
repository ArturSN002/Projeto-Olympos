/**
 * Onda F19.1 (Ciclo 7) — Camadas Pedagógicas do Mapa & Aba Indicadores da Ficha Escola 360.
 *
 * Regras de acesso e privacidade (Migrações 101 e 102):
 *   - Leitura restrita a perfis ativos com `relatorios.ver`.
 *   - Sem sessão autorizada, nenhuma chamada às RPCs de BI é executada.
 *   - Camadas operacionais (`chamados_manutencao_abertos`, `pdde`, `rotas_ativas`) nulas
 *     são exibidas como "Acesso indisponível" (nunca zero).
 *   - `polo_territorial` é sempre exibido literalmente como "Agrupamento provisório".
 *   - Nenhum dado de BI é gravado em localStorage, cache offline ou catálogo público.
 */

import '../../styles/f19Integracao.css';
import { escapeHtml } from '../../core/navigationShell';
import { getContextoAtual } from '../../core/rbacEngine';
import {
  avaliarAcessoBiEscolar,
  type BiEscolaMapaItem,
  type BiMapaIndicadoresResponse,
  type BiRelatorioPoloResponse,
  type BiSerieIndicador,
  type BimestreBi,
  CAMADA_MAPA_LABELS,
  CAMADAS_MAPA_BI,
  type CamadaMapaBi,
  classificarFrequenciaComEstadoMeta,
  classificarIdebSerie,
  type EstadoMetaFrequenciaBi,
  ETAPA_BI_LABELS,
  ETAPAS_BI,
  type EtapaBi,
  formatarInteiroBi,
  formatarNumeroBi,
  formatarPctBi,
  formatarPeriodoBi,
  formatarRotuloPolo,
  selecionarSerieEtapa,
  traduzirErroBiSql,
  validarFiltroBi,
} from '../f19Contratos';
import { registrarProvedorCamadaBiMapa, renderizarMarcadores } from './map';

const ROOT_ID = 'escolasBiCamadasRoot';

let camadaAtiva: CamadaMapaBi = 'categorias';
let filtroAno = new Date().getFullYear();
let filtroBimestre: BimestreBi = 0;
let filtroPolo = '';
let filtroEtapa: EtapaBi | 'AUTO' = 'AUTO';
let mapaAtual: BiMapaIndicadoresResponse | null = null;
let estadoMetaFrequencia: { status: EstadoMetaFrequenciaBi; chave: string; valor: number | null } = {
  status: 'nao_consultada',
  chave: '',
  valor: null,
};
const metaCachePorChave = new Map<string, { status: 'definida'; valor: number } | { status: 'ausente'; valor: null }>();
let polosConhecidos: string[] = [];
let consultaSeq = 0;
let fichaSeq = 0;
let listenersBound = false;
let escolaPorId = new Map<string, BiEscolaMapaItem>();
let escolaPorInep = new Map<string, BiEscolaMapaItem>();

function chaveMetaPeriodo(ano: number, bimestre: BimestreBi, polo: string | null | undefined): string {
  return `${ano}::${bimestre}::${polo || '*'}`;
}

function textoBadgeMeta(status: EstadoMetaFrequenciaBi, valor: number | null): string {
  if (status === 'definida' && valor !== null && Number.isFinite(Number(valor))) {
    return `Meta do período: ${formatarPctBi(valor)}`;
  }
  if (status === 'erro') return 'Meta indisponível (falha ao consultar)';
  if (status === 'nao_consultada') return 'Meta não consultada';
  return 'Meta não definida para o período (neutro, não indica reprovação)';
}

function textoResumoMeta(status: EstadoMetaFrequenciaBi, valor: number | null): string {
  if (status === 'definida' && valor !== null && Number.isFinite(Number(valor))) {
    return `Meta de frequência: ${formatarPctBi(valor)}`;
  }
  if (status === 'erro') return 'Meta indisponível (falha ao consultar)';
  if (status === 'nao_consultada') return 'Meta não consultada';
  return 'Meta não definida para o período';
}

function getSbClient(): any {
  const supa = (window as any).OlymposSupabase;
  if (!supa) return null;
  return typeof supa.getClient === 'function' ? supa.getClient() : supa.client || null;
}

function limparEstadoBi(): void {
  consultaSeq++;
  fichaSeq++;
  camadaAtiva = 'categorias';
  filtroPolo = '';
  filtroEtapa = 'AUTO';
  mapaAtual = null;
  estadoMetaFrequencia = { status: 'nao_consultada', chave: '', valor: null };
  metaCachePorChave.clear();
  polosConhecidos = [];
  escolaPorId = new Map();
  escolaPorInep = new Map();
  registrarProvedorCamadaBiMapa(null);
}

function setBanner(id: string, texto: string, tom: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'f19-status-banner';
  if (tom !== 'info') el.classList.add(`is-${tom}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function indexarEscolasMapa(resp: BiMapaIndicadoresResponse | null): void {
  escolaPorId = new Map();
  escolaPorInep = new Map();
  if (!resp || !Array.isArray(resp.escolas)) return;
  const setPolos = new Set<string>(polosConhecidos);
  for (const esc of resp.escolas) {
    if (esc.escola_id) escolaPorId.set(String(esc.escola_id), esc);
    if (esc.codigo_inep) escolaPorInep.set(String(esc.codigo_inep), esc);
    if (esc.polo_territorial) setPolos.add(String(esc.polo_territorial));
  }
  polosConhecidos = Array.from(setPolos).sort();
}

function localizarRegistroBi(escolaCatalogo: Record<string, any>): BiEscolaMapaItem | null {
  const idCat = String(escolaCatalogo?.id || '').trim();
  const inepCat = String(escolaCatalogo?.inep || '').trim();
  if (idCat && escolaPorId.has(idCat)) {
    const rec = escolaPorId.get(idCat)!;
    if (!inepCat || rec.codigo_inep === inepCat) return rec;
  }
  if (inepCat && escolaPorInep.has(inepCat)) {
    return escolaPorInep.get(inepCat)!;
  }
  return null;
}

function construirDecoradorMapa(escolaCatalogo: Record<string, any>): {
  iconHtml?: string;
  popupExtraHtml?: string;
  ocultarMarcador?: boolean;
} | null {
  if (camadaAtiva === 'categorias' || !mapaAtual) return null;
  const rec = localizarRegistroBi(escolaCatalogo);
  if (!rec) {
    if (mapaAtual.polo_territorial) {
      return { ocultarMarcador: true };
    }
    return {
      iconHtml: '<div class="f19-marker-badge f19-marker-badge--neutral" title="Fora do recorte municipal BI">—</div>',
      popupExtraHtml:
        '<div class="f19-note-box" style="margin-top:6px;">Fora do recorte municipal ativo de indicadores (não entra no denominador).</div>',
    };
  }

  const serie = selecionarSerieEtapa(rec.series, filtroEtapa);
  let badgeClass = 'f19-marker-badge--neutral';
  let glyph = 'S/S';
  let resumoCamada = '';

  if (camadaAtiva === 'frequencia') {
    if (!serie) {
      resumoCamada = 'Sem indicadores no período selecionado.';
    } else {
      const cls = classificarFrequenciaComEstadoMeta(
        serie.taxa_frequencia_pct,
        estadoMetaFrequencia.valor,
        estadoMetaFrequencia.status,
      );
      if (cls.estado === 'abaixo_meta') badgeClass = 'f19-marker-badge--danger';
      else if (cls.estado === 'na_meta') badgeClass = 'f19-marker-badge--ok';
      else if (cls.estado === 'erro_meta') badgeClass = 'f19-marker-badge--warn';
      else badgeClass = 'f19-marker-badge--neutral';
      glyph = serie.taxa_frequencia_pct !== null ? `${Math.round(Number(serie.taxa_frequencia_pct))}%` : '—';
      resumoCamada =
        `Frequência (${ETAPA_BI_LABELS[serie.etapa_ensino]}): <strong>${escapeHtml(formatarPctBi(serie.taxa_frequencia_pct))}</strong> · ` +
        `Busca ativa: ${escapeHtml(formatarInteiroBi(serie.alertas_busca_ativa_count))} · ${escapeHtml(cls.rotulo)}`;
    }
  } else if (camadaAtiva === 'ideb') {
    if (!serie) {
      resumoCamada = 'Sem indicadores no período selecionado.';
    } else {
      const cls = classificarIdebSerie(serie.ideb_observado, serie.ideb_meta);
      if (cls.estado === 'abaixo_meta') badgeClass = 'f19-marker-badge--danger';
      else if (cls.estado === 'na_meta') badgeClass = 'f19-marker-badge--ok';
      else badgeClass = 'f19-marker-badge--neutral';
      glyph = serie.ideb_observado !== null ? String(formatarNumeroBi(serie.ideb_observado, 1)) : '—';
      resumoCamada =
        `IDEB (${ETAPA_BI_LABELS[serie.etapa_ensino]}): <strong>${escapeHtml(formatarNumeroBi(serie.ideb_observado, 2))}</strong> ` +
        `(meta ${escapeHtml(formatarNumeroBi(serie.ideb_meta, 2))}) · Distorção: ${escapeHtml(formatarPctBi(serie.taxa_distorcao_idade_serie_pct))} · ${escapeHtml(cls.rotulo)}`;
    }
  } else if (camadaAtiva === 'manutencao') {
    if (rec.chamados_manutencao_abertos === null || rec.chamados_manutencao_abertos === undefined) {
      glyph = '?';
      resumoCamada = 'Manutenção: <strong>Acesso indisponível</strong>';
    } else {
      const ab = Number(rec.chamados_manutencao_abertos);
      badgeClass = ab > 0 ? 'f19-marker-badge--warn' : 'f19-marker-badge--ok';
      glyph = String(ab);
      resumoCamada = `Chamados de manutenção abertos: <strong>${escapeHtml(formatarInteiroBi(ab))}</strong>`;
    }
  }

  const rotasTxt =
    rec.rotas_ativas === null || rec.rotas_ativas === undefined
      ? 'Acesso indisponível'
      : `${formatarInteiroBi(rec.rotas_ativas)} rota(s)`;
  const pddeTxt =
    rec.pdde === null || rec.pdde === undefined
      ? 'Acesso indisponível'
      : rec.pdde.length === 0
        ? 'Sem ciclo no exercício'
        : rec.pdde.map((p) => `${p.programa_sigla}: ${p.status_adesao}`).join(', ');
  const manutTxt =
    rec.chamados_manutencao_abertos === null || rec.chamados_manutencao_abertos === undefined
      ? 'Acesso indisponível'
      : `${formatarInteiroBi(rec.chamados_manutencao_abertos)} aberto(s)`;

  return {
    iconHtml: `<div class="f19-marker-badge ${badgeClass}" title="${escapeHtml(CAMADA_MAPA_LABELS[camadaAtiva])}">${escapeHtml(glyph)}</div>`,
    popupExtraHtml:
      `<div class="escola-popup-detail" style="margin-top:6px;padding-top:6px;border-top:1px solid #cbd5e1;">` +
      `<div><strong>${escapeHtml(formatarRotuloPolo(rec.polo_territorial))}</strong></div>` +
      `<div>${resumoCamada}</div>` +
      `<div>Manutenção: ${escapeHtml(manutTxt)} · Rotas: ${escapeHtml(rotasTxt)}</div>` +
      `<div>PDDE (${escapeHtml(String(mapaAtual.ano_letivo))}): ${escapeHtml(pddeTxt)}</div>` +
      `</div>`,
  };
}

function atualizarSelectPolos(): void {
  const sel = document.getElementById('f19MapaPoloSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const atual = filtroPolo;
  const opcoes = ['<option value="">Todos os agrupamentos (provisório)</option>'];
  for (const cod of polosConhecidos) {
    opcoes.push(
      `<option value="${escapeHtml(cod)}"${cod === atual ? ' selected' : ''}>${escapeHtml(formatarRotuloPolo(cod))}</option>`,
    );
  }
  if (atual && !polosConhecidos.includes(atual)) {
    opcoes.push(
      `<option value="${escapeHtml(atual)}" selected>${escapeHtml(formatarRotuloPolo(atual))}</option>`,
    );
  }
  sel.innerHTML = opcoes.join('');
}

function renderizarLegendaETabela(): void {
  const legEl = document.getElementById('f19MapaLegenda');
  const tabelaWrap = document.getElementById('f19MapaResumoLista');
  if (legEl) {
    if (camadaAtiva === 'categorias') {
      legEl.innerHTML = '<span class="f19-badge f19-badge--neutral">Exibindo categorias públicas da rede</span>';
    } else if (camadaAtiva === 'frequencia') {
      const metaLabel = textoBadgeMeta(estadoMetaFrequencia.status, estadoMetaFrequencia.valor);
      const metaBadgeTom = estadoMetaFrequencia.status === 'erro' ? 'f19-badge--warn' : 'f19-badge--info';
      legEl.innerHTML =
        `<span class="f19-badge f19-badge--ok">Na meta / acima</span>` +
        `<span class="f19-badge f19-badge--danger">Abaixo da meta</span>` +
        `<span class="f19-badge f19-badge--neutral">Sem série / sem meta</span>` +
        `<span class="f19-badge ${metaBadgeTom}">${escapeHtml(metaLabel)}</span>`;
    } else if (camadaAtiva === 'ideb') {
      const metaLabel = textoBadgeMeta(estadoMetaFrequencia.status, estadoMetaFrequencia.valor);
      const metaBadgeTom = estadoMetaFrequencia.status === 'erro' ? 'f19-badge--warn' : 'f19-badge--info';
      legEl.innerHTML =
        `<span class="f19-badge f19-badge--ok">IDEB na meta ou acima</span>` +
        `<span class="f19-badge f19-badge--danger">IDEB abaixo da meta (mesma série)</span>` +
        `<span class="f19-badge f19-badge--neutral">Sem comparação / sem série</span>` +
        `<span class="f19-badge ${metaBadgeTom}">${escapeHtml(metaLabel)}</span>`;
    } else {
      const metaLabel = textoBadgeMeta(estadoMetaFrequencia.status, estadoMetaFrequencia.valor);
      const metaBadgeTom = estadoMetaFrequencia.status === 'erro' ? 'f19-badge--warn' : 'f19-badge--info';
      legEl.innerHTML =
        `<span class="f19-badge f19-badge--ok">0 chamados abertos</span>` +
        `<span class="f19-badge f19-badge--warn">1+ chamado(s) aberto(s)</span>` +
        `<span class="f19-badge f19-badge--neutral">Acesso indisponível</span>` +
        `<span class="f19-badge ${metaBadgeTom}">${escapeHtml(metaLabel)}</span>`;
    }
  }

  if (!tabelaWrap) return;
  if (camadaAtiva === 'categorias' || !mapaAtual) {
    tabelaWrap.classList.add('hidden');
    tabelaWrap.replaceChildren();
    return;
  }

  const escolas = mapaAtual.escolas || [];
  if (escolas.length === 0) {
    tabelaWrap.classList.remove('hidden');
    tabelaWrap.innerHTML = '<div class="f19-subtitle">Nenhuma unidade municipal encontrada para o filtro atual.</div>';
    return;
  }

  const linhas = escolas.slice(0, 80).map((esc) => {
    const serie = selecionarSerieEtapa(esc.series, filtroEtapa);
    const freqCls = classificarFrequenciaComEstadoMeta(
      serie?.taxa_frequencia_pct,
      estadoMetaFrequencia.valor,
      estadoMetaFrequencia.status,
    );
    const idebCls = classificarIdebSerie(serie?.ideb_observado, serie?.ideb_meta);
    const manutTxt =
      esc.chamados_manutencao_abertos === null ? 'Acesso indisponível' : formatarInteiroBi(esc.chamados_manutencao_abertos);
    const rotasTxt = esc.rotas_ativas === null ? 'Acesso indisponível' : formatarInteiroBi(esc.rotas_ativas);
    return (
      `<tr>` +
      `<td><strong>${escapeHtml(esc.nome)}</strong><div class="f19-mono">${escapeHtml(esc.codigo_inep)}</div></td>` +
      `<td>${escapeHtml(esc.polo_territorial)} <span class="f19-badge f19-badge--warn">Provisório</span></td>` +
      `<td>${serie ? escapeHtml(ETAPA_BI_LABELS[serie.etapa_ensino]) : '<span class="f19-badge f19-badge--neutral">Sem indicadores no período</span>'}</td>` +
      `<td>${escapeHtml(formatarPctBi(serie?.taxa_frequencia_pct))}<div class="f19-subtitle">${escapeHtml(serie ? freqCls.rotulo : '—')}</div></td>` +
      `<td>${escapeHtml(formatarNumeroBi(serie?.ideb_observado))} / ${escapeHtml(formatarNumeroBi(serie?.ideb_meta))}<div class="f19-subtitle">${escapeHtml(serie ? idebCls.rotulo : '—')}</div></td>` +
      `<td>${escapeHtml(manutTxt)}</td>` +
      `<td>${escapeHtml(rotasTxt)}</td>` +
      `</tr>`
    );
  });

  tabelaWrap.classList.remove('hidden');
  tabelaWrap.innerHTML =
    `<table class="clean-table">` +
    `<thead><tr>` +
    `<th>Unidade / INEP</th><th>Agrupamento provisório</th><th>Etapa</th>` +
    `<th>Frequência</th><th>IDEB (obs. / meta)</th><th>Manutenção</th><th>Rotas</th>` +
    `</tr></thead><tbody>${linhas.join('')}</tbody></table>`;
}

function atualizarBotoesCamada(): void {
  document.querySelectorAll<HTMLButtonElement>('#escolasBiCamadasRoot [data-bi-camada]').forEach((btn) => {
    const isSel = btn.dataset.biCamada === camadaAtiva;
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
  });
}

async function consultarMapaBi(forcarRefreshMeta = false): Promise<void> {
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    limparEstadoBi();
    return;
  }

  const anoInp = document.getElementById('f19MapaAnoInput') as HTMLInputElement | null;
  const bimSel = document.getElementById('f19MapaBimestreSelect') as HTMLSelectElement | null;
  const poloSel = document.getElementById('f19MapaPoloSelect') as HTMLSelectElement | null;
  const etapaSel = document.getElementById('f19MapaEtapaSelect') as HTMLSelectElement | null;

  const valid = validarFiltroBi(anoInp?.value ?? filtroAno, bimSel?.value ?? filtroBimestre, poloSel?.value ?? filtroPolo);
  if (!valid.ok) {
    setBanner('f19MapaStatusBanner', valid.erro, 'warn');
    return;
  }

  filtroAno = valid.ano;
  filtroBimestre = valid.bimestre;
  filtroPolo = valid.polo || '';
  filtroEtapa = (etapaSel?.value as EtapaBi | 'AUTO') || filtroEtapa;

  const client = getSbClient();
  if (!client || typeof client.rpc !== 'function') {
    setBanner('f19MapaStatusBanner', 'Cliente Supabase indisponível nesta sessão.', 'error');
    return;
  }

  const seq = ++consultaSeq;
  const retryBtn = document.getElementById('btnF19MapaTentarNovamente');
  retryBtn?.classList.add('hidden');
  setBanner('f19MapaStatusBanner', `Consultando indicadores de ${formatarPeriodoBi(filtroAno, filtroBimestre)}...`, 'info');

  try {
    const rpcArgs = { p_ano: filtroAno, p_bimestre: filtroBimestre, p_polo: filtroPolo || null };
    const chaveMeta = chaveMetaPeriodo(filtroAno, filtroBimestre, filtroPolo || null);
    const usarCacheMeta = camadaAtiva !== 'categorias' && !forcarRefreshMeta && metaCachePorChave.has(chaveMeta);
    const consultarMeta = camadaAtiva !== 'categorias' && !usarCacheMeta;

    const mapPromise = client.rpc('rpc_bi_mapa_indicadores_rede', rpcArgs);
    const metaPromise = consultarMeta
      ? client.rpc('rpc_relatorio_consolidado_polo', rpcArgs)
      : Promise.resolve(null);

    const [mapRes, metaRes] = await Promise.all([mapPromise, metaPromise]);
    if (seq !== consultaSeq) return;

    if (mapRes.error) {
      const tr = traduzirErroBiSql(mapRes.error);
      mapaAtual = null;
      estadoMetaFrequencia = { status: 'nao_consultada', chave: '', valor: null };
      escolaPorId = new Map();
      escolaPorInep = new Map();
      setBanner('f19MapaStatusBanner', tr.mensagem, 'error');
      retryBtn?.classList.remove('hidden');
      registrarProvedorCamadaBiMapa(null);
      renderizarMarcadores();
      renderizarLegendaETabela();
      return;
    }

    mapaAtual = mapRes.data as BiMapaIndicadoresResponse;
    if (camadaAtiva === 'categorias') {
      estadoMetaFrequencia = { status: 'nao_consultada', chave: '', valor: null };
    } else if (usarCacheMeta) {
      const cached = metaCachePorChave.get(chaveMeta)!;
      estadoMetaFrequencia =
        cached.status === 'definida'
          ? { status: 'definida', chave: chaveMeta, valor: cached.valor }
          : { status: 'ausente', chave: chaveMeta, valor: null };
    } else if (!metaRes || metaRes.error || !metaRes.data) {
      estadoMetaFrequencia = { status: 'erro', chave: chaveMeta, valor: null };
    } else {
      const metaRaw = (metaRes.data as BiRelatorioPoloResponse).meta_frequencia_pct;
      if (metaRaw !== null && metaRaw !== undefined && Number.isFinite(Number(metaRaw))) {
        const metaNum = Number(metaRaw);
        metaCachePorChave.set(chaveMeta, { status: 'definida', valor: metaNum });
        estadoMetaFrequencia = { status: 'definida', chave: chaveMeta, valor: metaNum };
      } else {
        metaCachePorChave.set(chaveMeta, { status: 'ausente', valor: null });
        estadoMetaFrequencia = { status: 'ausente', chave: chaveMeta, valor: null };
      }
    }
    indexarEscolasMapa(mapaAtual);
    atualizarSelectPolos();

    if (camadaAtiva !== 'categorias') {
      registrarProvedorCamadaBiMapa(construirDecoradorMapa);
    } else {
      registrarProvedorCamadaBiMapa(null);
    }
    renderizarMarcadores();
    renderizarLegendaETabela();

    const filtroPoloNota = filtroPolo ? ` Filtro: ${formatarRotuloPolo(filtroPolo)}.` : '';
    if (mapaAtual.total_escolas === 0) {
      setBanner(
        'f19MapaStatusBanner',
        `Nenhuma unidade municipal encontrada para ${formatarPeriodoBi(filtroAno, filtroBimestre)} (${formatarRotuloPolo(filtroPolo)}).`,
        'warn',
      );
    } else if (mapaAtual.com_indicadores === 0) {
      setBanner(
        'f19MapaStatusBanner',
        `Sem indicadores no período (${formatarPeriodoBi(filtroAno, filtroBimestre)}).${filtroPoloNota} ${mapaAtual.total_escolas} unidade(s) mantida(s) visível(is) no mapa e na lista.`,
        'warn',
      );
    } else {
      let metaNota = '';
      if (camadaAtiva !== 'categorias') {
        if (estadoMetaFrequencia.status === 'ausente') metaNota = ' Meta não definida para o período.';
        else if (estadoMetaFrequencia.status === 'erro') metaNota = ' Meta indisponível (falha ao consultar).';
        else if (estadoMetaFrequencia.status === 'nao_consultada') metaNota = ' Meta não consultada.';
      }
      setBanner(
        'f19MapaStatusBanner',
        `${mapaAtual.com_indicadores} de ${mapaAtual.total_escolas} unidade(s) com indicadores em ${formatarPeriodoBi(filtroAno, filtroBimestre)}.${filtroPoloNota} Agrupamento provisório.${metaNota}`,
        'ok',
      );
    }
  } catch (err) {
    if (seq !== consultaSeq) return;
    const tr = traduzirErroBiSql(err);
    setBanner('f19MapaStatusBanner', tr.mensagem, 'error');
    retryBtn?.classList.remove('hidden');
  }
}

function vincularEventosGlobais(): void {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('olympos:auth-changed', () => {
    limparEstadoBi();
    void destruirOuAtualizarAcessoCamadasBi();
  });

  window.addEventListener('olympos:bi-indicadores-atualizados', () => {
    metaCachePorChave.clear();
    const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
    const root = document.getElementById(ROOT_ID);
    if (acesso.podeLerBi && root && !root.classList.contains('hidden')) {
      void consultarMapaBi(true);
    }
  });
}

function renderizarPainelControle(root: HTMLElement): void {
  root.innerHTML =
    `<section class="f19-panel" aria-label="Camadas pedagógicas internas">` +
    `<div class="f19-panel-header">` +
    `<div class="f19-title-group">` +
    `<h3 class="f19-title">Camadas de indicadores escolares</h3>` +
    `<span class="f19-badge f19-badge--warn">Agrupamento provisório</span>` +
    `<span class="f19-badge f19-badge--info">Interno · Zero-PII</span>` +
    `</div>` +
    `<p class="f19-subtitle">As camadas pedagógicas e o agrupamento territorial são restritos a perfis autorizados.</p>` +
    `</div>` +
    `<div class="f19-layer-bar" role="group" aria-label="Selecionar camada do mapa">` +
    CAMADAS_MAPA_BI.map(
      (c) =>
        `<button type="button" class="f19-layer-btn" data-bi-camada="${c}" aria-pressed="${c === camadaAtiva ? 'true' : 'false'}">${escapeHtml(CAMADA_MAPA_LABELS[c])}</button>`,
    ).join('') +
    `</div>` +
    `<div class="f19-filters-grid">` +
    `<div class="f19-field"><label for="f19MapaAnoInput">Ano letivo</label><input id="f19MapaAnoInput" type="number" min="2000" max="9999" class="input-clean" value="${filtroAno}" /></div>` +
    `<div class="f19-field"><label for="f19MapaBimestreSelect">Bimestre</label><select id="f19MapaBimestreSelect" class="input-clean">` +
    `<option value="0"${filtroBimestre === 0 ? ' selected' : ''}>0 — Anual</option>` +
    `<option value="1"${filtroBimestre === 1 ? ' selected' : ''}>1º bimestre</option>` +
    `<option value="2"${filtroBimestre === 2 ? ' selected' : ''}>2º bimestre</option>` +
    `<option value="3"${filtroBimestre === 3 ? ' selected' : ''}>3º bimestre</option>` +
    `<option value="4"${filtroBimestre === 4 ? ' selected' : ''}>4º bimestre</option>` +
    `</select></div>` +
    `<div class="f19-field"><label for="f19MapaPoloSelect">Polo (Agrupamento provisório)</label><select id="f19MapaPoloSelect" class="input-clean"><option value="">Todos os agrupamentos (provisório)</option></select></div>` +
    `<div class="f19-field"><label for="f19MapaEtapaSelect">Etapa</label><select id="f19MapaEtapaSelect" class="input-clean">` +
    `<option value="AUTO"${filtroEtapa === 'AUTO' ? ' selected' : ''}>Automática (REDE_GERAL ou 1ª etapa)</option>` +
    ETAPAS_BI.map(
      (et) =>
        `<option value="${et}"${filtroEtapa === et ? ' selected' : ''}>${escapeHtml(ETAPA_BI_LABELS[et])}</option>`,
    ).join('') +
    `</select></div>` +
    `<div class="f19-actions-row">` +
    `<button type="button" id="btnF19MapaConsultar" class="btn btn-primary btn-sm">Consultar indicadores</button>` +
    `<button type="button" id="btnF19MapaTentarNovamente" class="btn btn-secondary btn-sm hidden">Tentar novamente</button>` +
    `</div>` +
    `</div>` +
    `<div id="f19MapaStatusBanner" class="f19-status-banner hidden" role="status" aria-live="polite"></div>` +
    `<div id="f19MapaLegenda" class="f19-legend-strip"></div>` +
    `<div id="f19MapaResumoLista" class="f19-table-wrap hidden"></div>` +
    `</section>`;

  root.querySelectorAll<HTMLButtonElement>('[data-bi-camada]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = (btn.dataset.biCamada || 'categorias') as CamadaMapaBi;
      camadaAtiva = target;
      atualizarBotoesCamada();
      if (target === 'categorias') {
        registrarProvedorCamadaBiMapa(null);
        renderizarMarcadores();
        renderizarLegendaETabela();
        setBanner('f19MapaStatusBanner', '', 'info');
      } else {
        void consultarMapaBi(false);
      }
    });
  });

  root.querySelector('#btnF19MapaConsultar')?.addEventListener('click', () => void consultarMapaBi(true));
  root.querySelector('#btnF19MapaTentarNovamente')?.addEventListener('click', () => void consultarMapaBi(true));
  root.querySelector('#f19MapaEtapaSelect')?.addEventListener('change', (ev) => {
    filtroEtapa = ((ev.target as HTMLSelectElement).value as EtapaBi | 'AUTO') || 'AUTO';
    renderizarMarcadores();
    renderizarLegendaETabela();
  });

  atualizarSelectPolos();
  renderizarLegendaETabela();
}

export async function montarCamadasPedagogicasEscolas(): Promise<void> {
  vincularEventosGlobais();
  const root = document.getElementById(ROOT_ID);
  if (!root) return;

  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    limparEstadoBi();
    root.classList.add('hidden');
    root.replaceChildren();
    renderizarMarcadores();
    return;
  }

  root.classList.remove('hidden');
  if (!root.querySelector('#btnF19MapaConsultar')) {
    renderizarPainelControle(root);
  }
}

export async function destruirOuAtualizarAcessoCamadasBi(): Promise<void> {
  const root = document.getElementById(ROOT_ID);
  if (!root) return;
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    limparEstadoBi();
    root.classList.add('hidden');
    root.replaceChildren();
    renderizarMarcadores();
  } else if (root.classList.contains('hidden')) {
    root.classList.remove('hidden');
    renderizarPainelControle(root);
  }
}

export async function renderizarAbaIndicadoresFicha360(
  paneEl: HTMLElement | null,
  alvo: { id?: string | null; inep?: string | null; nome?: string | null } | null,
): Promise<void> {
  if (!paneEl) return;
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    paneEl.innerHTML =
      '<div class="f19-status-banner is-warn">Indicadores escolares restritos a perfis com permissão relatorios.ver.</div>';
    return;
  }

  const inepAlvo = String(alvo?.inep || '').trim();
  const idAlvo = String(alvo?.id || '').trim();
  const anoInit = filtroAno;
  const bimInit: BimestreBi = filtroBimestre;

  paneEl.innerHTML =
    `<div style="display:grid;gap:12px;">` +
    `<div class="f19-filters-grid">` +
    `<div class="f19-field"><label for="fichaBiAnoInput">Ano</label><input id="fichaBiAnoInput" type="number" min="2000" max="9999" class="input-clean" value="${anoInit}" /></div>` +
    `<div class="f19-field"><label for="fichaBiBimestreSelect">Bimestre</label><select id="fichaBiBimestreSelect" class="input-clean">` +
    `<option value="0"${bimInit === 0 ? ' selected' : ''}>0 — Anual</option>` +
    `<option value="1"${bimInit === 1 ? ' selected' : ''}>1º bimestre</option>` +
    `<option value="2"${bimInit === 2 ? ' selected' : ''}>2º bimestre</option>` +
    `<option value="3"${bimInit === 3 ? ' selected' : ''}>3º bimestre</option>` +
    `<option value="4"${bimInit === 4 ? ' selected' : ''}>4º bimestre</option>` +
    `</select></div>` +
    `<div class="f19-actions-row">` +
    `<button type="button" id="btnFichaBiConsultar" class="btn btn-primary btn-sm">Consultar período</button>` +
    `<button type="button" id="btnFichaBiEvolucao" class="btn btn-secondary btn-sm">Evolução 1º–4º bim.</button>` +
    `</div>` +
    `</div>` +
    `<div id="fichaBiStatus" class="f19-status-banner" role="status">Carregando indicadores...</div>` +
    `<div id="fichaBiConteudo"></div>` +
    `<div id="fichaBiEvolucaoWrap"></div>` +
    `</div>`;

  const carregarPeriodo = async () => {
    const seq = ++fichaSeq;
    const anoVal = (document.getElementById('fichaBiAnoInput') as HTMLInputElement | null)?.value ?? anoInit;
    const bimVal = (document.getElementById('fichaBiBimestreSelect') as HTMLSelectElement | null)?.value ?? bimInit;
    const valid = validarFiltroBi(anoVal, bimVal, null);
    if (!valid.ok) {
      setBanner('fichaBiStatus', valid.erro, 'warn');
      return;
    }

    const client = getSbClient();
    if (!client || typeof client.rpc !== 'function') {
      setBanner('fichaBiStatus', 'Cliente Supabase indisponível.', 'error');
      return;
    }

    setBanner('fichaBiStatus', `Consultando ${formatarPeriodoBi(valid.ano, valid.bimestre)}...`, 'info');
    const contEl = document.getElementById('fichaBiConteudo');
    if (contEl) contEl.replaceChildren();

    try {
      const [mapRes, metaRes] = await Promise.all([
        client.rpc('rpc_bi_mapa_indicadores_rede', { p_ano: valid.ano, p_bimestre: valid.bimestre, p_polo: null }),
        client.rpc('rpc_relatorio_consolidado_polo', { p_ano: valid.ano, p_bimestre: valid.bimestre, p_polo: null }),
      ]);
      if (seq !== fichaSeq) return;
      if (mapRes.error) {
        setBanner('fichaBiStatus', traduzirErroBiSql(mapRes.error).mensagem, 'error');
        return;
      }
      const data = mapRes.data as BiMapaIndicadoresResponse;
      let estadoMetaFicha: EstadoMetaFrequenciaBi = 'nao_consultada';
      let metaPct: number | null = null;
      if (metaRes.error || !metaRes.data) {
        estadoMetaFicha = 'erro';
      } else {
        const rawMeta = (metaRes.data as BiRelatorioPoloResponse).meta_frequencia_pct;
        if (rawMeta !== null && rawMeta !== undefined && Number.isFinite(Number(rawMeta))) {
          estadoMetaFicha = 'definida';
          metaPct = Number(rawMeta);
        } else {
          estadoMetaFicha = 'ausente';
        }
      }
      const rec = (data.escolas || []).find(
        (e) => (idAlvo && String(e.escola_id) === idAlvo) || (inepAlvo && String(e.codigo_inep) === inepAlvo),
      );
      if (!rec) {
        setBanner(
          'fichaBiStatus',
          'Unidade fora do recorte municipal ativo de indicadores ou sem código INEP válido.',
          'warn',
        );
        return;
      }

      const pddeTxt =
        rec.pdde === null
          ? 'Acesso indisponível'
          : rec.pdde.length === 0
            ? 'Sem ciclo PDDE no exercício'
            : rec.pdde.map((p) => `${p.programa_sigla} (${p.status_elegibilidade} / ${p.status_adesao})`).join(' · ');
      const manutTxt =
        rec.chamados_manutencao_abertos === null
          ? 'Acesso indisponível'
          : `${formatarInteiroBi(rec.chamados_manutencao_abertos)} chamado(s) aberto(s)`;
      const rotasTxt =
        rec.rotas_ativas === null ? 'Acesso indisponível' : `${formatarInteiroBi(rec.rotas_ativas)} rota(s) ativa(s)`;

      const metaMsg = textoResumoMeta(estadoMetaFicha, metaPct);

      if (!rec.series || rec.series.length === 0) {
        setBanner('fichaBiStatus', `Sem indicadores no período (${formatarPeriodoBi(valid.ano, valid.bimestre)}).`, 'warn');
      } else {
        setBanner(
          'fichaBiStatus',
          `${rec.series.length} série(s) em ${formatarPeriodoBi(valid.ano, valid.bimestre)}. ${metaMsg}.`,
          estadoMetaFicha === 'erro' ? 'warn' : 'ok',
        );
      }

      if (contEl) {
        const seriesRows = (rec.series || [])
          .map((s: BiSerieIndicador) => {
            const clsFreq = classificarFrequenciaComEstadoMeta(s.taxa_frequencia_pct, metaPct, estadoMetaFicha);
            const clsIdeb = classificarIdebSerie(s.ideb_observado, s.ideb_meta);
            return (
              `<tr>` +
              `<td><strong>${escapeHtml(ETAPA_BI_LABELS[s.etapa_ensino])}</strong><div class="f19-mono">${escapeHtml(s.fonte_dados)}</div></td>` +
              `<td>${escapeHtml(formatarInteiroBi(s.matriculas_ativas))}</td>` +
              `<td>${escapeHtml(formatarPctBi(s.taxa_frequencia_pct))}<div class="f19-subtitle">${escapeHtml(clsFreq.rotulo)}</div></td>` +
              `<td>${escapeHtml(formatarInteiroBi(s.alertas_busca_ativa_count))}</td>` +
              `<td>${escapeHtml(formatarPctBi(s.taxa_distorcao_idade_serie_pct))}</td>` +
              `<td>${escapeHtml(formatarNumeroBi(s.ideb_observado))} / ${escapeHtml(formatarNumeroBi(s.ideb_meta))}<div class="f19-subtitle">${escapeHtml(clsIdeb.rotulo)}</div></td>` +
              `<td>${escapeHtml(formatarNumeroBi(s.saeb_lp))} / ${escapeHtml(formatarNumeroBi(s.saeb_mt))}</td>` +
              `</tr>`
            );
          })
          .join('');

        contEl.innerHTML =
          `<div class="f19-legend-strip" style="margin-bottom:8px;">` +
          `<span class="f19-badge f19-badge--warn">${escapeHtml(formatarRotuloPolo(rec.polo_territorial))}</span>` +
          `<span class="f19-badge f19-badge--info">Manutenção atual: ${escapeHtml(manutTxt)}</span>` +
          `<span class="f19-badge f19-badge--info">Rotas atuais: ${escapeHtml(rotasTxt)}</span>` +
          `<span class="f19-badge f19-badge--neutral">PDDE ${escapeHtml(String(valid.ano))}: ${escapeHtml(pddeTxt)}</span>` +
          `</div>` +
          (seriesRows
            ? `<div class="f19-table-wrap"><table class="clean-table"><thead><tr>` +
              `<th>Etapa / Fonte</th><th>Matrículas</th><th>Frequência</th><th>Busca ativa</th>` +
              `<th>Distorção</th><th>IDEB (obs./meta)</th><th>SAEB LP / MT</th>` +
              `</tr></thead><tbody>${seriesRows}</tbody></table></div>` +
              `<p class="f19-subtitle" style="margin-top:6px;">Não somar REDE_GERAL às demais etapas.</p>`
            : '<div class="f19-note-box">Sem séries importadas para este período.</div>');
      }
    } catch (err) {
      if (seq !== fichaSeq) return;
      setBanner('fichaBiStatus', traduzirErroBiSql(err).mensagem, 'error');
    }
  };

  const carregarEvolucao4Bim = async () => {
    const seq = ++fichaSeq;
    const anoVal = (document.getElementById('fichaBiAnoInput') as HTMLInputElement | null)?.value ?? anoInit;
    const valid = validarFiltroBi(anoVal, 0, null);
    const wrap = document.getElementById('fichaBiEvolucaoWrap');
    if (!valid.ok || !wrap) return;
    const client = getSbClient();
    if (!client || typeof client.rpc !== 'function') return;

    wrap.innerHTML = '<p class="f19-subtitle">Carregando evolução dos bimestres 1 a 4...</p>';
    try {
      const results = await Promise.all(
        [1, 2, 3, 4].map((b) =>
          client.rpc('rpc_bi_mapa_indicadores_rede', { p_ano: valid.ano, p_bimestre: b, p_polo: null }),
        ),
      );
      if (seq !== fichaSeq) return;
      const rowsHtml = results.map((res, idx) => {
        const bim = idx + 1;
        if (res.error) {
          return `<tr><td>${bim}º bimestre</td><td colspan="3">Falha ao consultar (${escapeHtml(traduzirErroBiSql(res.error).codigo)})</td></tr>`;
        }
        const resp = res.data as BiMapaIndicadoresResponse;
        const rec = (resp?.escolas || []).find(
          (e) => (idAlvo && String(e.escola_id) === idAlvo) || (inepAlvo && String(e.codigo_inep) === inepAlvo),
        );
        const serie = rec ? selecionarSerieEtapa(rec.series, 'AUTO') : null;
        if (!serie) {
          return `<tr><td>${bim}º bimestre</td><td colspan="3"><span class="f19-badge f19-badge--neutral">Sem série (lacuna preservada)</span></td></tr>`;
        }
        return (
          `<tr><td>${bim}º bimestre</td>` +
          `<td>${escapeHtml(ETAPA_BI_LABELS[serie.etapa_ensino])}</td>` +
          `<td>${escapeHtml(formatarPctBi(serie.taxa_frequencia_pct))}</td>` +
          `<td>${escapeHtml(formatarInteiroBi(serie.alertas_busca_ativa_count))}</td></tr>`
        );
      });
      wrap.innerHTML =
        `<h4 class="f19-chart-title" style="margin:8px 0 6px;">Evolução nos 4 bimestres (${escapeHtml(String(valid.ano))})</h4>` +
        `<div class="f19-table-wrap"><table class="clean-table"><thead><tr><th>Bimestre</th><th>Etapa exibida</th><th>Frequência</th><th>Busca ativa</th></tr></thead><tbody>${rowsHtml.join('')}</tbody></table></div>`;
    } catch (err) {
      if (seq !== fichaSeq) return;
      wrap.innerHTML = `<div class="f19-status-banner is-error">${escapeHtml(traduzirErroBiSql(err).mensagem)}</div>`;
    }
  };

  document.getElementById('btnFichaBiConsultar')?.addEventListener('click', () => void carregarPeriodo());
  document.getElementById('btnFichaBiEvolucao')?.addEventListener('click', () => void carregarEvolucao4Bim());
  await carregarPeriodo();
}
