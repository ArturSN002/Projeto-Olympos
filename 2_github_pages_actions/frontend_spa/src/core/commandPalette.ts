// ==============================================================================
// Command Palette Global (Ctrl+K / Cmd+K) — Lazy-loaded (Onda 16 — V5.6 / Onda F3)
// ==============================================================================

import { OlymposIcons } from './icons';
import { attachDialogLightDismissFallback } from './dialogService';

export type CommandCategory = 'recentes' | 'acoes' | 'modulos' | 'preferencias';

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  category?: CommandCategory;
  page?: string;
  permission?: string;
  requiresAuth?: boolean;
  run: () => void;
}

const OVERLAY_ID = 'olymposCommandPaletteModal';
const RECENT_STORAGE_KEY = 'olympos_cmdk_recent';
const MAX_RECENT_COMMANDS = 5;
const CATEGORY_LABELS: Record<CommandCategory, string> = {
  recentes: 'Recentes',
  acoes: 'Ações Rápidas',
  modulos: 'Módulos',
  preferencias: 'Preferências',
};

let activeIndex = 0;
let currentFiltered: CommandItem[] = [];
let keyHandlerBound = false;

function readRecentCommandIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_COMMANDS) : [];
  } catch {
    return [];
  }
}

function recordRecentCommand(id: string): void {
  if (!id) return;
  try {
    const prev = readRecentCommandIds().filter((itemId) => itemId !== id);
    const next = [id, ...prev].slice(0, MAX_RECENT_COMMANDS);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
}

export function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getAvailableCommands(): CommandItem[] {
  const app = window.OlymposApp;
  const rbac = window.OlymposRbac;
  const router = window.OlymposRouter;
  const session = app && typeof app.getSession === 'function' ? app.getSession() : null;
  const isAuthenticated = Boolean(session && (session.user || session.usuario || session.token));

  const canAccessPage = (page: string): boolean => {
    try {
      if (page === 'busca') {
        if (!isAuthenticated) return false;
        const ctx = rbac?.getContextoAtual?.() as Record<string, any> | undefined;
        if (ctx && (ctx.erroPermissao || ctx.autenticado === false || ctx.ativo === false)) {
          return false;
        }
      }
      if (app && typeof app.podeAcessarPagina === 'function') {
        return app.podeAcessarPagina(page) === true;
      }
      return page !== 'busca';
    } catch {
      return false;
    }
  };

  const hasPerm = (perm?: string): boolean => {
    if (!perm) return true;
    if (rbac && typeof rbac.temPermissao === 'function') {
      return Boolean(rbac.temPermissao(perm));
    }
    return isAuthenticated;
  };

  const navTo = (page: string) => {
    if (router && typeof router.navegarPara === 'function') {
      router.navegarPara(page);
    }
  };

  const catalog: CommandItem[] = [
    {
      id: 'act-novo-oficio',
      title: 'Emitir Novo Ofício',
      subtitle: 'Abrir módulo de expedição e registro de ofícios',
      keywords: 'oficio expedir documento emitir redigir',
      category: 'acoes',
      page: 'oficios',
      permission: 'oficios.emitir',
      requiresAuth: true,
      run: () => navTo('oficios'),
    },
    {
      id: 'act-nova-pendencia',
      title: 'Abrir Nova Pendência',
      subtitle: 'Registrar demanda interna diretamente na central de chamados',
      keywords: 'pendencia chamado demanda nova solicitacao abrir',
      category: 'acoes',
      page: 'chamados',
      requiresAuth: true,
      run: () => {
        navTo('chamados');
        window.setTimeout(() => document.getElementById('btnNovaPendenciaInterna')?.click(), 160);
      },
    },
    {
      id: 'act-nova-pub-mural',
      title: 'Publicar Comunicado no Mural',
      subtitle: 'Abrir modal de nova publicação institucional no Mural',
      keywords: 'mural publicar comunicado aviso novo',
      category: 'acoes',
      page: 'mural',
      requiresAuth: true,
      run: () => {
        navTo('mural');
        window.setTimeout(() => document.getElementById('btnNovaPublicacaoMural')?.click(), 160);
      },
    },
    {
      id: 'act-novo-evento-agenda',
      title: 'Novo Evento na Agenda',
      subtitle: 'Agendar reunião ou compromisso intersetorial no calendário',
      keywords: 'agenda evento calendario reuniao marcar',
      category: 'acoes',
      page: 'calendario',
      requiresAuth: true,
      run: () => {
        navTo('calendario');
        window.setTimeout(() => {
          const cal = window.OlymposViews?.calendario as { abrirModalFormAgenda?: () => void } | undefined;
          cal?.abrirModalFormAgenda?.();
        }, 160);
      },
    },
    {
      id: 'nav-visao-geral',
      title: 'Ir para Visão Geral',
      subtitle: 'Painel inicial e indicadores institucionais da SMEB',
      keywords: 'inicio dashboard painel home visao geral',
      category: 'modulos',
      page: 'visao-geral',
      run: () => navTo('visao-geral'),
    },
    {
      id: 'nav-diario',
      title: 'Consultar Diário Oficial',
      subtitle: 'Pesquisar publicações oficiais e recortes SMEB',
      keywords: 'diario oficial publicacao jornal decreto portaria',
      category: 'modulos',
      page: 'diario-oficial',
      run: () => navTo('diario-oficial'),
    },
    {
      id: 'nav-portarias',
      title: 'Consultar Portarias & Licenças',
      subtitle: 'Acervo de portarias, licenças e atos normativos',
      keywords: 'portarias licencas atos normativos gabinete',
      category: 'modulos',
      page: 'portarias',
      run: () => navTo('portarias'),
    },
    {
      id: 'nav-servidores',
      title: 'Consultar Servidor',
      subtitle: 'Cadastro funcional, lotações e vínculos',
      keywords: 'servidores rh lotacao cargo funcional',
      category: 'modulos',
      page: 'servidores',
      requiresAuth: true,
      run: () => navTo('servidores'),
    },
    {
      id: 'nav-oraculo',
      title: 'Pesquisa (Oráculo Semântico)',
      subtitle: 'Pesquisa em normas, atos e memórias dentro de Ajustes',
      keywords: 'pesquisa oraculo busca ia vetorial normas respostas ajustes',
      category: 'modulos',
      page: 'oraculo',
      run: () => navTo('configuracoes?tab=oraculo'),
    },
    {
      id: 'nav-transporte',
      title: 'Abrir Transporte Escolar',
      subtitle: 'Semestres letivos, rotas, frota e paradas no mapa',
      keywords: 'transporte escolar onibus rota frota parada semestre drive',
      category: 'modulos',
      page: 'transporte',
      permission: 'transporte.ver',
      requiresAuth: true,
      run: () => navTo('transporte'),
    },
    {
      id: 'nav-escolas',
      title: 'Escolas Municipais',
      subtitle: 'Mapa georreferenciado e cadastro da rede escolar',
      keywords: 'escolas mapa inep diretor creche cmei',
      category: 'modulos',
      page: 'escolas',
      run: () => navTo('escolas'),
    },
    {
      id: 'nav-inventario',
      title: 'Inventário Patrimonial',
      subtitle: 'Controle de bens tombados, estoque e QR Code',
      keywords: 'inventario patrimonio almoxarifado estoque hefesto qr',
      category: 'modulos',
      page: 'inventario',
      requiresAuth: true,
      run: () => navTo('inventario'),
    },
    {
      id: 'nav-certificados',
      title: 'Certificados Digitais',
      subtitle: 'Emissão e validação pública de certificados',
      keywords: 'certificado validacao qr evento formacao lira',
      category: 'modulos',
      page: 'certificados',
      run: () => navTo('certificados'),
    },
    {
      id: 'nav-relatorios',
      title: 'Relatórios Executivos',
      subtitle: 'Consolidação mensal e exportação PDF/XLSX',
      keywords: 'relatorios contas prestacao pdf xlsx mensal',
      category: 'modulos',
      page: 'relatorios',
      requiresAuth: true,
      run: () => navTo('relatorios'),
    },
    {
      id: 'nav-pss',
      title: 'Processos Seletivos (PSS)',
      subtitle: 'Editais, avaliações, recursos e convocações',
      keywords: 'pss processo seletivo edital convocacao nike',
      category: 'modulos',
      page: 'processos-seletivos',
      requiresAuth: true,
      run: () => navTo('processos-seletivos'),
    },
    {
      id: 'nav-papiro',
      title: 'Permutas (Papiro de Cadmo)',
      subtitle: 'Mapa de polos parceiros e quadro mensal de permutas',
      keywords: 'permutas cessoes papiro cadmo municipios',
      category: 'modulos',
      page: 'papiro-cadmo',
      requiresAuth: true,
      run: () => navTo('papiro-cadmo'),
    },
    {
      id: 'nav-calendario',
      title: 'Agenda & Calendário',
      subtitle: 'Eventos, prazos administrativos e calendário escolar',
      keywords: 'calendario agenda evento prazo 203 dias',
      category: 'modulos',
      page: 'calendario',
      run: () => navTo('calendario'),
    },
    {
      id: 'nav-chamados',
      title: 'Chamados & Pendências',
      subtitle: 'Acompanhar fila operacional e prazos SLA',
      keywords: 'chamado pendencia solicitacao atendimento kanban sla',
      category: 'modulos',
      page: 'chamados',
      requiresAuth: true,
      run: () => navTo('chamados'),
    },
    {
      id: 'nav-mural',
      title: 'Mural Institucional',
      subtitle: 'Avisos oficiais e comunicados internos',
      keywords: 'mural aviso comunicado recado',
      category: 'modulos',
      page: 'mural',
      requiresAuth: true,
      run: () => navTo('mural'),
    },
    {
      id: 'nav-chat',
      title: 'Abrir Chat Interno',
      subtitle: 'Comunicação direta entre setores da Secretaria',
      keywords: 'chat conversa mensagem setor comunicacao',
      category: 'modulos',
      page: 'chat',
      requiresAuth: true,
      run: () => navTo('chat'),
    },
    {
      id: 'nav-busca',
      title: 'Acervo (Busca Global)',
      subtitle: 'Localizar arquivos, ofícios e portarias no Google Drive (Ajustes)',
      keywords: 'busca global drive arquivos documentos acervo ajustes',
      category: 'modulos',
      page: 'busca',
      requiresAuth: true,
      run: () => navTo('configuracoes?tab=busca'),
    },
    {
      id: 'nav-kiosk',
      title: 'Modo TV / Kiosk',
      subtitle: 'Painel limpo 16:9 com SLA e atos do dia',
      keywords: 'kiosk tv painel gabinete monitoramento',
      category: 'modulos',
      page: 'kiosk',
      requiresAuth: true,
      run: () => navTo('kiosk'),
    },
    {
      id: 'nav-auditoria',
      title: 'Trilha de Auditoria (LGPD)',
      subtitle: 'Consulta auditada de acessos e alterações do sistema',
      keywords: 'auditoria lgpd seguranca logs moderador',
      category: 'modulos',
      page: 'auditoria',
      permission: 'auditoria.ver',
      requiresAuth: true,
      run: () => navTo('auditoria'),
    },
    {
      id: 'nav-config',
      title: 'Configurações & Segurança',
      subtitle: 'Preferências, dispositivos confiáveis e administração',
      keywords: 'configuracoes ajustes tema seguranca 2fa usuarios',
      category: 'modulos',
      page: 'configuracoes',
      run: () => navTo('configuracoes'),
    },
    {
      id: 'act-tema',
      title: 'Alternar Tema (Claro / Escuro)',
      subtitle: 'Trocar esquema visual imediatamente',
      keywords: 'tema claro escuro dark light aparencia',
      category: 'preferencias',
      run: () => {
        if (app && typeof app.alternarTema === 'function') {
          app.alternarTema();
        }
      },
    },
    {
      id: 'act-densidade',
      title: 'Alternar Densidade (Compacta / Confortável)',
      subtitle: 'Ajustar espaçamento de tabelas e cards em telas desktop',
      keywords: 'densidade compacta confortavel espacamento tabela produtividade',
      category: 'preferencias',
      run: () => {
        const sc = window.OlymposShortcuts as { toggleCompactDensity?: () => void } | undefined;
        sc?.toggleCompactDensity?.();
      },
    },
    {
      id: 'act-contraste',
      title: 'Alternar Alto Contraste (WCAG)',
      subtitle: 'Ativar ou desativar esquema de contraste reforçado 7:1',
      keywords: 'alto contraste acessibilidade wcag visual',
      category: 'preferencias',
      run: () => {
        window.OlymposShortcuts?.toggleHighContrast?.();
      },
    },
    {
      id: 'act-atalhos',
      title: 'Atalhos de Teclado',
      subtitle: 'Exibir lista completa de atalhos de navegação',
      keywords: 'atalhos teclado ajuda teclas ctrl alt',
      category: 'preferencias',
      run: () => {
        window.OlymposShortcuts?.openHelpModal?.();
      },
    },
  ];

  return catalog.filter((item) => {
    if (item.requiresAuth && !isAuthenticated) return false;
    if (item.page && !canAccessPage(item.page)) return false;
    if (!hasPerm(item.permission)) return false;
    return true;
  });
}

export function filterCommandItems(items: CommandItem[], query: string): CommandItem[] {
  const q = normalizeSearchText(query);
  if (!q) return items;
  const titleMatches: CommandItem[] = [];
  const secondaryMatches: CommandItem[] = [];
  for (const item of items) {
    const normTitle = normalizeSearchText(item.title);
    if (normTitle.includes(q)) {
      titleMatches.push(item);
      continue;
    }
    const hay = normalizeSearchText(`${item.subtitle} ${item.keywords}`);
    if (hay.includes(q)) {
      secondaryMatches.push(item);
    }
  }
  return [...titleMatches, ...secondaryMatches];
}

function executarComando(item: CommandItem): void {
  recordRecentCommand(item.id);
  closeCommandPalette();
  item.run();
}

function isPaletteOpen(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.tagName && el.tagName.toUpperCase() === 'DIALOG') {
    return (el as HTMLDialogElement).open || el.hasAttribute('open');
  }
  return !el.classList.contains('hidden');
}

function showNativeDialog(modal: HTMLDialogElement): void {
  if (!modal.open && !modal.hasAttribute('open')) {
    if (typeof modal.showModal === 'function') {
      try {
        modal.showModal();
      } catch {
        modal.setAttribute('open', '');
      }
    } else {
      modal.setAttribute('open', '');
    }
  }
}

function closeNativeDialog(modal: HTMLDialogElement): void {
  if (modal.open || modal.hasAttribute('open')) {
    if (typeof modal.close === 'function') {
      try {
        modal.close();
      } catch {
        modal.removeAttribute('open');
      }
    } else {
      modal.removeAttribute('open');
    }
  }
}

function ensurePaletteDom(): HTMLDialogElement {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing && existing.tagName.toUpperCase() === 'DIALOG') {
    return existing as HTMLDialogElement;
  }

  const modal = document.createElement('dialog') as HTMLDialogElement;
  modal.id = OVERLAY_ID;
  modal.className = 'olympos-native-dialog olympos-cmdk-dialog';
  modal.setAttribute('closedby', 'any');
  modal.setAttribute('aria-label', 'Paleta de Comandos Rápidos');

  modal.innerHTML = `
    <div class="olympos-cmdk-card">
      <div class="olympos-cmdk-head">
        <span aria-hidden="true" class="svg-icon-inline">${OlymposIcons.ui('search')}</span>
        <input id="olymposCmdkInput" type="search" class="olympos-cmdk-input" role="combobox"
          aria-expanded="true" aria-autocomplete="list" aria-controls="olymposCmdkList"
          placeholder="Buscar página ou ação" autocomplete="off"
          aria-label="Pesquisar comando" autofocus />
        <button type="button" class="olympos-cmdk-close" aria-label="Fechar comandos" aria-keyshortcuts="Escape">×</button>
      </div>
      <ul id="olymposCmdkList" class="olympos-cmdk-list" role="listbox" aria-label="Comandos disponíveis"></ul>
      <p class="olympos-cmdk-empty hidden" role="status">Nenhum comando disponível. Tente outro termo.</p>
      <div class="olympos-cmdk-tips" aria-hidden="true">
        <span><kbd>↑</kbd> <kbd>↓</kbd> Navegar</span><span><kbd>Enter</kbd> Abrir</span><span><kbd>Esc</kbd> Fechar</span>
      </div>
    </div>
  `;

  const host = document.getElementById('modal-root') || document.body;
  host.appendChild(modal);
  modal.querySelector('.olympos-cmdk-close')?.addEventListener('click', closeCommandPalette);

  const input = modal.querySelector('#olymposCmdkInput') as HTMLInputElement | null;
  if (input) {
    input.addEventListener('input', () => {
      activeIndex = 0;
      renderResults(input.value);
    });
  }

  attachDialogLightDismissFallback(modal, () => {
    closeCommandPalette();
  });

  if (!keyHandlerBound) {
    keyHandlerBound = true;
    document.addEventListener('keydown', (ev) => {
      const el = document.getElementById(OVERLAY_ID);
      if (!isPaletteOpen(el)) return;
      if (ev.isComposing || ev.keyCode === 229) return;

      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeCommandPalette();
      } else if (ev.target === el?.querySelector('.olympos-cmdk-close')) {
        return;
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (currentFiltered.length > 0) {
          activeIndex = (activeIndex + 1) % currentFiltered.length;
          renderResults((document.getElementById('olymposCmdkInput') as HTMLInputElement | null)?.value || '');
        }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (currentFiltered.length > 0) {
          activeIndex = (activeIndex - 1 + currentFiltered.length) % currentFiltered.length;
          renderResults((document.getElementById('olymposCmdkInput') as HTMLInputElement | null)?.value || '');
        }
      } else if (ev.key === 'Enter') {
        const chosen = currentFiltered[activeIndex];
        if (chosen) {
          ev.preventDefault();
          executarComando(chosen);
        }
      }
    });
  }

  return modal;
}

function renderResults(query: string): void {
  const listEl = document.getElementById('olymposCmdkList');
  const input = document.getElementById('olymposCmdkInput') as HTMLInputElement | null;
  if (!listEl) return;

  const available = getAvailableCommands();
  const qNorm = normalizeSearchText(query);
  listEl.replaceChildren();

  const sections: Array<{ label: string | null; items: CommandItem[] }> = [];

  if (!qNorm) {
    const recentIds = readRecentCommandIds();
    const recentItems = recentIds
      .map((id) => available.find((c) => c.id === id))
      .filter((c): c is CommandItem => Boolean(c));
    const recentSet = new Set(recentItems.map((c) => c.id));
    if (recentItems.length > 0) {
      sections.push({ label: CATEGORY_LABELS.recentes, items: recentItems });
    }
    for (const cat of ['acoes', 'modulos', 'preferencias'] as const) {
      const catItems = available.filter((c) => (c.category || 'modulos') === cat && !recentSet.has(c.id));
      if (catItems.length > 0) {
        sections.push({ label: CATEGORY_LABELS[cat], items: catItems });
      }
    }
    currentFiltered = sections.flatMap((s) => s.items);
  } else {
    currentFiltered = filterCommandItems(available, query);
    if (currentFiltered.length > 0) {
      sections.push({ label: null, items: currentFiltered });
    }
  }

  const empty = listEl.parentElement?.querySelector('.olympos-cmdk-empty');
  empty?.classList.toggle('hidden', currentFiltered.length !== 0);
  if (currentFiltered.length === 0) {
    input?.removeAttribute('aria-activedescendant');
    return;
  }

  if (activeIndex >= currentFiltered.length) activeIndex = 0;

  let flatIdx = 0;
  let activeBtn: HTMLButtonElement | null = null;

  for (const section of sections) {
    if (section.label) {
      const headerLi = document.createElement('li');
      headerLi.className = 'olympos-cmdk-group';
      headerLi.setAttribute('role', 'presentation');
      headerLi.textContent = section.label;
      listEl.appendChild(headerLi);
    }

    for (const item of section.items) {
      const idx = flatIdx++;
      const li = document.createElement('li');
      li.setAttribute('role', 'presentation');
      const btn = document.createElement('button');
      btn.tabIndex = -1;
      btn.type = 'button';
      btn.id = `olymposCmdkOpt_${idx}`;
      btn.className = `olympos-cmdk-item${idx === activeIndex ? ' is-active' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', idx === activeIndex ? 'true' : 'false');

      const textWrap = document.createElement('span');
      const titleSpan = document.createElement('span');
      titleSpan.className = 'olympos-cmdk-item-title';
      titleSpan.textContent = item.title;
      const subSpan = document.createElement('span');
      subSpan.className = 'olympos-cmdk-item-sub';
      subSpan.textContent = item.subtitle;
      textWrap.appendChild(titleSpan);
      textWrap.appendChild(subSpan);

      const kbd = document.createElement('span');
      kbd.className = 'olympos-cmdk-kbd';
      kbd.setAttribute('aria-hidden', 'true');
      kbd.textContent = idx === activeIndex ? '↵' : '›';

      btn.appendChild(textWrap);
      btn.appendChild(kbd);
      btn.addEventListener('click', () => executarComando(item));
      li.appendChild(btn);
      listEl.appendChild(li);
      if (idx === activeIndex) {
        activeBtn = btn;
      }
    }
  }

  if (activeBtn) {
    input?.setAttribute('aria-activedescendant', activeBtn.id);
    if (typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }
}

export function openCommandPalette(): void {
  const modal = ensurePaletteDom();
  activeIndex = 0;
  const input = document.getElementById('olymposCmdkInput') as HTMLInputElement | null;
  if (input) input.value = '';
  const list = document.getElementById('olymposCmdkList');
  if (list) list.scrollTop = 0;
  renderResults('');

  if (window.OlymposModalManager && typeof window.OlymposModalManager.openModal === 'function') {
    window.OlymposModalManager.openModal(modal);
  } else {
    showNativeDialog(modal);
  }

  window.setTimeout(() => {
    if (input) input.focus();
  }, 0);
}

export function closeCommandPalette(): void {
  const modal = document.getElementById(OVERLAY_ID);
  if (!modal) return;
  if (window.OlymposModalManager && typeof window.OlymposModalManager.closeModal === 'function') {
    window.OlymposModalManager.closeModal(modal);
  } else if (modal.tagName && modal.tagName.toUpperCase() === 'DIALOG') {
    closeNativeDialog(modal as HTMLDialogElement);
  } else {
    modal.classList.add('hidden');
  }
}

const commandPaletteApi = {
  openCommandPalette,
  closeCommandPalette,
  filterCommandItems,
  getAvailableCommands,
};

if (typeof window !== 'undefined') {
  window.OlymposCommandPalette = commandPaletteApi;
}

export default commandPaletteApi;
