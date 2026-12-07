/**
 * Hub Olympos — Sincronização acessível de validação (:user-invalid ↔ aria-invalid / aria-describedby).
 * Baseado no guia modern-web-guidance/accessible-error-announcement:
 * - Inicia controles com aria-invalid="false" para evitar anúncio prematuro em Firefox/Safari.
 * - Preserva aria-invalid="true" aplicado externamente por regras de negócio/servidor.
 * - Vincula data-error ao aria-describedby apenas enquanto o campo estiver inválido.
 */

const CONTROL_SELECTOR = 'input, select, textarea';

function matchesUserInvalid(el: HTMLElement): boolean {
  try {
    return el.matches(':user-invalid');
  } catch {
    return false;
  }
}

function linkError(el: HTMLElement, shown: boolean): void {
  const errorId = el.dataset?.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length > 0) {
    el.setAttribute('aria-describedby', ids.join(' '));
  } else {
    el.removeAttribute('aria-describedby');
  }
}

export function initAccessibleFormValidation(root: Document | HTMLElement = document): () => void {
  if (typeof document === 'undefined' || !root) {
    return () => {};
  }

  const flagged = new WeakSet<HTMLElement>();

  const syncAria = (target: EventTarget | null): void => {
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches?.(CONTROL_SELECTOR)) return;

    const invalid = matchesUserInvalid(target);
    if (invalid) {
      target.setAttribute('aria-invalid', 'true');
      linkError(target, true);
      flagged.add(target);
      return;
    }

    // Preserva aria-invalid="true" aplicado externamente por validação de negócio/API
    if (flagged.has(target) || target.getAttribute('aria-invalid') !== 'true') {
      target.setAttribute('aria-invalid', 'false');
      linkError(target, false);
      flagged.delete(target);
    }
  };

  root.querySelectorAll(CONTROL_SELECTOR).forEach((el) => {
    syncAria(el);
  });

  const onBlur = (ev: Event): void => syncAria(ev.target);
  const onInput = (ev: Event): void => {
    if (ev.target instanceof HTMLElement && ev.target.hasAttribute('aria-invalid')) {
      syncAria(ev.target);
    }
  };
  const onChange = (ev: Event): void => syncAria(ev.target);
  const onInvalid = (ev: Event): void => syncAria(ev.target);
  const onReset = (ev: Event): void => {
    const form = ev.target as HTMLFormElement | null;
    const controls = form && form.elements ? Array.from(form.elements) : [];
    setTimeout(() => {
      for (const control of controls) {
        syncAria(control);
      }
    }, 0);
  };

  root.addEventListener('blur', onBlur, true);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange, true);
  root.addEventListener('invalid', onInvalid, true);
  root.addEventListener('reset', onReset, true);

  return () => {
    root.removeEventListener('blur', onBlur, true);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange, true);
    root.removeEventListener('invalid', onInvalid, true);
    root.removeEventListener('reset', onReset, true);
  };
}
