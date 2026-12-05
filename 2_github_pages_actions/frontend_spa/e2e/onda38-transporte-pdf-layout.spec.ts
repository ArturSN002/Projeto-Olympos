import { expect, test, type Page, type Request } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { setupOlymposE2EContext } from './helpers/olymposMock';

async function abrirDossie(page: Page): Promise<void> {
  await setupOlymposE2EContext(page, {
    role: 'PEDAGOGICO_EVENTOS',
    setorCodigo: 'TRANSPORTE_ESCOLAR',
    cargoSetor: 'ENCARREGADO',
  });
  await page.goto('./#transporte');
  await page.getByRole('tab', { name: /Auditoria/ }).click();
  await page.locator('.transp-btn-abrir-auditoria').click();
  await page.locator('#transpAudMotivoRevelacao').fill('Conferência de um documento sintético.');
  await page.locator('#btnTranspAudRevelar').click();
  await expect(page.locator('.transp-btn-ver-drive')).toBeVisible();
}

test('oferece PDF autorizado com CSP ativa e encerra a URL temporária ao fechar o dossiê', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      if (event.effectiveDirective === 'frame-src') document.documentElement.dataset.frameBlocked = 'true';
    });
    const criar = URL.createObjectURL.bind(URL);
    const revogar = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (conteudo) => {
      const url = criar(conteudo);
      if (conteudo instanceof Blob && conteudo.type === 'application/pdf') {
        document.documentElement.dataset.pdfBytes = String(conteudo.size);
        document.documentElement.dataset.pdfUrl = url;
      }
      return url;
    };
    URL.revokeObjectURL = (url) => {
      revogar(url);
      if (url === document.documentElement.dataset.pdfUrl) {
        document.documentElement.dataset.pdfRevogado = 'true';
      }
    };
  });
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Documento de homologação');
  const bytes = await pdf.save();
  const base64 = Buffer.from(bytes).toString('base64');
  await abrirDossie(page);
  await page.route('**/functions/v1/gas-gateway', async (route) => {
    if (route.request().method() !== 'POST' || route.request().postDataJSON()?.action !== 'transporte_drive_ler_base64') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      json: { ok: true, nomeArquivo: 'comprovante.pdf', mimeType: 'application/pdf', base64 },
      headers: { 'access-control-allow-origin': '*' },
    });
  });

  await page.locator('.transp-btn-ver-drive').click();
  const frame = page.locator('#transpDriveViewerPane iframe');
  const abrir = page.getByRole('link', { name: 'Abrir PDF em nova aba' });
  await expect(abrir).toHaveAttribute('href', /^blob:/);
  await expect(abrir).toHaveAttribute('target', '_blank');
  const blobUrl = (await abrir.getAttribute('href'))!;
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]'))
    .toHaveAttribute('content', /(?:^|;)\s*frame-src\s+[^;]*\bblob:/);
  const usaLeitorExterno = await page.evaluate(() => navigator.pdfViewerEnabled === false || navigator.userAgent.includes('iPhone'));
  if (!usaLeitorExterno) {
    await expect(frame).toBeVisible();
    await expect(frame).toHaveAttribute('src', blobUrl);
    await expect.poll(() => page.frames().some((child) => child.url() === blobUrl)).toBe(true);
  } else {
    await expect(frame).toHaveCount(0);
  }
  await expect(page.locator('html')).toHaveAttribute('data-pdf-bytes', String(bytes.byteLength));
  await expect(page.locator('html')).not.toHaveAttribute('data-frame-blocked', 'true');

  await page.keyboard.press('Escape');
  await expect(page.locator('#modalTranspAuditoriaDetalhe')).toBeHidden();
  await expect(frame).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-pdf-revogado', 'true');
});


test('descarta um PDF que chega após fechar o dossiê e mantém a prévia vazia quando a sessão é recusada', async ({ page }) => {
  await abrirDossie(page);
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const base64 = Buffer.from(await pdf.save()).toString('base64');
  let entregarPdf!: () => void;
  const pendente = new Promise<void>((resolve) => { entregarPdf = resolve; });
  let atrasar = false;
  const requisicaoAnexo = (r: Request) => r.method() === 'POST' && r.url().includes('/functions/v1/gas-gateway') &&
    r.postDataJSON()?.action === 'transporte_drive_ler_base64';
  await page.route('**/functions/v1/gas-gateway', async (route) => {
    if (!requisicaoAnexo(route.request())) {
      await route.fallback();
      return;
    }
    const headers = { 'access-control-allow-origin': '*' };
    if (!atrasar) {
      await route.fulfill({ status: 401, json: { ok: false, mensagem: 'Sessão expirada.' }, headers });
      return;
    }
    await pendente;
    await route.fulfill({ json: { ok: true, nomeArquivo: 'tardio.pdf', mimeType: 'application/pdf', base64 }, headers });
  });
  const painel = page.locator('#transpDriveViewerPane');
  await page.locator('.transp-btn-ver-drive').click();
  await expect(page.locator('#transpDriveViewerMeta')).toContainText(/sess|HTTP 401/i);
  await expect(painel).toBeEmpty();

  atrasar = true;
  const resposta = page.waitForResponse((r) => requisicaoAnexo(r.request()));
  await page.locator('.transp-btn-ver-drive').click();
  await expect(painel).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalTranspAuditoriaDetalhe')).toBeHidden();
  entregarPdf();
  await (await resposta).finished();
  await expect(painel).toBeEmpty();
  await expect(page.locator('#transpDriveViewerMeta')).toBeEmpty();
});

test('organiza o dossiê pela largura do conteúdo e mantém as ações dentro do modal', async ({ page }) => {
  await abrirDossie(page);
  const dossie = page.locator('.transp-dossie-card');

  for (const width of [320, 360, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 680 : 800 });
    const grid = await dossie.evaluate((card) => {
      const conteudo = card.querySelector('.transp-auditoria-split')!;
      const limites = card.getBoundingClientRect();
      return {
        colunas: getComputedStyle(conteudo).gridTemplateColumns.split(' ').length,
        excessoModal: card.scrollWidth - card.clientWidth,
        excessoPagina: document.documentElement.scrollWidth - window.innerWidth,
        acoesAcessiveis: [...card.querySelectorAll('button')].filter((btn) => btn.getClientRects().length > 0)
          .every((btn) => {
            const acao = btn.getBoundingClientRect();
            return acao.left >= limites.left - 1 && acao.right <= limites.right + 1;
          }),
      };
    });
    expect(grid.excessoModal, 'Dossiê a ' + width + ' px').toBeLessThanOrEqual(1);
    expect(grid.excessoPagina, 'Página a ' + width + ' px').toBeLessThanOrEqual(1);
    expect(grid.acoesAcessiveis, 'Ações a ' + width + ' px').toBe(true);
    if (width <= 390) expect(grid.colunas).toBe(1);
    if (width >= 1280) expect(grid.colunas).toBe(2);
  }
});

test('mantém abas e painéis operacionais do Hub dentro da largura disponível', async ({ page }) => {
  await setupOlymposE2EContext(page, {
    role: 'PEDAGOGICO_EVENTOS',
    setorCodigo: 'TRANSPORTE_ESCOLAR',
    cargoSetor: 'ENCARREGADO',
  });
  await page.goto('./#transporte');
  const tabs = page.locator('.transp-tabs-group [role="tab"]:visible');
  await expect(tabs.first()).toBeVisible();
  const quantidade = await tabs.count();
  expect(quantidade).toBeGreaterThanOrEqual(5);

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    for (const tab of await tabs.all()) {
      const id = await tab.getAttribute('aria-controls');
      await tab.click();
      const panel = page.locator('#' + id);
      await expect(panel).toBeVisible();
      const excesso = await panel.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(excesso, id + ' a ' + width + ' px').toBeLessThanOrEqual(1);
    }
  }
});

test('Onda 40: agrupa os filtros e mantém tabela e modal do Transporte operáveis em tela estreita', async ({ page }) => {
  await setupOlymposE2EContext(page, {
    role: 'PEDAGOGICO_EVENTOS',
    setorCodigo: 'TRANSPORTE_ESCOLAR',
    cargoSetor: 'ENCARREGADO',
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('./#transporte');
  await page.getByRole('tab', { name: /Auditoria/ }).click();
  const filtros = page.getByRole('group', { name: 'Filtros da auditoria' });
  await expect(filtros.getByLabel('Status da auditoria')).toBeVisible();
  const busca = filtros.getByRole('searchbox', { name: 'Buscar estudante na auditoria' });
  await busca.fill('sem-correspondencia-qa');
  const consulta = page.waitForRequest((request) => request.url().endsWith('/rpc_transporte_listar_fila_auditoria') &&
    request.method() === 'POST' && request.postDataJSON()?.p_busca === 'sem-correspondencia-qa');
  await busca.press('Enter');
  await consulta;

  const tabela = page.getByRole('region', { name: 'Tabela da fila de auditoria' });
  const ordenar = tabela.getByRole('button', { name: 'Protocolo / Estudante' });
  await expect(ordenar).toBeVisible();
  await tabela.focus();
  await expect(tabela).toBeFocused();
  expect(await tabela.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);

  const abrirRota = page.getByRole('button', { name: /Nova rota/i });
  await abrirRota.press('Enter');
  const modal = page.locator('#modalTranspRota');
  await expect(modal).toBeVisible();
  const rodape = modal.locator('.modal-footer');
  await expect(rodape).toHaveCSS('flex-wrap', 'wrap');
  expect(await rodape.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(abrirRota).toBeFocused();
});

test('Onda 40: Diário Oficial mantém os filtros rotulados e a ordenação por teclado', async ({ page }) => {
  await setupOlymposE2EContext(page);
  await page.goto('./#diario-oficial');
  const filtros = page.getByRole('group', { name: 'Filtros do Diário Oficial' });
  await expect(filtros.getByLabel('Período', { exact: true })).toBeVisible();
  await expect(filtros.getByRole('combobox', { name: 'Secretaria' })).toBeVisible();
  await expect(filtros.getByRole('searchbox', { name: 'Pesquisar publicações' })).toBeVisible();
  const ordenarData = page.locator('#btnDiarioOrdenarData');
  const ordenarAto = page.locator('#btnDiarioOrdenarAto');
  const ordem = filtros.getByLabel('Ordenar por', { exact: true });
  if (await ordenarData.isVisible()) {
    await ordenarData.press('Enter');
    await expect(ordem).toHaveValue('DATA_ASC');
    await expect(ordenarData.locator('..')).toHaveAttribute('aria-sort', 'ascending');
    await ordenarAto.press('Space');
  } else {
    await ordem.selectOption('NOME_AZ');
  }
  await expect(ordem).toHaveValue('NOME_AZ');
  await expect(ordenarAto.locator('..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(ordenarData.locator('..')).not.toHaveAttribute('aria-sort', /.+/);
  await filtros.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(ordenarData.locator('..')).toHaveAttribute('aria-sort', 'descending');
});
