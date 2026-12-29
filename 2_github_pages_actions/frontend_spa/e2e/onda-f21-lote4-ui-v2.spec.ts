import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: Page, label: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  expect(overflow.scrollW, `Overflow horizontal (${label}): ${overflow.scrollW}px > ${overflow.innerW}px`).toBeLessThanOrEqual(
    overflow.innerW + 1,
  );
}

test.describe('Onda F21 — Lote 4 UI V2 (Consistência Hub + Portal do Estudante)', () => {
  test('Hub (servidor): redirecionamentos #licencas, #personas, #auditoria e distinção #transporte', async ({ page }) => {
    await setupOlymposE2EContext(page, { profile: 'MODERADOR' });

    await page.goto('/#licencas');
    await expect(page).toHaveURL(/#portarias\?tab=licencas$/);
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Licenças e afastamentos');
    await expect(page.locator('#page-portarias [role="tab"][data-subtab="licencas"]')).toHaveAttribute('aria-selected', 'true');

    // Trocar aba para Lote e voltar via histórico deve restaurar Licenças
    await page.locator('#page-portarias [role="tab"][data-subtab="lote"]').click();
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Portarias');
    await expect(page).toHaveURL(/#portarias$/);

    await page.goto('/#personas');
    await expect(page).toHaveURL(/#configuracoes\?tab=personas$/);
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Personas e memórias');

    await page.goto('/#auditoria');
    await expect(page).toHaveURL(/#configuracoes\?tab=auditoria$/);
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Auditoria');

    // Revalidação pós-e7bcf15: evento tardio olympos:auth-changed deve preservar títulos das 3 subabas
    for (const [hash, expectedTitle] of [
      ['#licencas', 'Licenças e afastamentos'],
      ['#personas', 'Personas e memórias'],
      ['#auditoria', 'Auditoria'],
    ] as const) {
      await page.goto(`/${hash}`);
      await expect(page.locator('#pageHeaderTitle')).toHaveText(expectedTitle);
      await page.evaluate(() => {
        window.dispatchEvent(new CustomEvent('olympos:auth-changed'));
      });
      await page.waitForTimeout(120);
      await expect(page.locator('#pageHeaderTitle'), `Título preservado após auth-changed em ${hash}`).toHaveText(expectedTitle);
    }

    // Voltar e Avançar preservam o título da subaba
    await page.goBack();
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Personas e memórias');
    await page.goForward();
    await expect(page.locator('#pageHeaderTitle')).toHaveText('Auditoria');

    // Distinção clara entre Painel interno (#transporte) e Portal do Estudante (/transporte/)
    await page.goto('/#transporte');
    await expect(page.locator('#pageHeaderEyebrow')).toContainText(/Gestão interna/i);
    await expect(page.locator('#page-transporte')).toContainText(/Painel interno da equipe SMEB/i);
    await expect(page.locator('#page-transporte a[href="./transporte/"]')).toBeVisible();

    // Verificar --ol-field-bg nos campos secundários (Claro e Escuro)
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const expected = theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(35, 41, 55)';
      await page.goto('/#verificar-ato');
      const bgVerif = await page.locator('#f18VerifCodigoInput').evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bgVerif, `BG campo #verificar-ato (${theme})`).toBe(expected);
    }

    // Preferências preservadas após reload
    await page.evaluate(() => {
      localStorage.setItem('olympos_theme', 'dark');
      localStorage.setItem('olympos_high_contrast', '1');
    });
    await page.reload();
    const prefs = await page.evaluate(() => ({
      theme: localStorage.getItem('olympos_theme'),
      contrast: localStorage.getItem('olympos_high_contrast'),
    }));
    expect(prefs).toEqual({ theme: 'dark', contrast: '1' });
  });

  test('Hub (visitante): refluxo 320px/640px/1920px, forced-colors e retorno de foco por Escape', async ({ page }) => {
    await setupOlymposE2EContext(page, { profile: null });
    await page.context().route(/\/functions\/v1\/rede-escolar-publica$/i, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          data_referencia: '2026-12-28',
          escolas: [
            {
              inep: '01000099',
              nome: 'Escola Foco Teste',
              categoria: 'Escola',
              zona: 'Urbana',
              bairro_distrito: 'Centro',
              polo_territorial: 'SEDE_URBANO',
              endereco: 'Rua Central, 10',
              latitude: null,
              longitude: null,
              turnos: ['Matutino'],
              etapas_ofertadas: ['ANOS_INICIAIS'],
              horario_atendimento_secretaria: null,
              telefone_institucional_publico: null,
              email_institucional_publico: null,
            },
          ],
          calendario: [],
          cardapios: [],
        }),
      });
    });

    await page.setViewportSize({ width: 320, height: 720 });
    for (const hash of ['#visao-geral', '#verificar-ato', '#comunidade', '#configuracoes?tab=oraculo']) {
      await page.goto(`/${hash}`);
      await page.waitForTimeout(250);
      await assertNoHorizontalOverflow(page, `Hub 320px ${hash}`);
    }

    await page.setViewportSize({ width: 640, height: 720 });
    await page.goto('/#verificar-ato');
    await assertNoHorizontalOverflow(page, 'Hub 640px #verificar-ato');
    await assertZeroWcagBlockers(page, 'Hub 640px #verificar-ato light');

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/#verificar-ato');
    await assertNoHorizontalOverflow(page, 'Hub forced-colors #verificar-ato');
    await page.emulateMedia({ forcedColors: 'none' });

    // Teste de Escape + retorno de foco ao acionador em <dialog> nativo
    await page.goto('/#comunidade');
    const trigger = page.locator('#comunidadeEscolasLista button:has-text("Ver ficha e avisos")').first();
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await trigger.click();
    const dlg = page.locator('#comunidadeDetalheEscolaDialog');
    await expect(dlg).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).not.toBeVisible();
    await expect(trigger).toBeFocused();
  });

  test('Hub (servidor): refluxo 320px e WCAG 2.2 AA nas páginas operacionais restantes', async ({ page }) => {
    await setupOlymposE2EContext(page, { profile: 'MODERADOR' });
    await page.setViewportSize({ width: 320, height: 720 });

    for (const hash of ['#servidores', '#chamados', '#calendario', '#mural', '#chat', '#inventario', '#certificados', '#relatorios', '#transporte', '#portarias']) {
      await page.goto(`/${hash}`);
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, `Hub servidor 320px ${hash}`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#transporte');
    await assertZeroWcagBlockers(page, 'Hub #transporte 1440px light');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await assertZeroWcagBlockers(page, 'Hub #transporte 1440px dark');

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/#servidores');
    await assertNoHorizontalOverflow(page, 'Hub #servidores 1920px');
  });

  test('Portal do Transporte: refluxo 320px/640px/1920px, forced-colors, Escape na gaveta, erros sanitizados e preferências', async ({ page }) => {
    const token = 'sessao-lote4-estudante';
    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'autenticar_campo') {
        await route.fulfill({
          json: {
            ok: true,
            token,
            expiraEm: new Date(Date.now() + 300_000).toISOString(),
            conta: {
              id: 'conta-lote4',
              papel: 'ESTUDANTE',
              estudanteId: 'est-lote4',
              nomeExibicao: 'Estudante Lote 4',
              identificadorMascarado: '***.111.222-**',
              primeiroAcesso: false,
            },
          },
        });
        return;
      }
      await route.fulfill({ json: { ok: true } });
    });

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const { action } = route.request().postDataJSON() || {};
      if (action === 'getListsInscricao') {
        await route.fulfill({
          json: {
            ok: true,
            semestreAtual: { id: 'sem-1', codigo: '2026_2', label: '2026.2' },
            rotas: [{ id: 'r1', codigo: '01', nome: 'Rota Teste' }],
            paradas: [],
          },
        });
        return;
      }
      if (action === 'consultarMinhaInscricao') {
        await route.fulfill({
          json: {
            ok: true,
            encontrado: true,
            dados: {
              idAluno: 'CM-2026-0099',
              statusValidacao: 'EM_ANALISE',
              podeResgatarDocumentos: false,
              parecerEstudante: 'Aguardando conferência da equipe.',
              anexos: [],
            },
          },
        });
        return;
      }
      if (action === 'obterCarteiraDigital') {
        await route.fulfill({
          status: 500,
          json: { ok: false, mensagem: 'TypeError: Failed to fetch internal stack at render()' },
        });
        return;
      }
      await route.fulfill({ json: { ok: true, rotas: [], paradas: [], avisos: [], itens: [] } });
    });

    // 320px refluxo + Escape na gaveta móvel com retorno de foco
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/transporte/#inicio');
    for (const tab of ['inicio', 'consulta', 'inscricao', 'resgate', 'carteira', 'cartorio', 'fiscal', 'rotas-mural', 'ajustes'] as const) {
      await page.goto(`/transporte/#${tab}`);
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `Portal 320px #${tab}`);
    }

    const menuBtn = page.locator('#portalMobileMenuBtn');
    await expect(menuBtn).toBeVisible();
    await menuBtn.focus();
    await menuBtn.click();
    await expect(page.locator('#portalMobileSidebar')).toHaveAttribute('aria-hidden', 'false');
    await page.keyboard.press('Escape');
    await expect(page.locator('#portalMobileSidebar')).toHaveAttribute('aria-hidden', 'true');
    await expect(menuBtn).toBeFocused();

    // Cartório: ajuda de formato e erro inline junto ao campo
    await abrirSecaoPortal(page, 'cartorio');
    await expect(page.locator('#cartorioFormatoAjuda')).toBeVisible();
    await page.locator('#cartorioCodigoInput').fill('abc');
    await page.locator('#btnCartorioValidar').click();
    await expect(page.locator('#cartorioCampoErro')).toBeVisible();
    await expect(page.locator('#cartorioCodigoInput')).toHaveAttribute('aria-invalid', 'true');

    // Login como estudante para testar #resgate autenticado e #carteira com erro sanitizado
    await abrirSecaoPortal(page, 'conta');
    await page.locator('#authLoginIdent').fill('52998224725');
    await page.locator('#authLoginSenha').fill('senha-teste');
    await page.locator('#btnAuthEntrar').click();
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Lote 4');

    await abrirSecaoPortal(page, 'resgate');
    await expect(page.locator('#resgateOrientacaoTexto')).toContainText(/Sessão de estudante ativa/i);
    await page.locator('#btnResgateCarregar').click();
    await expect(page.locator('#resgateListaBox')).toContainText(/Nenhuma devolução documental pendente/i);

    await abrirSecaoPortal(page, 'carteira');
    await expect(page.locator('#carteiraDigitalBox')).toContainText(/Não foi possível atualizar sua carteirinha/i);
    const carteiraTxt = await page.locator('#carteiraDigitalBox').textContent();
    expect(carteiraTxt || '').not.toMatch(/TypeError|Failed to fetch|internal stack/i);

    // 640px & forced-colors & WCAG 2.2 AA
    await page.setViewportSize({ width: 640, height: 720 });
    await abrirSecaoPortal(page, 'ajustes');
    await assertNoHorizontalOverflow(page, 'Portal 640px #ajustes');
    await assertZeroWcagBlockers(page, 'Portal 640px #ajustes light');

    await page.emulateMedia({ forcedColors: 'active' });
    await assertNoHorizontalOverflow(page, 'Portal forced-colors #ajustes');
    await page.emulateMedia({ forcedColors: 'none' });

    // Preferências preservadas após reload
    await page.evaluate(() => {
      localStorage.setItem('olympos_transporte_theme', 'dark');
      localStorage.setItem('olympos_transporte_contrast', '1');
    });
    await page.reload();
    const portalPrefs = await page.evaluate(() => ({
      theme: localStorage.getItem('olympos_transporte_theme'),
      contrast: localStorage.getItem('olympos_transporte_contrast'),
    }));
    expect(portalPrefs).toEqual({ theme: 'dark', contrast: '1' });
  });
});
