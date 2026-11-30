import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Ofícios Setoriais e Portarias', () => {
  test('carrega formulário de ofícios com série setorial e persistência automática de rascunho', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#oficios');
    await expect(page.locator('#page-oficios')).toBeVisible();

    await page.fill('#oficioDestinatarioInput', 'Ao Senhor Secretário de Administração');
    await page.fill('#oficioAssuntoInput', 'Solicitação de manutenção preventiva');
    await page.waitForTimeout(450);

    const draftKeys = await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.includes('draft') || k.includes('oficio')),
    );
    expect(draftKeys.length).toBeGreaterThan(0);

    await page.reload();
    await page.goto('/#oficios');
    await expect(page.locator('#oficioAssuntoInput')).toHaveValue('Solicitação de manutenção preventiva');
  });

  test('permite alternar setor emissor e fecho oficial PR/2018', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#oficios');
    await expect(page.locator('#page-oficios')).toBeVisible();

    await page.selectOption('#oficioSetorSelect', 'JURIDICO');
    await page.selectOption('#oficioFechoSelect', 'Respeitosamente,');
    await expect(page.locator('#oficioSetorSelect')).toHaveValue('JURIDICO');
    await expect(page.locator('#oficioFechoSelect')).toHaveValue('Respeitosamente,');
  });

  test('exibe emissão em lote de portarias para Moderador e permite navegar entre sub-abas', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#portarias');
    await expect(page.locator('#page-portarias')).toBeVisible();
    await expect(page.locator('#subpanePortariasLote')).toBeVisible();
    await expect(page.locator('#pincelOperacaoSelect')).toBeVisible();

    await page.click('#subtabBtnPortariasLicencas');
    await expect(page.locator('#subtabBtnPortariasLicencas')).toHaveAttribute('aria-selected', 'true');
  });

  test('bloqueia acesso à página de portarias para operador sem atribuição de Gabinete', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'MEMBRO',
    });
    await page.goto('/#portarias');
    await expect(page.locator('#pincelGenerateBtn')).toBeHidden();
  });
});
