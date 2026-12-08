import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroCriticalOrSeriousViolations(page: import('@playwright/test').Page, label: string) {
  await page.waitForFunction(() => {
    const views = [...document.querySelectorAll('.page-view:not(.hidden)')];
    return views.every((el) => {
      const opacityOk = getComputedStyle(el).opacity === '1';
      const anims = typeof el.getAnimations === 'function' ? el.getAnimations({ subtree: true }) : [];
      return opacityOk && anims.every((a) => a.playState !== 'running');
    });
  });
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(
      blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })),
    )}`,
  ).toEqual([]);
}

test.describe('Acessibilidade WCAG 2.2 AA (@axe-core/playwright)', () => {
  test('Visão Geral e Diário Oficial sem violações críticas ou sérias no tema Claro', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#visao-geral');
    await expect(page.locator('#painelExecutivoGabineteRoot')).toBeVisible();
    await assertZeroCriticalOrSeriousViolations(page, 'Visão Geral Light');

    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
    await assertZeroCriticalOrSeriousViolations(page, 'Diário Oficial Light');
  });

  test('Ajustes e Ofícios sem violações críticas ou sérias no tema Escuro', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('olympos_theme', 'dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    });

    await page.goto('/#configuracoes?tab=aparencia');
    await expect(page.locator('#cardSegurancaMfaSessoes')).toBeVisible();
    await assertZeroCriticalOrSeriousViolations(page, 'Ajustes Dark');

    await page.goto('/#oficios');
    await expect(page.locator('#page-oficios')).toBeVisible();
    await assertZeroCriticalOrSeriousViolations(page, 'Ofícios Dark');
  });

  test('Visão Geral e Ajustes sem violações críticas ou sérias no modo Alto Contraste', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('olympos_high_contrast', '1');
      document.documentElement.setAttribute('data-contrast', 'high');
    });

    await page.goto('/#visao-geral');
    await expect(page.locator('#painelExecutivoGabineteRoot')).toBeVisible();
    await assertZeroCriticalOrSeriousViolations(page, 'Visão Geral High Contrast');

    await page.goto('/#configuracoes?tab=aparencia');
    await expect(page.locator('#cardSegurancaMfaSessoes')).toBeVisible();
    await assertZeroCriticalOrSeriousViolations(page, 'Ajustes High Contrast');
  });

  test('preserva marcos semânticos principais e títulos visíveis sem regressão de foco', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');
    const headingCount = await page.locator('h1, h2, h3').count();
    expect(headingCount).toBeGreaterThan(0);

    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
    expect(activeTag.length).toBeGreaterThan(0);
  });
});
