import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initAccessibleFormValidation } from './formValidationA11y';

describe('formValidationA11y (:user-invalid ↔ aria-invalid)', () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    document.body.replaceChildren();
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    vi.useRealTimers();
  });

  it('inicializa controles sem aria-invalid como false e preserva aria-invalid="true" externo', () => {
    document.body.innerHTML = `
      <form id="f1">
        <input id="campoPadrao" type="text" required />
        <input id="campoExterno" type="text" aria-invalid="true" />
      </form>
    `;

    cleanup = initAccessibleFormValidation(document);

    expect(document.getElementById('campoPadrao')?.getAttribute('aria-invalid')).toBe('false');
    expect(document.getElementById('campoExterno')?.getAttribute('aria-invalid')).toBe('true');

    // Blur no campo marcado externamente não deve apagar aria-invalid="true"
    document.getElementById('campoExterno')?.dispatchEvent(new Event('blur', { bubbles: false }));
    expect(document.getElementById('campoExterno')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('sincroniza aria-invalid e data-error em aria-describedby quando :user-invalid alterna', () => {
    document.body.innerHTML = `
      <form id="f2">
        <input id="email" type="email" required data-error="emailErr" aria-describedby="emailHint" />
        <span id="emailHint">Use seu e-mail institucional</span>
        <span id="emailErr">E-mail inválido</span>
      </form>
    `;

    const input = document.getElementById('email') as HTMLInputElement;
    let isUserInvalid = false;
    const origMatches = input.matches.bind(input);
    vi.spyOn(input, 'matches').mockImplementation((selector: string) => {
      if (selector === ':user-invalid') return isUserInvalid;
      return origMatches(selector);
    });

    cleanup = initAccessibleFormValidation(document);
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBe('emailHint');

    isUserInvalid = true;
    input.dispatchEvent(new Event('invalid', { bubbles: false }));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('emailHint emailErr');

    isUserInvalid = false;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBe('emailHint');
  });

  it('limpa aria-invalid após reset do formulário', () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <form id="f3">
        <input id="nome" type="text" required data-error="nomeErr" />
        <span id="nomeErr">Obrigatório</span>
      </form>
    `;

    const form = document.getElementById('f3') as HTMLFormElement;
    const input = document.getElementById('nome') as HTMLInputElement;
    let isUserInvalid = true;
    const origMatches = input.matches.bind(input);
    vi.spyOn(input, 'matches').mockImplementation((selector: string) => {
      if (selector === ':user-invalid') return isUserInvalid;
      return origMatches(selector);
    });

    cleanup = initAccessibleFormValidation(document);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('nomeErr');

    isUserInvalid = false;
    form.dispatchEvent(new Event('reset', { bubbles: true }));
    vi.runAllTimers();

    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });
});
