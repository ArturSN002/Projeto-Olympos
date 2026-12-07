import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderChunkedHtml, yieldToMain } from './perfEngine';

describe('perfEngine (yieldToMain e renderChunkedHtml)', () => {
  const originalScheduler = (globalThis as { scheduler?: unknown }).scheduler;

  beforeEach(() => {
    document.body.replaceChildren();
  });

  afterEach(() => {
    if (originalScheduler === undefined) {
      delete (globalThis as { scheduler?: unknown }).scheduler;
    } else {
      (globalThis as { scheduler?: unknown }).scheduler = originalScheduler;
    }
    vi.restoreAllMocks();
  });

  it('yieldToMain utiliza scheduler.yield quando disponível e faz fallback para setTimeout quando ausente', async () => {
    const yieldSpy = vi.fn().mockResolvedValue(undefined);
    (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler = { yield: yieldSpy };

    await yieldToMain();
    expect(yieldSpy).toHaveBeenCalledTimes(1);

    delete (globalThis as { scheduler?: unknown }).scheduler;
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    await yieldToMain();
    expect(timeoutSpy).toHaveBeenCalled();
  });

  it('renderChunkedHtml renderiza lote pequeno de forma síncrona', () => {
    const container = document.createElement('tbody');
    document.body.appendChild(container);

    renderChunkedHtml(container, ['<tr><td>1</td></tr>', '<tr><td>2</td></tr>'], 20);
    expect(container.querySelectorAll('tr')).toHaveLength(2);
  });

  it('renderChunkedHtml renderiza lotes grandes assincronamente e cancela versão obsoleta', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const rowsA = Array.from({ length: 45 }, (_, i) => `<div data-batch="a">A${i}</div>`);
    const rowsB = Array.from({ length: 25 }, (_, i) => `<div data-batch="b">B${i}</div>`);

    renderChunkedHtml(container, rowsA, 10);
    expect(container.querySelectorAll('[data-batch="a"]')).toHaveLength(10);

    // Sobrescreve com nova renderização antes de o lote A concluir
    renderChunkedHtml(container, rowsB, 10);
    expect(container.querySelectorAll('[data-batch="b"]')).toHaveLength(10);

    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(container.querySelectorAll('[data-batch="a"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-batch="b"]')).toHaveLength(25);
  });
});
