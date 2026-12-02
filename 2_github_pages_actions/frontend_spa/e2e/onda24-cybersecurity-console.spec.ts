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
    await expect(page.locator('.masthead-nav-rail .nav-dropdown.open .dropdown-menu')).toHaveCount(1);

    // Passar o mouse sobre o segundo dropdown NÃO deve abrir um segundo menu por cima do primeiro
    await secondTrigger.hover();
    await expect(page.locator('.masthead-nav-rail .dropdown-menu:visible')).toHaveCount(1);

    // Clicar no segundo fecha o primeiro e abre apenas o segundo
    await secondTrigger.click();
    await expect(page.locator('.masthead-nav-rail .nav-dropdown.open')).toHaveCount(1);
    await expect(page.locator('.masthead-nav-rail .dropdown-menu:visible')).toHaveCount(1);

    // Fechar no Escape e validar Tom Select pesquisável portado no body sem colisão
    await page.keyboard.press('Escape');
    await expect(page.locator('.masthead-nav-rail .nav-dropdown.open')).toHaveCount(0);

    await page.goto('/#diario-oficial');
    const tsControl = page.locator('.diario-controls-toolbar .olympos-ts-wrapper .ts-control').first();
    await expect(tsControl).toBeVisible();
    await tsControl.click();
    await expect(page.locator('body > .ts-dropdown.olympos-ts-dropdown:visible')).toHaveCount(1);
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
