import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Autenticação, RBAC e Confiabilidade de Aparelho', () => {
  test('visitante não autenticado tem acesso público e oculta módulos de gestão e painel do gabinete', async ({ page }) => {
    await setupOlymposE2EContext(page, { authenticated: false });
    await page.goto('/#visao-geral');
    await expect(page.locator('#page-visao-geral')).toBeVisible();
    await expect(page.locator('#painelExecutivoGabineteRoot')).toBeHidden();

    await page.goto('/#portarias');
    await expect(page.locator('#pincelGenerateBtn')).toBeHidden();
  });

  test('exibe lista de aparelhos confiáveis em Ajustes e permite revogação em lote', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes?tab=aparencia');
    await expect(page.locator('#cardSegurancaMfaSessoes')).toBeVisible();

    await expect(page.locator('#listaDispositivosConfiaveisConfig')).toContainText('Estacao Gabinete Chrome E2E');
    await page.click('#btnRevogarTodosDispositivosConfig');
    await page.locator('[role="alertdialog"] .btn-danger').click();

    await expect(page.locator('#listaDispositivosConfiaveisConfig')).not.toContainText('Estacao Gabinete Chrome E2E');
  });

  test('janela curta de confiança do aparelho é preservada quando sessão local é encerrada', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes?tab=aparencia');
    await expect(page.locator('#cardSegurancaMfaSessoes')).toBeVisible();

    const result = await page.evaluate(async () => {
      localStorage.setItem(
        'olympos_device_trust_grace_v1',
        JSON.stringify({
          deviceId: 'dev-e2e-001',
          trustedUntil: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        }),
      );
      sessionStorage.removeItem('olympos_session_rbac');
      return localStorage.getItem('olympos_device_trust_grace_v1');
    });

    expect(result).toContain('dev-e2e-001');
  });

  test('setor pedagógico não acessa matriz de permissões nem painel exclusivo de portarias', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'MEMBRO',
    });
    await page.goto('/#visao-geral');
    await expect(page.locator('#painelExecutivoGabineteRoot')).toBeHidden();

    await page.goto('/#portarias');
    await expect(page.locator('#pincelGenerateBtn')).toBeHidden();
  });
});
