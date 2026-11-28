import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 16 — Produtividade UI, Correções & Revisão Hierárquica', () => {
  test('1. Paleta Ctrl+K filtra sem acentos e modal ativo bloqueia atalhos Alt+N', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');
    await expect(page.locator('#userBadgeRole')).toContainText('Moderador');

    await page.keyboard.press('Control+k');
    const cmdModal = page.locator('#olymposCommandPaletteModal');
    await expect(cmdModal).toBeVisible();

    const cmdInput = page.locator('#olymposCmdkInput');
    await cmdInput.fill('diario oficial');
    await expect(page.locator('#olymposCmdkList')).toContainText('Consultar Diário Oficial');

    // Com modal ativo (Ctrl+K), Alt+2 não pode navegar para #oficios por baixo do backdrop
    await page.keyboard.press('Alt+2');
    await expect(cmdModal).toBeVisible();
    await expect(page).not.toHaveURL(/#oficios/);

    await page.keyboard.press('Enter');
    await expect(cmdModal).toBeHidden();
    await expect(page).toHaveURL(/#diario-oficial/);
  });

  test('2. DraftGuard restaura rascunho em Ofícios e Configurações remove inspectorWidget e jargões internos', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#oficios');

    const destInput = page.locator('#oficioDestinatarioInput');
    await expect(destInput).toBeVisible();
    await destInput.fill('Secretaria Municipal de Infraestrutura');

    await expect
      .poll(async () => page.evaluate(() => sessionStorage.getItem('olympos_draft:oficio_novo')))
      .toContain('Secretaria Municipal de Infraestrutura');

    await page.reload();
    await expect(destInput).toHaveValue('Secretaria Municipal de Infraestrutura');
    await expect(page.locator('#olymposDraftBanner_oficio_novo')).toBeVisible();

    await page.goto('/#configuracoes');
    await expect(page.locator('#subpaneAjustesConexao, #subpaneAjustesAparencia').first()).toBeVisible();
    await expect(page.locator('#inspectorWidget')).toHaveCount(0);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/\bONDA\s+\d+\b|Design Científico|GoTrue|\bV4\.0\b/i);
  });

  test('3. OlymposDialog renderiza alertdialog acessível e #configuracoes?tab=automacoes persiste após reload', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes?tab=automacoes');

    await expect(page.locator('#subpaneAjustesAutomacoes')).toHaveClass(/active/);
    await page.reload();
    await expect(page).toHaveURL(/#configuracoes\?tab=automacoes/);
    await expect(page.locator('#subpaneAjustesAutomacoes')).toHaveClass(/active/);

    const dialogPromise = page.evaluate(() =>
      window.OlymposDialog.confirmarAcao({
        title: 'Teste Onda 16',
        message: 'Confirmar validação acessível de diálogo?',
        confirmLabel: 'Confirmar',
      })
    );

    const dialog = page.locator('[role="alertdialog"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await page.keyboard.press('Escape');
    const resolved = await dialogPromise;
    expect(resolved).toBe(false);
    await expect(dialog).toBeHidden();
  });
});
