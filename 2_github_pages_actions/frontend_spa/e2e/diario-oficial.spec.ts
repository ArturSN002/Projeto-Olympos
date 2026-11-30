import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Diário Oficial FEMURN & Snapshot Offline Zero-PII', () => {
  test('renderiza tabela unificada de publicações oficiais do Supabase', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await expect(page.locator('#prometheusTableBody')).toContainText('EXTRATO DE CONTRATO');
  });

  test('filtra publicações por termo de busca e limpa filtros corretamente', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    await page.fill('#prometheusSearchInput', 'TRANSPORTE ESCOLAR');
    await expect(page.locator('#prometheusTableBody')).toContainText('EXTRATO DE CONTRATO');
    await expect(page.locator('#prometheusTableBody')).not.toContainText('PORTARIA Nº 045/2026');

    await page.click('#prometheusClearFiltersBtn');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
  });

  test('grava snapshot local Zero-PII sem listas nominais de servidores ou matrículas', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    const snapshot = await page.evaluate(async () => {
      return window.OlymposOfflineCache?.loadOfflineSnapshot('diario');
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.items?.length).toBeGreaterThan(0);
    const first = snapshot?.items?.[0] as Record<string, unknown>;
    expect(first.servidores).toEqual([]);
    expect(first.matriculas).toEqual([]);
  });

  test('exibe atos armazenados offline quando requisições ao banco falham em modo desconectado', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
    await page.evaluate(async () => {
      await window.OlymposOfflineCache?.loadOfflineSnapshot('diario');
    });

    await page.route('https://rbwizevjvbvjwtbwwyif.supabase.co/rest/v1/**', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ error: 'offline' }),
      }),
    );

    await page.reload();
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
  });
});
