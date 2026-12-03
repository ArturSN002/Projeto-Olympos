import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Central Executiva, Onboarding Multi-Setor e PWA 6.1', () => {
  test('exibe Central Executiva do Gabinete na Visão Geral e exporta Boletim PDF válido', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    const root = page.locator('#painelExecutivoGabineteRoot');
    await expect(root).toBeVisible();
    await expect(root).toContainText('Central Executiva do Gabinete');
    await expect(root).toContainText('SLA de Chamados');
    await expect(root).toContainText('CONCLUIDO');

    const downloadPromise = page.waitForEvent('download');
    await page.click('#btnExportarBoletimExecutivoPdf');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^Boletim_Executivo_SMEB_.*\.pdf$/);
  });

  test('oculta Central Executiva para usuários fora de Gabinete e Moderação', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'MEMBRO',
    });
    await page.goto('/#visao-geral');
    await expect(page.locator('#painelExecutivoGabineteRoot')).toBeHidden();
  });

  test('exibe Implantação Multi-Setorial com os 9 setores e persiste checklist local', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes');
    await page.locator('#configSubtabsUi5').getByRole('tab', { name: /Usuários/i }).click();

    const onboarding = page.locator('#onboardingSetorialRoot');
    await expect(onboarding).toBeVisible();
    await expect(onboarding.locator('[data-setor-card]')).toHaveCount(9);

    const firstCheck = onboarding.locator('.onboarding-check-input[data-setor="PEDAGOGICO"][data-item="encarregado"]');
    await firstCheck.check();
    await expect(firstCheck).toBeChecked();

    await page.reload();
    await page.goto('/#configuracoes');
    await page.locator('#configSubtabsUi5').getByRole('tab', { name: /Usuários/i }).click();
    await expect(
      page.locator('.onboarding-check-input[data-setor="PEDAGOGICO"][data-item="encarregado"]'),
    ).toBeChecked();
  });

  test('serve manifest.json 6.x com 4 shortcuts e sw.js versionado em 6.x', async ({ page, request }) => {
    await setupOlymposE2EContext(page);
    const manifestResp = await request.get('/manifest.json');
    expect(manifestResp.ok()).toBe(true);
    const manifest = await manifestResp.json();
    expect(manifest.version).toMatch(/^(?:6\.[1-9]|7\.[0-9]+)\.\d+$/);
    expect(Array.isArray(manifest.shortcuts)).toBe(true);
    expect(manifest.shortcuts).toHaveLength(4);

    const swResp = await request.get('/sw.js');
    expect(swResp.ok()).toBe(true);
    const swText = await swResp.text();
    expect(swText).toMatch(/olympos-shell-v(?:6\.[1-9]|7\.[0-9]+)\.\d+/);
  });

  test('exibe banner offline e toast de atualização do Service Worker via eventos PWA', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('olympos:sw-update-available'));
    });
    await expect(page.locator('#olymposSwUpdateToast')).toBeVisible();
    await expect(page.locator('#olymposSwUpdateToast')).toContainText('Nova versão disponível');

    await page.context().setOffline(true);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('offline'));
      window.OlymposPwa?.updateOfflineBanner();
    });
    await expect(page.locator('#olymposOfflineBanner')).toBeVisible();
    await expect(page.locator('#olymposOfflineBanner')).toContainText('Modo offline');
  });
});
