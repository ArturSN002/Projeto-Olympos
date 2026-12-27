/**
 * Hub Olympos V5.9 — Módulo de Visualização: Consulta Integrada de Servidores Públicos
 * Rota Dedicada: #servidores (Alias: #consulta-servidores)
 * Abrange Ceará-Mirim, Natal, Parnamirim, São Gonçalo do Amarante e Governo do RN (SEEC)
 */
import { enhanceSearchableSelect, syncSearchableSelect } from '../core/searchableSelect';
import { closeModal, openModal } from '../core/modalManager';
import {
  type ActiveFilterChip,
  loadModuleFilters,
  renderActiveFilterChips,
  saveModuleFilters,
} from '../core/filterState';
import { renderTableEmptyState } from '../core/uiStates';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _sortBound?: boolean;
}

let termoBusca = '';
let filtroEnte = 'todos';
let filtroCargo = 'todos';
let filtroRegime = 'todos';
let filtroVinculos = 'todos';
let ordenacaoAtiva = 'nome_asc';
let paginaAtual = 1;
const itensPorPagina = window.matchMedia('(max-width: 640px)').matches ? 8 : 20;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let listaFiltradaCache: any[] = [];
let servidorModalAtivo: any = null;
let dossiesAgrupadosCache: any[] | null = null;
let dossiesRawCountCache = -1;
let piiRevealTimeoutId: ReturnType<typeof setTimeout> | null = null;
let piiRevealIntervalId: ReturnType<typeof setInterval> | null = null;

function obterRoleUsuarioAtual(): string {
  if (window.OlymposApp && typeof window.OlymposApp.obterRoleIdSessao === 'function') {
    return window.OlymposApp.obterRoleIdSessao();
  }
  return 'VISITANTE';
}

function limparTimerRevelacaoPii(): void {
  if (piiRevealTimeoutId) {
    clearTimeout(piiRevealTimeoutId);
    piiRevealTimeoutId = null;
  }
  if (piiRevealIntervalId) {
    clearInterval(piiRevealIntervalId);
    piiRevealIntervalId = null;
  }
  const box = document.getElementById('piiRevealedResultDossie');
  if (box) {
    box.replaceChildren();
    box.classList.add('hidden');
  }
}

function escapeHtml(str: unknown): string {
  if (window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function') {
    return window.OlymposApp.escapeHtml(str);
  }
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizarTexto(txt: unknown): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizarChavePessoa(nome: unknown): string {
  return normalizarTexto(nome).replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizarMatricula(mat: unknown): string {
  return String(mat || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase().replace(/^0+/, '');
}

function parseCargaHoraria(ch: unknown): number {
  if (typeof ch === 'number') return ch;
  const m = String(ch || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 30;
}

function calcularAuditoriaCf88(vinculos: any[], cargaTotal: number) {
  const count = vinculos.length;
  const ch = cargaTotal;

  if (count <= 1) {
    return {
      tipo: 'unico',
      badgeClass: 'pill-green',
      badgeTexto: 'Vínculo Único',
      licito: true,
      parecer: `Vínculo funcional único (${ch}h semanais). Situação plenamente regular perante a CF/88.`
    };
  }

  if (count === 2) {
    const [v1, v2] = vinculos;
    const isV1Doc = normalizarTexto(v1.quadro) === 'docente' || normalizarTexto(v1.cargo).indexOf('professor') !== -1;
    const isV2Doc = normalizarTexto(v2.quadro) === 'docente' || normalizarTexto(v2.cargo).indexOf('professor') !== -1;
    const isV1Tec =
      normalizarTexto(v1.quadro) === 'tecnico' ||
      normalizarTexto(v1.cargo).indexOf('psicologo') !== -1 ||
      normalizarTexto(v1.cargo).indexOf('assistente social') !== -1 ||
      normalizarTexto(v1.cargo).indexOf('especialista') !== -1 ||
      normalizarTexto(v1.cargo).indexOf('nutricionista') !== -1;
    const isV2Tec =
      normalizarTexto(v2.quadro) === 'tecnico' ||
      normalizarTexto(v2.cargo).indexOf('psicologo') !== -1 ||
      normalizarTexto(v2.cargo).indexOf('assistente social') !== -1 ||
      normalizarTexto(v2.cargo).indexOf('especialista') !== -1 ||
      normalizarTexto(v2.cargo).indexOf('nutricionista') !== -1;

    let enquadrado = false;
    let regra = '';
    if (isV1Doc && isV2Doc) {
      enquadrado = true;
      regra = 'Dois cargos de professor (CF/88 Art. 37, XVI, a)';
    } else if ((isV1Doc && isV2Tec) || (isV2Doc && isV1Tec)) {
      enquadrado = true;
      regra = 'Um cargo docente com um técnico/científico (CF/88 Art. 37, XVI, b)';
    }

    if (enquadrado) {
      if (ch <= 60) {
        return {
          tipo: 'duplo',
          badgeClass: 'pill-gold',
          badgeTexto: 'Acúmulo Lícito (≤ 60h)',
          licito: true,
          parecer: `Acúmulo lícito constitucional (${regra}). Carga horária semanal acumulada: ${ch}h (teto jurisprudencial de 60h respeitado).`
        };
      }
      return {
        tipo: 'alerta',
        badgeClass: 'pill-amber',
        badgeTexto: 'Alerta CF/88 (> 60h)',
        licito: false,
        parecer: `Cargos compatíveis (${regra}), porém a jornada semanal consolidada (${ch}h) ultrapassa o limite prudencial de 60h do TCU/TCE-RN.`
      };
    }

    return {
      tipo: 'alerta',
      badgeClass: 'pill-red',
      badgeTexto: 'Inacumulável CF/88',
      licito: false,
      parecer: 'Acúmulo com vedação expressa: Cargos não contemplados nas hipóteses taxativas do Art. 37, XVI da CF/88.'
    };
  }

  return {
    tipo: 'alerta',
    badgeClass: 'pill-red',
    badgeTexto: `Tríplice Acúmulo (${count} vínculos)`,
    licito: false,
    parecer: `Identificados ${count} vínculos funcionais ativos. Vedação absoluta pela Constituição Federal.`
  };
}

function carregarTodosDossies(): any[] {
  let rawServidores: any[] = [];
  if (window.OlymposServidores && typeof window.OlymposServidores.obterTodos === 'function') {
    rawServidores = window.OlymposServidores.obterTodos();
  } else if (window.OLYMPOS_SERVIDORES_UNIFICADOS && Array.isArray(window.OLYMPOS_SERVIDORES_UNIFICADOS)) {
    rawServidores = window.OLYMPOS_SERVIDORES_UNIFICADOS;
  } else {
    if (window.SERVIDORES_CEARA_MIRIM) rawServidores = rawServidores.concat(window.SERVIDORES_CEARA_MIRIM);
    if (window.SERVIDORES_ESTADO_RN) rawServidores = rawServidores.concat(window.SERVIDORES_ESTADO_RN);
  }

  if (dossiesAgrupadosCache && dossiesRawCountCache === rawServidores.length && rawServidores.length > 0) {
    return dossiesAgrupadosCache;
  }

  const mapaDossies: Record<string, any> = {};
  const ordemNomes: string[] = [];

  rawServidores.forEach((s) => {
    const nomeNorm = normalizarChavePessoa(s.nome || s.n);
    if (!nomeNorm) return;
    const mesRefItem = String(s.mesReferencia || s.r || 'N/I').trim();

    if (!mapaDossies[nomeNorm]) {
      mapaDossies[nomeNorm] = {
        id: s.id || `serv_${Math.random().toString(36).substr(2, 9)}`,
        supabaseId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s.id || ''))
          ? String(s.id)
          : null,
        nome: s.nome || s.n,
        cpfMascarado: '*** (Protegido pela LGPD)',
        mesReferencia: mesRefItem,
        matriculas: [],
        entes: [],
        cargos: [],
        quadros: [],
        lotacoes: [],
        vinculos: [],
        cargaHorariaTotal: 0
      };
      ordemNomes.push(nomeNorm);
    }

    const dossie = mapaDossies[nomeNorm];
    if (
      mesRefItem &&
      mesRefItem !== 'N/I' &&
      (!dossie.mesReferencia ||
        dossie.mesReferencia === 'N/I' ||
        (/^\d{4}-\d{2}$/.test(mesRefItem) &&
          (!/^\d{4}-\d{2}$/.test(dossie.mesReferencia) || mesRefItem > dossie.mesReferencia)))
    ) {
      dossie.mesReferencia = mesRefItem;
    }
    const mat = String(s.matricula || s.m || '').trim();
    if (mat && dossie.matriculas.indexOf(mat) === -1) dossie.matriculas.push(mat);

    const enteNome = s.ente || s.orgao || 'Ente Federativo';
    if (enteNome && dossie.entes.indexOf(enteNome) === -1) dossie.entes.push(enteNome);

    const cargoNome = s.cargo || s.g || 'Cargo não informado';
    if (cargoNome && dossie.cargos.indexOf(cargoNome) === -1) dossie.cargos.push(cargoNome);

    const quadroNome = s.quadro || 'Docente';
    if (quadroNome && dossie.quadros.indexOf(quadroNome) === -1) dossie.quadros.push(quadroNome);

    const lotacaoNome = s.lotacao || s.l || 'Lotação não informada';
    if (lotacaoNome && dossie.lotacoes.indexOf(lotacaoNome) === -1) dossie.lotacoes.push(lotacaoNome);

    const ch = parseCargaHoraria(s.cargaHoraria || 30);
    const vId = `${s.enteId || enteNome}|${mat}|${cargoNome}`;
    const jaExiste = dossie.vinculos.some((v: any) => `${v.enteId || v.ente}|${v.matricula}|${v.cargo}` === vId);

    if (!jaExiste) {
      dossie.vinculos.push({
        id: s.id,
        matricula: mat,
        ente: enteNome,
        enteId: s.enteId || '',
        orgao: s.orgao || enteNome,
        quadro: quadroNome,
        cargo: cargoNome,
        funcao: s.funcao || '',
        cargaHoraria: ch,
        cargaHorariaTexto: s.cargaHorariaTexto || `${ch}h`,
        lotacao: lotacaoNome,
        mesReferencia: mesRefItem,
        turno: s.turno || 'Não informado',
        regime: s.regime || 'Efetivo / Estatutário',
        situacao: s.situacao || s.status || 'Ativo',
        dataAdmissao: s.dataAdmissao || ''
      });
      dossie.cargaHorariaTotal += ch;
    }
  });

  const listaDossies = ordemNomes.map((k) => {
    const d = mapaDossies[k];
    d.auditoria = calcularAuditoriaCf88(d.vinculos, d.cargaHorariaTotal);
    d._searchBlob = normalizarTexto(`${d.nome} ${d.cargos.join(' ')} ${d.lotacoes.join(' ')} ${d.entes.join(' ')}`);
    d._normMats = d.matriculas.map(normalizarMatricula);
    return d;
  });

  dossiesAgrupadosCache = listaDossies;
  dossiesRawCountCache = rawServidores.length;
  return listaDossies;
}

function filtrarDossies(todosDossies: any[]): any[] {
  const termoNorm = normalizarTexto(termoBusca);
  const termoMat = normalizarMatricula(termoBusca);

  return todosDossies.filter((d) => {
    if (termoNorm) {
      if (d._searchBlob) {
        let matchFast = d._searchBlob.indexOf(termoNorm) !== -1;
        if (!matchFast && termoMat && d._normMats) {
          matchFast = d._normMats.some((mNorm: string) => mNorm && (mNorm.indexOf(termoMat) !== -1 || termoMat.indexOf(mNorm) !== -1));
        }
        if (!matchFast) return false;
      } else {
        const matchNome = normalizarTexto(d.nome).indexOf(termoNorm) !== -1;
        const matchMat = d.matriculas.some((m: string) => {
          const mNorm = normalizarMatricula(m);
          return mNorm && (mNorm.indexOf(termoMat) !== -1 || termoMat.indexOf(mNorm) !== -1);
        });
        const matchCargo = d.cargos.some((c: string) => normalizarTexto(c).indexOf(termoNorm) !== -1);
        const matchLotacao = d.lotacoes.some((l: string) => normalizarTexto(l).indexOf(termoNorm) !== -1);
        const matchEnte = d.entes.some((e: string) => normalizarTexto(e).indexOf(termoNorm) !== -1);
        if (!matchNome && !matchMat && !matchCargo && !matchLotacao && !matchEnte) return false;
      }
    }

    if (filtroEnte !== 'todos') {
      const eKey = normalizarTexto(filtroEnte).replace(/[^a-z0-9]/g, '');
      const bateuEnte = d.vinculos.some((v: any) => {
        const vEnteId = normalizarTexto(v.enteId || '').replace(/[^a-z0-9]/g, '');
        const vEnte = normalizarTexto(v.ente || '').replace(/[^a-z0-9]/g, '');
        return vEnteId.indexOf(eKey) !== -1 || vEnte.indexOf(eKey) !== -1;
      });
      if (!bateuEnte) return false;
    }

    if (filtroCargo !== 'todos') {
      const cKey = normalizarTexto(filtroCargo);
      const bateuQuadro = d.vinculos.some((v: any) => {
        const qNorm = normalizarTexto(v.quadro || '');
        const cNorm = normalizarTexto(v.cargo || '');
        if (cKey === 'docente') return qNorm === 'docente' || cNorm.indexOf('professor') !== -1;
        if (cKey === 'gestao') return cNorm.indexOf('diretor') !== -1 || cNorm.indexOf('coordenador') !== -1 || cNorm.indexOf('gestao') !== -1;
        if (cKey === 'tecnico') {
          return (
            qNorm === 'tecnico' ||
            cNorm.indexOf('psicologo') !== -1 ||
            cNorm.indexOf('assistente social') !== -1 ||
            cNorm.indexOf('especialista') !== -1 ||
            cNorm.indexOf('nutricionista') !== -1 ||
            cNorm.indexOf('ti') !== -1
          );
        }
        if (cKey === 'administrativo') return qNorm === 'administrativo' || cNorm.indexOf('administrativo') !== -1 || cNorm.indexOf('secretario') !== -1;
        if (cKey === 'apoio') {
          return (
            qNorm === 'apoio' ||
            qNorm === 'operacional' ||
            cNorm.indexOf('merend') !== -1 ||
            cNorm.indexOf('motorista') !== -1 ||
            cNorm.indexOf('asg') !== -1 ||
            cNorm.indexOf('vigia') !== -1 ||
            cNorm.indexOf('cuidador') !== -1 ||
            cNorm.indexOf('servicos gerais') !== -1
          );
        }
        return qNorm.indexOf(cKey) !== -1 || cNorm.indexOf(cKey) !== -1;
      });
      if (!bateuQuadro) return false;
    }

    if (filtroRegime !== 'todos') {
      const rKey = normalizarTexto(filtroRegime);
      if (!d.vinculos.some((v: any) => normalizarTexto(v.regime || '').indexOf(rKey) !== -1)) return false;
    }

    if (filtroVinculos !== 'todos') {
      if (filtroVinculos === 'unico' && d.vinculos.length !== 1) return false;
      if (filtroVinculos === 'multiplos' && d.vinculos.length <= 1) return false;
      if (filtroVinculos === 'duplo' && (d.vinculos.length !== 2 || !d.auditoria.licito)) return false;
      if (filtroVinculos === 'alerta' && d.auditoria.licito) return false;
    }

    return true;
  });
}

function zerarKpis(): void {
  ['kpiServidoresTotal', 'kpiServidoresMunicipais', 'kpiServidoresEstaduais', 'kpiServidoresMultiplos'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = '--';
  });
}

function exibirCarregando(): void {
  const tbody = document.getElementById('tabelaServidoresGeralBody');
  const statusEl = document.getElementById('servidoresContagemStatus');
  if (statusEl) statusEl.textContent = 'Consultando quadro funcional dos entes monitorados...';
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-muted text-center" style="padding: 24px;">Consultando quadro funcional dos entes monitorados...</td></tr>';
  }
}

function atualizarKpis(todosDossies: any[]): void {
  const kpiTotalEl = document.getElementById('kpiServidoresTotal');
  const kpiMunEl = document.getElementById('kpiServidoresMunicipais');
  const kpiEstEl = document.getElementById('kpiServidoresEstaduais');
  const kpiMultEl = document.getElementById('kpiServidoresMultiplos');
  if (!kpiTotalEl) return;

  let totalVinculos = 0;
  let municipaisCount = 0;
  let estaduaisCount = 0;
  const pessoasMultiplosSet = new Set<string>();
  let totalVinculosEmMultiplos = 0;

  todosDossies.forEach((d) => {
    totalVinculos += d.vinculos.length;
    if (d.vinculos.length > 1) {
      const chavePessoa = normalizarChavePessoa(d.nome);
      if (chavePessoa) pessoasMultiplosSet.add(chavePessoa);
      totalVinculosEmMultiplos += d.vinculos.length;
    }
    d.vinculos.forEach((v: any) => {
      const e = normalizarTexto(v.enteId || v.ente);
      if (e.indexOf('governo') !== -1 || e.indexOf('estado') !== -1 || e.indexOf('seec') !== -1) estaduaisCount++;
      else municipaisCount++;
    });
  });

  const multiplosPessoasUnicas = pessoasMultiplosSet.size;
  if (totalVinculos >= 40000 || kpiTotalEl.textContent === '--') {
    kpiTotalEl.textContent = totalVinculos.toLocaleString('pt-BR');
    if (kpiMunEl) kpiMunEl.textContent = municipaisCount.toLocaleString('pt-BR');
    if (kpiEstEl) kpiEstEl.textContent = estaduaisCount.toLocaleString('pt-BR');
    if (kpiMultEl) {
      kpiMultEl.textContent = multiplosPessoasUnicas.toLocaleString('pt-BR');
      kpiMultEl.title = `${multiplosPessoasUnicas.toLocaleString('pt-BR')} servidores únicos com 2 ou mais vínculos (${totalVinculosEmMultiplos.toLocaleString('pt-BR')} vínculos acumulados; contagem = 1 por pessoa)`;
    }
  }
}

function renderizarTabela(listaPaginada: any[]): void {
  const tbody = document.getElementById('tabelaServidoresGeralBody');
  if (!tbody) return;

  if (listaPaginada.length === 0) {
    renderTableEmptyState(tbody, {
      colspan: 8,
      icon: 'users',
      title: 'Nenhum vínculo funcional localizado',
      description: 'Nenhum servidor localizado para os filtros e termos informados.',
      actionLabel: 'Limpar filtros',
      onAction: limparTodosFiltros,
    });
    return;
  }

  const roleAtual = obterRoleUsuarioAtual();
  const piiMask = window.OlymposPiiMask;
  let html = '';

  listaPaginada.forEach((d) => {
    const auditoria = d.auditoria;
    const entesStr = d.entes.join('; ');
    const matsExibicao = d.matriculas.map((m: string) =>
      piiMask && typeof piiMask.maskMatricula === 'function' ? piiMask.maskMatricula(m, roleAtual) : m
    );
    const matStr = matsExibicao.join(', ') || 'N/I';
    const cargoPrin = d.cargos[0] || 'Docente';
    const lotacaoPrin = d.lotacoes[0] || 'Lotação não informada';
    const refTransp = d.mesReferencia || 'N/I';

    html +=
      '<tr>' +
      `<td data-label="Servidor"><div style="font-weight: 700; color: var(--text-main);">${escapeHtml(d.nome)}</div><div style="font-size: 11px; color: var(--text-muted);">Vínculos: ${d.vinculos.length} • Jornada Est.: ${d.cargaHorariaTotal}h</div></td>` +
      `<td data-label="Matrícula(s)"><span class="code-badge" style="font-size: 11.5px;">${escapeHtml(matStr)}</span></td>` +
      `<td data-label="Ente(s)"><span style="font-size: 12px; color: var(--text-secondary);">${escapeHtml(entesStr)}</span></td>` +
      `<td data-label="Cargo Principal"><span style="font-size: 12.5px; font-weight: 600;">${escapeHtml(cargoPrin)}</span></td>` +
      `<td data-label="Ref. Transparência"><span class="pill-badge pill-gold" style="font-size: 11px;">${escapeHtml(refTransp)}</span></td>` +
      `<td data-label="Lotação Principal"><span style="font-size: 12px; color: var(--text-muted);">${escapeHtml(lotacaoPrin)}</span></td>` +
      `<td data-label="Auditoria CF/88"><span class="pill-badge ${auditoria.badgeClass}" style="font-size: 11px;">${escapeHtml(auditoria.badgeTexto)}</span></td>` +
      `<td data-label="Ações" class="text-right"><button type="button" class="btn btn-secondary btn-sm btn-abrir-dossie-tab" aria-label="Dossiê de ${escapeHtml(d.nome)}" data-nome="${escapeHtml(d.nome)}">Dossiê</button><button type="button" class="btn btn-secondary btn-sm detalhar-vinculo" aria-expanded="false">Mais dados</button></td>` +
      '</tr>';
  });

  tbody.innerHTML = html;

  tbody.querySelectorAll<HTMLButtonElement>('.detalhar-vinculo').forEach((botao) => {
      botao.addEventListener('click', (evento) => {
        evento.stopPropagation();
        const aberto = botao.closest('tr')?.classList.toggle('expandido') ?? false;
        botao.setAttribute('aria-expanded', String(aberto));
        botao.textContent = aberto ? 'Menos dados' : 'Mais dados';
      });
    });
  tbody.querySelectorAll<HTMLButtonElement>('.btn-abrir-dossie-tab').forEach((btn) => {
    btn.addEventListener('click', function (this: HTMLButtonElement, e: MouseEvent) {
      e.stopPropagation();
      abrirDossieModal(this.getAttribute('data-nome') || '');
    });
  });
}

function renderizarPaginacao(totalItens: number): void {
  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const res = window.OlymposPagination.renderizarControles({
      containers: ['servidoresPaginacaoTopo', 'servidoresPaginacaoRodape'],
      statusEl: 'servidoresContagemStatus',
      infoEl: 'servidoresInfoPaginacao',
      totalItens,
      paginaAtual,
      itensPorPagina,
      rotuloItem: 'servidores públicos cadastrados',
      rotuloVazio: 'Nenhum servidor localizado',
      maxBotoes: 5,
      onPageChange: (novaPagina: number) => {
        paginaAtual = novaPagina;
        atualizarViewComCache();
      }
    });
    paginaAtual = res.paginaAtual;
    return;
  }

  const totalPaginas = Math.ceil(totalItens / itensPorPagina) || 1;
  if (paginaAtual > totalPaginas) paginaAtual = totalPaginas;
  if (paginaAtual < 1) paginaAtual = 1;
}

function ordenarDossies(lista: any[], criterio: string): any[] {
  const modo = String(criterio || 'nome_asc');
  const copia = lista.slice();
  const cmp = (a: unknown, b: unknown) =>
    String(a || '').localeCompare(String(b || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
  copia.sort((a, b) => {
    if (modo === 'nome_desc') return cmp(b.nome, a.nome);
    if (modo === 'cargo_asc') return cmp(a.cargos[0] || '', b.cargos[0] || '') || cmp(a.nome, b.nome);
    if (modo === 'cargo_desc') return cmp(b.cargos[0] || '', a.cargos[0] || '') || cmp(a.nome, b.nome);
    if (modo === 'ente_asc') return cmp(a.entes.join('; '), b.entes.join('; ')) || cmp(a.nome, b.nome);
    if (modo === 'ente_desc') return cmp(b.entes.join('; '), a.entes.join('; ')) || cmp(a.nome, b.nome);
    if (modo === 'lotacao_asc') return cmp(a.lotacoes[0] || '', b.lotacoes[0] || '') || cmp(a.nome, b.nome);
    if (modo === 'lotacao_desc') return cmp(b.lotacoes[0] || '', a.lotacoes[0] || '') || cmp(a.nome, b.nome);
    if (modo === 'matricula_asc') return cmp(a.matriculas.join(','), b.matriculas.join(',')) || cmp(a.nome, b.nome);
    if (modo === 'matricula_desc') return cmp(b.matriculas.join(','), a.matriculas.join(',')) || cmp(a.nome, b.nome);
    if (modo === 'referencia_desc') return cmp(b.mesReferencia || '', a.mesReferencia || '') || cmp(a.nome, b.nome);
    if (modo === 'referencia_asc') return cmp(a.mesReferencia || '', b.mesReferencia || '') || cmp(a.nome, b.nome);
    if (modo === 'vinculos_desc') return b.vinculos.length - a.vinculos.length || b.cargaHorariaTotal - a.cargaHorariaTotal || cmp(a.nome, b.nome);
    if (modo === 'vinculos_asc') return a.vinculos.length - b.vinculos.length || a.cargaHorariaTotal - b.cargaHorariaTotal || cmp(a.nome, b.nome);
    return cmp(a.nome, b.nome);
  });
  return copia;
}

function atualizarIndicadoresOrdenacaoServidores(): void {
  const tbl = document.getElementById('tabelaServidoresGeral');
  if (!tbl) return;
  const [activeCol, dir] = String(ordenacaoAtiva || 'nome_asc').split('_');
  const activeDir = dir === 'desc' ? 'descending' : 'ascending';
  tbl.querySelectorAll<HTMLElement>('th[data-sort-col]').forEach((th) => {
    const col = th.getAttribute('data-sort-col');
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

function sincronizarChipsEPersistenciaServidores(): void {
  const nextState: Record<string, string> = {};
  if (termoBusca.trim()) nextState.termoBusca = termoBusca.trim();
  if (filtroEnte !== 'todos') nextState.filtroEnte = filtroEnte;
  if (filtroCargo !== 'todos') nextState.filtroCargo = filtroCargo;
  if (filtroRegime !== 'todos') nextState.filtroRegime = filtroRegime;
  if (filtroVinculos !== 'todos') nextState.filtroVinculos = filtroVinculos;
  if (ordenacaoAtiva !== 'nome_asc') nextState.ordenacaoAtiva = ordenacaoAtiva;
  if (window.OlymposApp?.getSession?.()?.perfil) saveModuleFilters('servidores', nextState);

  const chips: ActiveFilterChip[] = [];
  if (termoBusca.trim()) chips.push({ key: 'termoBusca', label: 'Busca', value: termoBusca.trim() });
  if (filtroEnte !== 'todos') chips.push({ key: 'filtroEnte', label: 'Ente', value: filtroEnte });
  if (filtroCargo !== 'todos') chips.push({ key: 'filtroCargo', label: 'Cargo', value: filtroCargo });
  if (filtroRegime !== 'todos') chips.push({ key: 'filtroRegime', label: 'Regime', value: filtroRegime });
  if (filtroVinculos !== 'todos') chips.push({ key: 'filtroVinculos', label: 'Vínculos', value: filtroVinculos });
  if (ordenacaoAtiva !== 'nome_asc') chips.push({ key: 'ordenacaoAtiva', label: 'Ordem', value: document.querySelector<HTMLSelectElement>('#filtroOrdemServidoresSelect')?.selectedOptions[0]?.text || ordenacaoAtiva });

  renderActiveFilterChips(
    document.getElementById('servidoresActiveFilterChips'),
    chips,
    (key) => {
      if (key === 'termoBusca') {
        termoBusca = '';
        const input = document.getElementById('servidorBuscaInput') as HTMLInputElement | null;
        if (input) input.value = '';
      } else if (key === 'filtroEnte') {
        filtroEnte = 'todos';
        const sel = (document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect')) as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'todos';
          syncSearchableSelect(sel);
        }
        document.querySelectorAll('[data-filtro-ente]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-ente') === 'todos'));
      } else if (key === 'filtroCargo') {
        filtroCargo = 'todos';
        const sel = (document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect')) as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'todos';
          syncSearchableSelect(sel);
        }
        document.querySelectorAll('[data-filtro-cargo]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-cargo') === 'todos'));
      } else if (key === 'filtroRegime') {
        filtroRegime = 'todos';
        const sel = (document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect')) as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'todos';
          syncSearchableSelect(sel);
        }
        document.querySelectorAll('[data-filtro-regime]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-regime') === 'todos'));
      } else if (key === 'filtroVinculos') {
        filtroVinculos = 'todos';
        const sel = (document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect')) as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'todos';
          syncSearchableSelect(sel);
        }
        document.querySelectorAll('[data-filtro-vinculos]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-vinculos') === 'todos'));
      } else if (key === 'ordenacaoAtiva') {
        ordenacaoAtiva = 'nome_asc';
        const sel = document.getElementById('filtroOrdemServidoresSelect') as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'nome_asc';
          syncSearchableSelect(sel);
        }
      }
      atualizarConsultaCompleta();
    },
    limparTodosFiltros,
    `${listaFiltradaCache.length} resultado(s)`,
  );
}

function atualizarConsultaCompleta(): void {
  const todos = carregarTodosDossies();
  atualizarKpis(todos);
  listaFiltradaCache = ordenarDossies(filtrarDossies(todos), ordenacaoAtiva);
  atualizarIndicadoresOrdenacaoServidores();
  sincronizarChipsEPersistenciaServidores();
  paginaAtual = 1;
  atualizarViewComCache();
}

function atualizarViewComCache(): void {
  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(listaFiltradaCache, paginaAtual, itensPorPagina)
      : {
          items: listaFiltradaCache.slice((paginaAtual - 1) * itensPorPagina, paginaAtual * itensPorPagina),
          paginaAtual,
          totalItens: listaFiltradaCache.length
        };

  paginaAtual = pag.paginaAtual;
  document.getElementById('servidoresContainerTabela')?.classList.remove('hidden');
  renderizarTabela(pag.items);
  renderizarPaginacao(pag.totalItens);
  document.getElementById('btnLimparBuscaServidores')?.classList.toggle('hidden', !termoBusca);
}

function limparTodosFiltros(): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  termoBusca = '';
  filtroEnte = 'todos';
  filtroCargo = 'todos';
  filtroRegime = 'todos';
  filtroVinculos = 'todos';
  ordenacaoAtiva = 'nome_asc';

  const ordem = document.querySelector<HTMLSelectElement>('#filtroOrdemServidoresSelect');
  if (ordem) {
    ordem.value = ordenacaoAtiva;
    syncSearchableSelect(ordem);
  }

  const input = document.getElementById('servidorBuscaInput') as HTMLInputElement | null;
  if (input) input.value = '';
  const selEnte = (document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect')) as HTMLSelectElement | null;
  if (selEnte) {
    selEnte.value = 'todos';
    syncSearchableSelect(selEnte);
  }
  const selQuadro = (document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect')) as HTMLSelectElement | null;
  if (selQuadro) {
    selQuadro.value = 'todos';
    syncSearchableSelect(selQuadro);
  }
  const selRegime = (document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect')) as HTMLSelectElement | null;
  if (selRegime) {
    selRegime.value = 'todos';
    syncSearchableSelect(selRegime);
  }
  const selVinculos = (document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect')) as HTMLSelectElement | null;
  if (selVinculos) {
    selVinculos.value = 'todos';
    syncSearchableSelect(selVinculos);
  }

  document.querySelectorAll('[data-filtro-ente]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-ente') === 'todos'));
  document.querySelectorAll('[data-filtro-cargo]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-cargo') === 'todos'));
  document.querySelectorAll('[data-filtro-regime]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-regime') === 'todos'));
  document.querySelectorAll('[data-filtro-vinculos]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-vinculos') === 'todos'));

  atualizarConsultaCompleta();
}

function revelarPiiAuditadoModal(dossie: any): void {
  const justInput = document.getElementById('inputJustificativaPiiDossie') as HTMLInputElement | null;
  const resultEl = document.getElementById('piiRevealedResultDossie');
  const btn = document.getElementById('btnRevelarPiiDossie') as HTMLButtonElement | null;
  if (!resultEl) return;

  const justificativa = justInput ? String(justInput.value || '').trim() : '';
  if (justificativa.length < 5) {
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div style="padding:10px 12px; border-radius:8px; border:1px solid var(--ol-danger); background:var(--ol-danger-soft); color:var(--ol-danger); font-size:12.5px;">Informe uma justificativa formal com pelo menos 5 caracteres para registro em <code>histórico de acessos</code>.</div>';
    justInput?.focus();
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Consultando cofre auditado...';
  }

  if (!window.OlymposApi || typeof window.OlymposApi.chamar !== 'function') {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Revelar dados sensíveis (Auditado)';
    }
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div style="padding:10px 12px; border-radius:8px; border:1px solid var(--ol-warn); background:var(--ol-warn-soft); color:var(--ol-warn); font-size:12.5px;">Gateway seguro indisponível neste ambiente offline.</div>';
    return;
  }

  window.OlymposApi.chamar(
    'servidores_revelar_pii',
    {
      dados: {
        servidor_id: dossie.supabaseId || null,
        nome: dossie.nome,
        matricula: dossie.matriculas[0] || '',
        justificativa
      }
    },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Revelar dados sensíveis (Auditado)';
      }
      const payload = (res && (res.dados || res.data || res)) || {};
      const cpfDecrypted = payload.cpf_decrypted || payload.cpf || '*** Não localizado no cofre ***';
      const matDecrypted = payload.matricula_decrypted || payload.matricula || dossie.matriculas[0] || 'N/I';

      limparTimerRevelacaoPii();
      let segundos = 60;
      resultEl.classList.remove('hidden');
      resultEl.innerHTML =
        '<div style="padding: 12px; border-radius: 8px; border: 1px solid var(--ol-ok); background: var(--ol-ok-soft); font-size: 13px;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">' +
            '<strong>Dados Sensíveis Revelados (Evento Auditado)</strong>' +
            '<span id="piiRevealCountdown" class="pill-badge pill-amber" style="font-size:11px;">Oculta em 60s</span>' +
          '</div>' +
          `<div>CPF: <strong style="font-family:var(--font-mono);">${escapeHtml(cpfDecrypted)}</strong></div>` +
          `<div>Matrícula Cofre: <strong style="font-family:var(--font-mono);">${escapeHtml(matDecrypted)}</strong></div>` +
        '</div>';

      piiRevealIntervalId = setInterval(() => {
        segundos--;
        const badge = document.getElementById('piiRevealCountdown');
        if (badge) badge.textContent = `Oculta em ${Math.max(segundos, 0)}s`;
        if (segundos <= 0) limparTimerRevelacaoPii();
      }, 1000);

      piiRevealTimeoutId = setTimeout(() => limparTimerRevelacaoPii(), 60000);
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Revelar dados sensíveis (Auditado)';
      }
      const msg = (err && (err.mensagem || err.message)) || 'Não foi possível decifrar os dados sensíveis no momento.';
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = `<div style="padding:10px 12px; border-radius:8px; border:1px solid var(--ol-danger); background:var(--ol-danger-soft); color:var(--ol-danger); font-size:12.5px;">${escapeHtml(msg)}</div>`;
    }
  );
}

function abrirDossieModal(nomeOuMatricula: string): void {
  limparTimerRevelacaoPii();
  const modal = document.getElementById('modalDossieServidor');
  const modalNome = document.getElementById('modalDossieServidorNome');
  const modalConteudo = document.getElementById('modalDossieServidorConteudo');
  if (!modal || !modalConteudo) return;

  let dossie: any = null;
  const todos = carregarTodosDossies();
  const termoNorm = normalizarTexto(nomeOuMatricula);

  for (let i = 0; i < todos.length; i++) {
    if (
      normalizarTexto(todos[i].nome) === termoNorm ||
      todos[i].matriculas.some((m: string) => normalizarMatricula(m) === normalizarMatricula(nomeOuMatricula))
    ) {
      dossie = todos[i];
      break;
    }
  }
  if (!dossie) return;
  servidorModalAtivo = dossie;

  if (modalNome) modalNome.textContent = dossie.nome;

  const roleAtual = obterRoleUsuarioAtual();
  const piiMask = window.OlymposPiiMask;
  const auditoria = dossie.auditoria;
  const vinculosHtml = dossie.vinculos
    .map((v: any, idx: number) => {
      const matExibicao = v.matricula
        ? piiMask && typeof piiMask.maskMatricula === 'function'
          ? piiMask.maskMatricula(v.matricula, roleAtual)
          : v.matricula
        : 'Não informada';
      return (
        '<div style="background: var(--bg-surface); padding: 14px; border: 1px solid var(--border-hairline); border-radius: 8px; margin-bottom: 10px;">' +
        '<div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;">' +
          `<span class="pill-badge pill-gold">Vínculo #${idx + 1} • ${escapeHtml(v.ente)}</span>` +
          `<span style="display:inline-flex; align-items:center; gap:6px; font-size: 12px; font-weight: 700; color: var(--text-muted);">Matrícula: ${v.matricula ? `<olympos-copy-chip value="${escapeHtml(matExibicao)}" label="${escapeHtml(matExibicao)}"></olympos-copy-chip>` : escapeHtml(matExibicao)}</span>` +
        '</div>' +
        `<div style="font-size: 1.05rem; font-weight: 700; color: var(--text-main); margin-bottom: 4px;">${escapeHtml(v.cargo)}${v.funcao && v.funcao !== v.cargo ? ` (${escapeHtml(v.funcao)})` : ''}</div>` +
        '<div style="font-size: 13px; color: var(--text-secondary); line-height: 1.6;">' +
          `<div>${window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo') : ''} <strong>Lotação:</strong> ${escapeHtml(v.lotacao)}</div>` +
          `<div>${window.OlymposIcons ? window.OlymposIcons.ui('calendar') : ''} <strong>Ref. Transparência:</strong> ${escapeHtml(v.mesReferencia || dossie.mesReferencia || 'N/I')} • Regime: ${escapeHtml(v.regime)}</div>` +
          `<div>${window.OlymposIcons ? window.OlymposIcons.ui('clock') : ''} <strong>Jornada Estimada:</strong> ${escapeHtml(v.cargaHorariaTexto)}</div>` +
        '</div></div>'
      );
    })
    .join('');

  const podeRevelarPii = piiMask && typeof piiMask.canRevealSensitivePii === 'function' && piiMask.canRevealSensitivePii(roleAtual);
  const piiBoxHtml = podeRevelarPii
    ? '<div id="piiRevealBoxDossie" style="margin-top: 14px; padding: 14px; background: var(--bg-tonal); border: 1px dashed var(--border-hairline); border-radius: 8px;">' +
        '<div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">Decifração Pontual LGPD (Cofre Supabase pgcrypto)</div>' +
        '<label for="inputJustificativaPiiDossie" style="display:block; font-size:12px; color:var(--text-secondary); margin-bottom:6px;">Justificativa obrigatória da consulta (registrada em <code>histórico de acessos</code>):</label>' +
        '<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
          '<input type="text" id="inputJustificativaPiiDossie" class="input-clean" style="flex:1 1 240px;" placeholder="Ex.: Conferência de portaria / acúmulo funcional..." />' +
          '<button type="button" id="btnRevelarPiiDossie" class="btn btn-secondary btn-sm">Revelar dados sensíveis (Auditado)</button>' +
        '</div>' +
        '<div id="piiRevealedResultDossie" class="hidden" aria-live="polite" style="margin-top: 10px;"></div>' +
      '</div>'
    : '';

  const boxColor = auditoria.licito ? '#10B981' : '#EF4444';

  modalConteudo.innerHTML =
    '<div style="margin-bottom: 16px;">' +
      '<div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 13px; margin-bottom: 14px; padding: 10px 14px; background: var(--bg-tonal); border-radius: 8px; border: 1px solid var(--border-hairline);">' +
        '<span>CPF: <strong>*** (Protegido pela LGPD)</strong></span><span>•</span>' +
        `<span>Ref. Transparência: <strong>${escapeHtml(dossie.mesReferencia || 'N/I')}</strong></span><span>•</span>` +
        `<span>Total de Vínculos: <strong>${dossie.vinculos.length}</strong></span><span>•</span>` +
        `<span>Jornada Est. Acumulada: <strong>${dossie.cargaHorariaTotal}h semanais</strong></span>` +
      '</div>' +
      '<h5 style="margin: 0 0 10px 0; font-size: 14px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">Vínculos Funcionais Identificados</h5>' +
      vinculosHtml +
      piiBoxHtml +
      `<div style="margin-top: 14px; padding: 12px 16px; background: var(--bg-surface); border-left: 4px solid ${boxColor}; border-radius: 6px; font-size: 13px;">` +
        '<div style="font-weight: 700; margin-bottom: 4px; color: var(--text-main);">Auditoria Constitucional de Acúmulo (CF/88 Art. 37, XVI)</div>' +
        `<div style="color: var(--text-secondary); line-height: 1.5;">${escapeHtml(auditoria.parecer)}</div>` +
      '</div></div>';

  if (!modal.dataset.dialogCloseBound) {
    modal.dataset.dialogCloseBound = '1';
    modal.addEventListener('close', () => {
      limparTimerRevelacaoPii();
      servidorModalAtivo = null;
    });
  }
  document.getElementById('btnRevelarPiiDossie')?.addEventListener('click', () => revelarPiiAuditadoModal(dossie));
  openModal(modal);
}

function fecharDossieModal(): void {
  const modal = document.getElementById('modalDossieServidor');
  if (modal) closeModal(modal);
  limparTimerRevelacaoPii();
  servidorModalAtivo = null;
}

function copiarFichaDossie(): void {
  if (!servidorModalAtivo) return;
  const d = servidorModalAtivo;
  const roleAtual = obterRoleUsuarioAtual();
  const piiMask = window.OlymposPiiMask;
  const mats = d.matriculas.map((m: string) => (piiMask?.maskMatricula ? piiMask.maskMatricula(m, roleAtual) : m));
  let texto =
    '========================================\nDOSSIÊ FUNCIONAL INTEGRADO — HUB OLYMPOS\n========================================\n' +
    `Servidor: ${d.nome}\nCPF: *** (Protegido pela LGPD)\nRef. Transparência: ${d.mesReferencia || 'N/I'}\nMatrícula(s): ${mats.join(', ') || 'N/I'}\nTotal de Vínculos: ${d.vinculos.length}\n\n--- VÍNCULOS REGISTRADOS ---\n`;

  d.vinculos.forEach((v: any, idx: number) => {
    const mExib = piiMask?.maskMatricula ? piiMask.maskMatricula(v.matricula, roleAtual) : v.matricula;
    texto += `\n[Vínculo #${idx + 1}]\nEnte: ${v.ente}\nMatrícula: ${mExib || 'N/I'}\nCargo: ${v.cargo}\nQuadro: ${v.quadro}\nLotação: ${v.lotacao}\nRef. Transparência: ${v.mesReferencia || d.mesReferencia || 'N/I'}\n`;
  });

  texto += `\n--- AUDITORIA CF/88 ART. 37, XVI ---\n${d.auditoria.parecer}\n========================================\n`;

  navigator.clipboard?.writeText?.(texto).then(() => {
    window.OlymposApp?.showToast?.('Ficha do servidor copiada para a área de transferência!');
  });
}

function exportarCsv(): void {
  if (!listaFiltradaCache || listaFiltradaCache.length === 0) {
    window.OlymposApp?.showToast?.('Nenhum registro para exportar.', true);
    return;
  }

  const roleAtual = obterRoleUsuarioAtual();
  const piiMask = window.OlymposPiiMask;
  const csvRows: string[] = [];
  csvRows.push(['Nome', 'Matrículas', 'Ente(s)', 'Cargo Principal', 'Ref. Transparência', 'Lotação Principal', 'Parecer CF88'].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'));

  listaFiltradaCache.forEach((d) => {
    const mats = d.matriculas.map((m: string) => (piiMask?.maskMatricula ? piiMask.maskMatricula(m, roleAtual) : m));
    const row = [
      d.nome,
      mats.join(', '),
      d.entes.join(' | '),
      d.cargos[0] || '',
      d.mesReferencia || 'N/I',
      d.lotacoes[0] || '',
      `${d.auditoria.badgeTexto} - ${d.auditoria.parecer}`
    ];
    csvRows.push(row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'));
  });

  const blob = new Blob([`\uFEFF${csvRows.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `servidores_olympos_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportarJson(): void {
  if (!listaFiltradaCache || listaFiltradaCache.length === 0) {
    window.OlymposApp?.showToast?.('Nenhum registro para exportar.', true);
    return;
  }

  const blob = new Blob([JSON.stringify(listaFiltradaCache, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `servidores_olympos_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function init(): void {
  const viewSection = document.getElementById('page-servidores');
  if (!viewSection) return;

  if (debounceTimer) clearTimeout(debounceTimer);
  const savedFilters = loadModuleFilters('servidores') ?? {};
  termoBusca = savedFilters.termoBusca || '';
  filtroEnte = savedFilters.filtroEnte || 'todos';
  filtroCargo = savedFilters.filtroCargo || 'todos';
  filtroRegime = savedFilters.filtroRegime || 'todos';
  filtroVinculos = savedFilters.filtroVinculos || 'todos';
  ordenacaoAtiva = savedFilters.ordenacaoAtiva || 'nome_asc';

  const buscaInput = document.getElementById('servidorBuscaInput') as (HTMLInputElement & BoundElement) | null;
  if (buscaInput) buscaInput.value = termoBusca;
  const selEnteInit = (document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect')) as HTMLSelectElement | null;
  if (selEnteInit) {
    selEnteInit.value = filtroEnte;
    syncSearchableSelect(selEnteInit);
  }
  const selQuadroInit = (document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect')) as HTMLSelectElement | null;
  if (selQuadroInit) {
    selQuadroInit.value = filtroCargo;
    syncSearchableSelect(selQuadroInit);
  }
  const selRegInit = (document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect')) as HTMLSelectElement | null;
  if (selRegInit) {
    selRegInit.value = filtroRegime;
    syncSearchableSelect(selRegInit);
  }
  const selVincInit = (document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect')) as HTMLSelectElement | null;
  if (selVincInit) {
    selVincInit.value = filtroVinculos;
    syncSearchableSelect(selVincInit);
  }
  const selOrdInit = document.getElementById('filtroOrdemServidoresSelect') as HTMLSelectElement | null;
  if (selOrdInit) {
    selOrdInit.value = ordenacaoAtiva;
    syncSearchableSelect(selOrdInit);
  }
  document.querySelectorAll('[data-filtro-ente]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-ente') === filtroEnte));
  document.querySelectorAll('[data-filtro-cargo]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-cargo') === filtroCargo));
  document.querySelectorAll('[data-filtro-regime]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-regime') === filtroRegime));
  document.querySelectorAll('[data-filtro-vinculos]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-filtro-vinculos') === filtroVinculos));
  if (buscaInput && !buscaInput._bound) {
    buscaInput._bound = true;
    buscaInput.addEventListener('input', function (this: HTMLInputElement) {
      const valor = this.value;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!window.OlymposApp?.getSession?.()?.perfil) return;
        termoBusca = valor;
        atualizarConsultaCompleta();
      }, 200);
    });
  }

  const btnLimpar = document.getElementById('btnLimparBuscaServidores') as BoundElement | null;
  if (btnLimpar && !btnLimpar._bound) {
    btnLimpar._bound = true;
    btnLimpar.addEventListener('click', () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      termoBusca = '';
      if (buscaInput) buscaInput.value = '';
      atualizarConsultaCompleta();
    });
  }

  const bindSelect = (ids: string[], onChange: (v: string) => void) => {
    for (const id of ids) {
      const el = document.getElementById(id) as (HTMLSelectElement & BoundElement) | null;
      if (el) {
        if (!el._bound) {
          el._bound = true;
          el.addEventListener('change', () => onChange(el.value || 'todos'));
        }
        break;
      }
    }
  };

  bindSelect(['filtroEnteSelect', 'servidorFiltroEnteSelect'], (v) => {
    filtroEnte = v;
    atualizarConsultaCompleta();
  });
  bindSelect(['filtroQuadroSelect', 'servidorFiltroQuadroSelect'], (v) => {
    filtroCargo = v;
    atualizarConsultaCompleta();
  });
  void enhanceSearchableSelect(
    (document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect')) as HTMLSelectElement | null,
    { placeholder: 'Filtrar ente...' },
  );
  void enhanceSearchableSelect(
    (document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect')) as HTMLSelectElement | null,
    { placeholder: 'Filtrar quadro/cargo...' },
  );
  bindSelect(['filtroRegimeSelect', 'servidorFiltroRegimeSelect'], (v) => {
    filtroRegime = v;
    atualizarConsultaCompleta();
  });
  bindSelect(['filtroVinculosSelect', 'servidorFiltroVinculosSelect'], (v) => {
    filtroVinculos = v;
    atualizarConsultaCompleta();
  });

  const selOrdem = document.getElementById('filtroOrdemServidoresSelect') as (HTMLSelectElement & BoundElement) | null;
  if (selOrdem && !selOrdem._bound) {
    selOrdem._bound = true;
    selOrdem.addEventListener('change', () => {
      ordenacaoAtiva = selOrdem.value || 'nome_asc';
      atualizarConsultaCompleta();
    });
  }

  void enhanceSearchableSelect(
    (document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect')) as HTMLSelectElement | null,
    { placeholder: 'Filtrar regime...' },
  );
  void enhanceSearchableSelect(
    (document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect')) as HTMLSelectElement | null,
    { placeholder: 'Filtrar vínculos...' },
  );
  void enhanceSearchableSelect(selOrdem, { placeholder: 'Ordenar por...' });

  const tblServ = document.getElementById('tabelaServidoresGeral') as BoundElement | null;
  if (tblServ && !tblServ._sortBound) {
    tblServ._sortBound = true;
    tblServ.querySelectorAll<HTMLElement>('th[data-sort-col]').forEach((th) => {
      const toggleCol = () => {
        const col = th.getAttribute('data-sort-col') || 'nome';
        const cur = String(ordenacaoAtiva || 'nome_asc');
        const defaultDir = col === 'vinculos' || col === 'referencia' ? 'desc' : 'asc';
        if (cur === `${col}_asc`) ordenacaoAtiva = `${col}_desc`;
        else if (cur === `${col}_desc`) ordenacaoAtiva = `${col}_asc`;
        else ordenacaoAtiva = `${col}_${defaultDir}`;
        if (selOrdem && Array.from(selOrdem.options).some((o) => o.value === ordenacaoAtiva)) {
          selOrdem.value = ordenacaoAtiva;
          syncSearchableSelect(selOrdem);
        }
        atualizarConsultaCompleta();
      };
      th.querySelector('button')?.addEventListener('click', toggleCol);
    });
  }

  const bindPills = (attr: string, setter: (v: string) => void) => {
    document.querySelectorAll<BoundElement>(`[${attr}]`).forEach((btn) => {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function (this: HTMLElement) {
          document.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.remove('active'));
          this.classList.add('active');
          setter(this.getAttribute(attr) || 'todos');
          atualizarConsultaCompleta();
        });
      }
    });
  };
  bindPills('data-filtro-ente', (v) => { filtroEnte = v; });
  bindPills('data-filtro-cargo', (v) => { filtroCargo = v; });
  bindPills('data-filtro-regime', (v) => { filtroRegime = v; });
  bindPills('data-filtro-vinculos', (v) => { filtroVinculos = v; });

  const bindBtn = (id: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener('click', fn);
    }
  };
  bindBtn('btnAbrirSimuladorAtena', () => {
    void import('./servidores/lotacaoAtenaBridge')
      .then((mod) => mod.abrirSimuladorLotacaoAtena())
      .catch(() => {
        window.OlymposApp?.showToast?.('Não foi possível abrir o simulador de lotação.', true);
      });
  });
  bindBtn('btnAbrirComplianceFolhaTce', () => {
    void import('./auditoria/complianceFolhaTceBridge')
      .then((mod) => mod.abrirComplianceFolhaTce())
      .catch(() => {
        window.OlymposApp?.showToast?.('Não foi possível abrir a auditoria preventiva da folha.', true);
      });
  });
  bindBtn('btnExportarServidoresCsv', exportarCsv);
  bindBtn('btnExportarServidoresJson', exportarJson);
  bindBtn('btnImprimirServidores', () => window.print());
  bindBtn('closeModalDossieServidorBtn', fecharDossieModal);
  bindBtn('btnFecharModalDossie', fecharDossieModal);
  bindBtn('btnCopiarFichaDossie', copiarFichaDossie);
  bindBtn('btnImprimirFichaDossie', () => window.print());

  const modalBackdrop = document.getElementById('modalDossieServidor') as BoundElement | null;
  if (modalBackdrop && !modalBackdrop._bound) {
    modalBackdrop._bound = true;
    modalBackdrop.addEventListener('click', (e: MouseEvent) => {
      if (e.target === modalBackdrop) fecharDossieModal();
    });
  }

  zerarKpis();
  exibirCarregando();

  if (window.OlymposServidores && typeof window.OlymposServidores.carregarBaseConsolidadaAsync === 'function') {
    window.OlymposServidores
      .carregarBaseConsolidadaAsync()
      .then(() => {
        atualizarConsultaCompleta();
      })
      .catch((err: any) => {
        const tbody = document.getElementById('tabelaServidoresGeralBody');
        const todos = carregarTodosDossies();
        if (todos && todos.length > 0) {
          atualizarConsultaCompleta();
          return;
        }
        if (tbody) {
          tbody.innerHTML =
            '<tr><td colspan="8" class="text-center" style="padding: 24px;">' +
            `<div style="color: var(--danger); margin-bottom: 8px;">Falha ao consultar servidores (${escapeHtml(err && err.message ? err.message : 'erro de rede')}).</div>` +
            '<button type="button" class="btn btn-secondary btn-sm" id="btnRetryServidoresSSOT">Tentar novamente</button>' +
            '</td></tr>';
          document.getElementById('btnRetryServidoresSSOT')?.addEventListener('click', () => init());
        }
      });
  } else {
    atualizarConsultaCompleta();
  }
}

export const servidoresView = {
  init,
  zerarKpis,
  exibirCarregando,
  carregarTodosDossies,
  filtrarDossies,
  abrirDossieModal,
  fecharDossieModal,
  exportarCsv,
  exportarJson,
  limparTodosFiltros
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.servidores = servidoresView;
}

export default servidoresView;
