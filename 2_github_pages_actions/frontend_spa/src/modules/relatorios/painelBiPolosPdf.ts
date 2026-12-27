/**
 * Onda F19.2 (Ciclo 7) — Painel BI por Polo, Importação de Lotes (CSV/XLSX),
 * Gráficos (Chart.js lazy) e Caderno Consolidado PDF/XLSX (pdf-lib & xlsx lazy).
 *
 * Garantias:
 *   - Consome exclusivamente `rpc_relatorio_consolidado_polo` e `rpc_bi_importar_lote_indicadores`.
 *   - Não inclui linhas individuais de escola nem dados pessoais no caderno consolidado.
 *   - `polo_territorial` é sempre exibido como "Agrupamento provisório".
 *   - Exportação exige `relatorios.exportar` (no botão e na ação, inclusive por teclado).
 *   - Importação exige `relatorios.ver`, `escolas.editar`, setor `GABINETE` ou
 *     `PEDAGOGICO` `ENCARREGADO`, e `checkMfaStatus().currentLevel === 'aal2'`
 *     verificado imediatamente antes da confirmação.
 */

import '../../styles/f19Integracao.css';
import {
  destroyChartInContainer,
  renderHorizontalBarChart,
  renderLineChart,
  renderScatterChart,
} from '../../core/chartsAdapter';
import { confirmarAcao } from '../../core/dialogService';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { getContextoAtual } from '../../core/rbacEngine';
import { sanitizeRowsForExport } from '../../core/safeSpreadsheet';
import {
  avaliarAcessoBiEscolar,
  type BiImportacaoResultado,
  type BiLoteValidacaoResultado,
  type BiPoloConsolidadoItem,
  type BiRelatorioPoloResponse,
  type BimestreBi,
  formatarBaseFrequenciaBi,
  formatarInteiroBi,
  formatarPctBi,
  formatarPeriodoBi,
  formatarRotuloPolo,
  parseCsvIndicadores,
  parseXlsxMatrixIndicadores,
  toWinAnsiSafeBi,
  traduzirErroBiSql,
  validarFiltroBi,
  validarLoteIndicadores,
} from '../f19Contratos';

export interface OpcoesCadernoBi {
  dataConsultaIso?: string;
}

const CONTAINER_ID = 'relatoriosBiPolosPane';

let relatorioAtual: BiRelatorioPoloResponse | null = null;
let dataConsultaOperacionalIso = '';
let polosConhecidos: string[] = [];
let curva4Bim: Array<BiRelatorioPoloResponse | null> = [null, null, null, null];
let previaImportacao: BiLoteValidacaoResultado | null = null;
let nomeArquivoImport = '';
let consultaSeq = 0;
let curvaSeq = 0;
let previaSeq = 0;
let importando = false;
let listenersBound = false;

function getSbClient(): any {
  const supa = (window as any).OlymposSupabase;
  if (!supa) return null;
  return typeof supa.getClient === 'function' ? supa.getClient() : supa.client || null;
}

async function obterCurrentAal(): Promise<string> {
  try {
    const supa = (window as any).OlymposSupabase;
    if (supa && typeof supa.checkMfaStatus === 'function') {
      const st = await supa.checkMfaStatus();
      return String(st?.currentLevel || st?.currentAal || 'aal1').toLowerCase();
    }
  } catch {
    // fallback conservador
  }
  return 'aal1';
}

function fmtDataHoraBr(iso: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR');
}

function setBanner(id: string, texto: string, tom: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'f19-status-banner';
  if (tom !== 'info') el.classList.add(`is-${tom}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function textoValorOuIndisponivel(v: number | null | undefined): string {
  if (v === null || v === undefined) return 'Acesso indisponível';
  return String(v);
}

function textoFrequenciaOuSemBase(p: BiPoloConsolidadoItem): string {
  if (p.frequencia_ponderada_pct === null || p.frequencia_ponderada_pct === undefined) {
    return 'Sem base de frequência';
  }
  return formatarPctBi(p.frequencia_ponderada_pct);
}

function textoAbaixoMetaFreq(p: BiPoloConsolidadoItem, metaPct: number | null): string {
  if (metaPct === null || metaPct === undefined) return 'Meta não definida para o período';
  if (p.escolas_com_frequencia === 0) return 'Sem base de frequência';
  if (p.escolas_abaixo_meta_frequencia === null || p.escolas_abaixo_meta_frequencia === undefined) {
    return 'Sem base de frequência';
  }
  return String(p.escolas_abaixo_meta_frequencia);
}

function textoAbaixoMetaIdeb(p: BiPoloConsolidadoItem): string {
  if (p.escolas_com_ideb_comparavel === 0 || p.escolas_abaixo_meta_ideb === null) {
    return 'Sem comparação';
  }
  return String(p.escolas_abaixo_meta_ideb);
}

function quebrarTextoPdf(
  texto: string,
  maxWidth: number,
  fontObj: { widthOfTextAtSize: (text: string, size: number) => number },
  size: number,
): string[] {
  const safe = toWinAnsiSafeBi(texto).trim();
  if (!safe) return ['—'];
  if (fontObj.widthOfTextAtSize(safe, size) <= maxWidth) return [safe];

  const partirSegmentoLonga = (seg: string): string[] => {
    if (fontObj.widthOfTextAtSize(seg, size) <= maxWidth) return [seg];
    // Primeiro tenta quebrar após underscores mantendo o `_` ao final do segmento
    const partes = seg.split(/(_)/);
    const tokens: string[] = [];
    for (let i = 0; i < partes.length; i++) {
      if (partes[i] === '_' && tokens.length > 0) {
        tokens[tokens.length - 1] += '_';
      } else if (partes[i]) {
        tokens.push(partes[i]);
      }
    }
    const linhas: string[] = [];
    let atual = '';
    const empurrarPorCaractere = (tok: string) => {
      let buf = '';
      for (const ch of tok) {
        const cand = buf + ch;
        if (buf && fontObj.widthOfTextAtSize(cand, size) > maxWidth) {
          linhas.push(buf);
          buf = ch;
        } else {
          buf = cand;
        }
      }
      atual = buf;
    };

    for (const tok of tokens) {
      if (!atual) {
        if (fontObj.widthOfTextAtSize(tok, size) <= maxWidth) {
          atual = tok;
        } else {
          empurrarPorCaractere(tok);
        }
      } else {
        const cand = atual + tok;
        if (fontObj.widthOfTextAtSize(cand, size) <= maxWidth) {
          atual = cand;
        } else {
          linhas.push(atual);
          atual = '';
          if (fontObj.widthOfTextAtSize(tok, size) <= maxWidth) {
            atual = tok;
          } else {
            empurrarPorCaractere(tok);
          }
        }
      }
    }
    if (atual) linhas.push(atual);
    return linhas.length > 0 ? linhas : [seg];
  };

  const palavras = safe.split(/\s+/);
  const linhas: string[] = [];
  let atual = '';

  for (const palavra of palavras) {
    const cand = atual ? `${atual} ${palavra}` : palavra;
    if (fontObj.widthOfTextAtSize(cand, size) <= maxWidth) {
      atual = cand;
      continue;
    }
    if (atual) {
      linhas.push(atual);
      atual = '';
    }
    if (fontObj.widthOfTextAtSize(palavra, size) <= maxWidth) {
      atual = palavra;
    } else {
      const sub = partirSegmentoLonga(palavra);
      linhas.push(...sub.slice(0, -1));
      atual = sub[sub.length - 1] || '';
    }
  }
  if (atual) linhas.push(atual);
  return linhas.length > 0 ? linhas : [safe];
}

/**
 * Gera o caderno consolidado por polo em PDF vetorial (sem linhas individuais de escola).
 */
export async function gerarCadernoBiPolosPdfBytes(
  rel: BiRelatorioPoloResponse,
  opcoes?: OpcoesCadernoBi,
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 841.89; // A4 landscape
  const pageHeight = 595.28;
  const margin = 28;
  const bottomMargin = 36;
  const cellPadX = 3;
  const lineHeight = 9.2;
  const tableWidth = 785;

  const colDefs = [
    { label: 'Polo (provisório)', w: 176, size: 6.8, bold: true },
    { label: 'Unid.', w: 34, size: 7, bold: false },
    { label: 'Com ind.', w: 40, size: 7, bold: false },
    { label: 'Matr.', w: 44, size: 7, bold: false },
    { label: 'Base Freq.', w: 56, size: 6.8, bold: false },
    { label: 'Freq. Pond.', w: 78, size: 6.6, bold: false },
    { label: 'Ab. Meta F.', w: 80, size: 6.5, bold: false },
    { label: 'IDEB comp.', w: 46, size: 7, bold: false },
    { label: 'Ab. IDEB', w: 64, size: 6.6, bold: false },
    { label: 'Manut. Ab.', w: 56, size: 6.6, bold: false },
    { label: 'Manut. Res.', w: 56, size: 6.6, bold: false },
    { label: 'Rotas', w: 55, size: 6.6, bold: false },
  ];
  const cols: Array<{ label: string; x: number; w: number; size: number; bold: boolean }> = [];
  let cursorX = margin;
  for (const def of colDefs) {
    cols.push({ ...def, x: cursorX });
    cursorX += def.w;
  }

  const consultaStr = fmtDataHoraBr(opcoes?.dataConsultaIso || new Date().toISOString());
  const periodoStr = formatarPeriodoBi(rel.ano_letivo, rel.bimestre);
  const filtroStr = formatarRotuloPolo(rel.polo_territorial);
  const coberturaTotal = (rel.polos || []).reduce((acc, p) => acc + Number(p.com_indicadores || 0), 0);
  const metaTxt =
    rel.meta_frequencia_pct === null || rel.meta_frequencia_pct === undefined
      ? 'Meta não definida para o período'
      : `${formatarPctBi(rel.meta_frequencia_pct)}`;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawLine = (
    txt: string,
    x: number,
    yPos: number,
    size = 9,
    bold = false,
    color = rgb(0.06, 0.09, 0.16),
  ) => {
    page.drawText(toWinAnsiSafeBi(txt), {
      x,
      y: yPos,
      size,
      font: bold ? fontBold : font,
      color,
    });
  };

  const desenharCabecalhoTabela = () => {
    const headerLines = cols.map((c) => quebrarTextoPdf(c.label, c.w - cellPadX * 2, fontBold, 6.8));
    const maxLines = Math.max(1, ...headerLines.map((l) => l.length));
    const headerHeight = maxLines * 8.6 + 8;

    page.drawRectangle({
      x: margin,
      y: y - headerHeight,
      width: tableWidth,
      height: headerHeight,
      color: rgb(0.91, 0.94, 0.98),
      borderColor: rgb(0.79, 0.84, 0.9),
      borderWidth: 0.6,
    });
    for (let ci = 0; ci < cols.length; ci++) {
      const c = cols[ci];
      const linhas = headerLines[ci];
      for (let li = 0; li < linhas.length; li++) {
        drawLine(linhas[li], c.x + cellPadX, y - 10 - li * 8.6, 6.8, true, rgb(0.06, 0.09, 0.16));
      }
    }
    y -= headerHeight;
  };

  const desenharCabecalhoPagina = (continuacao: boolean) => {
    y = pageHeight - margin;
    if (!continuacao) {
      drawLine('SMEB Ceará-Mirim/RN — Caderno Consolidado por Polo (BI Zero-PII)', margin, y - 10, 13.5, true);
      y -= 24;
      drawLine(`Período: ${periodoStr} | Filtro: ${filtroStr}`, margin, y, 9.5, false);
      y -= 13;
      drawLine(
        `Cobertura: ${coberturaTotal}/${rel.total_escolas} unidades com indicadores | Polos exibidos: ${rel.total_polos} | Meta de frequência: ${metaTxt}`,
        margin,
        y,
        8.6,
      );
      y -= 13;
      drawLine(
        `Consulta operacional: ${consultaStr} | Agrupamento provisório (sujeito à confirmação da SMEB)`,
        margin,
        y,
        8.2,
        false,
        rgb(0.35, 0.25, 0.05),
      );
      y -= 12;
      drawLine(
        'Nota: Uma rota pode atender mais de um polo; não somar polos para obter o total da rede. Sem linhas individuais de escola.',
        margin,
        y,
        7.8,
        false,
        rgb(0.28, 0.33, 0.41),
      );
      y -= 12;
    } else {
      drawLine('SMEB Ceará-Mirim/RN — Caderno Consolidado por Polo (continuação)', margin, y - 9, 11, true);
      y -= 21;
      drawLine(
        `Período: ${periodoStr} | Filtro: ${filtroStr} | Meta de frequência: ${metaTxt}`,
        margin,
        y,
        8.2,
      );
      y -= 12;
      drawLine(
        `Consulta operacional: ${consultaStr} | Agrupamento provisório`,
        margin,
        y,
        7.8,
        false,
        rgb(0.35, 0.25, 0.05),
      );
      y -= 10;
    }
    desenharCabecalhoTabela();
  };

  desenharCabecalhoPagina(false);

  const polos = rel.polos || [];
  for (let rowIdx = 0; rowIdx < polos.length; rowIdx++) {
    const p = polos[rowIdx];
    const values = [
      String(p.polo_territorial || ''),
      String(p.total_escolas),
      String(p.com_indicadores),
      p.matriculas_ativas === null ? '—' : String(p.matriculas_ativas),
      formatarBaseFrequenciaBi(p.matriculas_com_frequencia, p.matriculas_ativas),
      textoFrequenciaOuSemBase(p),
      textoAbaixoMetaFreq(p, rel.meta_frequencia_pct),
      String(p.escolas_com_ideb_comparavel),
      textoAbaixoMetaIdeb(p),
      textoValorOuIndisponivel(p.chamados_manutencao_abertos),
      textoValorOuIndisponivel(p.chamados_manutencao_resolvidos),
      textoValorOuIndisponivel(p.rotas_ativas),
    ];

    const wrappedCols = values.map((val, ci) => {
      const c = cols[ci];
      return quebrarTextoPdf(val, c.w - cellPadX * 2, c.bold ? fontBold : font, c.size);
    });
    const maxLines = Math.max(1, ...wrappedCols.map((l) => l.length));
    const rowHeight = maxLines * lineHeight + 8;

    if (y - rowHeight < bottomMargin) {
      page = doc.addPage([pageWidth, pageHeight]);
      desenharCabecalhoPagina(true);
    }

    if (rowIdx % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - rowHeight,
        width: tableWidth,
        height: rowHeight,
        color: rgb(0.97, 0.98, 0.995),
      });
    }

    for (let ci = 0; ci < cols.length; ci++) {
      const c = cols[ci];
      const linhas = wrappedCols[ci];
      for (let li = 0; li < linhas.length; li++) {
        drawLine(linhas[li], c.x + cellPadX, y - 10.5 - li * lineHeight, c.size, c.bold, rgb(0.06, 0.09, 0.16));
      }
    }

    page.drawLine({
      start: { x: margin, y: y - rowHeight },
      end: { x: margin + tableWidth, y: y - rowHeight },
      thickness: 0.4,
      color: rgb(0.82, 0.86, 0.91),
    });

    y -= rowHeight;
  }

  const allPages = doc.getPages();
  const totalPages = allPages.length;
  for (let i = 0; i < totalPages; i++) {
    const pg = allPages[i];
    pg.drawText(
      toWinAnsiSafeBi(`Página ${i + 1} de ${totalPages} · BI Zero-PII · Agrupamento provisório`),
      {
        x: margin,
        y: 16,
        size: 7.5,
        font,
        color: rgb(0.39, 0.45, 0.53),
      },
    );
  }

  return doc.save();
}

/**
 * Monta o Workbook XLSX consolidado por polo (2 abas: Resumo_Periodo e Consolidado_Polos).
 * Sem linhas individuais de escola e sem dados pessoais.
 */
export function construirWorkbookBiPolosXlsx(
  XLSX: any,
  rel: BiRelatorioPoloResponse,
  opcoes?: OpcoesCadernoBi,
): any {
  const wb = XLSX.utils.book_new();
  const coberturaTotal = (rel.polos || []).reduce((acc, p) => acc + Number(p.com_indicadores || 0), 0);
  const resumoRows = [
    { Campo: 'Órgão', Valor: 'SMEB Ceará-Mirim/RN' },
    { Campo: 'Período', Valor: formatarPeriodoBi(rel.ano_letivo, rel.bimestre) },
    { Campo: 'Filtro de polo', Valor: formatarRotuloPolo(rel.polo_territorial) },
    { Campo: 'Situação territorial', Valor: 'Agrupamento provisório' },
    {
      Campo: 'Meta de frequência (%)',
      Valor:
        rel.meta_frequencia_pct === null || rel.meta_frequencia_pct === undefined
          ? 'Meta não definida para o período'
          : rel.meta_frequencia_pct,
    },
    { Campo: 'Unidades no recorte', Valor: rel.total_escolas },
    { Campo: 'Unidades com indicadores', Valor: coberturaTotal },
    { Campo: 'Total de agrupamentos', Valor: rel.total_polos },
    { Campo: 'Data da consulta operacional', Valor: fmtDataHoraBr(opcoes?.dataConsultaIso || new Date().toISOString()) },
    {
      Campo: 'Nota sobre rotas',
      Valor: 'Uma rota pode atender mais de um polo; não somar polos para obter o total da rede.',
    },
    { Campo: 'Observação de privacidade', Valor: 'Consolidado agregado Zero-PII sem linhas individuais de escola.' },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sanitizeRowsForExport(resumoRows)), 'Resumo_Periodo');

  const poloRows = (rel.polos || []).map((p) => ({
    Polo_Territorial_Provisorio: p.polo_territorial,
    Carater_Territorial: 'Agrupamento provisório',
    Total_Unidades: p.total_escolas,
    Unidades_Com_Indicadores: p.com_indicadores,
    Matriculas_Ativas: p.matriculas_ativas === null ? '—' : p.matriculas_ativas,
    Matriculas_Com_Frequencia: p.matriculas_ativas === null ? 'Sem base' : p.matriculas_com_frequencia,
    Base_Frequencia: formatarBaseFrequenciaBi(p.matriculas_com_frequencia, p.matriculas_ativas),
    Frequencia_Ponderada_Pct:
      p.frequencia_ponderada_pct === null ? 'Sem base de frequência' : p.frequencia_ponderada_pct,
    Unidades_Com_Frequencia: p.escolas_com_frequencia,
    Unidades_Abaixo_Meta_Frequencia: textoAbaixoMetaFreq(p, rel.meta_frequencia_pct),
    Unidades_Com_IDEB_Comparavel: p.escolas_com_ideb_comparavel,
    Unidades_Abaixo_Meta_IDEB: textoAbaixoMetaIdeb(p),
    Chamados_Manutencao_Abertos: p.chamados_manutencao_abertos === null ? 'Acesso indisponível' : p.chamados_manutencao_abertos,
    Chamados_Manutencao_Resolvidos: p.chamados_manutencao_resolvidos === null ? 'Acesso indisponível' : p.chamados_manutencao_resolvidos,
    Rotas_Ativas_No_Polo: p.rotas_ativas === null ? 'Acesso indisponível' : p.rotas_ativas,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sanitizeRowsForExport(poloRows)), 'Consolidado_Polos');
  return wb;
}

function atualizarBotoesExportacao(): void {
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  const temRel = Boolean(relatorioAtual);
  const canExp = acesso.podeExportarBi && temRel;
  for (const id of ['btnBiPolosExportPdf', 'btnBiPolosExportXlsx']) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (!btn) continue;
    btn.classList.toggle('hidden', !acesso.podeExportarBi);
    btn.disabled = !canExp;
    btn.setAttribute('aria-disabled', canExp ? 'false' : 'true');
  }
}

function atualizarSelectPolosBi(): void {
  const sel = document.getElementById('biPolosPoloSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const atual = sel.value;
  const opts = ['<option value="">Todos os agrupamentos (provisório)</option>'];
  for (const p of polosConhecidos) {
    opts.push(
      `<option value="${escapeHtml(p)}"${p === atual ? ' selected' : ''}>${escapeHtml(formatarRotuloPolo(p))}</option>`,
    );
  }
  sel.innerHTML = opts.join('');
}

function limparEstadoBiPolos(): void {
  consultaSeq++;
  curvaSeq++;
  previaSeq++;
  relatorioAtual = null;
  dataConsultaOperacionalIso = '';
  curva4Bim = [null, null, null, null];
  previaImportacao = null;
  nomeArquivoImport = '';
  polosConhecidos = [];
  importando = false;

  destroyChartInContainer(document.getElementById('biChartPolosFreq'));
  destroyChartInContainer(document.getElementById('biChartCurva4Bim'));
  destroyChartInContainer(document.getElementById('biChartManutFreq'));
}

function renderizarKpisETabela(): void {
  const kpiEl = document.getElementById('biPolosKpis');
  const tabWrap = document.getElementById('biPolosTabelaWrap');
  const notaMetaEl = document.getElementById('biPolosMetaNota');
  if (!relatorioAtual) {
    kpiEl?.replaceChildren();
    tabWrap?.replaceChildren();
    if (notaMetaEl) notaMetaEl.textContent = '';
    atualizarBotoesExportacao();
    return;
  }

  const polos = relatorioAtual.polos || [];
  const comIndTotal = polos.reduce((a, p) => a + Number(p.com_indicadores || 0), 0);
  const temAlgumaMatricula = polos.some((p) => p.matriculas_ativas !== null && p.matriculas_ativas !== undefined);
  const matrTotal = polos.reduce((a, p) => a + (p.matriculas_ativas ?? 0), 0);
  const baseFreqTotal = polos.reduce((a, p) => a + Number(p.matriculas_com_frequencia || 0), 0);
  const abaixoIdebTotal = polos.reduce((a, p) => a + (p.escolas_abaixo_meta_ideb ?? 0), 0);
  const compIdebTotal = polos.reduce((a, p) => a + Number(p.escolas_com_ideb_comparavel || 0), 0);
  const metaTxt =
    relatorioAtual.meta_frequencia_pct === null || relatorioAtual.meta_frequencia_pct === undefined
      ? 'Meta não definida para o período'
      : formatarPctBi(relatorioAtual.meta_frequencia_pct);

  if (notaMetaEl) {
    notaMetaEl.textContent =
      `Consulta operacional: ${fmtDataHoraBr(dataConsultaOperacionalIso)} · Agrupamento provisório · ` +
      `Uma rota pode atender mais de um polo; não somar polos para obter o total da rede.`;
  }

  if (kpiEl) {
    kpiEl.innerHTML =
      `<div class="f19-kpi-card"><span class="f19-kpi-label">Unidades com indicadores</span><span class="f19-kpi-value">${comIndTotal} / ${relatorioAtual.total_escolas}</span><span class="f19-kpi-sub">${relatorioAtual.total_polos} agrupamento(s) provisório(s)</span></div>` +
      `<div class="f19-kpi-card"><span class="f19-kpi-label">Matrículas ativas</span><span class="f19-kpi-value">${temAlgumaMatricula ? formatarInteiroBi(matrTotal) : '—'}</span><span class="f19-kpi-sub">Base de frequência: ${temAlgumaMatricula ? formatarBaseFrequenciaBi(baseFreqTotal, matrTotal) : 'Sem base'}</span></div>` +
      `<div class="f19-kpi-card"><span class="f19-kpi-label">Meta de frequência</span><span class="f19-kpi-value" style="font-size:${relatorioAtual.meta_frequencia_pct === null ? '0.98rem' : '1.35rem'}">${escapeHtml(metaTxt)}</span><span class="f19-kpi-sub">${escapeHtml(formatarPeriodoBi(relatorioAtual.ano_letivo, relatorioAtual.bimestre))}</span></div>` +
      `<div class="f19-kpi-card"><span class="f19-kpi-label">Abaixo da meta IDEB</span><span class="f19-kpi-value">${compIdebTotal > 0 ? abaixoIdebTotal : '—'}</span><span class="f19-kpi-sub">${compIdebTotal} unidade(s) com IDEB comparável</span></div>`;
  }

  if (tabWrap) {
    if (polos.length === 0) {
      tabWrap.innerHTML = '<p class="f19-subtitle" style="padding:12px;">Nenhum agrupamento encontrado para o filtro selecionado.</p>';
    } else {
      const rows = polos
        .map(
          (p) =>
            `<tr>` +
            `<td><strong>${escapeHtml(p.polo_territorial)}</strong><div><span class="f19-badge f19-badge--warn">Agrupamento provisório</span></div></td>` +
            `<td>${formatarInteiroBi(p.total_escolas)}</td>` +
            `<td>${formatarInteiroBi(p.com_indicadores)}</td>` +
            `<td>${p.matriculas_ativas === null ? '—' : formatarInteiroBi(p.matriculas_ativas)}</td>` +
            `<td>${escapeHtml(textoFrequenciaOuSemBase(p))}<div class="f19-subtitle">Base: ${escapeHtml(formatarBaseFrequenciaBi(p.matriculas_com_frequencia, p.matriculas_ativas))}</div></td>` +
            `<td>${escapeHtml(textoAbaixoMetaFreq(p, relatorioAtual?.meta_frequencia_pct ?? null))}</td>` +
            `<td>${escapeHtml(textoAbaixoMetaIdeb(p))}<div class="f19-subtitle">${formatarInteiroBi(p.escolas_com_ideb_comparavel)} comparável(is)</div></td>` +
            `<td>${escapeHtml(textoValorOuIndisponivel(p.chamados_manutencao_abertos))}<div class="f19-subtitle">Resolv.: ${escapeHtml(textoValorOuIndisponivel(p.chamados_manutencao_resolvidos))}</div></td>` +
            `<td>${escapeHtml(textoValorOuIndisponivel(p.rotas_ativas))}</td>` +
            `</tr>`,
        )
        .join('');

      tabWrap.innerHTML =
        `<table id="biPolosTabela" class="clean-table">` +
        `<thead><tr>` +
        `<th>Polo (Agrupamento provisório)</th><th>Unidades</th><th>Com ind.</th><th>Matrículas</th>` +
        `<th>Frequência ponderada</th><th>Abaixo meta freq.</th><th>Abaixo meta IDEB</th>` +
        `<th>Manutenção (abertos)</th><th>Rotas no polo</th>` +
        `</tr></thead><tbody>${rows}</tbody></table>`;
    }
  }

  atualizarBotoesExportacao();
  void renderizarGraficos();
}

async function renderizarGraficos(): Promise<void> {
  if (!relatorioAtual) return;
  const polos = relatorioAtual.polos || [];

  // Gráfico 1: Comparativo de frequência ponderada por polo
  const freqContainer = document.getElementById('biChartPolosFreq');
  const freqTable = document.getElementById('biChartPolosFreqTabela');
  const comFreq = polos.filter((p) => p.frequencia_ponderada_pct !== null);
  if (comFreq.length > 0) {
    await renderHorizontalBarChart(freqContainer, {
      labels: comFreq.map((p) => p.polo_territorial),
      datasets: [
        {
          label: 'Frequência ponderada (%)',
          data: comFreq.map((p) => Number(p.frequencia_ponderada_pct)),
          backgroundColor: '#1d4ed8',
        },
      ],
      ariaLabel: 'Frequência ponderada por agrupamento territorial provisório',
    });
    if (freqTable) {
      freqTable.innerHTML = comFreq
        .map((p) => `<tr><td>${escapeHtml(p.polo_territorial)}</td><td>${escapeHtml(formatarPctBi(p.frequencia_ponderada_pct))}</td></tr>`)
        .join('');
    }
  } else {
    destroyChartInContainer(freqContainer);
    if (freqContainer) freqContainer.innerHTML = '<p class="f19-subtitle">Sem base de frequência para plotar neste período.</p>';
    if (freqTable) freqTable.innerHTML = '<tr><td colspan="2">Sem base de frequência.</td></tr>';
  }

  // Gráfico 3: Manutenção visível x Frequência (omite polos sem base ou sem acesso)
  const scatterContainer = document.getElementById('biChartManutFreq');
  const scatterTable = document.getElementById('biChartManutFreqTabela');
  const pts = polos
    .filter((p) => p.chamados_manutencao_abertos !== null && p.frequencia_ponderada_pct !== null)
    .map((p) => ({
      x: Number(p.chamados_manutencao_abertos),
      y: Number(p.frequencia_ponderada_pct),
      label: p.polo_territorial,
    }));
  if (pts.length > 0) {
    await renderScatterChart(scatterContainer, {
      points: pts,
      datasetLabel: 'Polos (manutenção x frequência)',
      xLabel: 'Chamados de manutenção abertos',
      yLabel: 'Frequência ponderada (%)',
      pointColor: '#b45309',
      ariaLabel: 'Relação entre manutenção aberta visível e frequência ponderada por polo',
    });
    if (scatterTable) {
      scatterTable.innerHTML = pts
        .map((p) => `<tr><td>${escapeHtml(p.label)}</td><td>${p.x}</td><td>${escapeHtml(formatarPctBi(p.y))}</td></tr>`)
        .join('');
    }
  } else {
    destroyChartInContainer(scatterContainer);
    if (scatterContainer) {
      scatterContainer.innerHTML = '<p class="f19-subtitle">Pontos omitidos (sem base de frequência ou manutenção indisponível).</p>';
    }
    if (scatterTable) scatterTable.innerHTML = '<tr><td colspan="3">Sem pares completos disponíveis.</td></tr>';
  }
}

async function carregarCurva4Bimestres(): Promise<void> {
  if (!relatorioAtual) return;
  const seq = ++curvaSeq;
  const client = getSbClient();
  if (!client || typeof client.rpc !== 'function') return;

  const lineContainer = document.getElementById('biChartCurva4Bim');
  const lineTable = document.getElementById('biChartCurva4BimTabela');
  if (lineContainer) lineContainer.innerHTML = '<p class="f19-subtitle">Carregando curva dos 4 bimestres...</p>';

  const ano = relatorioAtual.ano_letivo;
  const polo = relatorioAtual.polo_territorial;

  try {
    const resList = await Promise.all(
      [1, 2, 3, 4].map((b) =>
        client.rpc('rpc_relatorio_consolidado_polo', { p_ano: ano, p_bimestre: b, p_polo: polo || null }),
      ),
    );
    if (seq !== curvaSeq) return;
    curva4Bim = resList.map((r) => (!r.error && r.data ? (r.data as BiRelatorioPoloResponse) : null));

    const vals: Array<number | null> = curva4Bim.map((r) => {
      if (!r || !r.polos?.length) return null;
      let num = 0;
      let den = 0;
      for (const p of r.polos) {
        if (p.frequencia_ponderada_pct !== null && p.matriculas_com_frequencia > 0) {
          num += Number(p.frequencia_ponderada_pct) * Number(p.matriculas_com_frequencia);
          den += Number(p.matriculas_com_frequencia);
        }
      }
      return den > 0 ? Math.round((num / den) * 100) / 100 : null;
    });

    const labels = ['1º bim.', '2º bim.', '3º bim.', '4º bim.'];
    if (vals.some((v) => v !== null)) {
      await renderLineChart(lineContainer, {
        labels,
        datasets: [{ label: `Frequência ponderada (${ano})`, data: vals, borderColor: '#065f46' }],
        ariaLabel: 'Curva de frequência ponderada dos 4 bimestres preservando lacunas',
        yMin: 0,
        yMax: 100,
      });
    } else {
      destroyChartInContainer(lineContainer);
      if (lineContainer) {
        lineContainer.innerHTML = '<p class="f19-subtitle">Sem séries nos bimestres 1 a 4 (lacunas preservadas).</p>';
      }
    }

    if (lineTable) {
      lineTable.innerHTML = labels
        .map((lb, idx) => `<tr><td>${lb}</td><td>${vals[idx] === null ? 'Sem série' : escapeHtml(formatarPctBi(vals[idx]))}</td></tr>`)
        .join('');
    }
  } catch {
    if (seq !== curvaSeq) return;
    if (lineContainer) lineContainer.innerHTML = '<p class="f19-subtitle">Falha ao carregar curva dos 4 bimestres.</p>';
  }
}

async function consultarRelatorioBi(): Promise<void> {
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    setBanner('biPolosStatusBanner', acesso.motivoLeitura || 'Acesso negado.', 'warn');
    return;
  }

  const anoInp = document.getElementById('biPolosAnoInput') as HTMLInputElement | null;
  const bimSel = document.getElementById('biPolosBimestreSelect') as HTMLSelectElement | null;
  const poloSel = document.getElementById('biPolosPoloSelect') as HTMLSelectElement | null;
  const valid = validarFiltroBi(anoInp?.value, bimSel?.value, poloSel?.value);
  if (!valid.ok) {
    setBanner('biPolosStatusBanner', valid.erro, 'warn');
    return;
  }

  const client = getSbClient();
  if (!client || typeof client.rpc !== 'function') {
    setBanner('biPolosStatusBanner', 'Cliente Supabase indisponível.', 'error');
    return;
  }

  const seq = ++consultaSeq;
  const retryBtn = document.getElementById('btnBiPolosTentarNovamente');
  retryBtn?.classList.add('hidden');
  setBanner('biPolosStatusBanner', `Consultando ${formatarPeriodoBi(valid.ano, valid.bimestre)}...`, 'info');

  try {
    const { data, error } = await client.rpc('rpc_relatorio_consolidado_polo', {
      p_ano: valid.ano,
      p_bimestre: valid.bimestre,
      p_polo: valid.polo,
    });
    if (seq !== consultaSeq) return;

    if (error) {
      relatorioAtual = null;
      renderizarKpisETabela();
      setBanner('biPolosStatusBanner', traduzirErroBiSql(error).mensagem, 'error');
      retryBtn?.classList.remove('hidden');
      return;
    }

    relatorioAtual = data as BiRelatorioPoloResponse;
    dataConsultaOperacionalIso = new Date().toISOString();
    const setPolos = new Set<string>(polosConhecidos);
    for (const p of relatorioAtual.polos || []) {
      if (p.polo_territorial) setPolos.add(p.polo_territorial);
    }
    polosConhecidos = Array.from(setPolos).sort();
    atualizarSelectPolosBi();
    renderizarKpisETabela();

    const comInd = (relatorioAtual.polos || []).reduce((a, p) => a + Number(p.com_indicadores || 0), 0);
    if (relatorioAtual.total_escolas === 0) {
      setBanner('biPolosStatusBanner', 'Nenhuma unidade encontrada para o filtro selecionado.', 'warn');
    } else if (comInd === 0) {
      setBanner(
        'biPolosStatusBanner',
        `Sem indicadores no período (${formatarPeriodoBi(valid.ano, valid.bimestre)}). ${relatorioAtual.total_escolas} unidade(s) em ${relatorioAtual.total_polos} agrupamento(s) provisório(s).`,
        'warn',
      );
    } else {
      setBanner(
        'biPolosStatusBanner',
        `Relatório carregado: ${comInd}/${relatorioAtual.total_escolas} unidade(s) com indicadores em ${formatarPeriodoBi(valid.ano, valid.bimestre)}.`,
        'ok',
      );
    }
  } catch (err) {
    if (seq !== consultaSeq) return;
    setBanner('biPolosStatusBanner', traduzirErroBiSql(err).mensagem, 'error');
    retryBtn?.classList.remove('hidden');
  }
}

async function exportarPdfBi(): Promise<void> {
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeExportarBi) {
    showToast('Sem permissão para exportar relatórios (relatorios.exportar).', true);
    return;
  }
  if (!relatorioAtual) {
    showToast('Consulte um período antes de exportar o caderno PDF.', true);
    return;
  }
  const btn = document.getElementById('btnBiPolosExportPdf') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const bytes = await gerarCadernoBiPolosPdfBytes(relatorioAtual, { dataConsultaIso: dataConsultaOperacionalIso });
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Caderno_BI_Polos_${relatorioAtual.ano_letivo}_B${relatorioAtual.bimestre}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Caderno PDF por polo exportado.');
  } catch (err: any) {
    showToast(`Falha ao gerar PDF: ${err?.message || 'erro'}`, true);
  } finally {
    atualizarBotoesExportacao();
  }
}

async function exportarXlsxBi(): Promise<void> {
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeExportarBi) {
    showToast('Sem permissão para exportar relatórios (relatorios.exportar).', true);
    return;
  }
  if (!relatorioAtual) {
    showToast('Consulte um período antes de exportar a planilha XLSX.', true);
    return;
  }
  const btn = document.getElementById('btnBiPolosExportXlsx') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const XLSX = await import('xlsx');
    const wb = construirWorkbookBiPolosXlsx(XLSX, relatorioAtual, { dataConsultaIso: dataConsultaOperacionalIso });
    const fileName = `Caderno_BI_Polos_${relatorioAtual.ano_letivo}_B${relatorioAtual.bimestre}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showToast(`Planilha ${fileName} exportada.`);
  } catch (err: any) {
    showToast(`Falha ao gerar XLSX: ${err?.message || 'erro'}`, true);
  } finally {
    atualizarBotoesExportacao();
  }
}

function renderizarPreviaImportacao(): void {
  const previewEl = document.getElementById('biImportPreviewWrap');
  const confirmBtn = document.getElementById('btnBiImportConfirmar') as HTMLButtonElement | null;
  if (!previewEl) return;

  if (!previaImportacao) {
    previewEl.replaceChildren();
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  if (!previaImportacao.ok) {
    const rows = previaImportacao.erros
      .slice(0, 50)
      .map(
        (e) =>
          `<tr><td>${e.linha === 0 ? 'Geral' : e.linha}</td><td class="f19-mono">${escapeHtml(e.coluna)}</td><td>${escapeHtml(e.mensagem)}</td></tr>`,
      )
      .join('');
    previewEl.innerHTML =
      `<div class="f19-status-banner is-error"><strong>Arquivo bloqueado (${previaImportacao.erros.length} erro(s)):</strong> corrija antes de confirmar o envio. Nenhum dado foi enviado.</div>` +
      `<div class="f19-table-wrap"><table class="clean-table"><thead><tr><th>Linha</th><th>Coluna</th><th>Ocorrência</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  const headRows = previaImportacao.linhas
    .slice(0, 20)
    .map(
      (l) =>
        `<tr><td class="f19-mono">${escapeHtml(l.codigo_inep)}</td><td>${l.bimestre}</td><td>${escapeHtml(l.etapa_ensino)}</td>` +
        `<td>${l.matriculas_ativas ?? '—'}</td><td>${l.taxa_frequencia_pct ?? '—'}</td><td>${l.ideb_observado ?? '—'}</td><td>${l.ideb_meta ?? '—'}</td></tr>`,
    )
    .join('');

  previewEl.innerHTML =
    `<div class="f19-note-box">Atenção: <strong>Cada linha substitui a série inteira dessa chave</strong> (INEP + ano + bimestre + etapa). Células vazias não viram zero no envio (a 101 aplica zero apenas a contagens omitidas e nulo às demais).</div>` +
    `<div class="f19-legend-strip">` +
    `<span class="f19-badge f19-badge--ok">${escapeHtml(nomeArquivoImport)}</span>` +
    `<span class="f19-badge f19-badge--info">Ano: ${previaImportacao.anoLetivo}</span>` +
    `<span class="f19-badge f19-badge--info">${previaImportacao.linhas.length} linha(s)</span>` +
    `<span class="f19-badge f19-badge--info">${previaImportacao.unidadesDistintas} unidade(s)</span>` +
    `</div>` +
    `<div class="f19-table-wrap"><table class="clean-table"><thead><tr>` +
    `<th>INEP</th><th>Bim.</th><th>Etapa</th><th>Matr.</th><th>Freq.%</th><th>IDEB obs.</th><th>IDEB meta</th>` +
    `</tr></thead><tbody>${headRows}</tbody></table></div>`;

  if (confirmBtn) confirmBtn.disabled = importando;
}

async function processarArquivoImportacao(file: File | null): Promise<void> {
  const seq = ++previaSeq;
  if (!file) {
    previaImportacao = null;
    nomeArquivoImport = '';
    renderizarPreviaImportacao();
    return;
  }
  const anoVal = (document.getElementById('biImportAnoInput') as HTMLInputElement | null)?.value;
  const nomeLocal = file.name;
  const lower = nomeLocal.toLowerCase();

  try {
    let novaPrevia: BiLoteValidacaoResultado;
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        if (seq !== previaSeq) return;
        previaImportacao = null;
        nomeArquivoImport = '';
        setBanner('biImportStatusBanner', 'Planilha sem abas.', 'error');
        renderizarPreviaImportacao();
        return;
      }
      const matrix = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { header: 1, raw: false, defval: '' }) as unknown[][];
      const { headers, rows } = parseXlsxMatrixIndicadores(matrix);
      novaPrevia = validarLoteIndicadores(headers, rows, anoVal);
    } else {
      const text = await file.text();
      const { headers, rows } = parseCsvIndicadores(text);
      novaPrevia = validarLoteIndicadores(headers, rows, anoVal);
    }
    if (seq !== previaSeq) return;
    previaImportacao = novaPrevia;
    nomeArquivoImport = nomeLocal;
    setBanner('biImportStatusBanner', '', 'info');
  } catch {
    if (seq !== previaSeq) return;
    previaImportacao = null;
    nomeArquivoImport = '';
    setBanner('biImportStatusBanner', 'Não foi possível ler o arquivo selecionado localmente.', 'error');
  }
  renderizarPreviaImportacao();
}

async function confirmarImportacaoLote(): Promise<void> {
  if (importando || !previaImportacao || !previaImportacao.ok || !previaImportacao.anoLetivo) return;

  const aal = await obterCurrentAal();
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), aal);
  if (!acesso.podeImportarAgora) {
    setBanner('biImportStatusBanner', acesso.motivoImportacao || 'Acesso insuficiente para importar.', 'error');
    return;
  }

  const ok = await confirmarAcao({
    title: 'Confirmar importação de lote BI',
    message:
      `Enviar ${previaImportacao.linhas.length} linha(s) de ${previaImportacao.unidadesDistintas} unidade(s) para o ano ${previaImportacao.anoLetivo}?\n` +
      'Cada linha substitui a série inteira dessa chave.',
    confirmLabel: 'Importar lote',
    cancelLabel: 'Cancelar',
  });
  if (!ok) return;

  importando = true;
  const confirmBtn = document.getElementById('btnBiImportConfirmar') as HTMLButtonElement | null;
  if (confirmBtn) confirmBtn.disabled = true;
  setBanner('biImportStatusBanner', 'Enviando lote agregado para validação no servidor...', 'info');

  try {
    const { data, error } = await getSbClient().rpc('rpc_bi_importar_lote_indicadores', {
      p_ano: previaImportacao.anoLetivo,
      p_linhas: previaImportacao.linhas,
    });
    if (error) {
      setBanner('biImportStatusBanner', traduzirErroBiSql(error).mensagem, 'error');
      return;
    }

    const res = data as BiImportacaoResultado;
    setBanner(
      'biImportStatusBanner',
      `Lote importado: ${res.recebidas} recebida(s), ${res.gravadas} gravada(s), ${res.inalteradas} inalterada(s), ${res.unidades} unidade(s). Referência: ${res.lote_id}.`,
      'ok',
    );
    showToast('Lote de indicadores importado.');

    const anoInp = document.getElementById('biPolosAnoInput') as HTMLInputElement | null;
    if (anoInp && res.ano_letivo) anoInp.value = String(res.ano_letivo);
    await consultarRelatorioBi();
    window.dispatchEvent(new CustomEvent('olympos:bi-indicadores-atualizados', { detail: { ano: res.ano_letivo } }));
  } catch (err) {
    setBanner('biImportStatusBanner', traduzirErroBiSql(err).mensagem, 'error');
  } finally {
    importando = false;
    if (confirmBtn) confirmBtn.disabled = !(previaImportacao?.ok);
  }
}

function vincularListenersGlobais(): void {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener('olympos:auth-changed', () => {
    limparEstadoBiPolos();
    const container = document.getElementById(CONTAINER_ID);
    if (container && !container.classList.contains('hidden')) {
      renderizarPainelBiPolos(container);
    }
  });
}

export function renderizarPainelBiPolos(container: HTMLElement): void {
  vincularListenersGlobais();
  const acesso = avaliarAcessoBiEscolar(getContextoAtual(), 'aal1');
  if (!acesso.podeLerBi) {
    limparEstadoBiPolos();
    container.innerHTML = `<div class="f19-status-banner is-warn">${escapeHtml(acesso.motivoLeitura || 'Acesso restrito.')}</div>`;
    return;
  }

  const anoPadrao = relatorioAtual?.ano_letivo || new Date().getFullYear();
  const bimPadrao: BimestreBi = relatorioAtual?.bimestre ?? 0;

  container.innerHTML =
    `<div class="f19-panel">` +
    `<div class="f19-panel-header">` +
    `<div class="f19-title-group">` +
    `<h3 class="f19-title">Indicadores escolares e relatórios por polo</h3>` +
    `<span class="f19-badge f19-badge--warn">Agrupamento provisório</span>` +
    `<span class="f19-badge f19-badge--info">Consolidado Zero-PII</span>` +
    `</div>` +
    `<div class="f19-actions-row">` +
    `<button type="button" id="btnBiPolosExportPdf" class="btn btn-secondary btn-sm${acesso.podeExportarBi ? '' : ' hidden'}" disabled>Exportar caderno PDF</button>` +
    `<button type="button" id="btnBiPolosExportXlsx" class="btn btn-accent btn-sm${acesso.podeExportarBi ? '' : ' hidden'}" disabled>Exportar XLSX</button>` +
    `</div>` +
    `</div>` +
    `<div class="f19-filters-grid">` +
    `<div class="f19-field"><label for="biPolosAnoInput">Ano letivo</label><input id="biPolosAnoInput" type="number" min="2000" max="9999" class="input-clean" value="${anoPadrao}" /></div>` +
    `<div class="f19-field"><label for="biPolosBimestreSelect">Bimestre</label><select id="biPolosBimestreSelect" class="input-clean">` +
    `<option value="0"${bimPadrao === 0 ? ' selected' : ''}>0 — Anual</option>` +
    `<option value="1"${bimPadrao === 1 ? ' selected' : ''}>1º bimestre</option>` +
    `<option value="2"${bimPadrao === 2 ? ' selected' : ''}>2º bimestre</option>` +
    `<option value="3"${bimPadrao === 3 ? ' selected' : ''}>3º bimestre</option>` +
    `<option value="4"${bimPadrao === 4 ? ' selected' : ''}>4º bimestre</option>` +
    `</select></div>` +
    `<div class="f19-field"><label for="biPolosPoloSelect">Polo (Agrupamento provisório)</label><select id="biPolosPoloSelect" class="input-clean"><option value="">Todos os agrupamentos (provisório)</option></select></div>` +
    `<div class="f19-actions-row">` +
    `<button type="button" id="btnBiPolosConsultar" class="btn btn-primary btn-sm">Consultar consolidado</button>` +
    `<button type="button" id="btnBiPolosTentarNovamente" class="btn btn-secondary btn-sm hidden">Tentar novamente</button>` +
    `</div>` +
    `</div>` +
    `<div id="biPolosStatusBanner" class="f19-status-banner hidden" role="status" aria-live="polite"></div>` +
    `<p id="biPolosMetaNota" class="f19-subtitle"></p>` +
    `<div id="biPolosKpis" class="f19-kpi-grid"></div>` +
    `<div id="biPolosTabelaWrap" class="f19-table-wrap"></div>` +
    `<div class="f19-charts-grid">` +
    `<article class="f19-chart-card"><h4 class="f19-chart-title">Frequência ponderada por polo</h4><div id="biChartPolosFreq" class="f19-chart-box"></div><details><summary>Tabela equivalente</summary><div class="f19-table-wrap"><table class="clean-table"><thead><tr><th>Polo</th><th>Frequência</th></tr></thead><tbody id="biChartPolosFreqTabela"></tbody></table></div></details></article>` +
    `<article class="f19-chart-card"><div class="f19-panel-header"><h4 class="f19-chart-title">Curva dos 4 bimestres</h4><button type="button" id="btnBiPolosCarregarCurva" class="btn btn-ghost btn-sm">Carregar 1º–4º</button></div><div id="biChartCurva4Bim" class="f19-chart-box"></div><details><summary>Tabela equivalente</summary><div class="f19-table-wrap"><table class="clean-table"><thead><tr><th>Bimestre</th><th>Frequência</th></tr></thead><tbody id="biChartCurva4BimTabela"></tbody></table></div></details></article>` +
    `<article class="f19-chart-card"><h4 class="f19-chart-title">Manutenção visível × Frequência</h4><div id="biChartManutFreq" class="f19-chart-box"></div><details><summary>Tabela equivalente</summary><div class="f19-table-wrap"><table class="clean-table"><thead><tr><th>Polo</th><th>Manut. aberta</th><th>Frequência</th></tr></thead><tbody id="biChartManutFreqTabela"></tbody></table></div></details></article>` +
    `</div>` +
    (acesso.perfilAutorizadoImportar
      ? `<section id="biPolosImportCard" class="f19-import-box" aria-labelledby="biImportTitle">` +
        `<div class="f19-panel-header"><h4 id="biImportTitle" class="f19-chart-title">Importar lote de indicadores (CSV / XLSX)</h4><span class="f19-badge f19-badge--warn">Exige MFA AAL2 na confirmação</span></div>` +
        `<div class="f19-filters-grid">` +
        `<div class="f19-field"><label for="biImportAnoInput">Ano letivo do lote</label><input id="biImportAnoInput" type="number" min="2000" max="9999" class="input-clean" value="${anoPadrao}" /></div>` +
        `<div class="f19-field"><label for="biImportArquivoInput">Arquivo CSV ou XLSX (processado localmente)</label><input id="biImportArquivoInput" type="file" accept=".csv,.xlsx,.xls" class="input-clean" /></div>` +
        `<div class="f19-actions-row"><button type="button" id="btnBiImportConfirmar" class="btn btn-primary btn-sm" disabled>Confirmar importação</button></div>` +
        `</div>` +
        `<div id="biImportStatusBanner" class="f19-status-banner hidden" role="status" aria-live="polite"></div>` +
        `<div id="biImportPreviewWrap"></div>` +
        `</section>`
      : '') +
    `</div>`;

  container.querySelector('#btnBiPolosConsultar')?.addEventListener('click', () => void consultarRelatorioBi());
  container.querySelector('#btnBiPolosTentarNovamente')?.addEventListener('click', () => void consultarRelatorioBi());
  container.querySelector('#btnBiPolosCarregarCurva')?.addEventListener('click', () => void carregarCurva4Bimestres());
  container.querySelector('#btnBiPolosExportPdf')?.addEventListener('click', () => void exportarPdfBi());
  container.querySelector('#btnBiPolosExportXlsx')?.addEventListener('click', () => void exportarXlsxBi());
  container.querySelector('#biImportArquivoInput')?.addEventListener('change', (ev) => {
    const file = (ev.target as HTMLInputElement).files?.[0] || null;
    void processarArquivoImportacao(file);
  });
  container.querySelector('#biImportAnoInput')?.addEventListener('change', (ev) => {
    const novoAno = String((ev.target as HTMLInputElement).value || '').trim();
    if (previaImportacao && String(previaImportacao.anoLetivo ?? '') === novoAno) return;
    const inp = document.getElementById('biImportArquivoInput') as HTMLInputElement | null;
    if (inp?.files?.[0]) void processarArquivoImportacao(inp.files[0]);
  });
  container.querySelector('#btnBiImportConfirmar')?.addEventListener('click', () => void confirmarImportacaoLote());

  atualizarSelectPolosBi();
  atualizarBotoesExportacao();
}

export async function montarPainelBiPolos(): Promise<void> {
  const container = document.getElementById(CONTAINER_ID);
  if (!container) return;
  if (!container.querySelector('#btnBiPolosConsultar')) {
    renderizarPainelBiPolos(container);
  }
}
