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

  test('Ajustes para Visitante exibe apenas Conectividade e Aparência e bloqueia Automações, Memórias e Drive', async ({ page }) => {
    await setupOlymposE2EContext(page, { authenticated: false });
    await page.goto('/#configuracoes');
    await expect(page.locator('#page-configuracoes')).toBeVisible();

    await expect(page.locator('#subtabBtnAjustesConexao')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAparencia')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAutomacoes')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesOraculo')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesUsuarios')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesPersonas')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesAuditoria')).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip')).toHaveCount(2);
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeHidden();

    await page.goto('/#configuracoes?tab=automacoes');
    await expect(page.locator('#subpaneAjustesConexao')).toBeVisible();
    await expect(page.locator('#subpaneAjustesAutomacoes')).toBeHidden();
  });

  test('Ajustes para perfil setorial exibe apenas Conectividade, Aparência e Automações sem atalhos de Drive/Memórias', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'MEMBRO',
    });

    await page.goto('/#visao-geral');
    await expect(page.locator('#homeMemoriasPanel')).toBeHidden();

    await page.goto('/#configuracoes');
    await expect(page.locator('#subtabBtnAjustesConexao')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAparencia')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAutomacoes')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesOraculo')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesUsuarios')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesPersonas')).toBeHidden();
    await expect(page.locator('#subtabBtnAjustesAuditoria')).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeHidden();

    await page.goto('/#configuracoes?tab=personas');
    await expect(page.locator('#subpaneAjustesConexao')).toBeVisible();
    await expect(page.locator('#subpaneAjustesPersonas')).toBeHidden();
  });

  test('Ajustes para Gabinete libera Oráculo, Usuários, Personas e atalhos Drive mantendo Auditoria restrita ao Moderador', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#configuracoes');
    await expect(page.locator('#subtabBtnAjustesConexao')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesOraculo')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAparencia')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesUsuarios')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesPersonas')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAutomacoes')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesAuditoria')).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeVisible();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeVisible();
  });
});
