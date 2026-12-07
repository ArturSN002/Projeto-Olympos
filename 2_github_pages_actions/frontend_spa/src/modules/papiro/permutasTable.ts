/**
 * Hub Olympos — Módulo Papiro de Cadmo: Tabelas, Filtros, Abas, Portais e Exportação
 */
import { DocenteSeedRecord } from './docentesCearaMirim';
import {
  CadmoAba,
  HeraCompatibilidade,
  IntencaoPermuta,
  PORTAIS,
  PapiroState,
  ServidorCadmoConsolidado,
  VINCULOS_TRANSPARENCIA,
  VinculoTransparenciaRecord,
  calcularCompatibilidadeHera,
  normalizarBusca,
  normalizarTexto,
  obterBancoPermutas,
  obterColecaoServidoresCadmo,
} from './cruzador';

export const ITENS_VIGENTES_POR_PAGINA = 20;
export const ITENS_DOCENTES_POR_PAGINA = 20;
export const ITENS_MATCHES_POR_PAGINA = 12;
export const ITENS_VINCULOS_POR_PAGINA = 15;

export interface HeraMatchItem {
  candidatoA: IntencaoPermuta;
  candidatoB: IntencaoPermuta;
  resultado: HeraCompatibilidade;
}

export function resetarPaginacaoCadmo(state: PapiroState, abaEspecifica?: CadmoAba): void {
  if (!abaEspecifica || abaEspecifica === 'vigentes') state.paginaVigentes = 1;
  if (!abaEspecifica || abaEspecifica === 'docentes') state.paginaDocentes = 1;
  if (!abaEspecifica || abaEspecifica === 'permutas') state.paginaMatches = 1;
  if (!abaEspecifica || abaEspecifica === 'vinculos') state.paginaVinculos = 1;
}

function aplicarPaginacaoCadmo(
  pagAtual: number,
  totalItens: number,
  porPagina: number,
  rotulo: string,
  onPageChange: (novaPagina: number) => void
): { paginaAtual: number } {
  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    return window.OlymposPagination.renderizarControles({
      barEl: 'cadmoPaginacaoBar',
      containers: 'cadmoPaginacaoControles',
      infoEl: 'cadmoPaginacaoInfo',
      totalItens,
      paginaAtual: pagAtual,
      itensPorPagina: porPagina,
      rotuloItem: rotulo,
      onPageChange,
    });
  }
  return { paginaAtual: pagAtual };
}

export function filtrarMatchesPorTermo(matches: HeraMatchItem[], termo: string): HeraMatchItem[] {
  if (!termo) return matches;
  const q = normalizarBusca(termo);
  return matches.filter((m) => {
    const a = m.candidatoA || ({} as IntencaoPermuta);
    const b = m.candidatoB || ({} as IntencaoPermuta);
    const corpusA = [a.nome, a.matricula, a.cargo, a.disciplina, a.origem, a.destino, a.municipioOrigem]
      .map(normalizarBusca)
      .join(' ');
    const corpusB = [b.nome, b.matricula, b.cargo, b.disciplina, b.origem, b.destino, b.municipioOrigem]
      .map(normalizarBusca)
      .join(' ');
    return corpusA.includes(q) || corpusB.includes(q);
  });
}

function filtrarVinculosPorTermo(
  vinculos: VinculoTransparenciaRecord[],
  termo: string
): VinculoTransparenciaRecord[] {
  if (!termo) return vinculos;
  const q = normalizarBusca(termo);
  return vinculos.filter((v) => {
    const sr = v.servidor_referencia;
    const ve = v.vinculo_externo_detectado;
    const corpusSr = [sr.nome_completo, sr.matricula, sr.cargo, sr.escola_origem, sr.municipio].map(normalizarBusca).join(' ');
    const corpusVe = [ve.ente_origem, ve.matricula, ve.cargo, ve.lotacao_orgao].map(normalizarBusca).join(' ');
    return corpusSr.includes(q) || corpusVe.includes(q);
  });
}

function filtrarDocentesPorTermo(
  docentes: ServidorCadmoConsolidado[],
  termo: string
): ServidorCadmoConsolidado[] {
  if (!termo) return docentes;
  const q = normalizarBusca(termo);
  return docentes.filter((d) => {
    const corpus = [d.n, d.m, d.g, d.l, d.h, d.ente || '', d.orgao || '', d.municipio || '']
      .map(normalizarBusca)
      .join(' ');
    return corpus.includes(q);
  });
}

function atualizarResumoBusca(termoBuscaServidor: string, encontrados: number, total: number, tipo: CadmoAba): void {
  const row = document.getElementById('cadmoResumoBuscaRow');
  const texto = document.getElementById('cadmoResumoBuscaTexto');
  if (!row || !texto) return;

  const esc = (v?: string) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  if (termoBuscaServidor) {
    row.classList.remove('hidden');
    row.style.display = 'flex';
    const rotulo =
      tipo === 'permutas'
        ? 'oportunidade(s)'
        : tipo === 'vinculos'
        ? 'vínculo(s)'
        : tipo === 'vigentes'
        ? 'servidor(es) em permuta'
        : 'docente(s)';
    texto.innerHTML =
      'Filtro ativo: "<strong>' +
      esc(termoBuscaServidor) +
      '</strong>" — <strong>' +
      encontrados +
      '</strong> de ' +
      total +
      ' ' +
      rotulo +
      ' exibido(s)';
  } else {
    row.classList.add('hidden');
    row.style.display = 'none';
  }
}

export function alternarModoPainelSuperior(modo: 'consulta' | 'intencao'): void {
  const isIntencao = modo === 'intencao';
  const painelConsulta = document.getElementById('painelConsultaServidorCadmo');
  const wrapperForm = document.getElementById('wrapperFormPermuta');
  const btnModoConsulta = document.getElementById('btnModoConsultaServidor');
  const btnModoIntencao = document.getElementById('btnModoIntencaoPermuta');
  const btnHeaderToggle = document.getElementById('btnAlternarFormPermuta');

  if (painelConsulta) painelConsulta.classList.toggle('hidden', isIntencao);
  if (wrapperForm) wrapperForm.classList.toggle('hidden', !isIntencao);

  if (btnModoConsulta) {
    btnModoConsulta.classList.toggle('active', !isIntencao);
    btnModoConsulta.setAttribute('aria-selected', String(!isIntencao));
  }
  if (btnModoIntencao) {
    btnModoIntencao.classList.toggle('active', isIntencao);
    btnModoIntencao.setAttribute('aria-selected', String(isIntencao));
  }
  if (btnHeaderToggle) {
    btnHeaderToggle.setAttribute('aria-expanded', String(isIntencao));
    btnHeaderToggle.innerHTML = isIntencao
      ? '<span>' + (window.OlymposIcons ? window.OlymposIcons.ui('search', 14) : '') + ' Consultar Servidor</span>'
      : '<span>' + (window.OlymposIcons ? window.OlymposIcons.ui('edit', 14) : '') + ' Intenção de Permuta</span>';
  }
}

export function preencherFormComVinculo(
  nome: string,
  matricula: string,
  _cargo: string,
  ch: string,
  destino: string
): void {
  const inNome = document.getElementById('permutaNome') as HTMLInputElement | null;
  if (inNome) inNome.value = nome;

  const inMat = document.getElementById('permutaMatricula') as HTMLInputElement | null;
  if (inMat) inMat.value = matricula;

  const selCH = document.getElementById('permutaCargaHoraria') as HTMLSelectElement | null;
  if (selCH) selCH.value = ch;

  const selDest = document.getElementById('permutaPoloDestino') as HTMLSelectElement | null;
  if (selDest) {
    const dNorm = normalizarTexto(destino);
    if (dNorm.includes('NATAL') || dNorm.includes('SEEC')) selDest.value = 'Natal';
    else if (dNorm.includes('EXTREMOZ')) selDest.value = 'Extremoz';
    else if (dNorm.includes('SAO GONCALO') || dNorm.includes('SGA')) selDest.value = 'São Gonçalo do Amarante';
    else if (dNorm.includes('MACAIBA')) selDest.value = 'Macaíba';
  }

  alternarModoPainelSuperior('intencao');

  const form = document.getElementById('formPermutaCadmo');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });

  window.OlymposApp?.showToast?.('Dados do servidor ' + nome + ' transferidos para o formulário de permuta!');
}

export function preencherFormComDocente(
  nome: string,
  matricula: string,
  cargo: string,
  ch: string,
  lotacao: string
): void {
  const inNome = document.getElementById('permutaNome') as HTMLInputElement | null;
  if (inNome) inNome.value = nome;

  const inMat = document.getElementById('permutaMatricula') as HTMLInputElement | null;
  if (inMat) inMat.value = matricula;

  const selCH = document.getElementById('permutaCargaHoraria') as HTMLSelectElement | null;
  if (selCH && ch) {
    const chFmt = ch.includes('h') ? ch : ch + 'h';
    for (let i = 0; i < selCH.options.length; i++) {
      if (selCH.options[i].value === chFmt) {
        selCH.selectedIndex = i;
        break;
      }
    }
  }

  const selCargo = document.getElementById('permutaCargo') as HTMLSelectElement | null;
  if (selCargo && cargo) {
    const gNorm = normalizarBusca(cargo);
    if (gNorm.includes('INFANTIL')) selCargo.value = 'Professor de Educação Infantil';
    else if (gNorm.includes('INICIAIS') || gNorm.includes('MAGISTERIO') || gNorm.includes('POLIVALENTE')) {
      selCargo.value = 'Professor dos Anos Iniciais';
    } else if (gNorm.includes('PEDAGOGO') || gNorm.includes('ESPECIALISTA')) {
      selCargo.value = 'Especialista em Educação';
    } else {
      selCargo.value = 'Professor dos Anos Finais';
    }
  }

  const selOrig = document.getElementById('permutaEscolaOrigem') as HTMLSelectElement | null;
  if (selOrig && lotacao) {
    const lotNorm = normalizarBusca(lotacao);
    for (let i = 0; i < selOrig.options.length; i++) {
      const optNorm = normalizarBusca(selOrig.options[i].value);
      if (lotNorm.includes(optNorm) || optNorm.includes(lotNorm)) {
        selOrig.selectedIndex = i;
        break;
      }
    }
  }

  alternarModoPainelSuperior('intencao');

  const form = document.getElementById('formPermutaCadmo');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });

  window.OlymposApp?.showToast?.('Professor(a) ' + nome + ' transferido(a) para o formulário de permuta!');
}

export function executarMatchingHera(state: PapiroState): void {
  const container = document.getElementById('resultadoMatchingHera');
  const badgeTotal = document.getElementById('badgeTotalMatches');
  if (!container) return;

  const esc = (v?: string | null) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  const banco = obterBancoPermutas();
  const matches: HeraMatchItem[] = [];

  for (let i = 0; i < banco.length; i++) {
    for (let j = i + 1; j < banco.length; j++) {
      const intA = banco[i];
      const intB = banco[j];
      if (intA.matricula === intB.matricula) continue;
      const resultado = calcularCompatibilidadeHera(intA, intB);
      if (resultado.score >= 50) {
        matches.push({ candidatoA: intA, candidatoB: intB, resultado });
      }
    }
  }

  matches.sort((a, b) => b.resultado.score - a.resultado.score);
  const matchesFiltrados = filtrarMatchesPorTermo(matches, state.termoBuscaServidor);

  if (badgeTotal) {
    badgeTotal.textContent = state.termoBuscaServidor
      ? matchesFiltrados.length + ' de ' + matches.length + ' oportunidades'
      : matches.length + (matches.length === 1 ? ' oportunidade' : ' oportunidades');
  }

  const previewPill = document.getElementById('heraMatchPreviewPill');
  if (previewPill) {
    if (matchesFiltrados.length > 0) {
      previewPill.textContent =
        'Top Match: ' + matchesFiltrados[0].resultado.score + '% (' + matchesFiltrados[0].resultado.nivel + ')';
      previewPill.classList.remove('hidden');
    } else {
      previewPill.classList.add('hidden');
    }
  }

  atualizarResumoBusca(state.termoBuscaServidor, matchesFiltrados.length, matches.length, 'permutas');

  if (matchesFiltrados.length === 0) {
    container.innerHTML = state.termoBuscaServidor
      ? '<div class="output-panel text-center" style="padding: 32px 20px;">' +
        '<div style="font-size: 1.8rem; margin-bottom: 8px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('search', 28) : '') +
        '</div>' +
        '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhum servidor ou oportunidade de permuta localizada</strong>' +
        '<p style="font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 14px;">Não foram identificadas permutas para o termo "<strong>' +
        esc(state.termoBuscaServidor) +
        '</strong>". Tente buscar por matrícula funcional de 7 dígitos, nome, escola de lotação ou município.</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" onclick="window.OlymposViews.papiroCadmo.limparBuscaServidor()">Limpar Busca</button>' +
        '</div>'
      : '<div class="output-panel text-center" style="padding: 32px 20px;">' +
        '<div style="font-size: 1.8rem; margin-bottom: 8px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('users', 28) : '') +
        '</div>' +
        '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhuma intenção de permuta cadastrada no momento</strong>' +
        "<p style=\"font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 16px;\">Nenhuma intenção de permuta cadastrada no momento. Clique em '+ Nova Intenção de Permuta' para cadastrar.</p>" +
        '</div>';
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(matchesFiltrados, state.paginaMatches, ITENS_MATCHES_POR_PAGINA)
      : { items: matchesFiltrados, paginaAtual: 1, totalPaginas: 1, totalItens: matchesFiltrados.length, inicio: 1, fim: matchesFiltrados.length };
  state.paginaMatches = pag.paginaAtual;

  let html = '<div class="hera-matches-grid">';
  (pag.items as HeraMatchItem[]).forEach((m, idx) => {
    const res = m.resultado;
    const cA = m.candidatoA;
    const cB = m.candidatoB;

    html +=
      '<div class="match-card-hera" id="matchCard_' +
      idx +
      '">' +
      '<div class="match-card-header">' +
      '<div style="display: flex; align-items: center; gap: 8px;">' +
      '<span class="badge-compatibilidade ' +
      res.badgeClass +
      '">' +
      res.score +
      '% • ' +
      res.nivel +
      '</span>' +
      '<span class="selo-hera-badge" title="Instrução validada pela Persona Hera">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('boltZeus', 12) : '') +
      ' Selo Hera</span>' +
      '</div>' +
      '<button type="button" class="btn btn-secondary btn-sm btn-tracar-rota" ' +
      'onclick="window.OlymposViews.papiroCadmo.tracarRotaPermuta(\'' +
      esc(cA.origem) +
      "', '" +
      esc(cB.origem) +
      "', " +
      res.score +
      ')">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('map', 13) : '') +
      ' Ver Rota no Mapa' +
      '</button>' +
      '</div>' +
      '<div class="match-candidatos-row">' +
      '<div class="candidato-box">' +
      '<div class="candidato-badge-tag">Servidor(a) A</div>' +
      '<strong class="candidato-nome">' +
      esc(cA.nome) +
      '</strong>' +
      '<div class="candidato-meta">Matrícula: ' +
      esc(cA.matricula) +
      ' • ' +
      esc(cA.cargaHoraria) +
      ' (' +
      esc(cA.turno) +
      ')</div>' +
      '<div class="candidato-cargo">' +
      esc(cA.cargo) +
      ' — ' +
      esc(cA.disciplina) +
      '</div>' +
      '<div class="rota-chip-container">' +
      '<span class="rota-chip-origem">' +
      esc(cA.origem) +
      '</span>' +
      '<span class="rota-arrow">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('arrowRight', 12) : '') +
      '</span>' +
      '<span class="rota-chip-destino">' +
      esc(cA.destino) +
      '</span>' +
      '</div>' +
      '</div>' +
      '<div class="match-connector-icon">' +
      '<div class="connector-circle">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('repeat', 12) : '') +
      '</div>' +
      '</div>' +
      '<div class="candidato-box">' +
      '<div class="candidato-badge-tag">Servidor(a) B</div>' +
      '<strong class="candidato-nome">' +
      esc(cB.nome) +
      '</strong>' +
      '<div class="candidato-meta">Matrícula: ' +
      esc(cB.matricula) +
      ' • ' +
      esc(cB.cargaHoraria) +
      ' (' +
      esc(cB.turno) +
      ')</div>' +
      '<div class="candidato-cargo">' +
      esc(cB.cargo) +
      ' — ' +
      esc(cB.disciplina) +
      '</div>' +
      '<div class="rota-chip-container">' +
      '<span class="rota-chip-origem">' +
      esc(cB.origem) +
      '</span>' +
      '<span class="rota-arrow">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('arrowRight', 12) : '') +
      '</span>' +
      '<span class="rota-chip-destino">' +
      esc(cB.destino) +
      '</span>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="match-score-breakdown">' +
      '<div class="score-pill-item"><span class="score-pill-label">Cargo &amp; Disciplina</span><span class="score-pill-val">' +
      res.ptsCargo +
      ' / 40 pts</span></div>' +
      '<div class="score-pill-item"><span class="score-pill-label">Carga Horária</span><span class="score-pill-val">' +
      res.ptsCH +
      ' / 30 pts</span></div>' +
      '<div class="score-pill-item"><span class="score-pill-label">Rota Inversa</span><span class="score-pill-val">' +
      res.ptsRota +
      ' / 30 pts</span></div>' +
      '</div>' +
      '<div class="parecer-hera-box">' +
      '<span class="parecer-hera-icon">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('shieldOfThemis', 14) : '') +
      '</span>' +
      '<p class="parecer-hera-text">' +
      esc(res.parecerHera) +
      '</p>' +
      '</div>' +
      '</div>';
  });
  html += '</div>';
  html +=
    '<div id="cadmoPaginacaoBar" class="olympos-pagination-bar"><span id="cadmoPaginacaoInfo" class="olympos-pagination-info"></span><div id="cadmoPaginacaoControles" class="olympos-pagination-controls"></div></div>';

  container.innerHTML = html;

  const pagRes = aplicarPaginacaoCadmo(state.paginaMatches, pag.totalItens, ITENS_MATCHES_POR_PAGINA, 'oportunidades de permuta', (novaPagina) => {
    state.paginaMatches = novaPagina;
    executarMatchingHera(state);
  });
  state.paginaMatches = pagRes.paginaAtual;
}

export function executarCruzamentoVinculosHera(state: PapiroState): void {
  const container = document.getElementById('resultadoMatchingHera');
  const badgeTotal = document.getElementById('badgeTotalMatches');
  if (!container) return;

  const esc = (v?: string | null) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  const vinculos = VINCULOS_TRANSPARENCIA || [];
  const vinculosFiltrados = filtrarVinculosPorTermo(vinculos, state.termoBuscaServidor);

  if (badgeTotal) {
    badgeTotal.textContent = state.termoBuscaServidor
      ? vinculosFiltrados.length + ' de ' + vinculos.length + ' vínculos'
      : vinculos.length + (vinculos.length === 1 ? ' vínculo identificado' : ' vínculos identificados');
  }

  const previewPill = document.getElementById('heraMatchPreviewPill');
  if (previewPill) {
    previewPill.textContent = 'Acúmulos: ' + vinculosFiltrados.length;
    previewPill.classList.remove('hidden');
  }

  atualizarResumoBusca(state.termoBuscaServidor, vinculosFiltrados.length, vinculos.length, 'vinculos');

  if (vinculosFiltrados.length === 0) {
    container.innerHTML = state.termoBuscaServidor
      ? '<div class="output-panel text-center" style="padding: 32px 20px;">' +
        '<div style="font-size: 1.8rem; margin-bottom: 8px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('search', 28) : '') +
        '</div>' +
        '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhum vínculo externo localizado</strong>' +
        '<p style="font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 14px;">Não foram identificados vínculos externos para o termo "<strong>' +
        esc(state.termoBuscaServidor) +
        '</strong>". Tente buscar por matrícula funcional, nome do servidor ou ente parceiro.</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" onclick="window.OlymposViews.papiroCadmo.limparBuscaServidor()">Limpar Busca</button>' +
        '</div>'
      : '<div class="output-panel text-center" style="padding: 32px 20px;">' +
        '<div style="font-size: 1.8rem; margin-bottom: 8px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 28) : '') +
        '</div>' +
        '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhum vínculo externo localizado</strong>' +
        '<p style="font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 16px;">Carregue arquivos CSV adicionais de outros entes federativos (SEEC/RN, Natal, Extremoz, etc.) para auditar acúmulos de cargo.</p>' +
        '</div>';
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(vinculosFiltrados, state.paginaVinculos, ITENS_VINCULOS_POR_PAGINA)
      : { items: vinculosFiltrados, paginaAtual: 1, totalPaginas: 1, totalItens: vinculosFiltrados.length, inicio: 1, fim: vinculosFiltrados.length };
  state.paginaVinculos = pag.paginaAtual;

  let html = '<div class="hera-matches-grid">';
  (pag.items as VinculoTransparenciaRecord[]).forEach((v, idx) => {
    const sr = v.servidor_referencia;
    const ve = v.vinculo_externo_detectado;
    const ac = v.auditoria_constitucional;
    const pp = v.potencial_permuta;

    const isLegal = ac.acumulacao_legal;
    const badgeConformidade = isLegal
      ? '<span class="pill-badge pill-green" style="font-size:11.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('shieldOfThemis', 13) : '') +
        ' Em Conformidade (60h)</span>'
      : '<span class="pill-badge pill-red" style="font-size:11.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle', 13) : '') +
        ' Alerta Inconformidade</span>';

    html +=
      '<div class="match-card-hera" id="vinculoCard_' +
      idx +
      '">' +
      '<div class="match-card-header">' +
      '<div style="display: flex; align-items: center; gap: 8px;">' +
      badgeConformidade +
      '<span class="pill-badge pill-gold" style="font-size:11px;">' +
      ac.carga_horaria_total +
      'h semanais</span>' +
      '<span class="selo-hera-badge">CF/88 Art. 37, XVI</span>' +
      '</div>' +
      '<button type="button" class="btn btn-primary btn-sm" ' +
      'onclick="window.OlymposViews.papiroCadmo.preencherFormComVinculo(\'' +
      esc(sr.nome_completo) +
      "', '" +
      esc(sr.matricula) +
      "', '" +
      esc(sr.cargo) +
      "', '" +
      sr.carga_horaria +
      "h', '" +
      esc(ve.ente_origem) +
      '\')">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('boltZeus', 12) : '') +
      ' Criar Intenção de Permuta' +
      '</button>' +
      '</div>' +
      '<div class="match-candidatos-row">' +
      '<div class="candidato-box">' +
      '<div class="candidato-badge-tag" style="background: var(--brand-gold-glow, rgba(212,175,55,0.15)); color: var(--brand-gold);">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 12) : '') +
      ' Ceará-Mirim (Âncora Cadastral)</div>' +
      '<strong class="candidato-nome">' +
      esc(sr.nome_completo) +
      '</strong>' +
      '<div class="candidato-meta">Matrícula: <strong>' +
      esc(sr.matricula) +
      '</strong> • ' +
      sr.carga_horaria +
      'h semanais (CPF: ' +
      esc(sr.cpf_mascarado) +
      ')</div>' +
      '<div class="candidato-cargo">' +
      esc(sr.cargo) +
      '</div>' +
      '<div class="candidato-meta" style="margin-top:4px; font-size:11px; color:var(--text-muted);">Lotação: ' +
      esc(sr.escola_origem) +
      '</div>' +
      '</div>' +
      '<div class="match-connector-icon">' +
      '<div class="connector-circle" style="background: ' +
      (isLegal ? 'rgba(16,185,129,0.15); color: #10B981;' : 'rgba(239,68,68,0.15); color: #EF4444;') +
      '">' +
      (window.OlymposIcons ? window.OlymposIcons.ui(isLegal ? 'shieldOfThemis' : 'alertTriangle', 14) : '') +
      '</div>' +
      '</div>' +
      '<div class="candidato-box">' +
      '<div class="candidato-badge-tag" style="background: rgba(56,189,248,0.15); color: #38BDF8;">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('globe', 12) : '') +
      ' ' +
      esc(ve.ente_origem) +
      '</div>' +
      '<strong class="candidato-nome">' +
      esc(sr.nome_completo) +
      '</strong>' +
      '<div class="candidato-meta">Matrícula: <strong>' +
      esc(ve.matricula) +
      '</strong> • ' +
      ve.carga_horaria +
      'h semanais • ' +
      esc(ve.situacao_vinculo) +
      '</div>' +
      '<div class="candidato-cargo">' +
      esc(ve.cargo) +
      '</div>' +
      '<div class="candidato-meta" style="margin-top:4px; font-size:11px; color:var(--text-muted);">Lotação: ' +
      esc(ve.lotacao_orgao) +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="parecer-hera-box" style="border-left-color: ' +
      (isLegal ? '#10B981' : '#EF4444') +
      ';">' +
      '<span class="parecer-hera-icon">' +
      (window.OlymposIcons ? window.OlymposIcons.ui(isLegal ? 'shieldOfThemis' : 'alertTriangle', 14) : '') +
      '</span>' +
      '<div>' +
      '<strong style="display:block; font-size:12px; margin-bottom:2px; color:var(--text-main);">' +
      esc(ac.enquadramento) +
      '</strong>' +
      '<p class="parecer-hera-text" style="margin:0;">' +
      esc(ac.parecer_hera) +
      '</p>' +
      '<div style="margin-top:6px; font-size:11.5px; color:var(--brand-gold); display:flex; align-items:center; gap:4px;">' +
      '<span>' +
      (window.OlymposIcons ? window.OlymposIcons.ui('target', 13) : '') +
      ' <strong>Potencial de Permuta:</strong> ' +
      esc(pp.polo_parceiro) +
      ' — ' +
      esc(pp.otimizacao_logistica) +
      '</span>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>';
  });
  html += '</div>';
  html +=
    '<div id="cadmoPaginacaoBar" class="olympos-pagination-bar"><span id="cadmoPaginacaoInfo" class="olympos-pagination-info"></span><div id="cadmoPaginacaoControles" class="olympos-pagination-controls"></div></div>';

  container.innerHTML = html;

  const pagRes = aplicarPaginacaoCadmo(state.paginaVinculos, pag.totalItens, ITENS_VINCULOS_POR_PAGINA, 'vínculos externos', (novaPagina) => {
    state.paginaVinculos = novaPagina;
    executarCruzamentoVinculosHera(state);
  });
  state.paginaVinculos = pagRes.paginaAtual;
}

export function executarListagemDocentesGeral(state: PapiroState): void {
  const container = document.getElementById('resultadoMatchingHera');
  const badgeTotal = document.getElementById('badgeTotalMatches');
  if (!container) return;

  const esc = (v?: string | null) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  const todosDocentes = obterColecaoServidoresCadmo();
  const docentesFiltrados = filtrarDocentesPorTermo(todosDocentes, state.termoBuscaServidor);

  if (badgeTotal) {
    badgeTotal.textContent = state.termoBuscaServidor
      ? docentesFiltrados.length + ' de ' + todosDocentes.length + ' servidores'
      : todosDocentes.length + ' servidores na base';
  }

  const previewPill = document.getElementById('heraMatchPreviewPill');
  if (previewPill) {
    previewPill.textContent = 'Servidores: ' + docentesFiltrados.length;
    previewPill.classList.remove('hidden');
  }

  atualizarResumoBusca(state.termoBuscaServidor, docentesFiltrados.length, todosDocentes.length, 'docentes');

  if (docentesFiltrados.length === 0) {
    container.innerHTML =
      '<div class="output-panel text-center" style="padding: 32px 20px;">' +
      '<div style="font-size: 1.8rem; margin-bottom: 8px;">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('search', 28) : '') +
      '</div>' +
      '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhum servidor localizado na base oficial</strong>' +
      '<p style="font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 14px;">Não foram identificados servidores para o termo "<strong>' +
      esc(state.termoBuscaServidor) +
      '</strong>". Busque por matrícula funcional, nome, lotação, cargo ou ente (SMEB, Governo do Estado, Natal, Parnamirim, SGA).</p>' +
      '<button type="button" class="btn btn-secondary btn-sm" onclick="window.OlymposViews.papiroCadmo.limparBuscaServidor()">Limpar Busca</button>' +
      '</div>';
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(docentesFiltrados, state.paginaDocentes, ITENS_DOCENTES_POR_PAGINA)
      : { items: docentesFiltrados, paginaAtual: 1, totalPaginas: 1, totalItens: docentesFiltrados.length, inicio: 1, fim: docentesFiltrados.length };
  state.paginaDocentes = pag.paginaAtual;

  let html =
    '<div style="margin-bottom: 8px; font-size: 12px; color: var(--text-muted); display:flex; justify-content:space-between; align-items:center;">' +
    '<span>Exibindo <strong>' +
    pag.inicio +
    '–' +
    pag.fim +
    '</strong> de <strong>' +
    docentesFiltrados.length +
    '</strong> servidores ativos (16 Entes Monitorados)</span>' +
    '<span class="pill-badge pill-gold" style="font-size:11px;">Navegação Paginada • ' +
    ITENS_DOCENTES_POR_PAGINA +
    ' por página</span>' +
    '</div>';

  html +=
    '<div class="table-wrapper table-responsive" style="max-height: 480px; overflow-y: auto;">' +
    '<table class="clean-table table-responsive-cards" style="width:100%; font-size:12.5px;">' +
    '<thead><tr><th style="width:90px;">Matrícula</th><th>Nome do Servidor</th><th style="width:180px;">Ente / Vínculo</th><th>Cargo / Função</th><th style="width:70px; text-align:center;">C.H.</th><th>Escola / Lotação</th><th style="width:130px; text-align:right;">Ação</th></tr></thead>' +
    '<tbody>';

  (pag.items as ServidorCadmoConsolidado[]).forEach((d) => {
    const nomeSrv = d.n || d.nome;
    const matSrv = d.m || d.matricula;
    const cargoSrv = d.g || d.cargo;
    const chSrv = d.h || d.cargaHorariaTexto || '30h';
    const lotSrv = d.l || d.lotacao || '';

    const isEstado = String(d.ente || '').includes('Governo') || String(d.ente || '').includes('SEEC');
    const isNatal = String(d.ente || '').includes('Natal');
    const isParnamirim = String(d.ente || '').includes('Parnamirim');
    const isSGA = String(d.ente || '').includes('São Gonçalo') || String(d.ente || '').includes('SGA');
    let enteBadge =
      '<span class="pill-badge pill-gold" style="font-size:10.5px;">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 12) : '') +
      ' SMEB Ceará-Mirim</span>';
    if (isEstado) {
      enteBadge =
        '<span class="pill-badge pill-blue" style="font-size:10.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('globe', 12) : '') +
        ' Governo do Estado (SEEC)</span>';
    } else if (isNatal) {
      enteBadge =
        '<span class="pill-badge pill-purple" style="font-size:10.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 12) : '') +
        ' SME Natal</span>';
    } else if (isParnamirim) {
      enteBadge =
        '<span class="pill-badge pill-teal" style="font-size:10.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 12) : '') +
        ' SME Parnamirim</span>';
    } else if (isSGA) {
      enteBadge =
        '<span class="pill-badge pill-green" style="font-size:10.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo', 12) : '') +
        ' SME São Gonçalo</span>';
    }

    html +=
      '<tr>' +
      '<td data-label="Matrícula" style="font-family:var(--font-mono); font-weight:600; color:var(--text-main);">' +
      esc(matSrv) +
      '</td>' +
      '<td data-label="Nome do Servidor"><strong>' +
      esc(nomeSrv) +
      '</strong></td>' +
      '<td data-label="Ente / Vínculo">' +
      enteBadge +
      '</td>' +
      '<td data-label="Cargo / Função" style="font-size:11.5px; color:var(--text-secondary);">' +
      esc(cargoSrv) +
      '</td>' +
      '<td data-label="C.H." style="text-align:center;"><span class="pill-badge pill-green" style="font-size:11px;">' +
      esc(chSrv) +
      '</span></td>' +
      '<td data-label="Escola / Lotação" style="font-size:11.5px; color:var(--text-muted);">' +
      esc(lotSrv || (isEstado ? 'Rede Estadual SEEC/RN' : 'SMEB / Rede Municipal')) +
      '</td>' +
      '<td data-label="Ação" style="text-align:right;">' +
      '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px; padding:3px 8px;" ' +
      'onclick="window.OlymposViews.papiroCadmo.preencherFormComDocente(\'' +
      esc(nomeSrv) +
      "', '" +
      esc(matSrv) +
      "', '" +
      esc(cargoSrv) +
      "', '" +
      esc(chSrv) +
      "', '" +
      esc(lotSrv) +
      '\')">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('boltZeus', 11) : '') +
      ' Permuta' +
      '</button>' +
      '</td>' +
      '</tr>';
  });

  html += '</tbody></table></div>';
  html +=
    '<div id="cadmoPaginacaoBar" class="olympos-pagination-bar"><span id="cadmoPaginacaoInfo" class="olympos-pagination-info"></span><div id="cadmoPaginacaoControles" class="olympos-pagination-controls"></div></div>';
  container.innerHTML = html;

  const pagRes = aplicarPaginacaoCadmo(state.paginaDocentes, pag.totalItens, ITENS_DOCENTES_POR_PAGINA, 'docentes da base ativa', (novaPagina) => {
    state.paginaDocentes = novaPagina;
    executarListagemDocentesGeral(state);
  });
  state.paginaDocentes = pagRes.paginaAtual;
}

interface PermutaVigenteRecord {
  id: string;
  ordem: number;
  termo: string;
  ente_parceiro: string;
  fluxo: string;
  fluxo_rotulo?: string;
  origem: string;
  destino: string;
  nome: string;
  cpf_mascarado?: string;
  matricula_origem: string;
  matricula_destino?: string;
  cargo_origem: string;
  cargo_funcao_exercida?: string;
  local_trabalho?: string;
  aditivo: string;
  data_inicio: string;
  data_fim: string;
  status_vigencia: string;
  status_texto?: string;
  drive_pasta_url?: string;
}

interface PermutaCatalogoWindow {
  totais?: {
    total_em_permuta: number;
    cedidos_por_cm: number;
    recebidos_em_cm: number;
    total_entes_parceiros: number;
  };
  por_ente?: Record<string, { total?: number }>;
  servidores?: PermutaVigenteRecord[];
  drive_pasta_url?: string;
}

export function exportarPermutasVigentesCsv(): void {
  const catalogo =
    window.OLYMPOS_PERMUTAS_VIGENTES && typeof window.OLYMPOS_PERMUTAS_VIGENTES === 'object'
      ? (window.OLYMPOS_PERMUTAS_VIGENTES as PermutaCatalogoWindow)
      : null;
  const servidores = catalogo && Array.isArray(catalogo.servidores) ? catalogo.servidores : [];
  if (!servidores.length) {
    window.OlymposApp?.showToast?.('Nenhum registro de permuta ativa disponível para exportação.', true);
    return;
  }

  const colunas = [
    'Ordem',
    'Termo de Cooperacao',
    'Ente Parceiro',
    'Fluxo',
    'Origem',
    'Destino',
    'Nome do Servidor',
    'CPF Mascarado',
    'Matricula Origem',
    'Matricula Destino',
    'Cargo Origem',
    'Cargo ou Funcao Exercida',
    'Local de Trabalho',
    'Aditivo',
    'Data Inicio',
    'Data Fim',
    'Status Vigencia',
    'Pasta Drive',
  ];

  const csvEscape = (val?: unknown) => {
    if (val === null || val === undefined) return '""';
    return '"' + String(val).replace(/"/g, '""') + '"';
  };

  const linhas = [colunas.join(';')];
  servidores.forEach((s) => {
    linhas.push(
      [
        s.ordem,
        csvEscape(s.termo),
        csvEscape(s.ente_parceiro),
        csvEscape(s.fluxo_rotulo || s.fluxo),
        csvEscape(s.origem),
        csvEscape(s.destino),
        csvEscape(s.nome),
        csvEscape(s.cpf_mascarado),
        csvEscape(s.matricula_origem),
        csvEscape(s.matricula_destino),
        csvEscape(s.cargo_origem),
        csvEscape(s.cargo_funcao_exercida),
        csvEscape(s.local_trabalho),
        csvEscape(s.aditivo),
        csvEscape(s.data_inicio),
        csvEscape(s.data_fim),
        csvEscape(s.status_texto || s.status_vigencia),
        csvEscape(s.drive_pasta_url),
      ].join(';')
    );
  });

  const csvContent = '\uFEFF' + linhas.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', 'permutas_vigentes_ceara_mirim_14_entes.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  window.OlymposApp?.showToast?.('Planilha de permutas vigentes (' + servidores.length + ' servidores) exportada com sucesso!');
}

export function copiarDadosServidorPermuta(id: string): void {
  const catalogo = (window.OLYMPOS_PERMUTAS_VIGENTES || {}) as PermutaCatalogoWindow;
  const s = (catalogo.servidores || []).find((item) => item.id === id);
  if (!s) return;

  const texto = [
    '--- FICHA DE PERMUTA VIGENTE (SMEB / OLYMPOS) ---',
    'Servidor(a): ' + s.nome,
    'CPF: ' + (s.cpf_mascarado || ''),
    'Termo de Cooperação: ' + s.termo,
    'Ente Conveniado: ' + s.ente_parceiro,
    'Fluxo: ' + (s.fluxo_rotulo || s.fluxo) + ' (' + s.origem + ' -> ' + s.destino + ')',
    'Matrícula: Origem ' + s.matricula_origem + ' | Destino ' + (s.matricula_destino || ''),
    'Cargo/Função: ' + s.cargo_origem + (s.cargo_funcao_exercida ? ' (' + s.cargo_funcao_exercida + ')' : ''),
    'Lotação/Local: ' + (s.local_trabalho || ''),
    'Vigência: ' + s.aditivo + ' (' + s.data_inicio + ' a ' + s.data_fim + ') - ' + (s.status_texto || s.status_vigencia),
    'Pasta Drive Oficial: ' + (s.drive_pasta_url || ''),
  ].join('\n');

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(texto)
      .then(() => {
        window.OlymposApp?.showToast?.('Ficha de ' + s.nome + ' copiada para a área de transferência!');
      })
      .catch(() => {
        window.OlymposDialog?.notificarAviso?.('Ficha da Permuta', texto);
      });
  } else {
    window.OlymposDialog?.notificarAviso?.('Ficha da Permuta', texto);
  }
}

export function executarServidoresEmPermuta(state: PapiroState): void {
  const container = document.getElementById('resultadoMatchingHera');
  const badgeTotal = document.getElementById('badgeTotalMatches');
  if (!container) return;

  const esc = (v?: string | null) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  const catalogo: PermutaCatalogoWindow =
    window.OLYMPOS_PERMUTAS_VIGENTES && typeof window.OLYMPOS_PERMUTAS_VIGENTES === 'object'
      ? (window.OLYMPOS_PERMUTAS_VIGENTES as PermutaCatalogoWindow)
      : {
          totais: { total_em_permuta: 160, cedidos_por_cm: 82, recebidos_em_cm: 78, total_entes_parceiros: 14 },
          por_ente: {},
          servidores: [],
        };

  const todos = catalogo.servidores || [];
  const totais = catalogo.totais || {
    total_em_permuta: todos.length || 160,
    cedidos_por_cm: 82,
    recebidos_em_cm: 78,
    total_entes_parceiros: 14,
  };
  const porEnte = catalogo.por_ente || {};
  const driveUrl = catalogo.drive_pasta_url || 'https://drive.google.com/drive/folders/1SDBCXU3LjI0Qnf6E6O6SLqRjctHz70k0';

  const filtrados = todos.filter((s) => {
    if (state.filtroEnteVigente !== 'TODOS' && s.ente_parceiro !== state.filtroEnteVigente) return false;
    if (state.filtroFluxoVigente !== 'TODOS') {
      const f = String(state.filtroFluxoVigente).toUpperCase();
      if (f.includes('CEDIDO') && s.fluxo !== 'CEDIDO_POR_CM') return false;
      if (f.includes('RECEBIDO') && s.fluxo !== 'RECEBIDO_EM_CM') return false;
    }
    if (state.filtroStatusVigente !== 'TODOS') {
      const st = String(state.filtroStatusVigente).toUpperCase();
      if (st === 'VIGENTE' && s.status_vigencia !== 'VIGENTE') return false;
      if ((st === 'VENCIDA' || st === 'CONCLUIDO') && s.status_vigencia !== 'CONCLUIDO') return false;
      if ((st === 'INDETERMINADA' || st === 'A_RENOVAR') && s.status_vigencia !== 'A_RENOVAR') return false;
    }
    if (state.termoBuscaServidor) {
      const q = normalizarBusca(state.termoBuscaServidor);
      const corpus = [
        s.nome,
        s.cpf_mascarado,
        s.matricula_origem,
        s.matricula_destino,
        s.cargo_origem,
        s.cargo_funcao_exercida,
        s.local_trabalho,
        s.ente_parceiro,
        s.origem,
        s.destino,
        s.termo,
        s.aditivo,
        s.fluxo_rotulo,
      ]
        .map(normalizarBusca)
        .join(' ');
      if (!corpus.includes(q)) return false;
    }
    return true;
  });

  if (badgeTotal) {
    badgeTotal.textContent =
      state.termoBuscaServidor ||
      state.filtroEnteVigente !== 'TODOS' ||
      state.filtroFluxoVigente !== 'TODOS' ||
      state.filtroStatusVigente !== 'TODOS'
        ? filtrados.length + ' de ' + todos.length + ' servidores em permuta'
        : todos.length + ' servidores em permuta ativa';
  }

  const previewPill = document.getElementById('heraMatchPreviewPill');
  if (previewPill) {
    previewPill.textContent = 'Permutas Ativas: ' + filtrados.length;
    previewPill.classList.remove('hidden');
  }

  atualizarResumoBusca(state.termoBuscaServidor, filtrados.length, todos.length, 'vigentes');

  let html = '<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 16px;">';

  html +=
    '<div style="background: var(--bg-surface, #1e293b); border: 1px solid var(--border-hairline, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 14px 16px;">' +
    '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">' +
    '<span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted, #94a3b8); font-weight: 600;">Total em Permuta</span>' +
    '<span class="pill-badge pill-gold" style="font-size: 10px;">14 Entes</span>' +
    '</div>' +
    '<div style="font-size: 26px; font-weight: 700; color: var(--text-main, #f8fafc); line-height: 1.1;">' +
    totais.total_em_permuta +
    '</div>' +
    '<div style="font-size: 11.5px; color: var(--text-secondary, #cbd5e1); margin-top: 4px;">Servidores com permuta oficial ativa</div>' +
    '</div>';

  html +=
    '<div style="background: var(--bg-surface, #1e293b); border: 1px solid var(--border-hairline, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 14px 16px;">' +
    '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">' +
    '<span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted, #94a3b8); font-weight: 600;">Cedidos por Ceará-Mirim</span>' +
    '<span class="pill-badge pill-purple" style="font-size: 10px;">' +
    (window.OlymposIcons ? window.OlymposIcons.ui('external', 10) : '') +
    ' Origem SMEB</span>' +
    '</div>' +
    '<div style="font-size: 26px; font-weight: 700; color: #a78bfa; line-height: 1.1;">' +
    totais.cedidos_por_cm +
    '</div>' +
    '<div style="font-size: 11.5px; color: var(--text-secondary, #cbd5e1); margin-top: 4px;">Servidores SMEB cedidos a outros entes</div>' +
    '</div>';

  html +=
    '<div style="background: var(--bg-surface, #1e293b); border: 1px solid var(--border-hairline, rgba(255,255,255,0.08)); border-radius: var(--radius-md, 8px); padding: 14px 16px;">' +
    '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">' +
    '<span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted, #94a3b8); font-weight: 600;">Recebidos em Ceará-Mirim</span>' +
    '<span class="pill-badge pill-green" style="font-size: 10px;">' +
    (window.OlymposIcons ? window.OlymposIcons.ui('arrowDownLeft', 10) : '') +
    ' Acolhidos na Rede</span>' +
    '</div>' +
    '<div style="font-size: 26px; font-weight: 700; color: #34d399; line-height: 1.1;">' +
    totais.recebidos_em_cm +
    '</div>' +
    '<div style="font-size: 11.5px; color: var(--text-secondary, #cbd5e1); margin-top: 4px;">Servidores de fora alocados nas escolas SMEB</div>' +
    '</div>';

  const totalEntes = totais.total_entes_parceiros || Object.keys(porEnte).length || 14;
  html +=
    '<div style="background: var(--bg-surface, #1e293b); border: 1px solid rgba(99, 102, 241, 0.35); border-radius: var(--radius-md, 8px); padding: 14px 16px; display: flex; flex-direction: column; justify-content: space-between;">' +
    '<div>' +
    '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">' +
    '<span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #818cf8; font-weight: 600;">Municípios / Entes</span>' +
    '<span class="pill-badge pill-blue" style="font-size: 10px;">Cooperação</span>' +
    '</div>' +
    '<div style="font-size: 26px; font-weight: 700; color: #818cf8; line-height: 1.1;">' +
    totalEntes +
    '</div>' +
    '<div style="font-size: 11.5px; color: var(--text-secondary, #cbd5e1); margin-top: 4px;">Entes parceiros conveniados (SEEC/RN e 13 municípios)</div>' +
    '</div>' +
    '<div style="margin-top: 8px;">' +
    '<a href="' +
    driveUrl +
    '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="font-size: 11px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 4px 8px; color: #818cf8; border-color: rgba(99, 102, 241, 0.4); text-decoration: none;">' +
    '<span>' +
    (window.OlymposIcons ? window.OlymposIcons.ui('folderDrive', 12) : '') +
    ' Pasta das Permutas (Drive) ' +
    (window.OlymposIcons ? window.OlymposIcons.ui('external', 10) : '') +
    '</span>' +
    '</a>' +
    '</div>' +
    '</div>';

  html += '</div>';

  html += '<div class="permuta-vigente-filtros">';
  html += '<div class="permuta-vigente-selects">';

  html +=
    '<div style="display: flex; align-items: center; gap: 6px;">' +
    '<span style="font-size: 11.5px; color: var(--text-muted);">Ente Parceiro:</span>' +
    '<select class="input-clean" style="font-size: 12px; padding: 4px 8px; border-radius: 6px; background: var(--bg-surface, #1e293b); color: var(--text-main); border: 1px solid var(--border-hairline);" onchange="window.OlymposViews.papiroCadmo.definirFiltroEnteVigente(this.value)">' +
    '<option value="TODOS"' +
    (state.filtroEnteVigente === 'TODOS' ? ' selected' : '') +
    '>Todos os Entes (' +
    todos.length +
    ')</option>';

  const entesOrdenados = Object.keys(porEnte).sort((a, b) => (porEnte[b].total || 0) - (porEnte[a].total || 0));
  entesOrdenados.forEach((ente) => {
    const q = porEnte[ente].total || 0;
    html +=
      '<option value="' +
      esc(ente) +
      '"' +
      (state.filtroEnteVigente === ente ? ' selected' : '') +
      '>' +
      esc(ente) +
      ' (' +
      q +
      ')</option>';
  });
  html += '</select></div>';

  html +=
    '<div style="display: flex; align-items: center; gap: 6px;">' +
    '<span style="font-size: 11.5px; color: var(--text-muted);">Fluxo:</span>' +
    '<select class="input-clean" style="font-size: 12px; padding: 4px 8px; border-radius: 6px; background: var(--bg-surface, #1e293b); color: var(--text-main); border: 1px solid var(--border-hairline);" onchange="window.OlymposViews.papiroCadmo.definirFiltroFluxoVigente(this.value)">' +
    '<option value="TODOS"' +
    (state.filtroFluxoVigente === 'TODOS' ? ' selected' : '') +
    '>Todos os Fluxos (160)</option>' +
    '<option value="CEDIDO POR CEARÁ-MIRIM"' +
    (state.filtroFluxoVigente === 'CEDIDO POR CEARÁ-MIRIM' || state.filtroFluxoVigente === 'CEDIDO_POR_CM' ? ' selected' : '') +
    '>CEDIDO POR CEARÁ-MIRIM (' +
    totais.cedidos_por_cm +
    ')</option>' +
    '<option value="RECEBIDO EM CEARÁ-MIRIM"' +
    (state.filtroFluxoVigente === 'RECEBIDO EM CEARÁ-MIRIM' || state.filtroFluxoVigente === 'RECEBIDO_EM_CM' ? ' selected' : '') +
    '>RECEBIDO EM CEARÁ-MIRIM (' +
    totais.recebidos_em_cm +
    ')</option>' +
    '</select></div>';

  html +=
    '<div style="display: flex; align-items: center; gap: 6px;">' +
    '<span style="font-size: 11.5px; color: var(--text-muted);">Situação / Vigência:</span>' +
    '<select class="input-clean" style="font-size: 12px; padding: 4px 8px; border-radius: 6px; background: var(--bg-surface, #1e293b); color: var(--text-main); border: 1px solid var(--border-hairline);" onchange="window.OlymposViews.papiroCadmo.definirFiltroStatusVigente(this.value)">' +
    '<option value="TODOS"' +
    (state.filtroStatusVigente === 'TODOS' ? ' selected' : '') +
    '>Todas as Situações (160)</option>' +
    '<option value="VIGENTE"' +
    (state.filtroStatusVigente === 'VIGENTE' ? ' selected' : '') +
    '>VIGENTE (53)</option>' +
    '<option value="INDETERMINADA"' +
    (state.filtroStatusVigente === 'INDETERMINADA' || state.filtroStatusVigente === 'A_RENOVAR' ? ' selected' : '') +
    '>INDETERMINADA / A RENOVAR (95)</option>' +
    '<option value="VENCIDA"' +
    (state.filtroStatusVigente === 'VENCIDA' || state.filtroStatusVigente === 'CONCLUIDO' ? ' selected' : '') +
    '>VENCIDA / CONCLUÍDA (12)</option>' +
    '</select></div>';

  html += '</div>';
  html += '<div class="permuta-vigente-actions">';
  html +=
    '<button type="button" class="btn btn-secondary btn-sm" style="font-size: 11.5px; display: flex; align-items: center; gap: 6px;" onclick="window.OlymposViews.papiroCadmo.exportarPermutasVigentesCsv()">' +
    '<span>' +
    (window.OlymposIcons ? window.OlymposIcons.ui('download', 12) : '') +
    ' Exportar CSV</span>' +
    '</button>';
  html +=
    '<a href="' +
    driveUrl +
    '" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="font-size: 11.5px; display: flex; align-items: center; gap: 6px; text-decoration: none;">' +
    '<span>' +
    (window.OlymposIcons ? window.OlymposIcons.ui('folderDrive', 12) : '') +
    ' Pasta Drive ' +
    (window.OlymposIcons ? window.OlymposIcons.ui('external', 10) : '') +
    '</span>' +
    '</a>';
  html += '</div></div>';

  if (filtrados.length === 0) {
    html +=
      '<div class="output-panel text-center" style="padding: 36px 20px;">' +
      '<div style="font-size: 2rem; margin-bottom: 8px;">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('search', 28) : '') +
      '</div>' +
      '<strong style="display:block; font-size:15px; margin-bottom:6px; color:var(--text-main);">Nenhum servidor em permuta encontrado com os filtros selecionados</strong>' +
      '<p style="font-size:13px; color:var(--text-muted); max-width:480px; margin:0 auto 14px;">Ajuste o filtro de ente parceiro, fluxo ou termo de busca.</p>' +
      '<button type="button" class="btn btn-secondary btn-sm" onclick="window.OlymposViews.papiroCadmo.limparFiltrosVigentes()">Limpar Filtros</button>' +
      '</div>';
    container.innerHTML = html;
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(filtrados, state.paginaVigentes, ITENS_VIGENTES_POR_PAGINA)
      : { items: filtrados, paginaAtual: 1, totalPaginas: 1, totalItens: filtrados.length, inicio: 1, fim: filtrados.length };
  state.paginaVigentes = pag.paginaAtual;

  html +=
    '<div style="margin-bottom: 8px; font-size: 12px; color: var(--text-muted); display:flex; justify-content:space-between; align-items:center;">' +
    '<span>Exibindo <strong>' +
    pag.inicio +
    '–' +
    pag.fim +
    '</strong> de <strong>' +
    filtrados.length +
    '</strong> servidores em permuta ativa (Acervo total: ' +
    todos.length +
    ')</span>' +
    '<span class="pill-badge pill-gold" style="font-size:11px;">Termos de Cooperação Intermunicipais</span>' +
    '</div>';

  html +=
    '<div class="table-wrapper table-responsive" style="max-height: 480px; overflow-y: auto;">' +
    '<table class="clean-table table-responsive-cards" style="width:100%; font-size:12px;">' +
    '<thead><tr><th style="width:38px; text-align:center;">#</th><th style="width:230px;">Servidor / CPF</th><th style="width:170px;">Termo / Ente Parceiro</th><th style="width:145px;">Fluxo</th><th style="width:110px;">Matrículas</th><th style="width:150px;">Cargo / Função</th><th>Lotação / Local</th><th style="width:135px;">Vigência</th><th style="width:75px; text-align:center;">Ações</th></tr></thead>' +
    '<tbody>';

  (pag.items as PermutaVigenteRecord[]).forEach((s) => {
    const isCedido = s.fluxo === 'CEDIDO_POR_CM';
    const fluxoPill = isCedido
      ? '<span class="pill-badge pill-purple" style="font-size:10.5px; white-space:nowrap;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('external', 10) : '') +
        ' Cedido p/ CM</span>'
      : '<span class="pill-badge pill-green" style="font-size:10.5px; white-space:nowrap;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('arrowDownLeft', 10) : '') +
        ' Recebido em CM</span>';

    const isRenovar = s.status_vigencia === 'A_RENOVAR';
    const isConcluido = s.status_vigencia === 'CONCLUIDO';
    const statusPill = isRenovar
      ? '<span class="pill-badge pill-gold" style="font-size:10px; display:inline-block; margin-bottom:2px;" title="Vencimento próximo em 01/01/2027">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('clock', 10) : '') +
        ' A Renovar</span>'
      : isConcluido
      ? '<span class="pill-badge pill-gray" style="font-size:10px; display:inline-block; margin-bottom:2px;" title="Termo Concluído / Encerrado">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('close', 10) : '') +
        ' Concluído</span>'
      : '<span class="pill-badge pill-teal" style="font-size:10px; display:inline-block; margin-bottom:2px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('check', 10) : '') +
        ' Vigente</span>';

    html +=
      '<tr>' +
      '<td data-label="#" style="text-align:center; font-family:var(--font-mono); color:var(--text-muted); font-size:11px;">' +
      s.ordem +
      '</td>' +
      '<td data-label="Servidor / CPF"><strong style="color:var(--text-main); font-size:12.5px;">' +
      esc(s.nome) +
      '</strong><div style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted); margin-top:1px;">' +
      esc(s.cpf_mascarado) +
      '</div></td>' +
      '<td data-label="Termo / Ente"><span class="pill-badge pill-blue" style="font-size:10.5px; font-weight:600;">' +
      esc(s.ente_parceiro) +
      '</span><div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">' +
      esc(s.termo) +
      '</div></td>' +
      '<td data-label="Fluxo">' +
      fluxoPill +
      '</td>' +
      '<td data-label="Matrículas" style="font-family:var(--font-mono); font-size:11px;"><div><span style="color:var(--text-muted);">Origem:</span> ' +
      esc(s.matricula_origem) +
      '</div>' +
      (s.matricula_destino && s.matricula_destino !== 'N/I'
        ? '<div style="color:var(--text-muted);"><span style="color:var(--text-muted);">Destino:</span> ' + esc(s.matricula_destino) + '</div>'
        : '') +
      '</td>' +
      '<td data-label="Cargo / Função"><div style="font-weight:500;">' +
      esc(s.cargo_origem) +
      '</div>' +
      (s.cargo_funcao_exercida && s.cargo_funcao_exercida !== s.cargo_origem
        ? '<div style="font-size:11px; color:var(--brand-gold);">' + esc(s.cargo_funcao_exercida) + '</div>'
        : '') +
      '</td>' +
      '<td data-label="Lotação / Local" style="font-size:11.5px; color:var(--text-secondary);">' +
      esc(s.local_trabalho || 'SMEB') +
      '</td>' +
      '<td data-label="Vigência" style="font-size:11px;">' +
      statusPill +
      '<div style="color:var(--text-muted);">' +
      esc(s.aditivo) +
      '</div><div style="font-size:10.5px; color:var(--text-muted);">' +
      esc(s.data_inicio) +
      ' a ' +
      esc(s.data_fim) +
      '</div></td>' +
      '<td data-label="Ações" style="text-align:center;"><button type="button" class="btn btn-secondary btn-sm" style="font-size:10.5px; padding:3px 6px;" title="Copiar ficha funcional da permuta" onclick="window.OlymposViews.papiroCadmo.copiarDadosServidorPermuta(\'' +
      s.id +
      '\')">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('copy', 11) : '') +
      ' Copiar</button></td>' +
      '</tr>';
  });

  html += '</tbody></table></div>';
  html +=
    '<div id="cadmoPaginacaoBar" class="olympos-pagination-bar"><span id="cadmoPaginacaoInfo" class="olympos-pagination-info"></span><div id="cadmoPaginacaoControles" class="olympos-pagination-controls"></div></div>';
  container.innerHTML = html;

  const pagRes = aplicarPaginacaoCadmo(state.paginaVigentes, pag.totalItens, ITENS_VIGENTES_POR_PAGINA, 'servidores em permuta ativa', (novaPagina) => {
    state.paginaVigentes = novaPagina;
    executarServidoresEmPermuta(state);
  });
  state.paginaVigentes = pagRes.paginaAtual;
}

export function renderizarPortais(termoRaw: string): void {
  const grid = document.getElementById('cadmoPortaisGrid');
  if (!grid) return;

  const esc = (v?: string) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');
  const termo = String(termoRaw || '').toLowerCase().trim();
  const filtrados = PORTAIS.filter((p) => {
    if (!termo) return true;
    return (
      p.nome.toLowerCase().includes(termo) ||
      p.regiao.toLowerCase().includes(termo) ||
      p.tecnologia.toLowerCase().includes(termo)
    );
  });

  grid.replaceChildren();
  filtrados.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'output-panel portal-card-item';
    card.style.display = 'flex';
    card.style.flexDirection = 'column';
    card.style.justifyContent = 'space-between';
    card.style.gap = '10px';

    const isEstadual =
      (p.regiao && p.regiao.toLowerCase().includes('estadual')) || (p.nome && p.nome.toLowerCase().includes('estado'));
    const enteIcon = isEstadual
      ? window.OlymposIcons
        ? window.OlymposIcons.ui('globe', 14)
        : ''
      : window.OlymposIcons
      ? window.OlymposIcons.ui('olymposLogo', 14)
      : '';

    const dataCsv = p.dataUltimoCsv || '12/10/2026';
    card.innerHTML =
      '<div>' +
      '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">' +
      '<strong style="font-family:var(--font-display); font-size:13.5px; color:var(--text-main); display:inline-flex; align-items:center; gap:6px;">' +
      '<span class="svg-icon-inline" aria-hidden="true" style="color:var(--brand-gold);">' +
      enteIcon +
      '</span>' +
      '<span>' +
      esc(p.nome) +
      '</span>' +
      '</strong>' +
      '<span class="pill-badge pill-green" style="font-size:10px; white-space:nowrap;">Dia 12</span>' +
      '</div>' +
      '<div style="font-size:12px; color:var(--text-muted);">' +
      esc(p.regiao) +
      ' • ' +
      esc(p.tecnologia) +
      '</div>' +
      '<div class="portal-csv-date-box" style="display:flex; align-items:center; gap:5px; font-size:11.5px; color:var(--text-secondary); margin-top:6px; background:var(--bg-tonal); padding:3px 8px; border-radius:var(--radius-sm,6px); border:1px solid var(--border-hairline);">' +
      '<span aria-hidden="true">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('download', 11) : '') +
      '</span> <span>Último CSV:</span> <strong class="portal-csv-date" style="color:var(--brand-gold); font-family:var(--font-mono); font-size:11px;">' +
      esc(dataCsv) +
      '</strong>' +
      '</div>' +
      '</div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">' +
      '<span style="font-family:var(--font-mono); font-size:10.5px; color:var(--text-muted);">Fallback SIAI/TCE-RN</span>' +
      '<a href="' +
      esc(p.url) +
      '" target="_blank" rel="noopener" class="folder-chip" style="padding:3px 10px; font-size:11px; display:inline-flex; align-items:center; gap:4px;">' +
      '<span>Portal</span> ' +
      (window.OlymposIcons ? window.OlymposIcons.ui('external', 10) : '↗') +
      '</a>' +
      '</div>';

    grid.appendChild(card);
  });
}

export function carregarStatusDrive(state: PapiroState): void {
  window.OlymposApi?.chamar?.(
    'cadmo_status',
    {},
    (res: Record<string, unknown>) => {
      const data = (res && res.data ? res.data : res) as Record<string, unknown> | undefined;
      if (!data) return;
      state.isStatusLoaded = true;

      const compEl = document.getElementById('cadmoLastCompetencia');
      const metaEl = document.getElementById('cadmoLastUploadMeta');
      const listEl = document.getElementById('cadmoCsvFilesList');

      if (compEl) compEl.textContent = String(data.ultimaCompetencia || 'Ciclo Mensal Configurado (Todo dia 12)');
      const totalArqs = Number(data.totalArquivosCsv || 0);
      if (metaEl) {
        metaEl.textContent =
          totalArqs > 0
            ? totalArqs + ' base(s) CSV consolidada(s) no Drive • Última atualização: ' + (data.ultimoUploadEm || '--')
            : 'Pipeline pronto no GitHub Actions. Os arquivos servidores-intermunicipais-AAAA-MM.csv aparecerão automaticamente aqui.';
      }

      if (listEl) {
        const arqs = (data.arquivosCsv as Array<Record<string, unknown>>) || [];
        if (arqs.length === 0) {
          listEl.innerHTML =
            'Nenhuma base <code>servidores-intermunicipais-AAAA-MM.csv</code> localizada ainda na pasta do Setor Pessoal.';
        } else {
          listEl.className = 'job-links-list';
          window.OlymposApp?.renderizarItensLinksGerados?.(
            listEl,
            arqs.map((a) => ({
              titulo: String(a.nome || ''),
              detalhe: 'Competência ' + String(a.competencia || '') + ' • ' + String(a.dataCriacao || '') + ' • ' + String(a.tamanhoKb || '') + ' KB',
              url: String(a.url || ''),
            }))
          );
        }
      }
    },
    () => {
      const listEl = document.getElementById('cadmoCsvFilesList');
      if (listEl) {
        listEl.innerHTML = 'Conecte-se ao Gateway GAS para listar os arquivos CSV consolidados na pasta do Setor Pessoal.';
      }
    }
  );
}

export async function dispararColetaMensal(): Promise<void> {
  const comp =
    window.OlymposDialog && typeof window.OlymposDialog.solicitarTexto === 'function'
      ? await window.OlymposDialog.solicitarTexto({
          title: 'Atualizar Quadro de Permutas',
          message: 'Informe a competência opcional (AAAA-MM, ex: 2026-09) ou deixe em branco para o mês anterior completo:',
          defaultValue: '',
          placeholder: 'AAAA-MM (opcional)',
          confirmLabel: 'Iniciar coleta',
        })
      : null;
  if (comp === null) return;

  window.OlymposApp?.showToast?.('Iniciando atualização do quadro de servidores...');
  window.OlymposApi?.chamar?.(
    'cadmo_disparar_coleta',
    { competencia: comp.trim() },
    (res: Record<string, unknown>) => {
      if (res && res.ok) {
        window.OlymposApp?.showToast?.(String(res.mensagem || 'Atualização iniciada com sucesso!'));
      } else {
        window.OlymposApp?.showToast?.(String((res && res.mensagem) || 'Falha ao acionar coleta.'), true);
      }
    },
    (err: Error) => {
      window.OlymposApp?.showToast?.('Erro: ' + err.message, true);
    }
  );
}

export function configurarAutofillServidor(): void {
  const inputNome = document.getElementById('permutaNome') as (HTMLInputElement & { _autofillBound?: boolean }) | null;
  if (!inputNome || inputNome._autofillBound) return;
  inputNome._autofillBound = true;

  function preencher(valRaw: string): void {
    if (!valRaw) return;
    const termo = normalizarTexto(valRaw);
    const valTrim = String(valRaw).trim();
    const colecao = obterColecaoServidoresCadmo();

    const achado = colecao.find((d) => {
      const dNomeNorm = normalizarTexto(d.n || d.nome);
      const dMat = String(d.m || d.matricula || '').trim();
      return (
        dNomeNorm === termo ||
        dMat === valTrim ||
        (valTrim.length >= 3 && dMat.includes(valTrim)) ||
        (valTrim.length > 5 && dNomeNorm.includes(termo))
      );
    });

    if (achado) {
      const inMat = document.getElementById('permutaMatricula') as HTMLInputElement | null;
      if (inMat) inMat.value = achado.m || achado.matricula;

      const selCH = document.getElementById('permutaCargaHoraria') as HTMLSelectElement | null;
      if (selCH) {
        const chRaw = achado.h || '30h';
        const chFormat = chRaw.includes('h') ? chRaw : chRaw + 'h';
        for (let i = 0; i < selCH.options.length; i++) {
          if (selCH.options[i].value === chFormat) {
            selCH.selectedIndex = i;
            break;
          }
        }
      }

      const selCargo = document.getElementById('permutaCargo') as HTMLSelectElement | null;
      if (selCargo) {
        const gNorm = normalizarTexto(achado.g || achado.cargo);
        if (gNorm.includes('INFANTIL')) selCargo.value = 'Professor de Educação Infantil';
        else if (gNorm.includes('INICIAIS') || gNorm.includes('MAGISTERIO') || gNorm.includes('POLIVALENTE')) {
          selCargo.value = 'Professor dos Anos Iniciais';
        } else if (gNorm.includes('PEDAGOGO') || gNorm.includes('ESPECIALISTA')) {
          selCargo.value = 'Especialista em Educação';
        } else if (gNorm.includes('APOIO') || gNorm.includes('ASSISTENTE')) {
          selCargo.value = 'Assistente de Apoio Pedagógico';
        } else {
          selCargo.value = 'Professor dos Anos Finais';
        }
      }

      const selDisc = document.getElementById('permutaDisciplina') as HTMLSelectElement | null;
      if (selDisc) {
        const gNorm = normalizarTexto(achado.g || achado.cargo);
        if (gNorm.includes('MATEMATICA')) selDisc.value = 'Matemática';
        else if (gNorm.includes('PORTUGUES')) selDisc.value = 'Língua Portuguesa';
        else if (gNorm.includes('HISTORIA')) selDisc.value = 'História';
        else if (gNorm.includes('GEOGRAFIA')) selDisc.value = 'Geografia';
        else if (gNorm.includes('CIENCIAS') || gNorm.includes('BIOLOGICAS')) selDisc.value = 'Ciências Biológicas';
        else if (gNorm.includes('INGLES')) selDisc.value = 'Língua Inglesa';
        else if (gNorm.includes('FISICA')) selDisc.value = 'Educação Física';
        else if (gNorm.includes('ARTES')) selDisc.value = 'Artes';
        else selDisc.value = 'Polivalente / Pedagogia';
      }

      const selOrig = document.getElementById('permutaEscolaOrigem') as HTMLSelectElement | null;
      if (selOrig && (achado.l || achado.lotacao)) {
        const lotNorm = normalizarTexto(achado.l || achado.lotacao);
        for (let i = 0; i < selOrig.options.length; i++) {
          const optNorm = normalizarTexto(selOrig.options[i].value);
          if (lotNorm.includes(optNorm) || optNorm.includes(lotNorm)) {
            selOrig.selectedIndex = i;
            break;
          }
        }
      }
    }
  }

  inputNome.addEventListener('input', (e: Event) => preencher((e.target as HTMLInputElement).value));
  inputNome.addEventListener('change', (e: Event) => preencher((e.target as HTMLInputElement).value));
}

export type { DocenteSeedRecord };
