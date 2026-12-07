import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { selecionarSubtabAjustes, setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 25 — UI5 Web Components (Lazy + Ponte de Tema + 7 Sub-abas)', () => {
  test('renderiza <ui5-tabcontainer> com as 7 sub-abas em #configuracoes, alterna temas UI5 e mantém WCAG 2.2 AA', async ({ page }) => {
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
    await expect(tabsContainer.locator('ui5-tab')).toHaveCount(7);
    const hasUi5FontFaceStyle = await page.evaluate(() => {
      const hasDomStyle = document.querySelector('style[data-ui5-font-face]') !== null;
      const hasAdoptedStyle = (document.adoptedStyleSheets || []).some(
        (sheet) => (sheet as { _ui5StyleId?: string })._ui5StyleId === 'data-ui5-font-face',
      );
      return hasDomStyle || hasAdoptedStyle;
    });
    expect(hasUi5FontFaceStyle).toBe(false);

    // Verifica alternância nas sub-abas via UI5 TabContainer (strip + popover Mais)
    await selecionarSubtabAjustes(page, /Aparência/i);
    await expect(page.locator('#subpaneAjustesAparencia')).toBeVisible();

    await selecionarSubtabAjustes(page, /Automações/i);
    await expect(page.locator('#subpaneAjustesAutomacoes')).toBeVisible();

    await selecionarSubtabAjustes(page, /Usuários/i);
    await expect(page.locator('#subpaneAjustesUsuarios')).toBeVisible();

    await selecionarSubtabAjustes(page, /Conectividade/i);
    await expect(page.locator('#subpaneAjustesConexao')).toBeVisible();

    // Sincronização Claro -> Escuro -> Alto Contraste
    const initialTheme = await page.evaluate(() => (window as any).OlymposUi5Bridge?.getActiveTheme?.());
    expect(initialTheme).toBe('sap_horizon');

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await expect
      .poll(() => page.evaluate(() => (window as any).OlymposUi5Bridge?.getActiveTheme?.()))
      .toBe('sap_horizon_dark');

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-contrast', 'high');
    });
    await expect
      .poll(() => page.evaluate(() => (window as any).OlymposUi5Bridge?.getActiveTheme?.()))
      .toBe('sap_horizon_hcb');

    // Validar CSP antes da auditoria AxeBuilder, pois o axe-core faz fetch() nas stylesheets externas do Google Fonts
    expect(cspErrors).toEqual([]);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blockers = axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(
      blockers,
      `Violações WCAG 2.2 AA em UI5 TabContainer: ${JSON.stringify(blockers.map((b) => b.id))}`,
    ).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renderiza <ui5-timeline> em #auditoria ao alternar para Linha do Tempo sem erros', async ({ page }) => {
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
    await expect(page.locator('#auditoriaUi5Timeline ui5-timeline-item').first()).toBeAttached();
    expect(cspErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renderiza <ui5-wizard> em PSS, <ui5-multi-combobox> em Escolas e <ui5-illustrated-message> em Busca/Oráculo', async ({ page }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|violates/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });

    await setupOlymposE2EContext(page);

    // Wizard em Processos Seletivos
    await page.goto('/#processos-seletivos');
    const wizard = page.locator('#pssUi5Wizard');
    await expect(wizard).toBeVisible();
    await expect(wizard.locator('ui5-wizard-step')).toHaveCount(4);

    // MultiComboBox em Escolas
    await page.goto('/#escolas');
    const mcb = page.locator('#escolaFiltroSegmentosUi5');
    await expect(mcb).toBeVisible();
    await expect(mcb.locator('ui5-mcb-item')).toHaveCount(7);

    // IllustratedMessage em Oráculo e Busca
    await page.goto('/#oraculo');
    await expect(page.locator('#oraculoUi5InitialState')).toBeVisible();

    await page.goto('/#busca');
    await expect(page.locator('#page-busca')).toBeVisible();
    await page.fill('#pageBuscaInput', 'xyz_inexistente_onda25');
    await page.click('#pageBuscaExecBtn');
    await expect(page.locator('#buscaUi5EmptyState')).toBeVisible();
    expect(cspErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
