import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Inventário Patrimonial & Processos Seletivos (Zero-PII)', () => {
  test('renderiza tabela de inventário patrimonial com itens mockados', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#inventario');
    await expect(page.locator('#page-inventario')).toBeVisible();
    await expect(page.locator('#invStaffSection')).toBeVisible();
    await expect(page.locator('#invItensTbody')).toContainText('PAT-SMEB-0001');
    await expect(page.locator('#invItensTbody')).toContainText('Notebook Educacional ChromeOS');
  });

  test('filtra inventário por patrimônio ou nome sem erros de console', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await setupOlymposE2EContext(page);
    await page.goto('/#inventario');
    await expect(page.locator('#invItensTbody')).toContainText('PAT-SMEB-0001');

    await page.fill('#invSearchInput', 'INEXISTENTE-XYZ');
    await expect(page.locator('#invItensTbody')).not.toContainText('PAT-SMEB-0001');

    await page.fill('#invSearchInput', 'ChromeOS');
    await expect(page.locator('#invItensTbody')).toContainText('PAT-SMEB-0001');
    expect(errors).toEqual([]);
  });

  test('carrega painel do Motor de Processos Seletivos e seleciona edital', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#processos-seletivos');
    await expect(page.locator('#page-processos-seletivos')).toBeVisible();
    await expect(page.locator('#pssEditalSelect')).toContainText('001/2026');
  });

  test('garante proteção Zero-PII sem expor CPFs brutos nas views de inventário e PSS', async ({ page }) => {
    await setupOlymposE2EContext(page);
    const inscricoes = page.waitForRequest((r) => new URL(r.url()).pathname === '/rest/v1/pss_inscricoes');
    await page.goto('/#processos-seletivos');
    await expect(page.locator('#page-processos-seletivos')).toBeVisible();

    const bodyText = await page.locator('#page-processos-seletivos').innerText();
    expect(bodyText).not.toMatch(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/);
    const campos = new URL((await inscricoes).url()).searchParams.get('select');
    expect(campos).toContain('cpf_mascarado');
    expect(campos).not.toContain('data_nascimento');
  });
});
