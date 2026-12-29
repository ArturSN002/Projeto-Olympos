import { expect, test, type Page } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

async function mockPortalTransporte(page: Page, comEstudante: boolean) {
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    const body = (route.request().postDataJSON() || {}) as { action?: string };
    if (body.action === 'getListsInscricao') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          semestreAtual: { id: 'sem-1', codigo: '2026_2', label: '2026.2' },
          rotas: [],
          paradas: [],
        }),
      });
      return;
    }
    if (body.action === 'getMural') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, avisos: [] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  if (comEstudante) {
    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = (route.request().postDataJSON() || {}) as { action?: string };
      if (body.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            conta: {
              id: 'conta-est-f224',
              papel: 'ESTUDANTE',
              estudanteId: 'est-f224-1',
              identificadorMascarado: '***.333.444-**',
              nomeExibicao: 'Estudante Sintético F22.4',
              primeiroAcesso: false,
            },
            resumoInscricao: null,
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.addInitScript(() => {
      const sess = {
        token: 'tok-est-sintetico-f224',
        expiraEm: new Date(Date.now() + 86_400_000).toISOString(),
        conta: {
          id: 'conta-est-f224',
          papel: 'ESTUDANTE',
          estudanteId: 'est-f224-1',
          identificadorMascarado: '***.333.444-**',
          nomeExibicao: 'Estudante Sintético F22.4',
          primeiroAcesso: false,
        },
      };
      sessionStorage.setItem('olympos_transporte_sessao_v1', JSON.stringify(sess));
      localStorage.setItem('olympos_transporte_sessao_v1', JSON.stringify(sess));
    });
  }
}

test.describe('Onda F22.4 — QA-07, QA-08 e QA-09', () => {
  test('QA-07: PSS alinha abas visíveis, anunciadas e teclado nas 4 fases em 360px e 1363px (assistente aberto e recolhido)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, { role: 'MODERADOR' });

    const fases: Array<{ step: string; tabInicial: string; count: number }> = [
      { step: 'editais', tabInicial: 'editais', count: 1 },
      { step: 'mapeamento', tabInicial: 'mapeamento', count: 3 },
      { step: 'notas', tabInicial: 'notas', count: 3 },
      { step: 'publicacoes', tabInicial: 'publicacoes', count: 1 },
    ];

    for (const vp of [
      { width: 360, height: 844 },
      { width: 1363, height: 936 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/#processos-seletivos');
      await expect(page.locator('#pssEditalSelect')).toContainText('001/2026');

      for (const modoAssistente of ['aberto', 'recolhido'] as const) {
        const host = page.locator('#pssWizardHost');
        const visivelAgora = await host.isVisible();
        if (modoAssistente === 'aberto' && !visivelAgora) {
          await page.click('#btnPssToggleWizard');
          await expect(host).toBeVisible();
        } else if (modoAssistente === 'recolhido' && visivelAgora) {
          await page.click('#btnPssToggleWizard');
          await expect(host).toBeHidden();
        }

        for (const fase of fases) {
          if (modoAssistente === 'aberto') {
            await page.click(`#pssUi5Wizard [data-pss-step="${fase.step}"]`);
          } else {
            await page.click('#btnPssVerRoteiro');
            await expect(page.locator('#pssRoteiroPanel')).toBeVisible();
            await page.click(`#pssRoteiroPanel [data-roteiro-tab="${fase.tabInicial}"]`);
          }

          const todasVisiveis = await page.evaluate(() => {
            const nav = document.getElementById('pssSubtabsNav');
            if (!nav) return [];
            return Array.from(nav.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
              .filter((el) => {
                const st = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return !el.hidden && st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
              })
              .map((el) => el.id);
          });

          expect(
            todasVisiveis.length,
            `vp=${vp.width} assistente=${modoAssistente} fase=${fase.step}: abas visíveis (${todasVisiveis.join(',')})`,
          ).toBe(fase.count);

          const tabs = page.locator('#pssSubtabsNav [role="tab"]:visible');
          await expect(tabs).toHaveCount(fase.count);

          // Foco e navegação por setas (incluindo retorno circular), Home, End, Enter
          await tabs.first().focus();
          await expect(tabs.first()).toBeFocused();
          for (let i = 0; i < fase.count; i++) {
            if (i > 0) await page.keyboard.press('ArrowRight');
            const tab = tabs.nth(i);
            await expect(tab).toBeFocused();
            await expect(tab).toHaveAttribute('aria-selected', 'true');
            const panelId = (await tab.getAttribute('aria-controls')) || '';
            const tabId = (await tab.getAttribute('id')) || '';
            const panel = page.locator(`#${panelId}`);
            await expect(panel).toBeVisible();
            await expect(panel).toHaveAttribute('aria-labelledby', tabId);
          }
          // Retorno circular direita -> primeira
          await page.keyboard.press('ArrowRight');
          await expect(tabs.first()).toBeFocused();
          // Retorno circular esquerda -> última
          await page.keyboard.press('ArrowLeft');
          await expect(tabs.last()).toBeFocused();
          await page.keyboard.press('Home');
          await expect(tabs.first()).toBeFocused();
          await page.keyboard.press('End');
          await expect(tabs.last()).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
        }
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('QA-08: dropdowns Estudante e Inscrições no cabeçalho e menu móvel (visitante e estudante sintético)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const comEstudante of [false, true]) {
      const ctx = await page.context().browser()!.newContext({ baseURL: 'http://127.0.0.1:4173' });
      const p = await ctx.newPage();
      p.on('pageerror', (err) => pageErrors.push(err.message));
      await mockPortalTransporte(p, comEstudante);

      // Desktop / cabeçalho (1363×936)
      await p.setViewportSize({ width: 1363, height: 936 });
      await p.goto('/transporte/');
      await expect(p.locator('#btnDropdownEstudante')).toBeVisible();

      // Fechado: Tab pula opções ocultas
      await expect(p.locator('#menuDropdownEstudante')).toBeHidden();
      await expect(p.locator('#menuDropdownInscricoes')).toBeHidden();
      await p.locator('#btnDropdownEstudante').focus();
      await p.keyboard.press('Tab');
      await expect(p.locator('#btnDropdownInscricoes')).toBeFocused();
      await p.keyboard.press('Tab');
      await expect(p.locator('#tabCartorio')).toBeFocused();

      // Abrir Estudante com ArrowDown, navegar com ArrowDown/Up/Home/End e fechar com Escape
      await p.locator('#btnDropdownEstudante').focus();
      await p.keyboard.press('ArrowDown');
      await expect(p.locator('#btnDropdownEstudante')).toHaveAttribute('aria-expanded', 'true');
      await expect(p.locator('#tabConsulta')).toBeFocused();
      await p.keyboard.press('ArrowDown');
      await expect(p.locator('#tabConta')).toBeFocused();
      await p.keyboard.press('End');
      await expect(p.locator('#tabCarteira')).toBeFocused();
      await p.keyboard.press('Home');
      await expect(p.locator('#tabConsulta')).toBeFocused();
      await p.keyboard.press('Escape');
      await expect(p.locator('#btnDropdownEstudante')).toHaveAttribute('aria-expanded', 'false');
      await expect(p.locator('#btnDropdownEstudante')).toBeFocused();

      // Abrir Estudante e sair com Tab -> fecha automaticamente
      await p.locator('#btnDropdownEstudante').click();
      await expect(p.locator('#btnDropdownEstudante')).toHaveAttribute('aria-expanded', 'true');
      await p.keyboard.press('Tab');
      await expect(p.locator('#tabConsulta')).toBeFocused();
      await p.keyboard.press('Tab');
      await expect(p.locator('#tabConta')).toBeFocused();
      await p.keyboard.press('Tab');
      await expect(p.locator('#tabCarteira')).toBeFocused();
      await p.keyboard.press('Tab');
      await expect(p.locator('#btnDropdownInscricoes')).toBeFocused();
      await expect(p.locator('#btnDropdownEstudante')).toHaveAttribute('aria-expanded', 'false');

      // Abrir Inscrições, selecionar Substituir anexos por mouse/clique -> fecha e abre #viewResgate
      await p.locator('#btnDropdownInscricoes').click();
      await expect(p.locator('#btnDropdownInscricoes')).toHaveAttribute('aria-expanded', 'true');
      await p.locator('#tabResgate').click();
      await expect(p.locator('#viewResgate')).toBeVisible();
      await expect(p.locator('#btnDropdownInscricoes')).toHaveAttribute('aria-expanded', 'false');

      // Mobile / gaveta lateral (360×844)
      await p.setViewportSize({ width: 360, height: 844 });
      await p.click('#portalMobileMenuBtn');
      const sidebar = p.locator('#portalMobileSidebar');
      await expect(sidebar).toHaveAttribute('aria-hidden', 'false');

      const trigEst = sidebar.locator('#portalMobileDropdownEstudante > .portal-nav-dropdown-trigger');
      const menuEst = sidebar.locator('#portalMobileMenuEstudante');
      await trigEst.click();
      await expect(trigEst).toHaveAttribute('aria-expanded', 'true');
      await expect(menuEst).toBeVisible();

      // Escape fecha primeiro o submenu devolvendo foco ao acionador, mantendo drawer aberto
      await p.keyboard.press('ArrowDown');
      await expect(menuEst.locator('[data-portal-tab="consulta"]')).toBeFocused();
      await p.keyboard.press('Escape');
      await expect(trigEst).toHaveAttribute('aria-expanded', 'false');
      await expect(trigEst).toBeFocused();
      await expect(sidebar).toHaveAttribute('aria-hidden', 'false');

      // Segundo Escape fecha o drawer devolvendo foco ao #portalMobileMenuBtn
      await p.keyboard.press('Escape');
      await expect(sidebar).toHaveAttribute('aria-hidden', 'true');
      await expect(p.locator('#portalMobileMenuBtn')).toBeFocused();

      // Selecionar item no submenu Inscrições fecha drawer e navega
      await p.click('#portalMobileMenuBtn');
      const trigInsc = sidebar.locator('#portalMobileDropdownInscricoes > .portal-nav-dropdown-trigger');
      // Como a página atual (#resgate) pertence a Inscrições, o submenu pode já iniciar expandido
      if ((await trigInsc.getAttribute('aria-expanded')) !== 'true') {
        await trigInsc.click();
      }
      await expect(trigInsc).toHaveAttribute('aria-expanded', 'true');
      await sidebar.locator('#portalMobileMenuInscricoes [data-portal-tab="inscricao"]').click();
      await expect(sidebar).toHaveAttribute('aria-hidden', 'true');
      await expect(p.locator('#viewInscricao')).toBeVisible();

      await ctx.close();
    }

    expect(pageErrors).toEqual([]);
  });

  test('QA-09: Tour guiado tem botão acessível "Fechar", Escape na 1ª e 5ª etapas, Concluir por teclado e retorno de foco', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, { authenticated: false });
    await page.setViewportSize({ width: 1363, height: 936 });
    await page.goto('/#visao-geral');
    await expect(page.locator('#btnConhecerPortal')).toBeVisible();

    const abrirTour = async () => {
      const btn = page.locator('#btnConhecerPortal');
      await btn.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.driver-popover')).toBeVisible();
    };

    const fecharBtn = page.locator('.driver-popover-close-btn');

    // 1. Nome acessível "Fechar" + clique na 1ª etapa retorna foco
    await abrirTour();
    await expect(fecharBtn).toHaveAttribute('aria-label', 'Fechar');
    await fecharBtn.click();
    await expect(page.locator('.driver-popover')).toBeHidden();
    await expect(page.locator('#btnConhecerPortal')).toBeFocused();

    // 2. Escape na 1ª etapa retorna foco
    await abrirTour();
    await page.keyboard.press('Escape');
    await expect(page.locator('.driver-popover')).toBeHidden();
    await expect(page.locator('#btnConhecerPortal')).toBeFocused();

    // 3. Avançar até a 5ª etapa (ou última) e fechar pelo botão Fechar
    const avancarAte5 = async () => {
      for (let step = 1; step < 5; step++) {
        const nextBtn = page.locator('.driver-popover-next-btn');
        const txt = ((await nextBtn.textContent()) || '').trim();
        if (/concluir/i.test(txt)) break;
        await nextBtn.click();
      }
    };

    await abrirTour();
    await avancarAte5();
    await fecharBtn.click();
    await expect(page.locator('.driver-popover')).toBeHidden();
    await expect(page.locator('#btnConhecerPortal')).toBeFocused();

    // 4. Escape na 5ª etapa retorna foco
    await abrirTour();
    await avancarAte5();
    await page.keyboard.press('Escape');
    await expect(page.locator('.driver-popover')).toBeHidden();
    await expect(page.locator('#btnConhecerPortal')).toBeFocused();

    // 5. Concluir integralmente por teclado
    await abrirTour();
    for (let i = 0; i < 8; i++) {
      const nextBtn = page.locator('.driver-popover-next-btn');
      const txt = ((await nextBtn.textContent()) || '').trim();
      await nextBtn.focus();
      await page.keyboard.press('Enter');
      if (/concluir/i.test(txt)) break;
    }
    await expect(page.locator('.driver-popover')).toBeHidden();
    await expect(page.locator('#btnConhecerPortal')).toBeFocused();

    // 6. Se acionador saiu da página durante o tour, foco vai para destino contextual visível (não BODY)
    await abrirTour();
    await page.evaluate(() => {
      window.OlymposRouter?.navegarPara?.('diario-oficial');
    });
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.driver-popover')).toBeHidden();
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName || 'NONE');
    expect(focusedTag).not.toBe('BODY');
    expect(focusedTag).not.toBe('HTML');

    expect(pageErrors).toEqual([]);
  });
});
