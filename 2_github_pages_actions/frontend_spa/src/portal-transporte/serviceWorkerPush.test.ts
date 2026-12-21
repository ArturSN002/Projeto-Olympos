// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

const worker = readFileSync(new URL('../../transporte/sw.js', import.meta.url), 'utf8');

test('o alerta do Transporte usa texto genérico e abre apenas o portal', async () => {
  const listeners = new Map<string, (event: unknown) => void>();
  const scope = 'https://olympos.example/Projeto-Olympos/transporte/';
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const confirmarRecibo = vi.fn(async () => ({ ok: true }));
  const focarGabinete = vi.fn(async () => {});
  const focarPortal = vi.fn(async () => {});
  const matchAll = vi.fn(async () => [
    { url: 'https://olympos.example/Projeto-Olympos/#oficios', focus: focarGabinete },
  ]);

  runInNewContext(worker, {
    URL,
    AbortSignal,
    fetch: confirmarRecibo,
    self: {
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      registration: { scope, showNotification },
      clients: { matchAll, openWindow },
    },
  });

  let tarefa: Promise<unknown> | undefined;
  const waitUntil = (promise: Promise<unknown>) => { tarefa = promise; };
  listeners.get('push')?.({ data: { json: () => ({ title: 'Parecer interno', body: 'Protocolo sintético' }) }, waitUntil });
  await tarefa;
  expect(showNotification).toHaveBeenCalledOnce();
  expect(showNotification).toHaveBeenCalledWith('Transporte Escolar SMEB', {
    body: 'Há uma atualização disponível no Portal do Transporte.',
    icon: '../assets/hermes-favicon.svg',
    badge: '../assets/hermes-favicon.svg',
  });
  expect(confirmarRecibo).not.toHaveBeenCalled();

  const recibo = '114c441d-71b6-4061-97d6-a2b533c7c4f6';
  listeners.get('push')?.({ data: { json: () => ({ recibo, title: 'Parecer interno' }) }, waitUntil });
  await tarefa;
  expect(showNotification).toHaveBeenLastCalledWith('Transporte Escolar SMEB', expect.objectContaining({ tag: `transporte-${recibo}` }));
  expect(confirmarRecibo).toHaveBeenCalledWith(
    'https://rbwizevjvbvjwtbwwyif.supabase.co/functions/v1/transporte-push',
    expect.objectContaining({ method: 'POST', credentials: 'omit', body: JSON.stringify({ action: 'receber', recibo }) }),
  );

  const notification = { close: vi.fn(), data: { url: 'https://example.com/fora-do-portal' } };
  listeners.get('notificationclick')?.({ notification, waitUntil });
  await tarefa;
  expect(notification.close).toHaveBeenCalledOnce();
  expect(focarGabinete).not.toHaveBeenCalled();
  expect(openWindow).toHaveBeenCalledWith(scope);

  matchAll.mockResolvedValueOnce([{ url: scope, focus: focarPortal }]);
  listeners.get('notificationclick')?.({ notification, waitUntil });
  await tarefa;
  expect(focarPortal).toHaveBeenCalledOnce();
  expect(openWindow).toHaveBeenCalledOnce();
});
