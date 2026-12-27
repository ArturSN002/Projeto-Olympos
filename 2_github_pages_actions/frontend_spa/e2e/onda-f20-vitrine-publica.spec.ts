import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

test.describe('Onda F20.1 (Ciclo 8) — Vitrine Pública da Rede Escolar (B9.1)', () => {
  test('Cenário 1: #comunidade e #escolas anônimos usam só a Edge pública e omitem dados internos', async ({ page }) => {
    const chamadasInternas: string[] = [];
    const chamadasVitrine: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/functions/v1/rede-escolar-publica')) {
        chamadasVitrine.push(url);
      }
      if (
        url.includes('/rest/v1/escolas') ||
        url.includes('escolas_ceara_mirim') ||
        url.includes('/rpc/rpc_bi_') ||
        url.includes('/rpc/rpc_obter_ficha_escola_360')
      ) {
        chamadasInternas.push(url);
      }
    });

    await setupOlymposE2EContext(page, { authenticated: false, simularB9Ativa: true });
    await page.goto('/#comunidade');
    await expect(page.locator('#page-comunidade')).toBeVisible();
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Vitrine Gravatá');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('01000001');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('Agrupamento provisório');
    await expect(page.locator('#comunidadeDataReferencia')).toContainText('27/12/2026');
    await expect(page.locator('#comunidadeEscolasLista')).not.toContainText('Gestor(a)');

    await page.goto('/#escolas');
    await expect(page.locator('#tabelaEscolasBody')).toContainText('E.M. Vitrine Gravatá');
    await expect(page.locator('#tabelaEscolasBody')).toContainText('01000001');
    await expect(page.locator('#tabelaEscolasBody')).toContainText('Ficha pública');
    await expect(page.locator('#tabelaEscolasBody')).not.toContainText('Gestor(a)');
    await expect(page.locator('#escolasBiCamadasRoot')).toBeHidden();

    expect(chamadasVitrine.length).toBeGreaterThanOrEqual(2);
    for (const u of chamadasVitrine) {
      expect(new URL(u).search).toBe('');
    }
    expect(chamadasInternas).toEqual([]);
  });

  test('Cenário 2: filtros por bairro/polo/etapa, lista acessível sem mapa e ficha detalhada por teclado', async ({
    page,
  }) => {
    await page.route(/leaflet|unpkg\.com\/leaflet|basemaps\.cartocdn\.com|openfreemap/i, (route) =>
      route.abort('failed'),
    );
    await setupOlymposE2EContext(page, { authenticated: false, simularB9Ativa: true });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeMapaFallback')).toBeVisible();
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Vitrine Gravatá');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Vitrine Centro');

    await page.locator('#comunidadeFiltroPoloSelect').selectOption('POLO_GRAVATA');
    await expect(page.locator('#comunidadeContagemEscolas')).toContainText('1 unidade exibida');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Vitrine Gravatá');
    await expect(page.locator('#comunidadeEscolasLista')).not.toContainText('E.M. Vitrine Centro');

    // Abre ficha pública e fecha com Escape
    await page.locator('#comunidadeEscolasLista').getByRole('button', { name: /Ver ficha e avisos/i }).click();
    const dlg = page.locator('#comunidadeDetalheEscolaDialog');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('01000001');
    await expect(dlg).toContainText('(84) 3274-0001');
    await expect(dlg.locator('a[href="tel:8432740001"]')).toBeVisible();
    await expect(dlg.locator('a[href="mailto:gravata@smeb.cearamirim.rn.gov.br"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();

    // Abrangência geral permanece visível na aba Calendário ao filtrar por polo
    await page.locator('#tabComunidadeCalendario').click();
    await expect(page.locator('#comunidadeCalendarioLista')).toContainText('Período geral de matrículas 2027');
    await expect(page.locator('#comunidadeCalendarioLista')).toContainText('Acolhimento Infantil Gravatá');

    await page.locator('#tabComunidadeCardapios').click();
    await expect(page.locator('#comunidadeCardapiosLista')).toContainText('Cardápio semanal geral');
    await expect(page.locator('#comunidadeCardapiosLista')).not.toContainText('Cardápio EJA Sede');

    await page.locator('#btnComunidadeLimparFiltros').click();
    await expect(page.locator('#comunidadeCardapiosLista')).toContainText('Cardápio EJA Sede');
  });

  test('Cenário 3a: omissão de contatos ausentes em 01000004', async ({ page }) => {
    await setupOlymposE2EContext(page, { authenticated: false, simularB9Ativa: true });
    await page.goto('/#comunidade');
    const cardCentro = page.locator('#comunidadeEscolasLista article').filter({ hasText: 'E.M. Vitrine Centro' });
    await expect(cardCentro).toBeVisible();
    await expect(cardCentro.locator('a[href^="tel:"]')).toHaveCount(0);
    await expect(cardCentro.locator('a[href^="mailto:"]')).toHaveCount(0);
  });

  test('Cenário 3b: HTTP 200 vazio distinto de erro', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      vitrinePublicaPayload: {
        ok: true,
        data_referencia: '2026-12-27',
        escolas: [],
        calendario: [],
        cardapios: [],
      },
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeStatusBanner')).toContainText('Nenhum registro homologado');
    await expect(page.locator('#comunidadeStatusBanner')).toHaveAttribute('role', 'status');
  });

  test('Cenário 3c: HTTP 503 não exibe cache interno nem semente', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      vitrinePublicaStatus: 503,
    });
    await page.addInitScript(() => {
      localStorage.setItem('olympos_escolas_municipais', JSON.stringify([{ id: 'leak', nome: 'Escola Vazada' }]));
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeStatusBanner')).toHaveAttribute('role', 'alert');
    await expect(page.locator('#comunidadeStatusBanner')).toContainText('temporariamente indisponível');
    await expect(page.locator('#comunidadeEscolasLista')).not.toContainText('Escola Vazada');
  });

  test('Cenário 3d: HTTP 429 respeita Retry-After e bloqueia botão até contagem zerar', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      vitrinePublicaStatus: 429,
      vitrinePublicaRetryAfter: 18,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeStatusBanner')).toHaveAttribute('role', 'alert');
    await expect(page.locator('#comunidadeStatusBanner')).toContainText(/Aguarde 1[678]s/);
    await expect(page.locator('#btnComunidadeAtualizar')).toBeDisabled();
  });

  test('Cenário 4: WCAG 2.2 AA (claro, escuro, alto contraste), fonte 150% e 360px sem overflow', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, { authenticated: false, simularB9Ativa: true });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Vitrine Gravatá');

    for (const [theme, contrast] of [
      ['light', 'off'],
      ['dark', 'off'],
      ['dark', 'high'],
    ] as const) {
      await page.evaluate(
        ([t, c]) => {
          document.documentElement.setAttribute('data-theme', t);
          if (c === 'high') document.documentElement.setAttribute('data-contrast', 'high');
          else document.documentElement.removeAttribute('data-contrast');
        },
        [theme, contrast],
      );
      await assertZeroWcagBlockers(page, `F20.1 ${theme}/${contrast}`);
    }

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.removeAttribute('data-contrast');
      document.documentElement.style.fontSize = '150%';
    });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    );
    expect(noOverflow).toBe(true);
  });

  test('Cenário 5: logout limpa cache interno de escolas e Diário Oficial público segue disponível', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      simularB9Ativa: true,
    });
    await page.goto('/#visao-geral');
    await page.evaluate(async () => {
      localStorage.setItem('olympos_escolas_municipais', JSON.stringify([{ id: 'esc_priv', nome: 'Escola Interna', diretor: 'Diretor Privado' }]));
      await (window as any).OlymposApp?.fazerLogout?.();
    });
    const storedAfter = await page.evaluate(() => localStorage.getItem('olympos_escolas_municipais'));
    expect(storedAfter).toBeNull();

    await page.goto('/#diario-oficial');
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
  });
});
