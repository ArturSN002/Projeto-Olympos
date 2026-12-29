import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

async function conferirLargura(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

test.beforeEach(async ({ page }) => {
  await setupOlymposE2EContext(page, { role: 'MODERADOR' });
});

test('Servidores distingue pessoas e vínculos, mantém a ordenação e exporta o resultado filtrado', async ({ page }) => {
  await page.addInitScript(() => {
    const registros = [
      { nome: 'Ana Lima', matricula: 'T01', ente: 'Natal', enteId: 'natal' },
      { nome: 'Ana Lima', matricula: 'T02', ente: 'Governo do RN', enteId: 'governo-rn' },
      { nome: 'Bruna Melo', matricula: 'T03', ente: 'Natal', enteId: 'natal' },
    ].map((v) => ({ ...v, cargo: 'Professor', cargaHoraria: 20, mesReferencia: '12/2026' }));
    const base = { obterTodos: () => registros, carregarBaseConsolidadaAsync: async () => {} };
    Object.defineProperty(window, 'OlymposServidores', { get: () => base, set: () => {}, configurable: true });
  });
  await page.goto('/#servidores');
  const linhas = page.locator('#tabelaServidoresGeralBody tr');
  await expect(linhas).toHaveCount(2);
  await expect(page.locator('#page-servidores .people-stats strong')).toHaveText(['3', '2', '1', '1']);
  const coluna = page.locator('#tabelaServidoresGeral th[data-sort-col="matricula"]');
  await coluna.getByRole('button').press('Enter');
  await coluna.getByRole('button').press('Enter');
  await expect(coluna).toHaveAttribute('aria-sort', 'descending');
  await expect(page.locator('#filtroOrdemServidoresSelect')).toHaveValue('matricula_desc');
  await expect(linhas.first()).toContainText('Bruna Melo');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.locator('#servidorBuscaInput').fill('Ana Lima');
  await expect(linhas).toHaveCount(1);
  await conferirLargura(page);
  await linhas.getByRole('button', { name: 'Dossiê de Ana Lima' }).click();
  await expect(page.locator('#modalDossieServidorNome')).toHaveText('Ana Lima');
  await page.locator('#closeModalDossieServidorBtn').click();
  const download = page.waitForEvent('download');
  await page.locator('#btnExportarServidoresJson').click();
  const lista = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(lista.map((item: { nome: string }) => item.nome)).toEqual(['Ana Lima']);
  await page.locator('#btnLimparBuscaServidores').click();
  await expect(linhas).toHaveCount(2);
  await page.locator('#servidoresActiveFilterChips').getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page.locator('#filtroOrdemServidoresSelect')).toHaveValue('nome_asc');
  await expect(linhas.first()).toContainText('Ana Lima');
  await expect(page.locator('#servidoresActiveFilterChips')).toBeHidden();
});

test('Permutas usa o catálogo carregado nos indicadores e nos filtros combinados', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.assign(window, { OLYMPOS_PERMUTAS_VIGENTES: { servidores: [
      { id: 'p1', ordem: 1, nome: 'Ana Lima', fluxo: 'CEDIDO_POR_CM', ente_parceiro: 'Natal', status_vigencia: 'VIGENTE' },
      { id: 'p2', ordem: 2, nome: 'Bruna Melo', fluxo: 'RECEBIDO_EM_CM', ente_parceiro: 'Natal', status_vigencia: 'A_RENOVAR' },
      { id: 'p3', ordem: 3, nome: 'Carlos Silva', fluxo: 'RECEBIDO_EM_CM', ente_parceiro: 'Extremoz', status_vigencia: 'CONCLUIDO' },
    ] } });
  });
  await page.goto('/#papiro-cadmo');
  const linhas = page.locator('.people-permutas tbody tr');
  await expect(linhas).toHaveCount(3);
  await expect(page.locator('#resultadoMatchingHera .people-stats strong')).toHaveText(['3', '1', '2', '2']);
  await expect(page.locator('#cadmoVigencia')).toContainText('A renovar (1)');
  await page.selectOption('#cadmoEnte', 'Natal');
  await expect(page.locator('#cadmoEnte')).toBeFocused();
  await expect(linhas).toHaveCount(2);
  await page.selectOption('#cadmoFluxo', 'RECEBIDO_EM_CM');
  await expect(linhas).toHaveCount(1);
  await expect(linhas).toContainText('Bruna Melo');
  await page.selectOption('#cadmoVigencia', 'CONCLUIDO');
  await expect(page.locator('#badgeTotalMatches')).toContainText('0 de 3');
  await page.locator('#cadmoLimparFiltros').click();
  await expect(linhas).toHaveCount(3);
  await conferirLargura(page);
  await page.locator('[data-cadmo-jump="painelPermutasCadmo"]').click();
  await expect(page.locator('#painelPermutasCadmo')).toBeFocused();
  await page.locator('#btnModoIntencaoPermuta').click();
  await expect(page.locator('#formPermutaCadmo')).toBeVisible();
  await conferirLargura(page);
  await page.locator('#btnModoConsultaServidor').click();
  await expect(page.locator('#formConsultaServidorCadmo')).toBeVisible();
  await page.locator('#heraCollapsibleHeader').press('Enter');
  await expect(page.locator('#heraCollapsibleBody')).toBeVisible();
  await page.locator('#btnToggleMapaCadmo').press('Enter');
  await expect(page.locator('#btnToggleMapaCadmo')).toHaveAttribute('aria-expanded', 'true');
});

test('PSS permite percorrer as oito abas no celular e alternar o assistente', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/#processos-seletivos');
  await expect(page.locator('#pssEditalSelect')).toContainText('001/2026');
  await expect(page.locator('#pssEditalStatusBadge')).not.toContainText('undefined');
  await expect(page.locator('#pssWizardHost')).toBeHidden();
  await page.locator('#btnPssToggleWizard').click();
  await expect(page.locator('#pssUi5Wizard')).toBeVisible();
  await expect(page.locator('#pssUi5Wizard [data-pss-step][selected] .pss-tip')).toHaveCount(1);
  const modulo = page.locator('#page-processos-seletivos');
  const fases: Array<{ step: string; count: number }> = [
    { step: 'editais', count: 1 },
    { step: 'mapeamento', count: 3 },
    { step: 'notas', count: 3 },
    { step: 'publicacoes', count: 1 },
  ];
  for (const fase of fases) {
    await page.locator(`[data-pss-step="${fase.step}"]`).click();
    await expect(page.locator('#pssUi5Wizard [data-pss-step][selected]')).toHaveAttribute('data-pss-step', fase.step);
    const tabsVisiveis = modulo.locator('#pssSubtabsNav .pss-subtab-btn:not(.is-outside-phase)');
    await expect(tabsVisiveis).toHaveCount(fase.count);
    await tabsVisiveis.first().focus();
    for (let i = 0; i < fase.count; i++) {
      if (i > 0) await page.keyboard.press('ArrowRight');
      await expect(tabsVisiveis.nth(i)).toBeFocused();
      await expect(tabsVisiveis.nth(i)).toHaveAttribute('aria-selected', 'true');
      await expect(modulo.getByRole('tabpanel')).toHaveCount(1);
      await expect(modulo.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', (await tabsVisiveis.nth(i).getAttribute('id')) || '');
      await conferirLargura(page);
    }
    await page.keyboard.press('Home');
    await expect(tabsVisiveis.first()).toBeFocused();
  }
  await page.locator('#btnPssToggleWizard').click();
  await expect(page.locator('#pssWizardHost')).toBeHidden();
  const btnRoteiro = page.locator('#btnPssVerRoteiro');
  await btnRoteiro.click();
  await expect(btnRoteiro).toHaveAttribute('aria-expanded', 'true');
  const roteiroPanel = page.locator('#pssRoteiroPanel');
  await expect(roteiroPanel).toBeVisible();
  const roteiroItems = roteiroPanel.locator('[data-roteiro-tab]');
  await expect(roteiroItems).toHaveCount(8);
  await roteiroItems.first().focus();
  await page.keyboard.press('End');
  await expect(roteiroItems.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(roteiroItems.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(roteiroPanel).toBeHidden();
  await expect(btnRoteiro).toBeFocused();
  await page.locator('#btnPssToggleNovoEdital').click();
  await expect(page.locator('#pssNewNumEdital')).toBeFocused();
  await conferirLargura(page);
  await page.locator('#btnPssToggleNovoEdital').click();
  await expect(page.locator('#pssNovoEditalForm')).toBeHidden();
});
