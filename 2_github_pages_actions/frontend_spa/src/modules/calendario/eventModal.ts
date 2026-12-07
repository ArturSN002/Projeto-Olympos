/**
 * Hub Olympos — Módulo Calendário: Modais de Detalhes do Dia e CRUD da Agenda Intersetorial
 * Secretaria Municipal de Educação Básica (SMEB de Ceará-Mirim/RN)
 */
import {
  CalendarioEvento,
  DIAS_SEMANA_NOMES,
  MESES_NOMES,
  escapeAttr,
  escapeHtml,
  formatarCategoriaLabel,
  obterCorCategoriaEvento,
  padZero,
} from './icsExport';
import {
  CalendarioState,
  getDadosAtivos,
  isDataNoRecesso,
  isDiaLetivo,
  obterEventosAgendaCustom,
  obterEventosNaData,
  salvarListaAgendaCustom,
} from './grid';
import { closeModal, openModal } from '../../core/modalManager';

export interface AgendaFormInput {
  id?: string;
  titulo: string;
  dataInicio: string;
  dataFim?: string;
  horario?: string;
  setor?: string;
  categoria?: string;
  local?: string;
  descricao?: string;
  publicoAlvo?: string;
  cor?: string;
  icone?: string;
  status?: string;
  concluidoEm?: string | null;
}

export function fecharModalFormAgenda(): void {
  const modal = document.getElementById('modalFormAgendaEvento');
  if (modal) {
    closeModal(modal);
  }
}

export function fecharModalDetalhesDia(state: CalendarioState): void {
  state.selectedDate = null;
  const modal = document.getElementById('modalDetalhesDiaCalendario');
  if (modal) {
    closeModal(modal);
  }
}

export function abrirModalFormAgenda(state: CalendarioState, evOuData?: string | CalendarioEvento): void {
  const modal = document.getElementById('modalFormAgendaEvento');
  const form = document.getElementById('formAgendaEventoCalendario') as HTMLFormElement | null;
  const tituloModal = document.getElementById('modalFormAgendaTitulo');
  const btnExcluir = document.getElementById('btnExcluirEventoAgenda');
  if (!modal || !form) return;

  form.reset();

  const idIn = document.getElementById('agendaEventoId') as HTMLInputElement | null;
  const tituloIn = document.getElementById('agendaTitulo') as HTMLInputElement | null;
  const dataInicioIn = document.getElementById('agendaDataInicio') as HTMLInputElement | null;
  const dataFimIn = document.getElementById('agendaDataFim') as HTMLInputElement | null;
  const horarioIn = document.getElementById('agendaHorario') as HTMLInputElement | null;
  const setorIn = document.getElementById('agendaSetor') as HTMLSelectElement | HTMLInputElement | null;
  const catIn = document.getElementById('agendaCategoria') as HTMLSelectElement | null;
  const localIn = document.getElementById('agendaLocal') as HTMLInputElement | null;
  const descIn = document.getElementById('agendaDescricao') as HTMLTextAreaElement | null;

  let eventoEncontrado: CalendarioEvento | null | undefined = null;
  if (typeof evOuData === 'string' && evOuData.indexOf('age_') === 0) {
    const todos = obterEventosAgendaCustom();
    eventoEncontrado = todos.find((e) => e.id === evOuData) || null;
  } else if (typeof evOuData === 'object' && evOuData !== null) {
    eventoEncontrado = evOuData;
  }

  if (eventoEncontrado) {
    if (tituloModal) tituloModal.textContent = 'Editar Evento da Agenda';
    if (btnExcluir) {
      btnExcluir.classList.remove('hidden');
      btnExcluir.style.display = 'block';
    }
    if (idIn) idIn.value = eventoEncontrado.id || '';
    if (tituloIn) tituloIn.value = eventoEncontrado.titulo || '';
    if (dataInicioIn) dataInicioIn.value = eventoEncontrado.dataInicio || '';
    if (dataFimIn) dataFimIn.value = eventoEncontrado.dataFim || eventoEncontrado.dataInicio || '';
    if (horarioIn) horarioIn.value = eventoEncontrado.horario || '';
    if (setorIn && eventoEncontrado.setor) setorIn.value = eventoEncontrado.setor;
    if (catIn && eventoEncontrado.categoria) catIn.value = eventoEncontrado.categoria;
    if (localIn) localIn.value = eventoEncontrado.local || '';
    if (descIn) descIn.value = eventoEncontrado.descricao || '';
  } else {
    if (tituloModal) tituloModal.textContent = 'Novo Evento da Agenda Intersetorial';
    if (btnExcluir) {
      btnExcluir.classList.add('hidden');
      btnExcluir.style.display = 'none';
    }
    if (idIn) idIn.value = '';

    const dataPadrao =
      typeof evOuData === 'string' && evOuData.match(/^\d{4}-\d{2}-\d{2}$/)
        ? evOuData
        : state.selectedYear + '-' + padZero(state.selectedMonth + 1) + '-15';
    if (dataInicioIn) dataInicioIn.value = dataPadrao;
    if (dataFimIn) dataFimIn.value = dataPadrao;
    if (horarioIn) horarioIn.value = '09:00 - 11:30';
  }

  if (!(document.getElementById('agendaEventoId') as HTMLInputElement | null)?.value) {
    window.OlymposDraftGuard?.bindFormDraft?.({
      key: 'agenda_evento',
      title: 'Evento da agenda em rascunho',
      route: 'calendario',
      fields: [
        { id: 'agendaTitulo' },
        { id: 'agendaHorario' },
        { id: 'agendaLocal' },
        { id: 'agendaDescricao' },
      ],
      bannerHostId: 'formAgendaEventoCalendario',
      label: 'Rascunho de evento da agenda restaurado automaticamente nesta sessão.',
    });
  }

  openModal(modal);
  if (tituloIn && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      try {
        tituloIn.focus();
      } catch (_eFocus) {}
    });
  }
}

export function abrirModalDetalhesDia(state: CalendarioState, dataStr: string): void {
  state.selectedDate = dataStr;
  const dados = getDadosAtivos(state.selectedYear);
  const modal = document.getElementById('modalDetalhesDiaCalendario');
  const tituloEl = document.getElementById('modalDetalhesDiaTitulo');
  const badgeEl = document.getElementById('modalDetalhesDiaBadge');
  const bodyEl = document.getElementById('modalDetalhesDiaBody');

  if (!modal || !bodyEl) return;

  const partes = dataStr.split('-');
  const ano = parseInt(partes[0], 10);
  const mes = parseInt(partes[1], 10) - 1;
  const dia = parseInt(partes[2], 10);
  const dateObj = new Date(ano, mes, dia);
  const diaSemana = dateObj.getDay();

  const eventosDoDia = obterEventosNaData(dados, dataStr, state.selectedYear);
  const ehLetivo = isDiaLetivo(dados, ano, mes, dia, diaSemana, eventosDoDia);
  const ehSabadoLetivo = diaSemana === 6 && ehLetivo;
  const ehRecesso = isDataNoRecesso(dados, dataStr);

  if (tituloEl) {
    tituloEl.textContent =
      dia + ' de ' + (MESES_NOMES[mes] || '') + ' de ' + ano + ' (' + (DIAS_SEMANA_NOMES[diaSemana] || '') + ')';
  }
  if (badgeEl) {
    badgeEl.textContent = ehLetivo ? 'Dia Letivo Homologado' : ehRecesso ? 'Recesso Escolar' : 'Agenda SMEB';
  }

  let html = '<div class="cal-modal-content-wrap">';

  const statusIconSvg = window.OlymposIcons
    ? window.OlymposIcons.fromEmojiOrKey(ehLetivo ? 'checkCircle' : ehRecesso ? 'sunBeach' : 'eyeOfApollo')
    : '';
  html += '<div class="cal-modal-status-box ' + (ehLetivo ? 'letivo' : ehRecesso ? 'recesso' : 'neutro') + '">';
  html += '  <div class="cal-modal-status-header">';
  html += '    <span class="cal-modal-status-icon">' + statusIconSvg + '</span>';
  html += '    <div>';
  html +=
    '      <h4 class="cal-modal-status-title">' +
    (ehLetivo ? 'Dia Letivo Homologado (Computa p/ os ' + dados.totalDiasLetivos + ' dias)' : 'Dia Não Letivo') +
    '</h4>';
  html +=
    '      <p class="cal-modal-status-sub">' +
    (ehSabadoLetivo
      ? 'Sábado Letivo Temático Homologado'
      : ehRecesso
      ? 'Recesso Escolar Discente'
      : diaSemana === 0 || diaSemana === 6
      ? 'Fim de Semana Regular'
      : 'Atividades administrativas / Recesso') +
    '</p>';
  html += '    </div>';
  html += '  </div>';
  html += '</div>';

  html += '<div class="cal-modal-events-list">';
  html += '  <h5 class="cal-modal-subtitle">Eventos &amp; Ocorrências nesta Data (' + eventosDoDia.length + ')</h5>';

  if (eventosDoDia.length === 0) {
    html +=
      '  <p class="cal-modal-no-events">Nenhum evento especial registrado para esta data. Atividades escolares de acordo com a rotina letiva.</p>';
  } else {
    eventosDoDia.forEach((ev) => {
      const isCustom = ev.custom || (typeof ev.id === 'string' && ev.id.indexOf('age_') === 0);
      const st = (ev.status || 'PENDENTE').toUpperCase();
      const isConcluido = st === 'CONCLUIDO';
      const statusBadge = isConcluido
        ? '<span class="pill-badge pill-green" style="font-size:10px; margin-left:6px;">' +
          (window.OlymposIcons ? window.OlymposIcons.ui('check') : '') +
          ' Concluído</span>'
        : '<span class="pill-badge pill-amber" style="font-size:10px; margin-left:6px;">' +
          (window.OlymposIcons ? window.OlymposIcons.ui('hourglass') : '') +
          ' Pendente</span>';
      const evIconSvg = window.OlymposIcons
        ? window.OlymposIcons.fromEmojiOrKey(ev.icone || ev.categoria || 'agenda_intersetorial', ev.categoria || 'agenda_intersetorial')
        : '';
      const editSvg = window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('edit') : '';
      html +=
        '<div class="cal-modal-event-card ' +
        ev.categoria +
        '" style="border-left: 4px solid ' +
        escapeAttr(obterCorCategoriaEvento(ev.categoria)) +
        ';">';
      html += '  <div class="cal-modal-event-head">';
      html += '    <span class="cal-modal-event-icon">' + evIconSvg + '</span>';
      html += '    <div style="flex:1;">';
      html += '      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">';
      html += '        <div><span class="cal-pill-badge ' + ev.categoria + '">' + formatarCategoriaLabel(ev.categoria) + '</span>' + statusBadge + '</div>';
      html += '        <div style="display:flex; gap:6px;">';
      if (isCustom) {
        if (isConcluido) {
          html +=
            '          <button type="button" class="btn btn-secondary btn-sm" style="font-size:11px; padding:2px 8px;" onclick="window.OlymposViews.calendario.reabrirEventoAgenda(\'' +
            escapeAttr(ev.id) +
            '\')">' +
            (window.OlymposIcons ? window.OlymposIcons.ui('refresh') : '') +
            ' Reabrir</button>';
        } else {
          html +=
            '          <button type="button" class="btn btn-primary btn-sm" style="font-size:11px; padding:2px 8px;" onclick="window.OlymposViews.calendario.concluirEventoAgenda(\'' +
            escapeAttr(ev.id) +
            '\')">' +
            (window.OlymposIcons ? window.OlymposIcons.ui('check') : '') +
            ' Concluir</button>';
        }
        html +=
          '          <button type="button" class="btn btn-ghost btn-sm" style="font-size:11px; padding:2px 8px; color:var(--brand-gold); display:inline-flex; align-items:center; gap:4px;" onclick="window.OlymposViews.calendario.abrirModalFormAgenda(\'' +
          escapeAttr(ev.id) +
          '\')">' +
          editSvg +
          ' Editar</button>';
      }
      html += '        </div>';
      html += '      </div>';
      html += '      <h5 class="cal-modal-event-title">' + escapeHtml(ev.titulo) + '</h5>';
      html += '    </div>';
      html += '  </div>';
      html += '  <p class="cal-modal-event-desc">' + escapeHtml(ev.descricao) + '</p>';
      html += '  <div class="cal-modal-event-meta">';
      if (ev.setor) html += '    <div><strong>Setor:</strong> ' + escapeHtml(ev.setor) + '</div>';
      if (ev.horario) html += '    <div><strong>Horário:</strong> ' + escapeHtml(ev.horario) + '</div>';
      if (ev.local) html += '    <div><strong>Local:</strong> ' + escapeHtml(ev.local) + '</div>';
      if (ev.bimestre) html += '    <div><strong>Bimestre:</strong> ' + ev.bimestre + 'º Bimestre</div>';
      html += '  </div>';
      html += '</div>';
    });
  }
  html += '</div>';

  html += '<div style="margin: 12px 0 16px 0; display:flex; justify-content:flex-end;">';
  html +=
    '  <button type="button" class="btn btn-secondary btn-sm" style="font-size:12px; display:inline-flex; align-items:center; gap:6px;" onclick="window.OlymposViews.calendario.abrirModalFormAgenda(\'' +
    escapeAttr(dataStr) +
    '\')">';
  html += '    <span>+ Agendar Evento nesta Data</span>';
  html += '  </button>';
  html += '</div>';

  html += '<div class="cal-modal-logistics-box">';
  html += '  <h5 class="cal-modal-subtitle">Impacto Operacional &amp; Logístico</h5>';
  html += '  <div class="cal-modal-logistics-grid">';
  html +=
    '    <div class="cal-log-item"><span class="cal-log-icon">' +
    (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('compass') : '') +
    '</span><div><strong>Transporte Escolar:</strong> ' +
    (ehLetivo ? 'Operação Regular em todas as 48 rotas' : 'Suspenso / Rotas especiais se houver evento') +
    '</div></div>';
  html +=
    '    <div class="cal-log-item"><span class="cal-log-icon">' +
    (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('fireOfPrometheus') : '') +
    '</span><div><strong>Alimentação Escolar:</strong> ' +
    (ehLetivo ? 'Cardápio padrão nutricional servido nas escolas' : 'Não servido (recesso/feriado)') +
    '</div></div>';
  html +=
    '    <div class="cal-log-item"><span class="cal-log-icon">' +
    (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('olymposLogo') : '') +
    '</span><div><strong>Secretaria Municipal:</strong> Expediente normal na SMEB (Gabinete e Diretorias)</div></div>';
  html += '  </div>';
  html += '</div>';

  html += '</div>';

  bodyEl.innerHTML = html;
  if (!modal.dataset.calCloseBound) {
    modal.dataset.calCloseBound = '1';
    modal.addEventListener('close', () => {
      state.selectedDate = null;
    });
  }
  openModal(modal);
}

export function sincronizarUiAgendaGlobal(state: CalendarioState, onRender: () => void): void {
  try {
    onRender();
  } catch (_e) {}
  const modalDetalhes = document.getElementById('modalDetalhesDiaCalendario') as HTMLDialogElement | null;
  if (
    state.selectedDate &&
    modalDetalhes &&
    (modalDetalhes.open || (!modalDetalhes.classList.contains('hidden') && modalDetalhes.style.display !== 'none'))
  ) {
    abrirModalDetalhesDia(state, state.selectedDate);
  }
  const vg = window.OlymposViews?.visaoGeral as Record<string, unknown> | undefined;
  if (vg) {
    if (typeof vg.renderizarWidgetEventosAgenda === 'function') {
      (vg.renderizarWidgetEventosAgenda as () => void)();
    }
    if (typeof vg.atualizarTelemetriaCientifica === 'function') {
      (vg.atualizarTelemetriaCientifica as () => void)();
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    const pendentes = obterEventosAgendaCustom().filter(
      (ev) => (ev.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO'
    ).length;
    window.dispatchEvent(new CustomEvent('olympos:agenda-updated', { detail: { totalPendentes: pendentes } }));
  }
}

export function salvarEventoAgenda(
  state: CalendarioState,
  evento: AgendaFormInput,
  onSync: () => void
): boolean {
  if (!evento || !evento.titulo || !evento.dataInicio) {
    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Título e data de início são obrigatórios!', true);
    }
    return false;
  }

  const lista = obterEventosAgendaCustom();
  const id = evento.id;
  const agoraIso = new Date().toISOString();
  const anoEvt = evento.dataInicio ? parseInt(evento.dataInicio.split('-')[0], 10) : state.selectedYear;

  const catNorm = evento.categoria || 'agenda_intersetorial';
  const corCategoria = obterCorCategoriaEvento(catNorm);
  const corFinal = evento.cor && evento.cor !== '#8B5CF6' ? evento.cor : corCategoria;

  const dadosNormalizados: CalendarioEvento = {
    id: id || 'age_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    ano: anoEvt,
    titulo: String(evento.titulo).trim(),
    dataInicio: evento.dataInicio,
    dataFim: evento.dataFim || evento.dataInicio,
    horario: evento.horario || '',
    setor: evento.setor || 'Gabinete SMEB',
    categoria: catNorm,
    local: evento.local || '',
    descricao: evento.descricao || '',
    publicoAlvo: evento.publicoAlvo || '',
    letivo: false, // RIGOR LDB: eventos da agenda intersetorial NUNCA alteram os 203 dias letivos
    cor: corFinal,
    icone: evento.icone || '🗓️',
    custom: true,
    status: evento.status || 'PENDENTE',
    concluidoEm: evento.concluidoEm || null,
    updated_at: agoraIso,
  };

  const idx = lista.findIndex((e) => e.id === dadosNormalizados.id);
  if (idx >= 0) {
    lista[idx] = Object.assign({}, lista[idx], dadosNormalizados);
  } else {
    lista.push(dadosNormalizados);
  }

  salvarListaAgendaCustom(lista);

  if (window.OlymposSupabase && typeof window.OlymposSupabase.salvarAgendaEvento === 'function') {
    window.OlymposSupabase
      .salvarAgendaEvento(dadosNormalizados)
      .then(() => {
        onSync();
      })
      .catch((eSup: unknown) => {
        console.warn('[Calendario] Sincronização em segundo plano com Supabase falhou:', eSup);
      });
  }

  if (!(document.getElementById('agendaEventoId') as HTMLInputElement | null)?.value) {
    window.OlymposDraftGuard?.clearDraft?.('agenda_evento');
  }
  fecharModalFormAgenda();
  onSync();

  if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
    window.OlymposApp.showToast('Evento "' + dadosNormalizados.titulo + '" registrado com sucesso na Agenda!');
  }
  return true;
}

export function excluirEventoAgenda(state: CalendarioState, id: string, onSync: () => void): void {
  if (!id) return;
  const lista = obterEventosAgendaCustom();
  const novaLista = lista.filter((e) => e.id !== id);
  salvarListaAgendaCustom(novaLista);

  if (window.OlymposSupabase && typeof window.OlymposSupabase.excluirAgendaEvento === 'function') {
    window.OlymposSupabase
      .excluirAgendaEvento(id)
      .then(() => {
        onSync();
      })
      .catch((eSup: unknown) => {
        console.warn('[Calendario] Falha ao excluir do Supabase:', eSup);
      });
  }

  if (!(document.getElementById('agendaEventoId') as HTMLInputElement | null)?.value) {
    window.OlymposDraftGuard?.clearDraft?.('agenda_evento');
  }
  fecharModalFormAgenda();
  fecharModalDetalhesDia(state);
  onSync();

  if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
    window.OlymposApp.showToast('Evento da agenda excluído com sucesso!');
  }
}

export function concluirEventoAgenda(id: string, onSync: () => void): void {
  if (!id) return;
  const lista = obterEventosAgendaCustom();
  let alterado = false;
  const agoraIso = new Date().toISOString();
  lista.forEach((ev) => {
    if (ev.id === id) {
      ev.status = 'CONCLUIDO';
      ev.concluidoEm = agoraIso;
      alterado = true;
    }
  });
  if (alterado) {
    salvarListaAgendaCustom(lista);
    onSync();
    if (window.OlymposSupabase && typeof window.OlymposSupabase.atualizarStatusEventoAgenda === 'function') {
      window.OlymposSupabase
        .atualizarStatusEventoAgenda(id, 'CONCLUIDO')
        .then(() => {
          onSync();
        })
        .catch((eSup: unknown) => {
          console.warn('[Calendario] Falha ao atualizar status no Supabase:', eSup);
        });
    }
    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Evento marcado como Concluído!');
    }
  }
}

export function reabrirEventoAgenda(id: string, onSync: () => void): void {
  if (!id) return;
  const lista = obterEventosAgendaCustom();
  let alterado = false;
  lista.forEach((ev) => {
    if (ev.id === id) {
      ev.status = 'PENDENTE';
      ev.concluidoEm = null;
      alterado = true;
    }
  });
  if (alterado) {
    salvarListaAgendaCustom(lista);
    onSync();
    if (window.OlymposSupabase && typeof window.OlymposSupabase.atualizarStatusEventoAgenda === 'function') {
      window.OlymposSupabase
        .atualizarStatusEventoAgenda(id, 'PENDENTE')
        .then(() => {
          onSync();
        })
        .catch((eSup: unknown) => {
          console.warn('[Calendario] Falha ao reabrir status no Supabase:', eSup);
        });
    }
    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Evento reaberto!');
    }
  }
}
