import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { selecionarSubtabAjustes, setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Fase 4 — Primitivos Nativos DS v2 (Zero SAP UI5, 3 Temas & WCAG 2.2 AA)', () => {
  test('renderiza abas nativas com 7 sub-abas em #configuracoes, navega por teclado, alterna 3 temas e mantém WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|violates/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#configuracoes');

    const tabsContainer = page.locator('#configSubtabsUi5');
    await expect(tabsContainer).toBeVisible();
    await expect(tabsContainer.locator('[role="tab"]')).toHaveCount(7);
    await expect(page.locator('ui5-tabcontainer, ui5-tab')).toHaveCount(0);

    const hasUi5FontFaceStyle = await page.evaluate(() => {
      const hasDomStyle = document.querySelector('style[data-ui5-font-face]') !== null;
      const hasAdoptedStyle = (document.adoptedStyleSheets || []).some(
        (sheet) => (sheet as { _ui5StyleId?: string })._ui5StyleId === 'data-ui5-font-face',
      );
      return hasDomStyle || hasAdoptedStyle;
    });
    expect(hasUi5FontFaceStyle).toBe(false);

    await selecionarSubtabAjustes(page, /Aparência/i);
    await expect(page.locator('#subpaneAjustesAparencia')).toBeVisible();

    await selecionarSubtabAjustes(page, /Automações/i);
    await expect(page.locator('#subpaneAjustesAutomacoes')).toBeVisible();

    await selecionarSubtabAjustes(page, /Usuários/i);
    await expect(page.locator('#subpaneAjustesUsuarios')).toBeVisible();

    await tabsContainer.locator('#subtabBtnAjustesConexao').focus();
    await page.keyboard.press('End');
    await expect(tabsContainer.locator('#subtabBtnAjustesAuditoria')).toBeFocused();
    await expect(tabsContainer.locator('#subtabBtnAjustesAuditoria')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tabsContainer.locator('#subtabBtnAjustesConexao')).toBeFocused();
    await expect(page.locator('#subpaneAjustesConexao')).toBeVisible();

    // Validar CSP antes do AxeBuilder, pois o axe-core faz fetch() nas stylesheets externas do Google Fonts
    expect(cspErrors).toEqual([]);

    for (const [theme, contrast] of [
      ['light', ''],
      ['dark', ''],
      ['dark', 'high'],
    ] as const) {
      await page.evaluate(
        ([t, c]) => {
          document.documentElement.setAttribute('data-theme', t);
          if (c) document.documentElement.setAttribute('data-contrast', c);
          else document.documentElement.removeAttribute('data-contrast');
        },
        [theme, contrast],
      );
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(
        blockers,
        `Violações WCAG 2.2 AA (${theme}/${contrast || 'normal'}): ${JSON.stringify(blockers.map((b) => b.id))}`,
      ).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('renderiza timeline semântica nativa em #auditoria ao alternar para Linha do Tempo sem erros', async ({ page }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|violates/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#auditoria');

    const btnTimeline = page.locator('#btnAuditoriaModoTimeline');
    await expect(btnTimeline).toBeVisible();
    await btnTimeline.click();

    await expect(page.locator('#auditoriaTimelineHost')).toBeVisible();
    await expect(page.locator('#auditoriaUi5Timeline [data-timeline-item="true"]').first()).toBeVisible();
    await expect(page.locator('ui5-timeline, ui5-timeline-item')).toHaveCount(0);
    expect(cspErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renderiza stepper nativo em PSS, multi-select filtrável em Escolas e estados vazios nativos em Busca/Oráculo', async ({ page }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|violates/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });

    await setupOlymposE2EContext(page);

    // Stepper em Processos Seletivos
    await page.goto('/#processos-seletivos');
    const wizard = page.locator('#pssUi5Wizard');
    await expect(wizard).toBeVisible();
    await expect(wizard.locator('[data-pss-step]')).toHaveCount(4);
    await expect(page.locator('ui5-wizard, ui5-wizard-step')).toHaveCount(0);

    // Multi-select em Escolas + filtragem real
    await page.goto('/#escolas');
    const multiSelect = page.locator('#escolaFiltroSegmentosUi5');
    await expect(multiSelect).toBeVisible();
    await expect(multiSelect.locator('input[data-mcb-item="true"]')).toHaveCount(7);
    await expect(page.locator('ui5-multi-combobox')).toHaveCount(0);
    await multiSelect.locator('summary').click();
    await multiSelect.locator('input[value="Ed. Infantil"]').check();
    await expect(multiSelect.locator('.ol-multiselect-label')).toHaveText('Ed. Infantil');
    await page.keyboard.press('Escape');
    await expect(multiSelect).not.toHaveAttribute('open', '');

    // Estados vazios nativos em Oráculo e Busca
    await page.goto('/#oraculo');
    await expect(page.locator('#oraculoUi5InitialState')).toBeVisible();
    await expect(page.locator('ui5-illustrated-message')).toHaveCount(0);

    await page.goto('/#busca');
    await expect(page.locator('#page-busca')).toBeVisible();
    await page.fill('#pageBuscaInput', 'xyz_inexistente_fase4');
    await page.click('#pageBuscaExecBtn');
    await expect(page.locator('#buscaUi5EmptyState')).toBeVisible();
    await expect(page.locator('ui5-illustrated-message')).toHaveCount(0);

    expect(cspErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
