import { expect, test } from '@playwright/test';
import { selecionarSubtabAjustes, setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 15 — Suíte E2E Browser Real (Modais, Ofícios, Sessão 6h, Telemetria & Responsividade)', () => {
  test('1. Modais do Mural e Chat abrem e fecham via botão e tecla Escape', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#mural');

    const btnNovaPub = page.locator('#btnNovaPublicacaoMural');
    await expect(btnNovaPub).toBeVisible();
    await btnNovaPub.click();

    const modalMural = page.locator('#modalNovaPublicacaoMural');
    await expect(modalMural).toBeVisible();
    await expect(modalMural).toHaveAttribute('aria-modal', 'true');
    await page.locator('#btnFecharNovaPubMural').click();
    await expect(modalMural).toBeHidden();

    await btnNovaPub.click();
    await expect(modalMural).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modalMural).toBeHidden();

    await page.goto('/#chat');
    const btnDireta = page.locator('#btnNovoChatDireto');
    await expect(btnDireta).toBeVisible();
    await btnDireta.click();

    const modalDireta = page.locator('#modalNovoChatDireto');
    await expect(modalDireta).toBeVisible();
    await expect(page.locator('#chatDirResults')).toContainText('Ana Claudia RH');
    await page.locator('#btnFecharChatDireto').click();
    await expect(modalDireta).toBeHidden();

    const btnGrupo = page.locator('#btnNovoChatGrupo');
    await btnGrupo.click();
    const modalGrupo = page.locator('#modalNovoChatGrupo');
    await expect(modalGrupo).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modalGrupo).toBeHidden();
  });

  test('2. Tabela de Ofícios pagina (25 por página) e filtra por setor e busca', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#oficios');

    const tableWrap = page.locator('#acervo-oficio-table-wrap');
    await expect(tableWrap.locator('tbody tr')).toHaveCount(35);

    await page.locator('#acervo-oficio-pagesize').selectOption('25');
    await expect(tableWrap.locator('tbody tr')).toHaveCount(25);
    await expect(page.locator('#acervo-oficio-status')).toContainText('35 documento(s)');
    await expect(page.locator('#acervo-oficio-pagination')).toBeVisible();

    await page.locator('#acervo-oficio-pag-controls button', { hasText: 'Próxima' }).click();
    await expect(page.locator('#acervo-oficio-pag-controls')).toContainText('2 / 2');
    await expect(tableWrap.locator('tbody tr')).toHaveCount(10);

    await page.locator('#acervo-oficio-setor').selectOption('RECURSOS_HUMANOS');
    await expect(page.locator('#acervo-oficio-status')).toContainText('9 documento(s)');
    await expect(tableWrap.locator('tbody tr').first()).toContainText('RH');

    await page.locator('#acervo-oficio-search').fill('Ofício nº 002');
    await expect(page.locator('#acervo-oficio-status')).toContainText('1 documento(s)');
    await expect(tableWrap.locator('tbody tr')).toHaveCount(1);
    await expect(tableWrap).toContainText('002/2026-RH');
  });

  test('3. Guarda de sessão mantém acesso em 5h55m e efetua logout automático após 6h em clock simulado', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-28T10:00:00Z') });
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    await expect(page.locator('#userBadgeRole')).toContainText('Moderador');

    // Avança 5h55m + 2s: emite aviso de expiração sem encerrar sessão
    await page.clock.runFor(5 * 60 * 60 * 1000 + 55 * 60 * 1000 + 2_000);
    const sessionBefore6h = await page.evaluate(() => sessionStorage.getItem('olympos_session_rbac'));
    expect(sessionBefore6h).not.toBeNull();

    // Avança +5m + 5s cruzando o limite IDLE_MS_CRITICAL (6 horas)
    await page.clock.runFor(5 * 60 * 1000 + 5_000);
    await expect
      .poll(async () => page.evaluate(() => sessionStorage.getItem('olympos_session_rbac')))
      .toBeNull();
    await expect(page.locator('#userBadgeRole')).toContainText('Visitante');
  });

  test('4. Painel de Telemetria em Configurações exibe KPIs de SLA, IA e Sync Drive', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes');

    await selecionarSubtabAjustes(page, /Automações/i);
    const panel = page.locator('#pipelineTelemetriaPanel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('100%');
    await expect(panel).toContainText('06:40');
    await expect(panel).toContainText('REST v3 (1) vs Fallback (1)');
    await expect(page.locator('#tabelaTelemetriaDiario tbody tr')).toHaveCount(2);
    await expect(page.locator('#tabelaTelemetriaSyncJobs tbody tr')).toHaveCount(2);
    await expect(page.locator('#iaGovWebhooksHealth')).toBeVisible();
  });

  test('5. Responsividade sem overflow horizontal em 360px, 768px e 1280px', async ({ page }) => {
    await setupOlymposE2EContext(page);
    const viewports = [
      { width: 360, height: 800, expectMobileBtn: true },
      { width: 768, height: 1024, expectMobileBtn: true },
      { width: 1280, height: 800, expectMobileBtn: false },
    ];
    const routes = ['/#visao-geral', '/#oficios', '/#mural', '/#chat', '/#configuracoes'];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const rota of routes) {
        await page.goto(rota);
        await page.waitForTimeout(120);
        const overflowDelta = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflowDelta, `Overflow horizontal detectado em ${rota} (${vp.width}px)`).toBeLessThanOrEqual(2);
      }

      const mobileBtn = page.locator('#mobileMenuToggleBtn');
      if (vp.expectMobileBtn) {
        await expect(mobileBtn).toBeVisible();
      } else {
        await expect(page.locator('.masthead-nav-rail')).toBeVisible();
      }
    }
  });
});
