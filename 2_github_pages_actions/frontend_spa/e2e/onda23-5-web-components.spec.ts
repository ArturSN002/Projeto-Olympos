import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 23.5 — Web Components Nativos (<olympos-*>) e Vanilla UI Lazy', () => {
  test('calendário Vanilla Calendar Pro (#olympos-calendar) alterna mês/bimestre/ano preservando 203 dias LDB', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await setupOlymposE2EContext(page);
    await page.goto('/#calendario');

    await expect(page.locator('#calKpiDiasLetivos')).toHaveText('203');
    const mount = page.locator('#vanillaCalendarMount');
    await expect(mount.locator('[data-vc="calendar"]')).toBeVisible();

    await page.click('#calVcViewToolbar [data-vc-view="multiple"]');
    await expect(mount.locator('[data-vc="dates"]')).toHaveCount(2);

    await page.click('#calVcViewToolbar [data-vc-view="year"]');
    await expect(mount.locator('[data-vc="years"]')).toBeVisible();

    await page.click('#calVcViewToolbar [data-vc-view="default"]');
    await expect(mount.locator('[data-vc="dates"]')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('<olympos-datepicker> abre popover Vanilla Calendar Pro em intervalo e fecha com Escape', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#auditoria');

    const trigger = page.locator('olympos-datepicker[range-end="auditoriaFiltroDataFim"] .olympos-dp-trigger');
    await expect(trigger).toBeVisible();
    await trigger.click();

    const popover = page.locator('.olympos-dp-popover');
    await expect(popover).toBeVisible();
    await expect(popover.locator('[data-vc="calendar"]')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
  });

  test('<olympos-toast-stack>, <olympos-copy-chip> e tooltip declarativo [data-tooltip] funcionam no runtime SPA', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    await page.evaluate(() => {
      (window as any).OlymposApp?.showToast?.('Toast empilhado Onda 23.5', false);
      const chip = document.createElement('olympos-copy-chip');
      chip.id = 'e2eCopyChipProbe';
      chip.setAttribute('value', 'SMEB-PAT-2026-9999');
      chip.setAttribute('label', 'SMEB-PAT-2026-9999');
      chip.style.display = 'inline-block';
      chip.style.margin = '12px 0';
      const host = document.getElementById('page-visao-geral') || document.querySelector('main') || document.body;
      host.appendChild(chip);
    });

    await expect(page.locator('olympos-toast-stack .olympos-toast-item').last()).toContainText('Toast empilhado Onda 23.5');

    const chipBtn = page.locator('#e2eCopyChipProbe button.olympos-copy-chip-btn');
    await chipBtn.click();
    await expect(chipBtn).toContainText('Copiado');

    const chatBtn = page.locator('#btnChatHeaderBadge');
    await chatBtn.hover();
    const tooltip = page.locator('#olymposFloatingTooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText('Chat Interno');
  });

  test('<olympos-dropzone> no Mural aceita arquivo e exibe preview/status', async ({ page }) => {
    await setupOlymposE2EContext(page);

    await page.goto('/#mural');
    await page.click('#btnNovaPublicacaoMural');
    const modalMural = page.locator('#modalNovaPublicacaoMural');
    await expect(modalMural).toBeVisible();

    const dzBox = modalMural.locator('olympos-dropzone .olympos-dropzone-box');
    await expect(dzBox).toBeVisible();

    await page.setInputFiles('#muralInputAnexo', {
      name: 'oficio-onda235.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 mock content'),
    });
    await expect(modalMural.locator('.olympos-dropzone-status')).toContainText('oficio-onda235.pdf');
  });

  test('máscara Maska [data-maska] no Modal de Escolas formata telefone sob demanda', async ({ page }) => {
    await setupOlymposE2EContext(page);

    await page.goto('/#escolas');
    await page.click('#btnNovaEscola');
    const telInput = page.locator('#escolaTelefone');
    await expect(telInput).toBeVisible();
    await page.waitForTimeout(250);
    await telInput.fill('84999991234');
    await expect(telInput).toHaveValue('(84) 99999-1234');
  });
});
