import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

test.describe('Onda F14 (Ciclo 2) — Prazos/PDDE, Diário Oficial ↔ Pendências & Oráculo Verificável', () => {
  test('1. Central de Pendências: visão Prazos por Setor e Painel PDDE (Elegibilidade ≠ Adesão + Resumo das Exceções)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page);
    await page.goto('/#chamados');
    await expect(page.locator('#page-chamados')).toBeVisible();

    // Aba Prazos por Setor
    await page.click('#btnChamadosViewSetor');
    await expect(page.locator('#f14PrazosSetorPanel')).toBeVisible();
    await expect(page.locator('#f14KpiVencidas')).toHaveText('1');
    await expect(page.locator('#f14KpiSemComprovante')).toHaveText('1');
    await expect(page.locator('#f14KpiConcluidasEvidencia')).toHaveText('1');
    await expect(page.locator('#f14PrazosSetorPanel')).toContainText('Resolução FNDE nº 15/2021');
    await expect(page.locator('#f14PrazosSetorPanel')).toContainText('Comprovante verificado');
    await expect(page.locator('#f14PrazosSetorPanel')).toContainText('Pendente de comprovante');
    await assertZeroWcagBlockers(page, 'Chamados Prazos por Setor');

    // Aba PDDE / Programas
    await page.click('#btnChamadosViewPdde');
    await expect(page.locator('#f14PddePanel')).toBeVisible();
    await expect(page.locator('#f14PddeKpiElegiveis')).toHaveText('2');
    await expect(page.locator('#f14PddeKpiEnviados')).toHaveText('1');
    await expect(page.locator('#f14PddeKpiPendentes')).toHaveText('1');
    await expect(page.locator('#f14PddeKpiInelegiveis')).toHaveText('2');
    await expect(page.locator('#f14PddeExcecoesBox')).toContainText('Falta ata assinada da UEx');
    await expect(page.locator('#f14PddeExcecoesBox')).toContainText('Mandato da diretoria UEx vencido');

    // Filtro 1-clique por motivo de exceção
    await page.getByRole('button', { name: /Falta ata assinada da UEx/i }).click();
    await expect(page.locator('#f14PddePanel tbody tr')).toHaveCount(1);
    await expect(page.locator('#f14PddePanel tbody')).toContainText('24086029');

    // Abre Ficha Escola 360 da Onda F13 diretamente pelo painel PDDE
    await page.locator('[data-f14-pdde-ficha-inep="24086029"]').click();
    await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
    await page.keyboard.press('Escape');

    // Responsividade 360px sem overflow horizontal
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await assertZeroWcagBlockers(page, 'Chamados PDDE 360px');

    expect(pageErrors).toEqual([]);
  });

  test('2. Diário Oficial ↔ Pendências: cria tarefa preservando fonte primária, bloqueia duplicidade e oculta para visitante', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const diarioMutations: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      if (req.url().includes('/rest/v1/publicacoes_diario') && req.method() !== 'GET') {
        diarioMutations.push(`${req.method()} ${req.url()}`);
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');

    const btnGerar = page.locator('.diario-gerar-pendencia-btn').first();
    await expect(btnGerar).toBeVisible();
    await btnGerar.click();

    const modal = page.locator('#modalDiarioGerarPendencia');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('O Diário Oficial continua sendo a fonte');
    await page.fill('#diarioPrazoTrecho', 'Prazo de 15 dias para apresentação da ata de comissão.');
    await page.selectOption('#diarioPrazoSetor', 'FINANCEIRO');
    await page.fill('#diarioPrazoDataLimite', '2027-01-20');
    await page.click('#btnSalvarDiarioPrazo');

    await expect(modal).not.toBeVisible();
    await expect(page.locator('.diario-pendencia-chip').first()).toContainText('Acompanhado');
    expect(diarioMutations).toEqual([]);

    // Confirma bloqueio de duplicidade (SQLSTATE 23505) para mesmo ato + trecho
    const dupStatus = await page.evaluate(async () => {
      const resp = await fetch('https://rbwizevjvbvjwtbwwyif.supabase.co/rest/v1/rpc/rpc_diario_criar_pendencia_de_ato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_payload: {
            codigo_femurn: 'A24F91B2',
            trecho_origem: 'Prazo de 15 dias para apresentação da ata de comissão.',
          },
        }),
      });
      return { status: resp.status, body: await resp.json() };
    });
    expect(dupStatus.status).toBe(409);
    expect(dupStatus.body.code).toBe('23505');
    await assertZeroWcagBlockers(page, 'Diário Oficial com Ponte F14');

    // Visitante anônimo não deve ver o botão de gerar pendência
    await setupOlymposE2EContext(page, { authenticated: false });
    await page.goto('/#diario-oficial');
    await expect(page.locator('#prometheusTableBody')).toContainText('PORTARIA Nº 045/2026');
    await expect(page.locator('.diario-gerar-pendencia-btn')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('3. Oráculo Verificável: perguntas reais SMEB com documento/trecho/data e veredito explícito de Base Insuficiente', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const writeRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/') &&
        !req.url().includes('/rpc/rpc_chat_contar_nao_lidas') &&
        ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method())
      ) {
        writeRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#oraculo');
    await expect(page.locator('#oraculoSearchForm')).toBeVisible();
    await expect(page.locator('.oraculo-readonly-note')).toContainText('Somente leitura');

    // Pergunta real SMEB: Tema PDDE + "Qual é o prazo?"
    await page.locator('[data-oraculo-tema="PDDE"]').click();
    await page.locator('[data-oraculo-pergunta="Qual é o prazo?"]').click();

    await expect(page.locator('#oraculoVerdictBanner')).toContainText('Fontes verificáveis localizadas');
    await expect(page.locator('#oraculoResultsContainer')).toContainText('Resolução CD/FNDE nº 15/2021');
    await expect(page.locator('#oraculoResultsContainer')).toContainText('16/09/2021');
    await expect(page.locator('#oraculoResultsContainer blockquote.oraculo-literal-quote')).toContainText('30 de abril');
    await expect(page.locator('[data-oraculo-copy-idx="0"]')).toBeVisible();
    await assertZeroWcagBlockers(page, 'Oráculo Fundamentado');

    // Consulta sem base normativa: deve informar explicitamente e não exibir síntese
    await page.fill('#oraculoQueryInput', 'xyz_sem_base_normativa');
    await page.click('#oraculoSubmitBtn');
    await expect(page.locator('#oraculoVerdictBanner')).toContainText('Base normativa insuficiente');
    await expect(page.locator('#oraculoSynthesisContainer')).toBeHidden();
    expect(writeRequests).toEqual([]);

    // Mobile 320px sem overflow
    await page.setViewportSize({ width: 320, height: 700 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await assertZeroWcagBlockers(page, 'Oráculo Base Insuficiente 320px');

    expect(pageErrors).toEqual([]);
  });
});
