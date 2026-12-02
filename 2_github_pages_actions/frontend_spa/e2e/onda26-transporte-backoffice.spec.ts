import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 26 — Transporte Escolar & Universitário (Backoffice Base)', () => {
  test('renderiza rota #transporte para o setor TRANSPORTE_ESCOLAR, alterna abas, cadastra rota e cumpre WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    await expect(page.locator('#transpKpiSemestreAtual')).toHaveText('2026.1');
    await expect(page.locator('#transpKpiRotasAtivas')).toHaveText('1');
    await expect(page.locator('#transpDriveStatusBox')).toContainText('Transporte SMEB E2E');

    await page.click('#tabBtnTranspSemestres');
    await expect(page.locator('#transpTabSemestres')).toBeVisible();
    await expect(page.locator('#transpSemestresTbody')).toContainText('2026.1');

    await page.click('#tabBtnTranspRotasFrota');
    await expect(page.locator('#transpTabRotasFrota')).toBeVisible();
    await expect(page.locator('#transpRotasTbody')).toContainText('ROTA_NATAL_01');
    await expect(page.locator('#transpFrotaTbody')).toContainText('ABC1D23');

    await page.click('#btnTranspNovaRota');
    await expect(page.locator('#modalTranspRota')).toBeVisible();
    await page.fill('#transpRotaCodigo', 'ROTA_IFRN_02');
    await page.fill('#transpRotaNome', 'Rota IFRN Ceará-Mirim');
    await page.fill('#transpRotaOrigem', 'Centro');
    await page.fill('#transpRotaDestino', 'IFRN Campus Ceará-Mirim');
    await page.click('#btnSalvarTranspRota');
    await expect(page.locator('#transpRotasTbody')).toContainText('ROTA_IFRN_02');

    await page.click('#tabBtnTranspParadas');
    await expect(page.locator('#transpTabParadas')).toBeVisible();
    await expect(page.locator('#transpParadasTbody')).toContainText('Praça da Matriz');

    const axeLight = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blockersLight = axeLight.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(blockersLight, `WCAG Light falhou: ${JSON.stringify(blockersLight.map((b) => b.id))}`).toEqual([]);

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    const axeDark = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blockersDark = axeDark.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(blockersDark, `WCAG Dark falhou: ${JSON.stringify(blockersDark.map((b) => b.id))}`).toEqual([]);

    expect(pageErrors).toEqual([]);
  });

  test('bloqueia acesso direto à rota #transporte para setores sem permissão (ex.: NUTRICAO)', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'NUTRICAO',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-visao-geral')).toBeVisible();
    await expect(page.locator('#page-transporte')).toBeHidden();
  });
});
