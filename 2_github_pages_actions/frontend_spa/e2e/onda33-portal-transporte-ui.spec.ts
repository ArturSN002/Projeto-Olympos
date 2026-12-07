import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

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

test('Onda 41 mantém as seções visíveis no celular e orienta CPF e PIN no formulário', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    await route.fulfill({ json: { ok: true, rotas: [], paradas: [] } });
  });
  await page.goto('./transporte/');
  const abas = page.getByRole('tablist', { name: 'Seções disponíveis' });
  await expect(abas.locator('[tabindex="0"], [role="tab"]:not([tabindex])')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const tabsLayout = await abas.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { overflowX: cs.overflowX, scrollSnapType: cs.scrollSnapType };
  });
  expect(tabsLayout.overflowX).toBe('auto');
  expect(tabsLayout.scrollSnapType).toContain('x');
  const consulta = page.locator('#tabConsulta');
  expect(await consulta.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await consulta.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tabInscricao')).toBeFocused();
  await expect(consulta).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('#viewInscricao')).toBeVisible();
  await page.locator('#btnStep1Avancar').click();
  await expect(page.locator('#inscStep1Feedback')).toContainText('CPF inválido');
  await expect(page.locator('#inscCpfInput')).toBeFocused();
  await page.locator('#inscTipoFluxo').selectOption('RENOVACAO');
  await expect(page.locator('#btnStep1Avancar')).toHaveText('Entrar para renovar');
  await page.locator('#btnStep1Avancar').click();
  await expect(page.locator('#viewConta')).toBeVisible();
  await expect(page.locator('#authLoginFeedback')).toContainText('continuar a renovação');
  await page.getByRole('button', { name: 'Esqueci a Senha (PIN)' }).click();
  await page.locator('#btnSolicitarPin').click();
  await expect(page.locator('#authSolicitarFeedback')).toContainText('Informe seu CPF');
  await expect(page.locator('#authRecCpf')).toBeFocused();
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

    // 1. Brand mark Templo Olympos hidratado, pílula de semestre e card 24px
    await expect(page.locator('.portal-brand-badge svg')).toBeVisible();
    await expect(page.locator('#portalHeaderSemestrePill')).toContainText('2026.1');
    const cardRadius = await page.locator('#viewConsulta').evaluate((el) => getComputedStyle(el).borderRadius);
    expect(cardRadius).toBe('24px');

    // 2. Hero dinâmico acompanha a troca de abas
    await expect(page.locator('#portalHeroAccent')).toContainText('Inscrição & Protocolo');
    await page.click('#tabInscricao');
    await expect(page.locator('#portalHeroAccent')).toContainText('Vaga & Renovação');

    // 3. Stepper conectado marca Etapa 1 como 'done' ao avançar para Etapa 2
    await page.fill('#inscCpfInput', cpfAluno);
    await page.click('#btnStep1Avancar');
    await expect(page.locator('#inscStep2')).toBeVisible();
    await expect(page.locator('[data-step-indicator="1"]')).toHaveAttribute('data-step-state', 'done');
    await expect(page.locator('[data-step-indicator="2"]')).toHaveAttribute('data-step-state', 'active');

    // 4. Paridade cromática 60-30-10 & meta[name="theme-color"] + WCAG 2.2 AA em 3 temas (1280px e 360px)
    const themeExpectations = [
      { choice: 'light', bg: 'rgb(248, 249, 250)', meta: '#F8F9FA' },
      { choice: 'dark', bg: 'rgb(11, 13, 18)', meta: '#0B0D12' },
      { choice: 'high-contrast', bg: 'rgb(0, 0, 0)', meta: '#000000' },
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

    await page.click('#tabConta');
    const painelConta = page.locator('#viewConta');
    await expect(painelConta).toBeVisible();
    await painelConta.getByRole('button', { name: 'Esqueci a Senha (PIN)' }).click();
    await page.locator('#btnSolicitarPin').scrollIntoViewIfNeeded();
    await expect(page.locator('#btnSolicitarPin')).toBeInViewport();
    const excessoConta = await painelConta.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(excessoConta).toBeLessThanOrEqual(1);
    await page.click('#tabInscricao');

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      for (const item of themeExpectations) {
        await page.click(`[data-theme-choice="${item.choice}"]`);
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
