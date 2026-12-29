import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

test.describe('Onda F21 — Lote 1 UI V2 (Ardósia Editorial, Ofícios Ultrawide e Minha conta)', () => {
  test('Ofícios: Acervo ocupa linha inteira sem queda em 2199→2200px, ações agrupadas e protocolo preserva rascunho', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page);
    await page.route('**/rest/v1/documentos_emitidos*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': '0-0/1' },
        body: JSON.stringify([
          {
            id: 901,
            drive_file_id: 'doc-ui-v2-196',
            tipo: 'OFICIO',
            subcategoria: 'GERAL',
            pasta_drive_id: 'pasta-gs',
            orgao_emissor: 'SMEB',
            setor_codigo: 'GABINETE',
            sigla_setor: 'GS',
            numero: 196,
            ano: 2026,
            nome_arquivo: 'Ofício nº 196/2026 — SMEB',
            assunto_ou_titulo: 'Manutenção preventiva de rede elétrica escolar',
            destinatario_ou_servidor: 'Secretaria de Infraestrutura',
            mime_type: 'application/vnd.google-apps.document',
            drive_url: 'https://docs.google.com/document/d/doc-ui-v2-196/edit',
            pdf_export_url: 'https://docs.google.com/document/d/doc-ui-v2-196/export?format=pdf',
            criado_em: '2026-12-28T10:00:00Z',
            modificado_em: '2026-12-28T10:00:00Z',
            sincronizado_em: '2026-12-28T10:00:00Z',
          },
        ]),
      });
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#oficios');
    await expect(page.locator('#oficiosAcervoCard')).toBeVisible();
    await expect(page.locator('#oficiosAcervoCard')).toContainText('Ofício nº 196/2026');

    // Formulário de protocolo inicia recolhido sob demanda e preserva rascunho ao ocultar/reabrir
    await expect(page.locator('#protEntFormWrap')).toHaveClass(/hidden/);
    await page.fill('#oficioAssuntoInput', 'Rascunho de teste UI V2');
    await page.click('#btnToggleFormProtocoloEntrada');
    await expect(page.locator('#formProtocoloEntrada')).toBeVisible();
    await page.fill('#protEntNumeroInput', 'PROT-V2-001');
    await page.click('#btnToggleFormProtocoloEntrada');
    await expect(page.locator('#protEntFormWrap')).toHaveClass(/hidden/);
    await page.click('#btnToggleFormProtocoloEntrada');
    await expect(page.locator('#protEntNumeroInput')).toHaveValue('PROT-V2-001');
    await expect(page.locator('#oficioAssuntoInput')).toHaveValue('Rascunho de teste UI V2');
    await page.click('#btnToggleFormProtocoloEntrada');

    // Ação principal visível + ações secundárias agrupadas em "Mais"
    const acervoRow = page.locator('#oficiosAcervoCard tbody tr').first();
    await expect(acervoRow.getByRole('link', { name: 'Abrir Docs' })).toBeVisible();
    await acervoRow.locator('details.acervo-more-actions > summary').click();
    await expect(acervoRow.locator('.acervo-more-menu')).toBeVisible();
    await expect(acervoRow.getByRole('link', { name: 'Baixar PDF' })).toBeVisible();
    await expect(acervoRow.getByRole('button', { name: 'Copiar link' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(acervoRow.locator('.acervo-more-menu')).toBeHidden();

    // Medições reais em 320, 390, 1366, 1920, 2199, 2200, 2560 e 3440 px
    const widthsMeasured: Record<number, number> = {};
    for (const width of [320, 390, 1366, 1920, 2199, 2200, 2560, 3440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Overflow em Ofícios (${width}px)`).toBeLessThanOrEqual(1);
      const box = await page.locator('#oficiosAcervoCard').boundingBox();
      expect(box).not.toBeNull();
      widthsMeasured[width] = Math.round(box!.width);
    }
    console.log(`[F21-OFICIOS-WIDTHS] ${JSON.stringify(widthsMeasured)}`);

    // Sem queda ao cruzar 2200px e >= 1800px em 2560px
    expect(widthsMeasured[2200]).toBeGreaterThanOrEqual(widthsMeasured[2199]);
    expect(widthsMeasured[2560]).toBeGreaterThanOrEqual(1800);

    // Paleta Ardósia Editorial e zero violações WCAG em Claro e Escuro (390px e 2560px)
    const themeSpecs = [
      { theme: 'light', bg: 'rgb(242, 244, 247)', surface: 'rgb(250, 251, 253)' },
      { theme: 'dark', bg: 'rgb(20, 23, 31)', surface: 'rgb(27, 32, 43)' },
    ] as const;

    for (const spec of themeSpecs) {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, spec.theme);
      const colors = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        surface: getComputedStyle(document.querySelector('#oficiosAcervoCard')!).backgroundColor,
      }));
      expect(colors.bg).toBe(spec.bg);
      expect(colors.surface).toBe(spec.surface);

      for (const width of [390, 2560]) {
        await page.setViewportSize({ width, height: 900 });
        await assertZeroWcagBlockers(page, `Ofícios (${spec.theme}, ${width}px)`);
      }
    }
  });

  test('Portal do Transporte: Minha conta e menu móvel sem atalhos duplicados para estudante e fiscal', async ({
    page,
  }) => {
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const { action } = (route.request().postDataJSON() || {}) as { action?: string };
      if (action === 'getListsInscricao') {
        await route.fulfill({
          json: {
            ok: true,
            semestreAtual: { id: 'sem-v2', codigo: '2026_2', label: '2026.2' },
            rotas: [{ id: 'r1', codigo: 'R01', nome: 'Rota Natal Campus Central' }],
            paradas: [{ id: 'p1', nome: 'Praça da Matriz', bairro: 'Centro', rota_id: 'r1' }],
          },
        });
        return;
      }
      await route.fulfill({ json: { ok: true, notificacoes: [] } });
    });

    for (const papel of ['ESTUDANTE', 'FISCAL'] as const) {
      await page.unroute('**/functions/v1/transporte-auth');
      await page.route('**/functions/v1/transporte-auth', async (route) => {
        const { action } = (route.request().postDataJSON() || {}) as { action?: string };
        if (action === 'autenticar_campo') {
          await route.fulfill({
            json: {
              ok: true,
              token: `tok-${papel.toLowerCase()}-v2`,
              expiraEm: new Date(Date.now() + 600_000).toISOString(),
              conta: {
                id: `conta-${papel.toLowerCase()}`,
                papel,
                estudanteId: papel === 'ESTUDANTE' ? 'est-v2' : undefined,
                nomeExibicao: papel === 'ESTUDANTE' ? 'Estudante V2' : 'Fiscal V2',
                identificadorMascarado: '***.111.222-**',
                primeiroAcesso: false,
              },
            },
          });
          return;
        }
        await route.fulfill({ json: { ok: true } });
      });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/transporte/');
      await abrirSecaoPortal(page, 'conta');
      await page.locator('#authLoginIdent').fill(papel === 'ESTUDANTE' ? '52998224725' : 'fiscal.v2');
      await page.locator('#authLoginSenha').fill('senha-sintetica');
      await page.locator('#btnAuthEntrar').click();

      await expect(page.locator('#contaLogadaBox')).toBeVisible();
      await expect(page.locator('#portalContaPill')).toHaveCount(0);

      if (papel === 'ESTUDANTE') {
        await expect(page.locator('#contaLogadaBox')).not.toContainText('Ver inscrição');
        await expect(page.locator('#contaLogadaBox')).not.toContainText('Substituir anexos');
        await expect(page.locator('#contaLogadaBox')).not.toContainText('Rotas e Mural');
        await expect(page.locator('#btnPushVapidToggle')).toBeVisible();
      } else {
        await expect(page.locator('#btnAuthIrFiscal')).toBeVisible();
      }

      // Menu móvel sem .portal-drawer-shortcuts
      await page.locator('#portalMobileMenuBtn').click();
      await expect(page.locator('#portalMobileSidebar')).toBeVisible();
      await expect(page.locator('#portalMobileSidebar .portal-drawer-shortcuts')).toHaveCount(0);
      await page.locator('#btnFecharPortalSidebar').click();

      // Testa 390px e 2560px em Claro e Escuro
      for (const theme of ['light', 'dark'] as const) {
        await alternarTemaPortal(page, theme, 'conta');
        for (const width of [390, 2560]) {
          await page.setViewportSize({ width, height: 900 });
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(overflow, `Overflow Transporte (${papel}, ${theme}, ${width}px)`).toBeLessThanOrEqual(1);
          await assertZeroWcagBlockers(page, `Transporte ${papel} (${theme}, ${width}px)`);
        }
      }

      await page.locator('#btnAuthSair').click();
      await expect(page.locator('#contaLogadaBox')).toBeHidden();
    }
  });
});
