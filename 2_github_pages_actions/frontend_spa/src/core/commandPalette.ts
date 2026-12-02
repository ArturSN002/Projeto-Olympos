// ==============================================================================
// Command Palette Global (Ctrl+K / Cmd+K) — Lazy-loaded (Onda 16 — V5.6)
// ==============================================================================

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  page?: string;
  permission?: string;
  requiresAuth?: boolean;
  run: () => void;
}

const OVERLAY_ID = 'olymposCommandPaletteModal';
let activeIndex = 0;
let currentFiltered: CommandItem[] = [];
let keyHandlerBound = false;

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
    if (app && typeof app.podeAcessarPagina === 'function') {
      return Boolean(app.podeAcessarPagina(page));
    }
    return true;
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
      id: 'nav-visao-geral',
      title: 'Ir para Visão Geral',
      subtitle: 'Painel inicial e indicadores institucionais da SMEB',
      keywords: 'inicio dashboard painel home visao geral',
      page: 'visao-geral',
      run: () => navTo('visao-geral'),
    },
    {
      id: 'act-novo-oficio',
      title: 'Emitir Novo Ofício',
      subtitle: 'Abrir módulo de expedição e registro de ofícios',
      keywords: 'oficio expedir documento emitir redigir',
      page: 'oficios',
      permission: 'oficios.emitir',
      requiresAuth: true,
      run: () => navTo('oficios'),
    },
    {
      id: 'nav-diario',
      title: 'Consultar Diário Oficial',
      subtitle: 'Pesquisar publicações oficiais e recortes SMEB',
      keywords: 'diario oficial publicacao jornal decreto portaria',
      page: 'diario-oficial',
      run: () => navTo('diario-oficial'),
    },
    {
      id: 'nav-portarias',
      title: 'Consultar Portarias',
      subtitle: 'Acervo de portarias e atos normativos',
      keywords: 'portarias atos normativos gabinete',
      page: 'portarias',
      run: () => navTo('portarias'),
    },
    {
      id: 'nav-chat',
      title: 'Abrir Chat Interno',
      subtitle: 'Comunicação direta entre setores da Secretaria',
      keywords: 'chat conversa mensagem setor comunicacao',
      page: 'chat',
      requiresAuth: true,
      run: () => navTo('chat'),
    },
    {
      id: 'nav-mural',
      title: 'Publicar no Mural',
      subtitle: 'Avisos oficiais e comunicados internos',
      keywords: 'mural aviso comunicado publicar recado',
      page: 'mural',
      requiresAuth: true,
      run: () => navTo('mural'),
    },
    {
      id: 'nav-servidores',
      title: 'Consultar Servidor',
      subtitle: 'Cadastro funcional, lotações e vínculos',
      keywords: 'servidores rh lotacao cargo funcional',
      page: 'servidores',
      requiresAuth: true,
      run: () => navTo('servidores'),
    },
    {
      id: 'nav-transporte',
      title: 'Abrir Transporte Escolar',
      subtitle: 'Semestres letivos, rotas, frota e paradas no mapa',
      keywords: 'transporte escolar onibus rota frota parada semestre drive',
      page: 'transporte',
      permission: 'transporte.ver',
      requiresAuth: true,
      run: () => navTo('transporte'),
    },
    {
      id: 'nav-chamados',
      title: 'Nova Pendência / Chamados',
      subtitle: 'Abrir ou acompanhar atendimentos setoriais',
      keywords: 'chamado pendencia solicitacao atendimento kanban',
      page: 'chamados',
      requiresAuth: true,
      run: () => navTo('chamados'),
    },
    {
      id: 'nav-calendario',
      title: 'Agenda & Calendário',
      subtitle: 'Eventos, prazos administrativos e calendário escolar',
      keywords: 'calendario agenda evento prazo',
      page: 'calendario',
      run: () => navTo('calendario'),
    },
    {
      id: 'nav-certificados',
      title: 'Certificados Digitais',
      subtitle: 'Emissão e validação pública de certificados',
      keywords: 'certificado validacao qr evento formacao',
      page: 'certificados',
      run: () => navTo('certificados'),
    },
    {
      id: 'nav-config',
      title: 'Configurações & Segurança',
      subtitle: 'Preferências, dispositivos confiáveis e administração',
      keywords: 'configuracoes ajustes tema seguranca 2fa usuarios',
      page: 'configuracoes',
      run: () => navTo('configuracoes'),
    },
    {
      id: 'act-tema',
      title: 'Alternar Tema (Claro / Escuro)',
      subtitle: 'Trocar esquema visual imediatamente',
      keywords: 'tema claro escuro dark light aparencia',
      run: () => {
        if (app && typeof app.alternarTema === 'function') {
          app.alternarTema();
        }
      },
    },
    {
      id: 'act-atalhos',
      title: 'Atalhos de Teclado',
      subtitle: 'Exibir lista completa de atalhos de navegação',
      keywords: 'atalhos teclado ajuda teclas ctrl alt',
      run: () => {
        if (window.OlymposShortcuts && typeof window.OlymposShortcuts.openModal === 'function') {
          window.OlymposShortcuts.openModal();
        }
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
  return items.filter((item) => {
    const hay = normalizeSearchText(`${item.title} ${item.subtitle} ${item.keywords}`);
    return hay.includes(q);
  });
}

function ensurePaletteDom(): HTMLElement {
  let modal = document.getElementById(OVERLAY_ID);
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = OVERLAY_ID;
  modal.className = 'modal-backdrop olympos-cmdk-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Paleta de Comandos Rápidos');

  modal.innerHTML = `
    <div class="olympos-cmdk-card">
      <div class="olympos-cmdk-head">
        <input id="olymposCmdkInput" type="search" class="olympos-cmdk-input"
          placeholder="Buscar página ou ação rápida..." autocomplete="off"
          aria-label="Pesquisar comando" />
        <span class="olympos-cmdk-kbd">Esc</span>
      </div>
      <ul id="olymposCmdkList" class="olympos-cmdk-list" role="listbox"></ul>
    </div>
  `;

  const host = document.getElementById('modal-root') || document.body;
  host.appendChild(modal);

  const input = modal.querySelector('#olymposCmdkInput') as HTMLInputElement | null;
  if (input) {
    input.addEventListener('input', () => {
      activeIndex = 0;
      renderResults(input.value);
    });
  }

  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) {
      closeCommandPalette();
    }
  });

  if (!keyHandlerBound) {
    keyHandlerBound = true;
    document.addEventListener('keydown', (ev) => {
      const el = document.getElementById(OVERLAY_ID);
      if (!el || el.classList.contains('hidden')) return;

      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeCommandPalette();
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
          closeCommandPalette();
          chosen.run();
        }
      }
    });
  }

  return modal;
}

function renderResults(query: string): void {
  const listEl = document.getElementById('olymposCmdkList');
  if (!listEl) return;

  currentFiltered = filterCommandItems(getAvailableCommands(), query);
  if (activeIndex >= currentFiltered.length) activeIndex = 0;

  listEl.innerHTML = '';
  if (currentFiltered.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'olympos-cmdk-empty';
    emptyLi.textContent = 'Nenhum comando disponível para este termo no seu nível de acesso.';
    listEl.appendChild(emptyLi);
    return;
  }

  currentFiltered.forEach((item, idx) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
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
    kbd.textContent = idx === activeIndex ? 'Enter ↵' : 'Ir';

    btn.appendChild(textWrap);
    btn.appendChild(kbd);
    btn.addEventListener('click', () => {
      closeCommandPalette();
      item.run();
    });
    li.appendChild(btn);
    listEl.appendChild(li);
  });
}

export function openCommandPalette(): void {
  const modal = ensurePaletteDom();
  activeIndex = 0;
  const input = document.getElementById('olymposCmdkInput') as HTMLInputElement | null;
  if (input) input.value = '';
  renderResults('');

  if (window.OlymposModalManager && typeof window.OlymposModalManager.openModal === 'function') {
    window.OlymposModalManager.openModal(modal);
  } else {
    modal.classList.remove('hidden');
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
