import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroCriticalOrSeriousViolations(
  page: import('@playwright/test').Page,
  label: string,
  includeSelector?: string,
): Promise<void> {
  const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (includeSelector) {
    builder.include(includeSelector);
  }
  const results = await builder.analyze();
  const blockers = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(
      blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })),
    )}`,
  ).toEqual([]);
}

test.describe('Onda F13 — Escola 360 (INEP) + Ofícios Recebidos ↔ Chamados (1:N)', () => {
  test('1. Fluxo Escola 360 -> Novo Chamado sem redigitação -> retorno pela pílula INEP', async ({ page }) => {
    const pageErrors: string[] = [];
    const fichaRpcPayloads: Array<{ p_codigo_inep?: string | null; p_escola_id?: string | null }> = [];
    const chamadosPostPayloads: Array<Record<string, any>> = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      if (req.url().includes('/rpc/rpc_obter_ficha_escola_360') && req.method() === 'POST') {
        try {
          fichaRpcPayloads.push(req.postDataJSON() || {});
        } catch {
          // noop
        }
      }
      if (req.url().includes('/rest/v1/pendencias_solicitacoes') && req.method() === 'POST') {
        try {
          const body = req.postDataJSON();
          chamadosPostPayloads.push(Array.isArray(body) ? body[0] : body);
        } catch {
          // noop
        }
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#escolas');
    await expect(page.locator('#page-escolas')).toBeVisible();

    const rowComInep = page.locator('#tabelaEscolasBody tr').filter({ hasText: /\b\d{8}\b/ }).first();
    await expect(rowComInep).toBeVisible();

    const textoLinha = (await rowComInep.innerText()) || '';
    const inepMatch = textoLinha.match(/\b(\d{8})\b/);
    expect(inepMatch).not.toBeNull();
    const inepAlvo = inepMatch![1];

    await rowComInep.getByRole('button', { name: /Ficha 360/i }).click();
    await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
    await expect(page.locator('#ficha360Title')).toContainText(inepAlvo);

    expect(fichaRpcPayloads.length).toBeGreaterThanOrEqual(1);
    const ultimoRpc = fichaRpcPayloads[fichaRpcPayloads.length - 1];
    expect(ultimoRpc).toEqual({ p_codigo_inep: inepAlvo, p_escola_id: null });

    await page.click('#tabFicha360Patrimonio');
    await expect(page.locator('#paneFicha360Patrimonio')).toBeVisible();
    await expect(page.locator('#paneFicha360Patrimonio')).toContainText('INFORMATICA');

    await page.click('#tabFicha360Rotas');
    await expect(page.locator('#paneFicha360Rotas')).toBeVisible();
    await expect(page.locator('#paneFicha360Rotas')).toContainText('Rota Natal');

    await page.click('#tabFicha360Manutencao');
    await expect(page.locator('#paneFicha360Manutencao')).toBeVisible();

    await page.click('#btnFicha360NovoChamado');
    await expect(page.locator('#page-chamados')).toBeVisible();
    await expect(page.locator('#modalNovaPendenciaInterna')).toBeVisible();
    await expect(page.locator('#novaPendenciaEscolaBanner')).toBeVisible();
    await expect(page.locator('#novaPendenciaEscolaBanner')).toContainText(inepAlvo);
    await expect(page.locator('#novaPendenciaSetor')).toHaveValue('ENGENHARIA');

    await page.fill('#novaPendenciaAssunto', `Manutenção elétrica INEP ${inepAlvo}`);
    await page.fill('#novaPendenciaJustificativa', 'Revisão de quadro geral de energia após oscilação.');
    await page.click('#btnSalvarNovaPendencia');

    await expect(page.locator('#modalNovaPendenciaInterna')).not.toBeVisible();
    expect(chamadosPostPayloads.length).toBeGreaterThanOrEqual(1);
    const ultimoPost = chamadosPostPayloads[chamadosPostPayloads.length - 1];
    expect(ultimoPost.codigo_inep).toBe(inepAlvo);
    expect(ultimoPost.categoria_operacional).toBe('MANUTENCAO_ESCOLAR');
    expect(String(ultimoPost.escola_id || '')).toBeTruthy();

    const pillInep = page.locator(`#chamadosListaContainer .chamado-inep-pill[data-open-ficha-inep="${inepAlvo}"]`).first();
    await expect(pillInep).toBeVisible();
    await pillInep.click();

    await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
    await expect(page.locator('#paneFicha360Manutencao')).toContainText(`Manutenção elétrica INEP ${inepAlvo}`);
    expect(pageErrors).toEqual([]);
  });

  test('2. Conciliação cadastral P0002 bloqueia criação rápida e esc_000 usa fallback sem INEP', async ({ page }) => {
    const rpcPayloads: Array<{ p_codigo_inep?: string | null; p_escola_id?: string | null }> = [];
    page.on('request', (req) => {
      if (req.url().includes('/rpc/rpc_obter_ficha_escola_360') && req.method() === 'POST') {
        try {
          rpcPayloads.push(req.postDataJSON() || {});
        } catch {
          // noop
        }
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#escolas');
    await expect(page.locator('#tabelaEscolasBody')).toBeVisible();

    await page.evaluate(() => {
      (window as any).OlymposViews?.escolas?.abrirFicha360?.({
        id: 'esc_040',
        inep: '24999999',
        nome: 'Escola Pendente de Conciliação',
      });
    });

    await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
    await expect(page.locator('#ficha360ConciliationBox')).toBeVisible();
    await expect(page.locator('#ficha360ConciliationBox')).toContainText(
      'Cadastro pendente de conferência na base da SMEB',
    );
    await expect(page.locator('#btnFicha360NovoChamado')).toBeDisabled();

    await page.click('#btnFecharFicha360Drawer');
    await expect(page.locator('#fichaEscola360Drawer')).not.toBeVisible();

    await page.evaluate(() => {
      (window as any).OlymposViews?.escolas?.abrirFicha360?.({
        id: 'esc_000',
        inep: null,
        nome: 'SMEB Sede Administrativa',
      });
    });

    await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
    await expect(page.locator('#ficha360Title')).toContainText('SMEB - Sede');
    await expect(page.locator('#ficha360ConciliationBox')).toBeHidden();
    await expect(page.locator('#btnFicha360NovoChamado')).toBeEnabled();

    const lastPayload = rpcPayloads[rpcPayloads.length - 1];
    expect(lastPayload).toEqual({ p_codigo_inep: null, p_escola_id: 'esc_000' });
  });

  test('3. Ofícios Recebidos ↔ Chamados (1:N): andamento por escola e minuta PR/2018 em rascunho sem emitir', async ({
    page,
  }) => {
    const gasActions: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/gas-gateway') && req.method() === 'POST') {
        try {
          const payload = req.postDataJSON() || {};
          if (payload.action) gasActions.push(String(payload.action));
        } catch {
          // noop
        }
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#oficios');
    await expect(page.locator('#page-oficios')).toBeVisible();
    await expect(page.locator('#protEntFormWrap')).toHaveClass(/hidden/);
    await page.click('#btnToggleFormProtocoloEntrada');
    await expect(page.locator('#formProtocoloEntrada')).toBeVisible();

    const schoolCheckboxes = page.locator('#protEntSchoolList input[data-prot-school-cb]');
    await expect(schoolCheckboxes.first()).toBeVisible();
    const inep1 = await schoolCheckboxes.nth(0).getAttribute('value');
    const inep2 = await schoolCheckboxes.nth(1).getAttribute('value');
    expect(inep1).toMatch(/^\d{8}$/);
    expect(inep2).toMatch(/^\d{8}$/);

    await schoolCheckboxes.nth(0).check();
    await schoolCheckboxes.nth(1).check();
    await expect(page.locator('#protEntSelectedCount')).toContainText('2 escola(s) selecionada(s)');

    await page.fill('#protEntNumeroInput', 'PROT-2026-F13');
    await page.fill('#protEntOficioOrigemInput', 'Ofício nº 142/2026 - MP/RN');
    await page.fill('#protEntOrgaoInput', 'Ministério Público do RN');
    await page.fill('#protEntAssuntoInput', 'Vistoria elétrica em duas escolas municipais');
    await page.fill('#protEntResumoInput', 'Demanda de manutenção preventiva e reparo de quadros.');
    await page.click('#btnSalvarProtocoloEntrada');

    const card = page.locator('#protocolosEntradaLista .prot-ent-card').first();
    await expect(card).toBeVisible();
    await expect(card).toContainText('PROT-2026-F13');
    await expect(card).toContainText(inep1!);
    await expect(card).toContainText(inep2!);
    await expect(card.locator('.prot-ent-school-row')).toHaveCount(2);

    // Atualiza o status de apenas 1 das 2 escolas para RESOLVIDO (manutenção independente 1:N)
    await page.evaluate(async (targetInep) => {
      const client = (window as any).OlymposSupabase?.getClient?.();
      await client
        .from('pendencias_solicitacoes')
        .update({
          status: 'RESOLVIDO',
          parecer_tecnico: 'Disjuntor substituído pela equipe de Engenharia.',
        })
        .eq('codigo_inep', targetInep);
    }, inep1!);

    await page.click('#btnAtualizarProtocolosEntrada');
    await expect(card.locator('.prot-ent-school-row', { hasText: inep1! })).toContainText('Resolvido');
    await expect(card.locator('.prot-ent-school-row', { hasText: inep2! })).toContainText('Recebido');

    await card.locator('[data-prot-gerar-minuta]').click();

    await expect(page.locator('#oficioDispatchContextBanner')).toBeVisible();
    await expect(page.locator('#oficioDispatchBannerTitle')).toContainText('revise antes de emitir');
    await expect(page.locator('#oficioDispatchBannerMeta')).toContainText('1 pendência(s) ainda em aberto');

    await expect(page.locator('#oficioDestinatarioInput')).toHaveValue('Ministério Público do RN');
    await expect(page.locator('#oficioAssuntoInput')).toHaveValue(/Ofício nº 142\/2026/);

    const corpoTexto = await page.locator('#oficioCorpoInput').inputValue();
    expect(corpoTexto).toContain(inep1!);
    expect(corpoTexto).toContain(inep2!);
    expect(corpoTexto).toContain('RESOLVIDO');
    expect(corpoTexto).toContain('RECEBIDO');

    expect(gasActions.filter((a) => a === 'oficio_emitir')).toEqual([]);
  });

  test('4. WCAG 2.2 AA (claro/escuro) e zero overflow horizontal (360px e 1280px) nos fluxos F13', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const aplicarTemaEEsperarFade = async (theme: 'light' | 'dark', pageSelector: string) => {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForFunction((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        const opacityOk = getComputedStyle(el).opacity === '1';
        const anims = typeof el.getAnimations === 'function' ? el.getAnimations({ subtree: true }) : [];
        return opacityOk && anims.every((a) => a.playState !== 'running');
      }, pageSelector);
    };

    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/#escolas');
      await expect(page.locator('#tabelaEscolasBody')).toBeVisible();
      await aplicarTemaEEsperarFade(theme, '#page-escolas');
      await page.locator('#tabelaEscolasBody tr').filter({ hasText: /\b\d{8}\b/ }).first().getByRole('button', { name: /Ficha 360/i }).click();
      await expect(page.locator('#fichaEscola360Drawer')).toBeVisible();
      await assertZeroCriticalOrSeriousViolations(page, `Ficha 360 (${theme})`, '#fichaEscola360Drawer');

      await page.setViewportSize({ width: 360, height: 780 });
      const overflowEscolas = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflowEscolas.scrollWidth).toBeLessThanOrEqual(overflowEscolas.innerWidth + 1);

      await page.click('#btnFecharFicha360Drawer');
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/#oficios');
      await expect(page.locator('#btnToggleFormProtocoloEntrada')).toBeVisible();
      if (await page.locator('#protEntFormWrap').isHidden()) {
        await page.click('#btnToggleFormProtocoloEntrada');
      }
      await expect(page.locator('#formProtocoloEntrada')).toBeVisible();
      await aplicarTemaEEsperarFade(theme, '#page-oficios');
      await assertZeroCriticalOrSeriousViolations(page, `Ofícios + Protocolos 1:N (${theme})`);

      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const overflowOficios = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(overflowOficios.scrollWidth).toBeLessThanOrEqual(overflowOficios.innerWidth + 1);
      }
    }
  });
});
