import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Diário Oficial FEMURN & Snapshot Offline Zero-PII', () => {
  test('renderiza tabela unificada de publicações oficiais do Supabase', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#page-diario-oficial')).toBeVisible();
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await expect(page.locator('#prometheusTableBody')).toContainText('EXTRATO DE CONTRATO');
  });

  test('filtra publicações por termo de busca e limpa filtros corretamente', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    await page.fill('#prometheusSearchInput', 'TRANSPORTE ESCOLAR');
    await expect(page.locator('#prometheusTableBody')).toContainText('EXTRATO DE CONTRATO');
    await expect(page.locator('#prometheusTableBody')).not.toContainText('PORTARIA Nº 045/2026');

    await page.click('#prometheusClearFiltersBtn');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
  });

  test('grava snapshot local Zero-PII sem listas nominais de servidores ou matrículas', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    const snapshot = await page.evaluate(async () => {
      return window.OlymposOfflineCache?.loadOfflineSnapshot('diario');
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.items?.length).toBeGreaterThan(0);
    const first = snapshot?.items?.[0] as Record<string, unknown>;
    expect(first.servidores).toEqual([]);
    expect(first.matriculas).toEqual([]);
  });

  test('exibe atos armazenados offline quando requisições ao banco falham em modo desconectado', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
    await page.evaluate(async () => {
      await window.OlymposOfflineCache?.loadOfflineSnapshot('diario');
    });

    await page.route('https://rbwizevjvbvjwtbwwyif.supabase.co/rest/v1/**', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ error: 'offline' }),
      }),
    );

    await page.reload();
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
  });
});


test.describe('Consulta pública do Diário Oficial', () => {
  test.beforeEach(async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      publicacoesDiario: [
        {
          codigo_femurn: 'TST1', titulo: 'Decreto municipal', data_publicacao: '2026-12-11',
          escopo_orgao: 'GABINETE_PREFEITO', relevancia_smeb: false, secretaria_origem: 'Gabinete',
        },
        {
          codigo_femurn: 'TST2', titulo: 'Comissão avaliadora', data_publicacao: '2026-12-10',
          escopo_orgao: 'SMEB', relevancia_smeb: true, resumo_ia: 'Designação dos membros.',
          url_drive: 'https://drive.google.com/file/d/mock-test/view',
        },
        {
          codigo_femurn: 'TST3', titulo: 'Edital anterior', data_publicacao: '2025-12-11',
          escopo_orgao: 'SMEB', relevancia_smeb: true, conteudo_ner: { url_materia: 'https://example.org/edital' },
        },
      ],
    });
    await page.addInitScript(() => {
      localStorage.setItem('olympos_onboarding_seen_VISITANTE', 'v4.2-onda3');
    });
    await page.clock.setFixedTime(new Date('2026-12-11T14:00:00-03:00'));
  });

  test('combina período, prioridade da SMEB e busca sem acentos', async ({ page }) => {
    await page.goto('/#diario-oficial');
    const rows = page.locator('#prometheusTableBody .diario-ato');
    await expect(rows).toHaveCount(1);
    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await page.selectOption('#prometheusPeriodFilter', 'HOJE');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Decreto municipal');
    await expect(rows.locator('a')).toContainText('Abrir pasta');
    await page.selectOption('#prometheusPeriodFilter', 'ANO');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Decreto municipal');
    await page.selectOption('#prometheusSortFilter', 'SMEB_DESC');
    await expect(rows.first()).toContainText('Comissão avaliadora');
    await page.fill('#prometheusSearchInput', 'comissao');
    await expect(rows).toHaveCount(1);
    await expect(rows.locator('a')).toHaveAttribute('href', 'https://drive.google.com/file/d/mock-test/view');
    await rows.locator('summary').click();
    await expect(rows.getByText('Designação dos membros.')).toBeVisible();
    await rows.locator('summary').click();
    await expect(rows.getByText('Designação dos membros.')).toBeHidden();
    await page.fill('#prometheusSearchInput', 'Edital anterior');
    await page.click('#diarioVerTodoAcervoBtn');
    await expect(rows.locator('a')).toContainText('Ver matéria');
  });

  test('mostra o escopo e restaura os filtros no celular após uma busca vazia', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/#diario-oficial');
    const toggle = page.locator('#diarioToggleFiltrosMobileBtn');
    const advanced = page.locator('#diarioFiltrosAvancadosWrap');
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    await expect(page.locator('#diarioEscopoResumo')).toContainText('SMEB e educação');
    await expect(advanced).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(advanced).toBeVisible();
    await page.selectOption('#prometheusEscopoFilter', 'TODOS');
    await page.selectOption('#prometheusPeriodFilter', 'ANO');
    await page.selectOption('#prometheusSortFilter', 'SMEB_DESC');
    await expect.poll(width).toBe(320);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#diarioEscopoResumo')).toContainText('Todo o município');
    await page.fill('#prometheusSearchInput', 'inexistente');
    await page.click('#diarioLimparFiltrosBtn');
    await expect(page.locator('#prometheusSearchInput')).toBeFocused();
    await expect(page.locator('#prometheusSearchInput')).toHaveValue('');
    await expect(page.locator('#prometheusEscopoFilter')).toHaveValue('SMEB');
    await expect(page.locator('#prometheusPeriodFilter')).toHaveValue('SEMANA');
    await expect(page.locator('#prometheusSortFilter')).toHaveValue('DATA_DESC');
    await expect(page.locator('#prometheusTableBody .diario-ato')).toHaveCount(1);
    await expect.poll(width).toBe(320);
  });

  for (const cachePrimeiro of [true, false]) {
    test('preserva apenas a versão online quando o cache chega ' + (cachePrimeiro ? 'antes' : 'depois'), async ({ page }) => {
      await page.goto('/#visao-geral');
      await page.waitForFunction(() => !!window.OlymposOfflineCache);
      await page.evaluate(() => {
        const cache = window.OlymposOfflineCache;
        const load = cache.loadOfflineSnapshot;
        cache.loadOfflineSnapshot = (key: string) => {
          if (key !== 'diario') return load(key);
          document.body.dataset.cacheSolicitado = 'sim';
          return new Promise((resolve) => {
            window.addEventListener('liberar-cache', () => resolve({
              items: [{ codigo: 'TST2', titulo: 'Versão antiga', data: '2026-12-10', relevanciaSmeb: true }],
            }), { once: true });
          });
        };
      });
      let liberarConsulta!: () => void;
      const consulta = new Promise<void>((resolve) => { liberarConsulta = resolve; });
      await page.route('**/rest/v1/publicacoes_diario*', async (route) => {
        await consulta;
        await route.fallback();
      });
      await page.evaluate(() => { location.hash = 'diario-oficial'; });
      await expect(page.locator('body')).toHaveAttribute('data-cache-solicitado', 'sim');
      const liberarCache = () => page.evaluate(() => window.dispatchEvent(new Event('liberar-cache')));
      const rows = page.locator('#prometheusTableBody .diario-ato');
      if (cachePrimeiro) {
        await liberarCache();
        await expect(rows.first()).toContainText('Versão antiga');
      }
      liberarConsulta();
      await expect(rows.first()).toContainText('Comissão avaliadora');
      if (!cachePrimeiro) await liberarCache();
      await expect(rows).toHaveCount(1);
      await expect(rows).not.toContainText('Versão antiga');
    });
  }
});
