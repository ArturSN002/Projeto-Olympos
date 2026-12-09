import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';
import { setupOlymposE2EContext } from './helpers/olymposMock';

function gerarCpfSinteticoF12(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test.describe('Ondas F9–F12 — Auditoria Multi-Viewport, Fluxo de Consulta (F11) e UX Mobile /transporte/ (F12)', () => {
  test('1. Matriz multi-viewport (320px, 390px, 768px, 1280px, 1440px) sem overflow horizontal no Hub e /transporte/', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page);

    const viewports = [
      { width: 320, height: 700 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ];
    const hubRoutes = ['visao-geral', 'diario-oficial', 'oficios', 'servidores', 'certificados'];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of hubRoutes) {
        await page.goto(`/#${route}`);
        await expect(page.locator(`#page-${route}`)).toBeVisible();
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Overflow horizontal em #${route} (${vp.width}px): ${metrics.scrollWidth} > ${metrics.innerWidth}`,
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);
      }
    }

    // Alvos de toque mobile (>= 44px) em 360px no Diário Oficial e Menu Mobile
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/#diario-oficial');
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
    await expect(page.locator('#diarioToggleFiltrosMobileBtn')).toBeVisible();
    const toggleBtnHeight = await page
      .locator('#diarioToggleFiltrosMobileBtn')
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(toggleBtnHeight).toBeGreaterThanOrEqual(44);

    // Zero overflow no /transporte/ em 320px, 390px, 768px, 1280px e 1440px
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rotas: [], paradas: [] }) });
    });
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('./transporte/');
      await expect(page.locator('#viewInicio')).toBeVisible();
      const metricsPortal = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        metricsPortal.scrollWidth,
        `Overflow horizontal em /transporte/ (${vp.width}px): ${metricsPortal.scrollWidth} > ${metricsPortal.innerWidth}`,
      ).toBeLessThanOrEqual(metricsPortal.innerWidth + 1);
    }

    expect(pageErrors).toEqual([]);
  });

  test('2. Onda F11 — Chips de filtros ativos, persistência entre rotas, copy-chip e limpeza no logout', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Diário Oficial: filtra e persiste entre rotas
    await page.goto('/#diario-oficial');
    const diarioSearch = page.locator('#prometheusSearchInput');
    await diarioSearch.fill('Portaria F11');
    const diarioChips = page.locator('#diarioActiveFilterChips');
    await expect(diarioChips).toBeVisible();
    await expect(diarioChips).toContainText('Busca: Portaria F11');

    await page.goto('/#oficios');
    await expect(page.locator('#oficioAssuntoInput')).toBeVisible();

    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusSearchInput')).toHaveValue('Portaria F11');
    await expect(diarioChips).toBeVisible();

    // Remover chip individualmente via ×
    await diarioChips.locator('[data-filter-key="search"] .olympos-filter-chip-remove').click();
    await expect(page.locator('#prometheusSearchInput')).toHaveValue('');
    await expect(diarioChips).toBeHidden();

    // Servidores: filtra e mantém chip ativo antes de testar logout
    await page.goto('/#servidores');
    const servBusca = page.locator('#servidorBuscaInput');
    await servBusca.fill('Professor');
    const servChips = page.locator('#servidoresActiveFilterChips');
    await expect(servChips).toBeVisible({ timeout: 8000 });
    await expect(servChips).toContainText('Busca: Professor');

    // Inventário: exibe <olympos-copy-chip> na listagem
    await page.goto('/#inventario');
    const invCopyChip = page.locator('#invItensTbody olympos-copy-chip button').first();
    await expect(invCopyChip).toBeVisible();

    // Logout limpa todas as chaves olympus_filters:*
    const beforeLogout = await page.evaluate(() => sessionStorage.getItem('olympos_filters:servidores'));
    expect(beforeLogout).toContain('Professor');

    await page.evaluate(async () => {
      await window.OlymposApp?.fazerLogout?.({ motivo: 'voluntario' });
    });
    const afterLogout = await page.evaluate(() => sessionStorage.getItem('olympos_filters:servidores'));
    expect(afterLogout).toBeNull();

    expect(pageErrors).toEqual([]);
  });

  test('3. Onda F12 — /transporte/ mobile (scroll-snap, sticky wizard, progresso Etapa 4, Destacar QR e WCAG 3 temas)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfAluno = gerarCpfSinteticoF12('629408135');
    const cpfMask = `***.${cpfAluno.slice(3, 6)}.${cpfAluno.slice(6, 9)}-**`;

    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'autenticar_campo' || body?.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            token: 'token-campo-f12-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-f12-1',
              papel: 'ESTUDANTE',
              estudanteId: 'est-f12-1',
              identificadorMascarado: cpfMask,
              nomeExibicao: 'Estudante Campo F12',
              primeiroAcesso: false,
            },
            resumoInscricao: { carteiraDisponivel: true, carteiraVarianteTurno: 'MAT_NOT' },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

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
      if (body?.action === 'obterCarteiraDigital') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            carteira: {
              idAluno: 'CM-2026-0099',
              inscricaoId: 'insc-f12-1',
              nomeCompleto: 'Estudante Campo F12',
              cpfMascarado: cpfMask,
              semestreCodigo: '2026_1',
              semestreLabel: '2026.1',
              rotaNome: 'Rota Natal — Campus Central',
              instituicaoEnsino: 'UFRN',
              turnos: ['MATUTINO', 'NOTURNO'],
              diasSemana: ['SEG', 'QUA'],
              transporte23h: false,
              pcd: false,
              estagioAtivo: false,
              statusAtividade: 'ATIVO',
              statusValidacao: 'APROVADO',
              statusDocs: 'GERADO',
              carteiraVarianteTurno: 'MAT_NOT',
              carteiraVersao: 2,
              carteiraValidaAte: '2026-12-31',
              hashValidacaoDeclaracao: 'F12AUDIT1234567890ABCDEF12345678',
              fotoDataUrl: null,
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('./transporte/');

    // Drawer lateral mobile substitui a antiga faixa horizontal de abas
    const mobileMenuBtn = page.locator('#portalMobileMenuBtn');
    await expect(mobileMenuBtn).toBeVisible();
    await expect(page.locator('.portal-nav')).toBeHidden();
    await mobileMenuBtn.click();
    const sidebar = page.locator('#portalMobileSidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.locator('#portalMobileDropdownEstudante')).toBeVisible();
    await expect(sidebar.locator('#portalMobileDropdownInscricoes')).toBeVisible();
    await sidebar.locator('#btnFecharPortalSidebar').click();
    await expect(sidebar).toHaveAttribute('aria-hidden', 'true');

    // Wizard sticky + progresso Etapa 4
    await abrirSecaoPortal(page, 'inscricao');
    await page.fill('#inscCpfInput', cpfAluno);
    await page.click('#btnStep1Avancar');
    await expect(page.locator('#inscStep2')).toBeVisible();
    const stickyPosition = await page
      .locator('#inscStep2 .portal-step-actions')
      .evaluate((el) => getComputedStyle(el).position);
    expect(stickyPosition).toBe('sticky');

    await page.fill('#inscNomeCompleto', 'Estudante Campo F12');
    await page.fill('#inscDataNasc', '2004-05-10');
    await page.fill('#inscEmail', 'campo.f12@exemplo.edu.br');
    await page.fill('#inscTelefone', '84999990000');
    await page.fill('#inscInstituicao', 'UFRN');
    await page.click('#btnStep2Avancar');

    await expect(page.locator('#inscStep3')).toBeVisible();
    await page.selectOption('#inscRotaId', 'rota-1');
    await page.selectOption('#inscParadaRef', 'par-1');
    await page.check('input[name="inscTurnos"][value="MATUTINO"]');
    await page.check('input[name="inscDias"][value="SEG"]');
    await page.click('#btnStep3Avancar');

    await expect(page.locator('#inscStep4')).toBeVisible();
    await expect(page.locator('#inscAnexosProgresso')).toContainText('0 de 4 documentos obrigatórios anexados');

    // Autentica estudante e testa Modo Embarque ("Destacar QR para embarque")
    await abrirSecaoPortal(page, 'conta');
    await page.fill('#authLoginIdent', cpfAluno);
    await page.fill('#authLoginSenha', 'Olympos2028');
    await page.click('#btnAuthEntrar');
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Campo F12');

    await abrirSecaoPortal(page, 'carteira');
    const card = page.locator('#carteiraDigitalBox .carteira-card');
    await expect(card).toBeVisible();

    const btnSpotlight = page.locator('[data-carteira-qr-spotlight="toggle"]');
    await expect(btnSpotlight).toBeVisible();
    await expect(btnSpotlight).toHaveAttribute('aria-pressed', 'false');
    await btnSpotlight.click();
    await expect(card).toHaveClass(/carteira-qr-spotlight/);
    await expect(btnSpotlight).toHaveAttribute('aria-pressed', 'true');
    await expect(btnSpotlight).toContainText('Sair do modo embarque');

    await page.keyboard.press('Escape');
    await expect(card).not.toHaveClass(/carteira-qr-spotlight/);
    await expect(btnSpotlight).toHaveAttribute('aria-pressed', 'false');

    // WCAG 2.2 AA nos 2 temas (light, dark) via Ajustes
    for (const theme of ['light', 'dark'] as const) {
      await alternarTemaPortal(page, theme, 'carteira');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      const blockers = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(
        blockers,
        `Violações WCAG 2.2 AA (/transporte/ ${theme}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, nodes: b.nodes.length })))}`,
      ).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });
});
