import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { read } from 'xlsx';
import { setupOlymposE2EContext } from './helpers/olymposMock';

async function conferirLargura(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

test.beforeEach(async ({ page }) => {
  await setupOlymposE2EContext(page, { role: 'MODERADOR' });
});

test('Ofícios mantém o texto e transfere o foco ao consultar protocolos e acervo no celular', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/#oficios');
  const assunto = page.locator('#oficioAssuntoInput');
  const editor = page.locator('#oficioRichEditorSurface .ProseMirror');
  await assunto.fill('Reunião');
  await editor.fill('Texto do rascunho');
  for (const [atalho, secao] of [
    ['#btnIrProtocolosEntrada', '#oficiosProtocolosCard'],
    ['#btnIrAcervoOficios', '#oficiosAcervoCard'],
  ]) {
    await page.locator(atalho).click();
    await expect(page.locator(secao)).toBeFocused();
    await expect(assunto).toHaveValue('Reunião');
    await expect(editor).toContainText('Texto do rascunho');
    await conferirLargura(page);
  }
});

test('Portarias mantém um único painel aberto ao entrar e sair da importação pelo teclado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#portarias');
  const modulo = page.locator('#page-portarias');
  await modulo.getByRole('tab', { name: 'Importar lista' }).click();
  await expect(modulo.locator('#portariasBatchImporterRoot .batch-dropzone')).toBeVisible();
  for (const [tecla, sufixo] of [
    ['Home', 'Lote'], ['ArrowRight', 'Licencas'], ['ArrowRight', 'Acervo'], ['End', 'LoteInteligente'],
  ]) {
    await page.keyboard.press(tecla);
    const ativa = modulo.getByRole('tab', { selected: true });
    await expect(ativa).toBeFocused();
    await expect(ativa).toHaveAttribute('aria-controls', 'subpanePortarias' + sufixo);
    await expect(modulo.getByRole('tabpanel')).toHaveCount(1);
    await expect(modulo.locator('#subpanePortarias' + sufixo)).toBeVisible();
    await conferirLargura(page);
  }
});

test('Certificados sincroniza a ordem da coluna com o seletor do celular', async ({ page }) => {
  await page.route('**/functions/v1/gas-gateway', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const { action } = route.request().postDataJSON();
    if (action === 'certificados_catalogo') {
      return route.fulfill({ json: { ok: true, planilhas: [{ id: 'teste', nome: 'Formação', abas: ['Turma'] }] } });
    }
    if (action === 'certificados_listar_participantes') {
      return route.fulfill({ json: { ok: true, participantes: [
        { linha: 2, nome: 'Marina', email: 'marina@example.org' },
        { linha: 3, nome: 'Ana', email: 'ana@example.org' },
      ] } });
    }
    return route.fallback();
  });
  await page.goto('/#certificados');
  const primeira = page.locator('#liraTabelaParticipantesBody tr').first();
  const coluna = page.locator('th[data-lira-sort="nome"]');
  const ordem = page.locator('#liraSortParticipantesSelect');
  await expect(primeira).toContainText('Marina');
  await coluna.getByRole('button').press('Enter');
  await expect(primeira).toContainText('Ana');
  await expect(ordem).toHaveValue('nome_asc');
  await expect(coluna).toHaveAttribute('aria-sort', 'ascending');
  await page.setViewportSize({ width: 390, height: 844 });
  await ordem.selectOption('nome_desc');
  await expect(primeira).toContainText('Marina');
  await expect(coluna).toHaveAttribute('aria-sort', 'descending');
  await conferirLargura(page);
});

test('Relatórios exporta a competência exibida até a geração do novo período', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00-03:00'));
  await page.route('**/rest/v1/rpc/rpc_relatorio_executivo_mensal', (route) =>
    route.fulfill({ json: { oficios_total: route.request().postDataJSON().p_mes === 12 ? 8 : 5,
      portarias_total: 0, licencas_total: 0, pendencias_recebidas: 0, pendencias_resolvidas: 0, femurn_total: 0 } }),
  );
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/#relatorios');
  const aviso = page.locator('#relatoriosAvisoCompetencia');
  const periodo = page.locator('#relatoriosCompetenciaBadge');
  const conferirPlanilha = async (competencia: string, total: number) => {
    const download = page.waitForEvent('download');
    await page.locator('#btnExportarRelatorioXlsx').click();
    const arquivo = await download;
    const planilha = read(await readFile(await arquivo.path()), { type: 'buffer' });
    expect(planilha.SheetNames).toHaveLength(4);
    expect(planilha.Sheets.Resumo.B2.v).toBe(competencia);
    expect(Number(planilha.Sheets.Resumo.B3.v)).toBe(total);
  };
  await expect(periodo).toContainText('12/2026');
  const filtros = page.locator('.relatorios-filters-group select');
  const espaco = await filtros.evaluateAll(([ano, mes]) =>
    mes.getBoundingClientRect().left - ano.getBoundingClientRect().right,
  );
  expect(espaco).toBeGreaterThan(0);
  await page.selectOption('#relatoriosMesSelect', '11');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('12/2026');
  await conferirLargura(page);
  await conferirPlanilha('12/2026', 8);
  await page.locator('#btnGerarRelatorioMensal').click();
  await expect(periodo).toContainText('11/2026');
  await expect(aviso).toBeHidden();
  await conferirPlanilha('11/2026', 5);
});

test('Relatórios distingue totais zero de resposta parcial e bloqueia exportação antiga', async ({ page }) => {
  let parcial = false;
  await page.route('**/rest/v1/rpc/rpc_relatorio_executivo_mensal', route => route.fulfill({
    json: parcial ? { oficios_total: 8 } : {
      ok: true, documentos: { total_oficios: 0, total_portarias: 0 }, licencas: { total: 0 },
      pendencias: { recebidas: 0, resolvidas: 0, sla_medio_minutos: null }, publicacoes_diario: { total: 0 }
    }
  }));
  await page.goto('/#relatorios');
  await expect(page.locator('#kpiRelPendenciasSub')).toContainText('Sem pendências');
  await expect(page.locator('#btnExportarRelatorioXlsx')).toBeEnabled();
  parcial = true;
  await page.locator('#btnGerarRelatorioMensal').click();
  await expect(page.locator('#relatoriosStatusBanner')).toContainText('Dados incompletos');
  await expect(page.locator('#relatoriosKpiGrid')).toBeHidden();
  await expect(page.locator('#btnExportarRelatorioXlsx')).toBeDisabled();
  await expect(page.locator('#btnExportarRelatorioPdf')).toBeDisabled();
});

test('Relatórios rejeita leitura direta truncada e recupera a consulta completa', async ({ page }) => {
  let truncada = true;
  await page.route('**/rest/v1/rpc/rpc_relatorio_executivo_mensal', route =>
    route.fulfill({ status: 503, json: { message: 'Indisponível' } }));
  for (const tabela of ['documentos_emitidos', 'pendencias_solicitacoes', 'licencas', 'publicacoes_diario']) {
    await page.route('**/rest/v1/' + tabela + '*', route => route.fulfill({
      headers: { 'access-control-expose-headers': 'Content-Range', 'content-range': truncada && tabela === 'licencas' ? '*/1' : '*/0' },
      json: []
    }));
  }
  await page.goto('/#relatorios');
  await expect(page.locator('#relatoriosStatusBanner')).toContainText('Dados incompletos');
  await expect(page.locator('#btnExportarRelatorioXlsx')).toBeDisabled();
  truncada = false;
  await page.locator('#btnGerarRelatorioMensal').click();
  await expect(page.locator('#relatoriosStatusBanner')).toContainText('consulta direta');
  await expect(page.locator('#kpiRelPendenciasSub')).toContainText('Sem pendências');
});
