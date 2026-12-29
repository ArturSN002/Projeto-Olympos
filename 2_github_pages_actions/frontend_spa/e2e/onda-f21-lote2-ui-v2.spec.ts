import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

function buildMockDiarioPublicacoes() {
  const hojeIso = new Date().toISOString().slice(0, 10);
  return [
    {
      id: 'pub-lote2-1',
      data_publicacao: hojeIso,
      titulo: 'PORTARIA SMEB Nº 901/2026 — Designação de Comissão Escolar',
      ato_tipo: 'PORTARIA',
      orgao: 'SMEB',
      secretaria_origem: 'Secretaria Municipal de Educação Básica',
      escopo_orgao: 'SMEB',
      relevancia_smeb: true,
      codigo_femurn: 'L2ACT001',
      resumo_ia: 'Define comissão para acompanhamento de calendário escolar.',
      modelo_ia: 'gemini-internal-test',
      conteudo_ner: {
        persona_destino: 'apolo',
        prazos_detectados: [{ texto: 'Até 15 dias úteis' }],
        url_materia: 'https://www.diariomunicipal.com.br/femurn/materia/L2ACT001.pdf',
        planilha_nome: 'PlanilhaInterna_2026',
      },
      url_drive: 'https://drive.google.com/file/d/lote2-act-1/view',
    },
  ];
}

test.describe('Onda F21 — Lote 2 UI V2 (PSS, Diário Oficial e Pesquisa/Acervo em Ajustes)', () => {
  test('PSS: 4 fases isoladas, Ver roteiro (8 tarefas com teclado), LGPD na fase 4, nota vazia ≠ 0 e troca de edital', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      pssEditais: [
        {
          id: 'edital-lote2-a',
          numero_edital: '001/2026',
          titulo: 'Processo Seletivo Simplificado 001/2026 — Diretores',
          status: 'EM_ANDAMENTO',
          ano: 2026,
        },
        {
          id: 'edital-lote2-b',
          numero_edital: '002/2026',
          titulo: 'Processo Seletivo Simplificado 002/2026 — Mediadores',
          status: 'EM_ANDAMENTO',
          ano: 2026,
        },
      ],
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#processos-seletivos');
    await expect(page.locator('#page-processos-seletivos')).toBeVisible();
    await expect(page.locator('#pageHeaderEyebrow')).not.toContainText(/Niké/i);

    const visibleTabs = page.locator('#pssSubtabsNav .pss-subtab-btn:not(.is-outside-phase)');
    await expect(visibleTabs).toHaveCount(1);
    await expect(visibleTabs.first()).toHaveAttribute('data-pss-tab', 'editais');
    await expect(page.locator('#pssTabEditais #btnPssRetencaoLgpd')).toHaveCount(0);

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

    await page.locator('[data-pss-step="mapeamento"]').click();
    await expect(page.locator('#pssSubtabsNav .pss-subtab-btn:not(.is-outside-phase)')).toHaveCount(3);

    await page.locator('[data-pss-step="notas"]').click();
    await expect(page.locator('#pssSubtabsNav .pss-subtab-btn:not(.is-outside-phase)')).toHaveCount(3);

    await page.locator('#pssNavNotas').click();
    const gradeInputs = page.locator('#pssTabNotas .pss-grade-input');
    if ((await gradeInputs.count()) > 0) {
      const firstInput = gradeInputs.first();
      const maxVal = Number(await firstInput.getAttribute('data-max')) || 10;
      await firstInput.fill('');
      await expect(firstInput).toHaveClass(/is-unassessed/);
      await firstInput.fill('0');
      await expect(firstInput).not.toHaveClass(/is-unassessed/);
      await firstInput.fill(String(maxVal + 5));
      await firstInput.dispatchEvent('change');
      await expect(page.locator('#pssGradeErrorBox')).toBeVisible();
    }

    await page.locator('[data-pss-step="publicacoes"]').click();
    await expect(page.locator('#pssSubtabsNav .pss-subtab-btn:not(.is-outside-phase)')).toHaveCount(1);
    await expect(page.locator('#pssTabPublicacoes #btnPssRetencaoLgpd')).toBeVisible();

    await page.selectOption('#pssEditalSelect', 'edital-lote2-b');
    await expect(page.locator('#pssEditalSelect')).toHaveValue('edital-lote2-b');

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await assertZeroWcagBlockers(page, `PSS (${theme})`);
    }
  });

  test('Diário Oficial (visitante): oculta ações internas, badges de área e metadados de IA/planilha', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setupOlymposE2EContext(page, {
      authenticated: false,
      role: 'VISITANTE',
      publicacoesDiario: buildMockDiarioPublicacoes(),
    });
    await page.goto('/#diario-oficial');
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
    await expect(page.locator('#pageHeaderEyebrow')).not.toContainText(/Prometheus/i);
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA SMEB Nº 901/2026');
    await expect(page.locator('.diario-gerar-pendencia-btn')).toHaveCount(0);
    await expect(page.locator('[data-radar-enriched="1"]')).toHaveCount(0);
    const visitorHtml = await page.locator('#prometheusTableBody').innerHTML();
    expect(visitorHtml).not.toMatch(/Persona:|gemini-internal-test|PlanilhaInterna_2026/i);

    for (const [theme, expectedBg] of [
      ['light', 'rgb(242, 244, 247)'],
      ['dark', 'rgb(20, 23, 31)'],
    ] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
        .toBe(expectedBg);
      await assertZeroWcagBlockers(page, `Diário Visitante (${theme})`);
    }
  });

  test('Diário Oficial (servidor 390px): exibe Voltar aos filtros, Gerar pendência e preserva busca/ato', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'MODERADOR',
      publicacoesDiario: buildMockDiarioPublicacoes(),
    });
    await page.goto('/#diario-oficial');
    await page.fill('#prometheusSearchInput', '901/2026');
    const row = page.locator('#prometheusTableBody tr.diario-ato[data-diario-codigo="L2ACT001"]');
    await expect(row).toHaveCount(1);
    await expect(page.locator('#diarioVoltarFiltrosBtn')).toBeVisible();
    await expect(row.locator('.diario-gerar-pendencia-btn')).toBeVisible();
    await page.locator('#diarioVoltarFiltrosBtn').click();
    await expect(page.locator('#prometheusSearchInput')).toBeFocused();
    await expect(page.locator('#prometheusSearchInput')).toHaveValue('901/2026');
    await assertZeroWcagBlockers(page, 'Diário Servidor 390px');
  });

  test('Ajustes (visitante): sidebar sem links soltos, #oraculo abre Pesquisa pública e #busca é bloqueado', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, { authenticated: false, role: 'VISITANTE' });
    await page.goto('/#visao-geral');
    await expect(page.locator('.masthead-nav-rail a[href="#oraculo"], .masthead-nav-rail a[href="#busca"]')).toHaveCount(0);
    await expect(page.locator('#mobileSidebar a[href="#oraculo"], #mobileSidebar a[href="#busca"]')).toHaveCount(0);

    await page.goto('/#oraculo');
    await expect(page).toHaveURL(/#configuracoes\?tab=oraculo/);
    await expect(page.locator('#subtabBtnAjustesOraculo')).toHaveText('Pesquisa');
    await expect(page.locator('#subtabBtnAjustesBusca')).toHaveCount(0);
    await expect(page.locator('#oraculoSearchForm')).toBeVisible();

    await page.goto('/#busca');
    await expect(page).toHaveURL(/#configuracoes\?tab=oraculo/);
  });

  test('Ajustes (servidor): unifica Pesquisa e Acervo, Ctrl+K, Back/Forward e descarta race condition', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, { authenticated: true, role: 'MODERADOR' });
    let markRequestStarted!: () => void;
    const requestStartedPromise = new Promise<void>((resolve) => {
      markRequestStarted = resolve;
    });
    let releaseResponse!: () => void;
    const releaseResponsePromise = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });

    await page.route('**/functions/v1/gas-gateway*', async (route) => {
      const req = route.request();
      const postData = (req.postDataJSON?.() || {}) as { action?: string };
      if (String(postData.action || '') !== 'pesquisarAcervoGlobalMultiAno') {
        await route.fallback();
        return;
      }
      markRequestStarted();
      await releaseResponsePromise;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          resultados: [
            {
              ano: '2026',
              setor: 'GABINETE',
              nome: 'DOCUMENTO_SIGILOSO_POS_LOGOUT.pdf',
              url: 'https://example.com',
            },
          ],
        }),
      });
    });

    await page.goto('/#busca');
    await expect(page).toHaveURL(/#configuracoes\?tab=busca/);
    await expect(page.locator('#page-busca')).toBeVisible();
    await expect(page.locator('#subtabBtnAjustesBusca')).toBeVisible();

    await page.locator('#subtabBtnAjustesOraculo').click();
    await expect(page).toHaveURL(/#configuracoes\?tab=oraculo/);
    await page.goBack();
    await expect(page).toHaveURL(/#configuracoes\?tab=busca/);
    await page.goForward();
    await expect(page).toHaveURL(/#configuracoes\?tab=oraculo/);

    await page.locator('#subtabBtnAjustesBusca').click();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#olymposCommandPaletteModal')).toBeVisible();
    await expect(page.locator('#olymposCmdkList')).toContainText('Pesquisa');
    await expect(page.locator('#olymposCmdkList')).toContainText('Acervo');
    await page.keyboard.press('Escape');

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await assertZeroWcagBlockers(page, `Ajustes Acervo (${theme})`);
    }

    // RACE CONDITION: resposta atrasada via HTTP após limpeza/logout é descartada
    await page.evaluate(() => {
      localStorage.setItem('olympos_filters_v1', JSON.stringify({ busca: { termo: 'sigiloso' } }));
      localStorage.setItem('olympos_cmdk_recent', JSON.stringify(['nav-busca', 'nav-diario']));
    });
    await page.fill('#pageBuscaInput', 'sigiloso');
    await page.click('#pageBuscaExecBtn');
    await requestStartedPromise;
    await expect(page.locator('#pageBuscaStatusMsg')).toContainText('Consultando');

    await page.evaluate(() => {
      (window as any).OlymposViews.busca.limparEstado('Sessão encerrada.');
      window.dispatchEvent(new CustomEvent('olympos:auth-changed', { detail: { sessao: null } }));
    });
    releaseResponse();
    await page.waitForTimeout(150);

    await expect(page.locator('#pageBuscaInput')).toHaveValue('');
    await expect(page.locator('#pageBuscaTableBody')).not.toContainText('DOCUMENTO_SIGILOSO_POS_LOGOUT.pdf');
    const storageCheck = await page.evaluate(() => ({
      filters: localStorage.getItem('olympos_filters_v1') || '',
      recents: localStorage.getItem('olympos_cmdk_recent') || '',
    }));
    expect(storageCheck.filters).not.toContain('sigiloso');
    expect(storageCheck.recents).not.toContain('nav-busca');
  });

  test('Ajustes (servidor — falha RPC RBAC): bloqueia Acervo fail-closed e mantém Pesquisa pública', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, { authenticated: true, role: 'MODERADOR' });
    await page.route('**/rest/v1/rpc/rpc_obter_contexto_acesso_atual*', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'RBAC error' }),
      });
    });

    await page.goto('/#busca');
    await expect(page).toHaveURL(/#configuracoes\?tab=oraculo/);
    await expect(page.locator('#subtabBtnAjustesBusca')).toHaveCount(0);
    await expect(page.locator('#oraculoSearchForm')).toBeVisible();
  });
});
