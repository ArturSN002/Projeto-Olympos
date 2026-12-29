import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';

function gerarCpfSinteticoO33(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test('Onda 41 mantém navegação por barra lateral no celular e orienta CPF e PIN no formulário', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    await route.fulfill({ json: { ok: true, rotas: [], paradas: [] } });
  });
  await page.goto('./transporte/');
  await expect(page.locator('#viewInicio')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  const mobileBtn = page.locator('#portalMobileMenuBtn');
  await expect(mobileBtn).toBeVisible();
  await expect(page.locator('.portal-nav')).toBeHidden();
  expect(await mobileBtn.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);

  await mobileBtn.click();
  const sidebar = page.locator('#portalMobileSidebar');
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator('#portalMobileDropdownEstudante > .portal-nav-dropdown-trigger')).toBeVisible();
  await expect(sidebar.locator('#portalMobileDropdownInscricoes > .portal-nav-dropdown-trigger')).toBeVisible();

  await sidebar.locator('#portalMobileDropdownInscricoes > .portal-nav-dropdown-trigger').scrollIntoViewIfNeeded();
  await expect(sidebar.locator('.portal-drawer-shortcuts')).toHaveCount(0);
  await expect(sidebar.locator('[data-portal-open-login-modal="ESTUDANTE"]')).toHaveCount(0);
  await expect(sidebar.locator('[data-portal-access="ESTUDANTE"]')).toHaveCount(1);
  await expect(sidebar.locator('[data-portal-access="FISCAL"]')).toHaveCount(1);
  await abrirSecaoPortal(page, 'inscricao');
  await expect(page.locator('#viewInscricao')).toBeVisible();
  await page.locator('#btnStep1Avancar').click();
  await expect(page.locator('#inscStep1Feedback')).toContainText('Informe o CPF');
    await page.locator('#inscCpfInput').fill('11111111111');
    await page.locator('#btnStep1Avancar').click();
    await expect(page.locator('#inscStep1Feedback')).toContainText('CPF inválido');
  await expect(page.locator('#inscCpfInput')).toBeFocused();
  await page.locator('#inscTipoFluxo').selectOption('RENOVACAO');
  await expect(page.locator('#btnStep1Avancar')).toHaveText('Entrar para renovar');
  await page.locator('#btnStep1Avancar').click();
  const loginModalMobile = page.locator('#portalLoginDialog');
  await expect(loginModalMobile).toBeVisible();
  await expect(page.locator('#viewConta')).toBeHidden();
  await expect(page.locator('#contaAnonBox')).toHaveCount(0);
  await expect(page.locator('#authLoginFeedback')).toContainText('continuar a renovação');
  await loginModalMobile.getByRole('button', { name: 'Recuperar PIN' }).click();
  await page.locator('#btnSolicitarPin').click();
  await expect(page.locator('#authSolicitarFeedback')).toContainText('Informe seu CPF');
  await expect(page.locator('#authRecCpf')).toBeFocused();
  await page.locator('#btnFecharPortalLoginModal').click();
  await expect(loginModalMobile).toBeHidden();
});

test.describe('Onda 33 — Design System Editorial 60-30-10 no Portal Dual-PWA (/transporte/)', () => {
  test('paridade de tokens, hero dinâmico, stepper, responsividade e WCAG 2.2 AA em 3 temas', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfAluno = gerarCpfSinteticoO33('529104837');

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestreAtual: { id: 'sem-2026-1', codigo: '2026_1', label: '2026.1' },
            rotas: [{ id: 'rota-1', codigo: 'R01', nome: 'Rota Natal Campus Central' }],
            paradas: [{ id: 'par-1', nome: 'Praça da Matriz', bairro: 'Centro', rota_id: 'rota-1' }],
          }),
        });
        return;
      }
      if (body?.action === 'verificarDuplicidadeCPF') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, duplicado: false, estudanteExistente: false }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/transporte/');

    // 1. Emblema Hermes hidratado, pílula de semestre, ausência de badge Online/Voltar ao Hub e Hero inicial
    await expect(page.locator('#portalBrandHomeBtn .portal-brand-badge svg')).toBeVisible();
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /hermes-favicon/);
    await expect(page.locator('#portalHeaderSemestrePill')).toContainText('2026.1');
    await expect(page.locator('#portalOnlineBadge')).toHaveCount(0);
    await expect(page.locator('a[href="../"], a[href*="Voltar ao Hub"]')).toHaveCount(0);

    await expect(page.locator('#viewInicio')).toBeVisible();
    await expect(page.locator('#portalHero')).toBeHidden();
    await expect(page.locator('#viewInicio .portal-home-card')).toHaveCount(3);
    await expect(page.locator('#viewInicio .portal-home-credential-card')).toBeVisible();

    // 1b. Popover de Notificações e Modal de Login (<dialog>)
    await page.locator('#portalNotifBtn').click();
    await expect(page.locator('#portalNotifPopover')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#portalNotifPopover')).toBeHidden();

    await page.locator('#viewInicio [data-portal-open-login-modal]').first().click();
    const loginDlg = page.locator('#portalLoginDialog');
    await expect(loginDlg).toBeVisible();
    await expect(page.locator('#contaAnonBox')).toHaveCount(0);
    await loginDlg.locator('[data-auth-mode="recuperar"]').click();
    await expect(page.locator('#formSolicitarPin')).toBeVisible();
    await expect(page.locator('#formRedefinirPin')).toBeVisible();
    await loginDlg.locator('[data-auth-mode="primeiro-acesso"]').click();
    await expect(page.locator('#contaPrimeiroAcessoBox')).toBeVisible();
    await page.locator('#btnFecharPortalLoginModal').click();
    await expect(loginDlg).toBeHidden();

    // 2. Navbar estilo Hub: dropdowns Estudante/Inscrições, botão Rotas e mural sem corte e botão de Acesso
    await page.locator('#btnDropdownEstudante').click();
    await expect(page.locator('#menuDropdownEstudante')).toBeVisible();
    await expect(page.locator('#tabConsulta')).toBeVisible();
    await expect(page.locator('#tabConta')).toBeVisible();
    await expect(page.locator('#tabCarteira')).toBeVisible();

    await page.locator('#btnDropdownInscricoes').click();
    await expect(page.locator('#menuDropdownInscricoes')).toBeVisible();
    await expect(page.locator('#tabInscricao')).toBeVisible();
    await expect(page.locator('#tabResgate')).toBeVisible();

    const rotasBox = await page.locator('#tabRotasMural').boundingBox();
    expect(rotasBox).not.toBeNull();
    expect((rotasBox?.x ?? 0) + (rotasBox?.width ?? 0)).toBeLessThanOrEqual(1280);

    await page.locator('#portalAccessBtn').click();
    const accessMenu = page.locator('#portalAccessMenu');
    await expect(accessMenu).toBeVisible();
    await expect(accessMenu).toContainText('Estudante');
    await expect(accessMenu).toContainText('Servidor');
    await accessMenu.locator('[data-portal-access="FISCAL"]').click();
    await expect(loginDlg).toBeVisible();
    await expect(page.locator('#viewConta')).toBeHidden();
    await expect(page.locator('#authLoginPapel')).toHaveValue('FISCAL');
    await page.locator('#btnFecharPortalLoginModal').click();
    await expect(loginDlg).toBeHidden();

    // 3. Card 12px (Design System v2), tipografia Google Sans e Hero dinâmico acompanham troca de abas
    await abrirSecaoPortal(page, 'consulta');
    const cardRadius = await page.locator('#viewConsulta').evaluate((el) => getComputedStyle(el).borderRadius);
    expect(cardRadius).toBe('12px');
    const fontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(fontFamily).toContain('Google Sans');
    await expect(page.locator('#portalHero')).toBeVisible();
    await expect(page.locator('#portalHeroAccent')).toContainText('Inscrição & Protocolo');

    await abrirSecaoPortal(page, 'inscricao');
    await expect(page.locator('#portalHeroAccent')).toContainText('Vaga & Renovação');

    // 4. Stepper conectado marca Etapa 1 como 'done' ao avançar para Etapa 2
    await page.fill('#inscCpfInput', cpfAluno);
    await page.click('#btnStep1Avancar');
    await expect(page.locator('#inscStep2')).toBeVisible();
    await expect(page.locator('[data-step-indicator="1"]')).toHaveAttribute('data-step-state', 'done');
    await expect(page.locator('[data-step-indicator="2"]')).toHaveAttribute('data-step-state', 'active');

    // 5. Paridade cromática Ardósia Editorial & Ajustes (tema + status do sistema) + WCAG 2.2 AA em 2 temas (1280px e 360px)
    const themeExpectations = [
      { choice: 'light', bg: 'rgb(242, 244, 247)', meta: '#F2F4F7' },
      { choice: 'dark', bg: 'rgb(20, 23, 31)', meta: '#14171F' },
    ] as const;

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 800 },
      { width: 360, height: 800 },
      { width: 320, height: 640 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Overflow horizontal no viewport ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
    }

    await abrirSecaoPortal(page, 'conta');
    await expect(loginDlg).toBeVisible();
    await loginDlg.getByRole('button', { name: 'Recuperar PIN' }).click();
    await page.locator('#btnSolicitarPin').scrollIntoViewIfNeeded();
    await expect(page.locator('#btnSolicitarPin')).toBeInViewport();
    const excessoModal = await loginDlg.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(excessoModal).toBeLessThanOrEqual(1);
    await page.locator('#btnFecharPortalLoginModal').click();
    await expect(loginDlg).toBeHidden();

    await abrirSecaoPortal(page, 'ajustes');
    await expect(page.locator('#viewAjustes')).toBeVisible();
    await expect(page.locator('#portalAjustesStatusRede')).toBeVisible();
    await expect(page.locator('#viewAjustes [data-theme-choice="high-contrast"]')).toHaveCount(0);
    await expect(page.locator('#portalContraste')).toContainText('Reforçar limites e contraste');
    await expect(page.locator('#portalContaPill')).toHaveCount(0);
    await expect(page.locator('#viewAjustes')).toContainText('2026.1');

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      for (const item of themeExpectations) {
        await alternarTemaPortal(page, item.choice, 'ajustes');
        const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(bodyBg, `Body BG em ${item.choice} (${vp.width}px)`).toBe(item.bg);
        const metaContent = await page.locator('meta[name="theme-color"]').getAttribute('content');
        expect(metaContent).toBe(item.meta);

        const axeRes = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const blockers = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
        expect(blockers, `WCAG Onda 33 (${item.choice}, ${vp.width}px): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
      }
    }

    expect(pageErrors).toEqual([]);
  });
});
