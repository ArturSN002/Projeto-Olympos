/**
 * Wrapper seguro para View Transitions API no mesmo documento (SPA e Portal /transporte/).
 * Respeita prefers-reduced-motion, previne conflito com <dialog open> no Top Layer
 * e aborta transições anteriores em navegações rápidas.
 */

interface ViewTransitionLike {
  finished: Promise<unknown>;
  ready?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
  skipTransition?: () => void;
}

type StartViewTransitionFn = (update: () => void | Promise<void>) => ViewTransitionLike;

let activeTransition: ViewTransitionLike | null = null;
let transitionSeq = 0;
let pointerSkipBound = false;
let lastAbortedPointerAt = 0;

const NAV_CONTROL_SELECTOR = 'a, button, [role="menuitem"], [data-page], [data-portal-tab]';

function abortActiveTransition(): void {
  if (!activeTransition) return;
  const current = activeTransition;
  activeTransition = null;
  if (typeof current.skipTransition === 'function') {
    try {
      current.skipTransition();
    } catch {
      // ignore
    }
  }
}

function ensurePointerSkipListener(): void {
  if (pointerSkipBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  pointerSkipBound = true;
  window.addEventListener(
    'pointerdown',
    () => {
      if (!activeTransition) return;
      lastAbortedPointerAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      abortActiveTransition();
    },
    { capture: true, passive: true }
  );
  window.addEventListener(
    'click',
    (ev) => {
      if (!ev.isTrusted) return;
      const target = ev.target;
      const onRoot = target === document.documentElement || target === document.body;
      if (!onRoot) {
        lastAbortedPointerAt = 0;
        return;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const recentAbort = lastAbortedPointerAt > 0 && now - lastAbortedPointerAt < 350;
      if (!activeTransition && !recentAbort) return;
      abortActiveTransition();
      lastAbortedPointerAt = 0;
      if (typeof document.elementFromPoint === 'function' && (ev.clientX !== 0 || ev.clientY !== 0)) {
        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const realTarget =
          hit && typeof hit.closest === 'function' ? hit.closest<HTMLElement>(NAV_CONTROL_SELECTOR) : null;
        if (realTarget && realTarget !== target) {
          ev.stopImmediatePropagation();
          ev.preventDefault();
          try {
            realTarget.focus({ preventScroll: true });
          } catch {
            // ignore
          }
          realTarget.click();
        }
      }
    },
    { capture: true }
  );
}

function hasOpenModalDialog(): boolean {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') {
    return false;
  }
  return Boolean(document.querySelector('dialog[open]'));
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export async function runViewTransition(
  updateDom: () => void | Promise<void>,
  opts?: {
    skip?: boolean;
    focusTarget?: HTMLElement | (() => HTMLElement | null) | null;
    focusOnlyIfLost?: boolean;
  }
): Promise<void> {
  ensurePointerSkipListener();
  const mySeq = ++transitionSeq;

  const applyFocus = () => {
    if (mySeq !== transitionSeq) return;
    const targetEl =
      typeof opts?.focusTarget === 'function' ? opts.focusTarget() : opts?.focusTarget || null;
    if (!targetEl || hasOpenModalDialog() || typeof targetEl.focus !== 'function') {
      return;
    }
    if (opts?.focusOnlyIfLost && typeof document !== 'undefined') {
      const cur = document.activeElement;
      const perdido =
        !cur ||
        cur === document.body ||
        cur === document.documentElement ||
        !cur.isConnected ||
        Boolean((cur as Element).closest?.('.hidden'));
      if (!perdido) return;
    }
    try {
      if (!targetEl.hasAttribute('tabindex') && targetEl.tabIndex < 0) {
        targetEl.tabIndex = -1;
      }
      targetEl.focus({ preventScroll: true });
    } catch {
      // ignore focus errors on detached elements
    }
  };

  const applyFocusWithRafGuard = () => {
    applyFocus();
    if (opts?.focusOnlyIfLost && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        if (mySeq === transitionSeq) applyFocus();
      });
    }
  };

  if (typeof document === 'undefined') {
    await updateDom();
    return;
  }

  const startVt = (document as unknown as { startViewTransition?: StartViewTransitionFn }).startViewTransition;
  const shouldSkip =
    Boolean(opts?.skip) || typeof startVt !== 'function' || prefersReducedMotion() || hasOpenModalDialog();

  if (shouldSkip) {
    abortActiveTransition();
    await updateDom();
    applyFocusWithRafGuard();
    return;
  }

  abortActiveTransition();

  let transition: ViewTransitionLike;
  try {
    transition = startVt.call(document, () => {
      if (mySeq !== transitionSeq) return;
      return updateDom();
    });
  } catch {
    if (activeTransition) activeTransition = null;
    await updateDom();
    applyFocusWithRafGuard();
    return;
  }

  activeTransition = transition;
  void transition.ready?.catch?.(() => undefined);
  void transition.updateCallbackDone?.catch?.(() => undefined);
  try {
    await Promise.resolve(transition.finished).catch(() => undefined);
  } finally {
    if (activeTransition === transition) {
      activeTransition = null;
    }
  }
  applyFocusWithRafGuard();
}
