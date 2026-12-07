import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeModal, getActiveModal } from './modalManager';
import { abrirDrawer, fecharDrawer, initNotifications } from './notifications';
import { closeSnippetsDrawer, openSnippetsDrawer } from './snippetsDrawer';
import { closeChamadoTimelineDrawer, openChamadoTimelineDrawer } from '../modules/chamadosTimelineDrawer';

vi.mock('./lazyData', () => ({
  ensureEscolasSeedData: vi.fn().mockResolvedValue([]),
}));

describe('Drawers Top Layer (<dialog> nativo)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    const modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    document.body.appendChild(modalRoot);

    const sinoBtn = document.createElement('button');
    sinoBtn.id = 'btnNotificacoesSino';
    sinoBtn.type = 'button';
    sinoBtn.setAttribute('aria-expanded', 'false');
    document.body.appendChild(sinoBtn);

    const badge = document.createElement('span');
    badge.id = 'notifUnreadBadge';
    sinoBtn.appendChild(badge);

    window.OlymposApp = {
      getSession: () => ({ perfil: 'MODERADOR', userId: 'u-f4-1' }),
    };
    window.OlymposSupabase = undefined;
  });

  afterEach(() => {
    closeSnippetsDrawer();
    closeChamadoTimelineDrawer();
    fecharDrawer();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('notifications drawer abre como <dialog closedby="any"> e sincroniza aria-expanded ao fechar', () => {
    initNotifications();
    const sinoBtn = document.getElementById('btnNotificacoesSino') as HTMLButtonElement;

    abrirDrawer();

    const drawer = document.getElementById('notificacoesDrawer') as HTMLDialogElement | null;
    expect(drawer).not.toBeNull();
    expect(drawer?.tagName).toBe('DIALOG');
    expect(drawer?.getAttribute('closedby')).toBe('any');
    expect(drawer?.open || drawer?.hasAttribute('open')).toBe(true);
    expect(getActiveModal()).toBe(drawer);
    expect(sinoBtn.getAttribute('aria-expanded')).toBe('true');

    closeModal(drawer);
    drawer?.dispatchEvent(new Event('close'));

    expect(drawer?.open || drawer?.hasAttribute('open')).toBe(false);
    expect(getActiveModal()).toBeNull();
    expect(sinoBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('chamadoTimelineDrawer e snippetsLibraryDrawer empilham no Top Layer na ordem correta', async () => {
    await openChamadoTimelineDrawer({
      id: 42,
      numero_protocolo: 'PEND-2026-001',
      assunto: 'Teste Top Layer',
      status: 'ABERTO',
      prioridade: 'NORMAL',
      descricao: 'Detalhes da pendência',
    });

    const timelineDrawer = document.getElementById('chamadoTimelineDrawer') as HTMLDialogElement | null;
    expect(timelineDrawer).not.toBeNull();
    expect(timelineDrawer?.tagName).toBe('DIALOG');
    expect(timelineDrawer?.getAttribute('closedby')).toBe('any');
    expect(getActiveModal()?.id).toBe('chamadoTimelineDrawer');

    await openSnippetsDrawer({ allowCrud: false });

    const snippetsDrawer = document.getElementById('snippetsLibraryDrawer') as HTMLDialogElement | null;
    expect(snippetsDrawer).not.toBeNull();
    expect(snippetsDrawer?.tagName).toBe('DIALOG');
    expect(snippetsDrawer?.getAttribute('closedby')).toBe('any');
    expect(getActiveModal()?.id).toBe('snippetsLibraryDrawer');

    closeSnippetsDrawer();
    expect(getActiveModal()?.id).toBe('chamadoTimelineDrawer');

    closeChamadoTimelineDrawer();
    expect(getActiveModal()).toBeNull();
  });
});
