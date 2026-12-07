import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda 23 — UI Components Lazy (Vanilla Calendar Pro, SortableJS, Chart.js, Floating UI, Tom Select)', () => {
  test('renderiza Vanilla Calendar Pro em #calendario, alterna visões e preserva 203 dias LDB', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await setupOlymposE2EContext(page);
    await page.goto('/#calendario');

    await expect(page.locator('#calKpiDiasLetivos')).toHaveText('203');
    const vcMount = page.locator('#vanillaCalendarMount');
    await expect(vcMount.locator('[data-vc="calendar"]')).toBeVisible();
    await expect(vcMount.locator('[data-vc="dates"]').first()).toBeVisible();

    await page.click('#calVcViewToolbar [data-vc-view="multiple"]');
    await expect(vcMount.locator('[data-vc="dates"]')).toHaveCount(2);

    await page.click('#calVcViewToolbar [data-vc-view="year"]');
    await expect(vcMount.locator('[data-vc="years"]')).toBeVisible();

    await page.click('#calVcViewToolbar [data-vc-view="default"]');
    await expect(vcMount.locator('[data-vc="dates"]')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('aplica Tom Select pesquisável no filtro de setores do Calendário', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#calendario');

    const tsControl = page.locator('.cal-sector-filter-wrap .ts-wrapper .ts-control');
    await expect(tsControl).toBeVisible();
  });

  test('renderiza gráficos Chart.js em Relatórios e na Central Executiva da Visão Geral', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    const execCanvas = page.locator('#execSlaChartWrap canvas');
    await expect(execCanvas).toBeVisible();
    const execCardBox = await page.locator('.exec-gabinete-card').boundingBox();
    expect(execCardBox).not.toBeNull();
    expect(execCardBox!.height).toBeLessThan(280);

    await page.route('**/rest/v1/rpc/rpc_relatorio_executivo_mensal', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          competencia: '2026-12',
          ano: 2026,
          mes: 12,
          oficios_total: 12,
          portarias_total: 5,
          licencas_total: 2,
          pendencias_recebidas: 8,
          pendencias_resolvidas: 6,
          pendencias_abertas: 2,
          sla_medio_minutos: 45,
          femurn_total: 4,
          portarias_por_subcategoria: [
            { subcategoria: 'LICENCA_PREMIO', total: 3 },
            { subcategoria: 'DESIGNACAO', total: 2 },
          ],
          licencas_por_tipo: [{ subcategoria: 'LICENCA_PREMIO', total: 2 }],
          pendencias_por_setor: [
            { setor: 'RH', recebidas: 5, resolvidas: 4 },
            { setor: 'GABINETE', recebidas: 3, resolvidas: 2 },
          ],
          femurn_por_tipo: [{ tipo: 'PORTARIA', total: 4 }],
        }),
      });
    });

    await page.goto('/#relatorios');
    await expect(page.locator('#relatoriosChartPortariasSvgWrap canvas')).toBeVisible();
    await expect(page.locator('#relatoriosChartPendenciasSetorSvgWrap canvas')).toBeVisible();
  });

  test('monta Kanban com colunas SortableJS em #chamados e abre dropdowns com Floating UI', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    const firstDropdownTrigger = page.locator('.nav-dropdown-trigger').first();
    await firstDropdownTrigger.click();
    const openMenu = page.locator('.nav-dropdown.open .dropdown-menu').first();
    await expect(openMenu).toBeVisible();
    await expect(openMenu).toHaveClass(/is-floating-positioned/);
    await page.keyboard.press('Escape');

    await page.goto('/#chamados');
    await page.click('#btnChamadosViewKanban');
    await expect(page.locator('#chamadosKanbanRoot .kanban-column-body[data-kanban-dropzone]')).toHaveCount(4);
  });
});
