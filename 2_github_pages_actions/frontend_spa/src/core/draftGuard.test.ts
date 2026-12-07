import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindFormDraft, clearAllDrafts, clearDraft, listActiveDrafts } from './draftGuard';

describe('draftGuard (Autosave de Rascunhos)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('salva alterações em sessionStorage, restaura ao recarregar e descarta via banner', () => {
    document.body.innerHTML = `
      <div id="hostForm">
        <input id="campoDest" value="" />
        <textarea id="campoMsg"></textarea>
        <input id="campoUrgente" type="checkbox" />
      </div>
    `;

    bindFormDraft({
      key: 'oficio_teste',
      bannerHostId: 'hostForm',
      fields: [
        { id: 'campoDest' },
        { id: 'campoMsg' },
        { id: 'campoUrgente', prop: 'checked' },
      ],
    });

    const dest = document.getElementById('campoDest') as HTMLInputElement;
    const msg = document.getElementById('campoMsg') as HTMLTextAreaElement;
    const chk = document.getElementById('campoUrgente') as HTMLInputElement;

    dest.value = 'Secretaria de Infraestrutura';
    dest.dispatchEvent(new Event('input', { bubbles: true }));
    msg.value = 'Texto do expediente';
    msg.dispatchEvent(new Event('input', { bubbles: true }));
    chk.checked = true;
    chk.dispatchEvent(new Event('change', { bubbles: true }));

    vi.advanceTimersByTime(300);

    expect(sessionStorage.getItem('olympos_draft:oficio_teste')).toContain('Secretaria de Infraestrutura');

    // Simula reload do DOM
    document.body.innerHTML = `
      <div id="hostForm">
        <input id="campoDest" value="" />
        <textarea id="campoMsg"></textarea>
        <input id="campoUrgente" type="checkbox" />
      </div>
    `;

    bindFormDraft({
      key: 'oficio_teste',
      bannerHostId: 'hostForm',
      fields: [
        { id: 'campoDest' },
        { id: 'campoMsg' },
        { id: 'campoUrgente', prop: 'checked' },
      ],
    });

    expect((document.getElementById('campoDest') as HTMLInputElement).value).toBe('Secretaria de Infraestrutura');
    expect((document.getElementById('campoMsg') as HTMLTextAreaElement).value).toBe('Texto do expediente');
    expect((document.getElementById('campoUrgente') as HTMLInputElement).checked).toBe(true);

    const banner = document.getElementById('olymposDraftBanner_oficio_teste');
    expect(banner?.classList.contains('hidden')).toBe(false);

    // Descarta pelo botão do banner
    banner?.querySelector('button')?.click();
    expect((document.getElementById('campoDest') as HTMLInputElement).value).toBe('');
    expect(sessionStorage.getItem('olympos_draft:oficio_teste')).toBeNull();
  });

  it('limpa rascunho individual e em lote', () => {
    sessionStorage.setItem('olympos_draft:a', '{"values":{"x":"1"}}');
    sessionStorage.setItem('olympos_draft:b', '{"values":{"y":"2"}}');
    sessionStorage.setItem('outra_chave', 'manter');

    clearDraft('a');
    expect(sessionStorage.getItem('olympos_draft:a')).toBeNull();
    expect(sessionStorage.getItem('olympos_draft:b')).not.toBeNull();

    clearAllDrafts();
    expect(sessionStorage.getItem('olympos_draft:b')).toBeNull();
    expect(sessionStorage.getItem('outra_chave')).toBe('manter');
  });

  it('listActiveDrafts retorna resumos ordenados sem vazar values (Zero-PII) e emite olympos:drafts-changed', () => {
    const events: number[] = [];
    const onChanged = () => events.push(Date.now());
    window.addEventListener('olympos:drafts-changed', onChanged);

    try {
      sessionStorage.setItem(
        'olympos_draft:oficio_novo',
        JSON.stringify({
          updatedAt: 1000,
          title: 'Ofício em rascunho',
          route: 'oficios',
          values: { oficioDestinatarioInput: 'Gabinete Secreto CPF 000.000.000-00' },
        }),
      );
      sessionStorage.setItem(
        'olympos_draft:mural_pub',
        JSON.stringify({
          updatedAt: 2000,
          title: 'Publicação do mural em rascunho',
          route: 'mural',
          values: { muralInputTitulo: 'Aviso interno' },
        }),
      );

      const drafts = listActiveDrafts();
      expect(drafts.map((d) => d.key)).toEqual(['mural_pub', 'oficio_novo']);
      expect(drafts[0]).toEqual({
        key: 'mural_pub',
        title: 'Publicação do mural em rascunho',
        route: 'mural',
        updatedAt: 2000,
      });
      expect((drafts[0] as unknown as Record<string, unknown>).values).toBeUndefined();
      expect((drafts[1] as unknown as Record<string, unknown>).values).toBeUndefined();

      clearDraft('oficio_novo');
      expect(events.length).toBeGreaterThanOrEqual(1);
      expect(listActiveDrafts().map((d) => d.key)).toEqual(['mural_pub']);

      clearAllDrafts();
      expect(listActiveDrafts()).toEqual([]);
    } finally {
      window.removeEventListener('olympos:drafts-changed', onChanged);
    }
  });
});
