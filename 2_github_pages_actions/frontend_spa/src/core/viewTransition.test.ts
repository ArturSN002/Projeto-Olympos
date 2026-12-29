import { afterEach, describe, expect, it, vi } from 'vitest';
import { runViewTransition } from './viewTransition';

describe('Onda F7 — viewTransition', () => {
  const origMatchMedia = window.matchMedia;
  const origStartVt = (document as unknown as { startViewTransition?: unknown }).startViewTransition;

  afterEach(() => {
    document.body.innerHTML = '';
    window.matchMedia = origMatchMedia;
    if (origStartVt === undefined) {
      delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    } else {
      (document as unknown as { startViewTransition?: unknown }).startViewTransition = origStartVt;
    }
    vi.restoreAllMocks();
  });

  it('executa fallback síncrono e aplica focusTarget quando startViewTransition não está disponível', async () => {
    delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const focusSpy = vi.spyOn(btn, 'focus');

    let updated = false;
    await runViewTransition(
      () => {
        updated = true;
      },
      { focusTarget: btn }
    );

    expect(updated).toBe(true);
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('ignora startViewTransition quando prefers-reduced-motion: reduce, skip=true ou há <dialog open>', async () => {
    const startSpy = vi.fn(() => ({ finished: Promise.resolve() }));
    (document as unknown as { startViewTransition?: unknown }).startViewTransition = startSpy;

    // 1. prefers-reduced-motion: reduce
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    let count = 0;
    await runViewTransition(() => {
      count++;
    });
    expect(count).toBe(1);
    expect(startSpy).not.toHaveBeenCalled();

    // 2. skip: true
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    await runViewTransition(
      () => {
        count++;
      },
      { skip: true }
    );
    expect(count).toBe(2);
    expect(startSpy).not.toHaveBeenCalled();

    // 3. <dialog open>
    const dlg = document.createElement('dialog');
    dlg.setAttribute('open', '');
    const btn = document.createElement('button');
    document.body.append(dlg, btn);
    const focusSpy = vi.spyOn(btn, 'focus');
    await runViewTransition(
      () => {
        count++;
      },
      { focusTarget: btn }
    );
    expect(count).toBe(3);
    expect(startSpy).not.toHaveBeenCalled();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('usa document.startViewTransition e chama skipTransition quando há transição concorrente', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    const skipFirst = vi.fn();
    let resolveFirst!: () => void;
    const firstFinished = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const startSpy = vi
      .fn()
      .mockImplementationOnce((cb: () => void) => {
        cb();
        return { finished: firstFinished, skipTransition: skipFirst };
      })
      .mockImplementationOnce((cb: () => void) => {
        cb();
        return { finished: Promise.resolve(), skipTransition: vi.fn() };
      });
    (document as unknown as { startViewTransition?: unknown }).startViewTransition = startSpy;

    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const focusSpy = vi.spyOn(btn, 'focus');

    const firstPromise = runViewTransition(() => {});
    const secondPromise = runViewTransition(() => {}, { focusTarget: btn });

    expect(skipFirst).toHaveBeenCalledTimes(1);
    resolveFirst();
    await Promise.all([firstPromise, secondPromise]);
    expect(startSpy).toHaveBeenCalledTimes(2);
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it('QA-06: transição obsoleta não rouba foco e pointerdown em controle de navegação aborta transição ativa', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    const skipFirst = vi.fn();
    let resolveFirst!: () => void;
    const firstFinished = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const startSpy = vi
      .fn()
      .mockImplementationOnce((cb: () => void) => {
        cb();
        return { finished: firstFinished, skipTransition: skipFirst };
      })
      .mockImplementationOnce((cb: () => void) => {
        cb();
        return { finished: Promise.resolve(), skipTransition: vi.fn() };
      });
    (document as unknown as { startViewTransition?: unknown }).startViewTransition = startSpy;

    const btnStale = document.createElement('button');
    const btnFinal = document.createElement('button');
    document.body.append(btnStale, btnFinal);
    const staleFocus = vi.spyOn(btnStale, 'focus');
    const finalFocus = vi.spyOn(btnFinal, 'focus');

    const p1 = runViewTransition(() => {}, { focusTarget: btnStale });
    btnFinal.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(skipFirst).toHaveBeenCalledTimes(1);

    const p2 = runViewTransition(() => {}, { focusTarget: btnFinal });
    resolveFirst();
    await Promise.all([p1, p2]);

    expect(staleFocus).not.toHaveBeenCalled();
    expect(finalFocus).toHaveBeenCalledTimes(1);

    // pointerdown diretamente em HTML (supressão de hit-testing do Blink) também aborta transição ativa
    const skipThird = vi.fn();
    startSpy.mockImplementationOnce((cb: () => void) => {
      cb();
      return { finished: new Promise<void>(() => {}), skipTransition: skipThird };
    });
    const p3 = runViewTransition(() => {});
    document.documentElement.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(skipThird).toHaveBeenCalledTimes(1);
    void p3;
  });
});
