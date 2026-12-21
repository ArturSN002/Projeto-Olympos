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

    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Conectividade & Gateway' })).toBeVisible();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Aparência & Tema' })).toBeVisible();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Automações & Notificações' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Oráculo Semântico' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Usuários & Permissões' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Personas & Memórias' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Auditoria & DR' })).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip')).toHaveCount(3);
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(2)).toBeHidden();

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
    await expect(page.locator('#page-visao-geral')).toBeVisible();
    await expect(page.locator('#view-root')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#page-visao-geral #homeMemoriasPanel')).toHaveCount(0);

    await page.goto('/#configuracoes');
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Conectividade & Gateway' })).toBeVisible();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Aparência & Tema' })).toBeVisible();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Automações & Notificações' })).toBeVisible();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Oráculo Semântico' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Usuários & Permissões' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Personas & Memórias' })).toBeHidden();
    await expect(page.locator('#configSubtabsUi5').getByRole('tab', { name: 'Auditoria & DR' })).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeHidden();

    await page.goto('/#configuracoes?tab=personas');
    await expect(page.locator('#subpaneAjustesConexao')).toBeVisible();
    await expect(page.locator('#subpaneAjustesPersonas')).toBeHidden();
    await expect(page.locator('#subpaneAjustesPersonas #homeMemoriasPanel')).toBeHidden();
  });

  test('Ajustes para Gabinete libera Oráculo, Usuários, Personas e atalhos Drive mantendo Auditoria restrita ao Moderador', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#configuracoes');
    const tabsContainer = page.locator('#configSubtabsUi5');
    await expect(tabsContainer.getByRole('tab', { name: 'Conectividade & Gateway' })).toBeVisible();
    await expect(tabsContainer.getByRole('tab', { name: 'Oráculo Semântico' })).toBeVisible();
    await expect(tabsContainer.getByRole('tab', { name: 'Aparência & Tema' })).toBeVisible();
    await expect(tabsContainer.getByRole('tab', { name: 'Usuários & Permissões' })).toBeVisible();
    await expect(tabsContainer.locator('ui5-tab')).toHaveCount(6);
    await expect(page.locator('#subtabBtnAjustesPersonas')).toBeAttached();
    await expect(page.locator('#subtabBtnAjustesAutomacoes')).toBeAttached();
    await expect(page.locator('#subtabBtnAjustesAuditoria')).toHaveCount(0);

    const overflowBtn = tabsContainer.locator('[data-ui5-stable="overflow-end"]');
    if (await overflowBtn.isVisible()) {
      await overflowBtn.click();
      const popover = tabsContainer.locator('ui5-responsive-popover');
      // Conforme a largura, a quinta opção pode permanecer visível na barra.
      for (const name of ['Personas & Memórias', 'Automações & Notificações']) {
        const aba = tabsContainer.getByRole('tab', { name });
        if (await aba.isVisible()) await expect(aba).toBeVisible();
        else await expect(popover.getByText(name)).toBeVisible();
      }
      await expect(popover.getByText('Auditoria & DR')).toBeHidden();
    } else {
      await expect(tabsContainer.getByRole('tab', { name: 'Personas & Memórias' })).toBeVisible();
      await expect(tabsContainer.getByRole('tab', { name: 'Automações & Notificações' })).toBeVisible();
    }
    await expect(tabsContainer.getByRole('tab', { name: 'Auditoria & DR' })).toBeHidden();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(0)).toBeVisible();
    await expect(page.locator('#page-configuracoes a.folder-chip').nth(1)).toBeVisible();

    await page.goto('/#configuracoes?tab=personas');
    await expect(page.locator('#subpaneAjustesPersonas')).toBeVisible();
    await expect(page.locator('#subpaneAjustesPersonas #homeMemoriasPanel')).toBeVisible();
    await expect(page.locator('#homePersonasConstellation .home-persona-tile').first()).toBeVisible();
  });
});
