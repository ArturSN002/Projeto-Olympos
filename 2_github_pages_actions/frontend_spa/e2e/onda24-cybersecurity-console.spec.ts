import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 24 — Correções Operacionais & Console Hardening', () => {
  test('navega pelas páginas principais com 0 respostas HTTP 400 e 0 erros de página', async ({ page }) => {
    const http400s: string[] = [];
    const pageErrors: string[] = [];

    page.on('response', (resp) => {
      if (resp.status() === 400) {
        http400s.push(`${resp.status()} ${resp.url()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await setupOlymposE2EContext(page);

    for (const hash of ['/#visao-geral', '/#diario-oficial', '/#calendario', '/#chamados', '/#servidores']) {
      await page.goto(hash);
      await page.waitForLoadState('networkidle');
    }

    expect(http400s).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('dropdowns da topbar e Tom Select abrem sem sobreposição ao alternar foco/hover', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    const firstTrigger = page.locator('.masthead-nav-rail .nav-dropdown-trigger').nth(0);
    const secondTrigger = page.locator('.masthead-nav-rail .nav-dropdown-trigger').nth(1);

    await firstTrigger.click();
    const firstOpenMenu = page.locator('.masthead-nav-rail .nav-dropdown.open .dropdown-menu');
    await expect(firstOpenMenu).toHaveCount(1);
    const firstTriggerBox = await firstTrigger.boundingBox();
    const firstMenuBox = await firstOpenMenu.boundingBox();
    expect(firstTriggerBox).not.toBeNull();
    expect(firstMenuBox).not.toBeNull();
    expect(firstMenuBox!.y).toBeGreaterThanOrEqual(firstTriggerBox!.y + firstTriggerBox!.height - 2);

    // Passar o mouse sobre o segundo dropdown NÃO deve abrir um segundo menu por cima do primeiro
    await secondTrigger.hover();
    await expect(page.locator('.masthead-nav-rail .dropdown-menu:visible')).toHaveCount(1);

    // Clicar no segundo fecha o primeiro e abre apenas o segundo abaixo do botão
    await secondTrigger.click();
    await expect(page.locator('.masthead-nav-rail .nav-dropdown.open')).toHaveCount(1);
    await expect(page.locator('.masthead-nav-rail .dropdown-menu:visible')).toHaveCount(1);
    const secondTriggerBox = await secondTrigger.boundingBox();
    const secondMenuBox = await page.locator('.masthead-nav-rail .nav-dropdown.open .dropdown-menu').boundingBox();
    expect(secondTriggerBox).not.toBeNull();
    expect(secondMenuBox).not.toBeNull();
    expect(secondMenuBox!.y).toBeGreaterThanOrEqual(secondTriggerBox!.y + secondTriggerBox!.height - 2);

    // Fechar no Escape e validar Workspace abaixo do cabeçalho
    await page.keyboard.press('Escape');
    await expect(page.locator('.masthead-nav-rail .nav-dropdown.open')).toHaveCount(0);

    const workspaceBtn = page.locator('#topWorkspaceBtn');
    await workspaceBtn.click();
    const workspaceMenu = page.locator('#dropdownWorkspaceMenu');
    await expect(workspaceMenu).toBeVisible();
    const wsBtnBox = await workspaceBtn.boundingBox();
    const wsMenuBox = await workspaceMenu.boundingBox();
    expect(wsBtnBox).not.toBeNull();
    expect(wsMenuBox).not.toBeNull();
    expect(wsMenuBox!.y).toBeGreaterThanOrEqual(wsBtnBox!.y + wsBtnBox!.height - 2);
    await page.keyboard.press('Escape');

    // Validar Tom Select pesquisável portado no body sem colisão
    await page.goto('/#diario-oficial');
    const tsControl = page.locator('.diario-controls-toolbar .olympos-ts-wrapper .ts-control').first();
    await expect(tsControl).toBeVisible();
    await tsControl.click();
    await expect(page.locator('body > .ts-dropdown.olympos-ts-dropdown:visible')).toHaveCount(1);

    // Validar padronização única de todos os 5 filtros de Servidores
    await page.goto('/#servidores');
    const servControls = page.locator('.servidor-selects-grid .olympos-ts-wrapper .ts-control');
    await expect(servControls).toHaveCount(5);
    const servHeights = await servControls.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().height)),
    );
    expect(servHeights.every((h) => Math.abs(h - servHeights[0]) <= 2)).toBe(true);
    const unenhancedSelects = await page.locator('.servidor-selects-grid select:not(.tomselected)').count();
    expect(unenhancedSelects).toBe(0);
    const visibleNativeSelects = await page
      .locator('.servidor-selects-grid select.tomselected')
      .evaluateAll(
        (els) =>
          els.filter((el) => {
            const rect = el.getBoundingClientRect();
            return !el.classList.contains('ts-hidden-accessible') || rect.width > 2 || rect.height > 2;
          }).length,
      );
    expect(visibleNativeSelects).toBe(0);
  });

  test('superfície Console Anti-Tampering bloqueia extração de JWT/authState e mutação de sessão/RBAC', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'RH_COMISSAO',
      setorCodigo: 'RECURSOS_HUMANOS',
      cargoSetor: 'MEMBRO',
    });
    await page.goto('/#visao-geral');

    const audit = await page.evaluate(() => {
      const w = window as any;
      const supaHasToken = typeof w.OlymposSupabase?.getJwtToken !== 'undefined';
      const apiHasToken = typeof w.OlymposApi?.getJwtToken !== 'undefined';
      const bootstrapHasState = typeof w.OlymposAuthBootstrap?.authState !== 'undefined';
      const rbacFrozen = Object.isFrozen(w.OlymposRbac);
      const appFrozen = Object.isFrozen(w.OlymposApp);

      // Tentativa maliciosa de adulterar cópias retornadas via Console
      try {
        const ctx = w.OlymposRbac?.getContextoAtual?.();
        if (ctx) {
          ctx.isModerador = true;
          ctx.permissoes.push('auditoria.ver');
        }
      } catch {
        // ok se rejeitar escrita
      }
      try {
        const sess = w.OlymposApp?.getSession?.();
        if (sess) {
          sess.role = 'MODERADOR';
          if (sess.perfil) sess.perfil.id = 'MODERADOR';
        }
      } catch {
        // ok
      }

      const realCtxAfter = w.OlymposRbac?.getContextoAtual?.();
      const realSessAfter = w.OlymposApp?.getSession?.();

      return {
        supaHasToken,
        apiHasToken,
        bootstrapHasState,
        rbacFrozen,
        appFrozen,
        isModeradorAfter: Boolean(realCtxAfter?.isModerador),
        hasAuditoriaAfter: Boolean(realCtxAfter?.permissoes?.includes('auditoria.ver')),
        realRoleAfter: realSessAfter?.perfil?.id || realSessAfter?.role || '',
      };
    });

    expect(audit.supaHasToken).toBe(false);
    expect(audit.apiHasToken).toBe(false);
    expect(audit.bootstrapHasState).toBe(false);
    expect(audit.rbacFrozen).toBe(true);
    expect(audit.appFrozen).toBe(true);
    expect(audit.isModeradorAfter).toBe(false);
    expect(audit.hasAuditoriaAfter).toBe(false);
    expect(audit.realRoleAfter).not.toBe('MODERADOR');
  });
});
