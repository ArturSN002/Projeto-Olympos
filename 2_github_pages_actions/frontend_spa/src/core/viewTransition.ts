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
  opts?: { skip?: boolean; focusTarget?: HTMLElement | null }
): Promise<void> {
  const applyFocus = () => {
    if (opts?.focusTarget && !hasOpenModalDialog() && typeof opts.focusTarget.focus === 'function') {
      try {
        opts.focusTarget.focus({ preventScroll: true });
      } catch {
        // ignore focus errors on detached elements
      }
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
    if (activeTransition && typeof activeTransition.skipTransition === 'function') {
      try {
        activeTransition.skipTransition();
      } catch {
        // ignore
      }
      activeTransition = null;
    }
    await updateDom();
    applyFocus();
    return;
  }

  if (activeTransition && typeof activeTransition.skipTransition === 'function') {
    try {
      activeTransition.skipTransition();
    } catch {
      // ignore
    }
  }

  let transition: ViewTransitionLike;
  try {
    transition = startVt.call(document, async () => {
      await updateDom();
    });
  } catch {
    activeTransition = null;
    await updateDom();
    applyFocus();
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
  applyFocus();
}
