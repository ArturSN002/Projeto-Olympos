import { expect, test, type Page } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const SEIS_CONTROLES_CONTA = [
  '#btnAtivarMfaConfig',
  '#btnAtualizarSessoesConfig',
  '#btnEncerrarTodasSessoesConfig',
  '#btnRevogarTodosDispositivosConfig',
  '#btnAbrirGestaoChavesAtos',
  '#configLogoutBtn',
] as const;

async function mockPortalTransporteBase(
  page: Page,
  opts: {
    comEstudante?: boolean;
    vereditoCartorio?: 'VALIDA' | 'NAO_ENCONTRADO';
  } = {},
) {
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    const body = (route.request().postDataJSON() || {}) as {
      action?: string;
      codigo?: string;
      payload?: { codigo?: string };
    };
    if (body.action === 'getListsInscricao') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          semestreAtual: { id: 'sem-1', codigo: '2026_2', label: '2026.2' },
          rotas: [],
          paradas: [],
        }),
      });
      return;
    }
    if (body.action === 'getMural') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, avisos: [] }),
      });
      return;
    }
    if (body.action === 'validarDocumentoPublico') {
      const codigo = String(body.payload?.codigo || body.codigo || '');
      const valido = opts.vereditoCartorio === 'VALIDA' || codigo === 'CM-2026-0099';
      if (valido) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            encontrado: true,
            veredito: 'VALIDA',
            mensagem: 'Credencial autêntica SMEB.',
            certidao: {
              id_aluno: 'CM-2026-0099',
              nome_abreviado: 'Maria E. S.',
              semestre_codigo: '2026_2',
              semestre_label: '2026.2',
              rota_codigo: 'R01',
              rota_nome: 'Rota Sintética Noturna',
              carteira_variante_turno: 'NOT',
              carteira_versao: 1,
              carteira_valida_ate: '2026-12-31',
              status_atividade: 'ATIVO',
              status_validacao: 'APROVADO',
              hash_prefixo: '0123456789abcdef',
              verificado_em: '2026-12-29T12:00:00Z',
            },
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            encontrado: false,
            veredito: 'NAO_ENCONTRADO',
            mensagem: 'Documento não localizado para o código informado.',
          }),
        });
      }
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  if (opts.comEstudante) {
    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = (route.request().postDataJSON() || {}) as { action?: string };
      if (body.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            conta: {
              id: 'conta-est-f22',
              papel: 'ESTUDANTE',
              estudanteId: 'est-f22-1',
              identificadorMascarado: '***.111.222-**',
              nomeExibicao: 'Estudante Sintético F22',
              primeiroAcesso: false,
            },
            resumoInscricao: null,
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.addInitScript(() => {
      const sess = {
        token: 'tok-est-sintetico-f22',
        expiraEm: new Date(Date.now() + 86_400_000).toISOString(),
        conta: {
          id: 'conta-est-f22',
          papel: 'ESTUDANTE',
          estudanteId: 'est-f22-1',
          identificadorMascarado: '***.111.222-**',
          nomeExibicao: 'Estudante Sintético F22',
          primeiroAcesso: false,
        },
      };
      sessionStorage.setItem('olympos_transporte_sessao_v1', JSON.stringify(sess));
      localStorage.setItem('olympos_transporte_sessao_v1', JSON.stringify(sess));
    });
  }
}

test.describe('Onda F22.3 — QA-04, QA-03 e QA-05', () => {
  test('QA-04: visitante e pós-logout ocultam 6 controles de conta; preferências e verificador público seguem acessíveis; revogação distingue erros remotos', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, { authenticated: false });
    await page.goto('/#configuracoes?tab=aparencia');
    await expect(page.locator('#subpaneAjustesAparencia')).toBeVisible();

    for (const sel of SEIS_CONTROLES_CONTA) {
      await expect(page.locator(sel), `visitante não deve ver ${sel}`).toBeHidden();
    }
    await expect(page.locator('#configTemaSelect')).toBeVisible();
    await expect(page.locator('#configAltoContrasteToggle')).toBeVisible();
    await expect(page.locator('#configDensidadeCompactaToggle')).toBeVisible();
    await expect(page.locator('#configLoginBtn')).toBeVisible();
    await expect(page.locator('#btnAbrirVerificadorPublicoConfig')).toBeVisible();
    await expect(page.locator('#btnAbrirVerificadorPublicoConfig')).toHaveText(/Abrir verificador público/i);

    await page.click('#btnAbrirVerificadorPublicoConfig');
    await expect(page).toHaveURL(/#verificar-ato/);
    await expect(page.locator('#page-verificar-ato')).toBeVisible();

    // Contexto autenticado (Moderador simulado) + 5 cenários de device-trust
    const ctxAuth = await page.context().browser()!.newContext({ baseURL: 'http://127.0.0.1:4173' });
    const pageAuth = await ctxAuth.newPage();
    pageAuth.on('pageerror', (err) => pageErrors.push(err.message));

    let revokeScenario: 'ok' | '401' | '403' | 'network' = 'ok';
    await setupOlymposE2EContext(pageAuth, { role: 'MODERADOR' });
    await pageAuth.route('**/functions/v1/device-trust', async (route) => {
      const body = (route.request().postDataJSON() || {}) as { action?: string };
      if (body.action === 'list') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            devices: [
              {
                id: 'dev-sintetico-1',
                device_label: 'Chrome E2E F22',
                trusted_until: new Date(Date.now() + 900_000).toISOString(),
                revoked_at: null,
              },
            ],
          }),
        });
        return;
      }
      if (body.action === 'revoke') {
        if (revokeScenario === 'network') {
          await route.abort('failed');
          return;
        }
        if (revokeScenario === '401') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false, mensagem: 'Sessão expirada.' }),
          });
          return;
        }
        if (revokeScenario === '403') {
          await route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false, mensagem: 'Permissão negada para revogar.' }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await pageAuth.goto('/#configuracoes?tab=aparencia');
    await expect(pageAuth.locator('#subpaneAjustesAparencia')).toBeVisible();
    for (const sel of SEIS_CONTROLES_CONTA) {
      await expect(pageAuth.locator(sel), `moderador deve ver ${sel}`).toBeVisible();
    }
    await expect(pageAuth.locator('#configLoginBtn')).toBeHidden();

    // Verifica os 5 cenários de revogarAparelho sem falso sucesso remoto
    const resMissing = await pageAuth.evaluate(async () => {
      return await (window as any).OlymposDeviceTrust.revogarAparelho('', { userId: 'u1', deviceId: 'dev-1' });
    });
    expect(resMissing.ok).toBe(false);
    expect(resMissing.remoteConfirmed).toBe(false);
    expect(resMissing.reason).toBe('missing_token');

    for (const [scenario, expectedReason] of [
      ['401', 'unauthorized'],
      ['403', 'forbidden'],
      ['network', 'network_error'],
      ['ok', undefined],
    ] as const) {
      revokeScenario = scenario;
      const res = await pageAuth.evaluate(async () => {
        return await (window as any).OlymposDeviceTrust.revogarAparelho('jwt-sintetico', {
          userId: 'u1',
          deviceId: 'dev-sintetico-1',
        });
      });
      if (scenario === 'ok') {
        expect(res.ok).toBe(true);
        expect(res.remoteConfirmed).toBe(true);
      } else {
        expect(res.ok, scenario).toBe(false);
        expect(res.remoteConfirmed, scenario).toBe(false);
        expect(res.reason, scenario).toBe(expectedReason);
      }
    }

    // Fluxo UI: erro 403 deve avisar que não houve confirmação remota
    revokeScenario = '403';
    await pageAuth.click('#btnRevogarTodosDispositivosConfig');
    const dialogConfirm = pageAuth.locator('dialog[open] button:has-text("Revogar todos")');
    await expect(dialogConfirm).toBeVisible();
    await dialogConfirm.click();
    await expect(pageAuth.locator('#statusRevogacaoDispositivosConfig')).toContainText(/não foi confirmada|apenas os dados locais/i);

    // Pós-logout: aguarda conclusão assíncrona do logout antes de reabrir Ajustes
    await pageAuth.click('#configLogoutBtn');
    await expect(pageAuth.locator('#userBadgeName')).toHaveText('Entrar');
    await expect(pageAuth).toHaveURL(/#visao-geral/);
    await pageAuth.goto('/#configuracoes?tab=aparencia');
    await expect(pageAuth.locator('#subpaneAjustesAparencia')).toBeVisible();
    for (const sel of SEIS_CONTROLES_CONTA) {
      await expect(pageAuth.locator(sel), `pós-logout não deve ver ${sel}`).toBeHidden();
    }
    await expect(pageAuth.locator('#configUserLabel')).toContainText(/Visitante/i);
    await expect(pageAuth.locator('#configLoginBtn')).toBeVisible();
    await expect(pageAuth.locator('#btnAbrirVerificadorPublicoConfig')).toBeVisible();

    await ctxAuth.close();
    expect(pageErrors).toEqual([]);
  });

  test('QA-03: #linkTranspCartorioPublico abre Cartório Digital diretamente em nova guia, sobrevive à recarga e preserva ?validar=', async ({
    page,
    context,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });
    await page.goto('/#transporte');
    const link = page.locator('#linkTranspCartorioPublico');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', './transporte/#cartorio');

    // Abre em nova guia como visitante
    await mockPortalTransporteBase(page, { comEstudante: false });
    const popupPromise = context.waitForEvent('page');
    await link.click();
    const popup = await popupPromise;
    await mockPortalTransporteBase(popup, { comEstudante: false });
    await popup.waitForLoadState('domcontentloaded');
    await expect(popup).toHaveURL(/\/transporte\/#cartorio$/);
    await expect(popup.locator('#viewCartorio')).toBeVisible();
    await popup.reload();
    await expect(popup.locator('#viewCartorio')).toBeVisible();
    await popup.close();

    // Nova guia com estudante sintético + recarga
    const ctxEst = await page.context().browser()!.newContext({ baseURL: 'http://127.0.0.1:4173' });
    const pageEst = await ctxEst.newPage();
    pageEst.on('pageerror', (err) => pageErrors.push(err.message));
    await mockPortalTransporteBase(pageEst, { comEstudante: true });
    await pageEst.goto('/transporte/#cartorio');
    await expect(pageEst.locator('#viewCartorio')).toBeVisible();
    await pageEst.reload();
    await expect(pageEst.locator('#viewCartorio')).toBeVisible();

    // Fluxo ?validar= protocolo sintético válido
    await pageEst.goto('/transporte/?validar=CM-2026-0099');
    await expect(pageEst.locator('#viewCartorio')).toBeVisible();
    await expect(pageEst.locator('#cartorioCodigoInput')).toHaveValue('CM-2026-0099');
    await expect(pageEst.locator('#cartorioResultadoBox')).toContainText(/AUTÊNTICA|VALIDA/i);

    // Fluxo ?validar= protocolo inexistente (formato válido, não encontrado)
    await pageEst.goto('/transporte/?validar=CM-2026-9999');
    await expect(pageEst.locator('#viewCartorio')).toBeVisible();
    await expect(pageEst.locator('#cartorioResultadoBox')).toContainText(/não localizado|não encontrada|inválid/i);

    // Fluxo ?validar= formato inválido (mensagem inline acessível)
    await pageEst.goto('/transporte/?validar=DOC-INVALIDO-999');
    await expect(pageEst.locator('#viewCartorio')).toBeVisible();
    await expect(pageEst.locator('#cartorioCampoErro')).toContainText(/Formato inválido/i);

    await ctxEst.close();
    expect(pageErrors).toEqual([]);
  });

  test('QA-05: subabas de Transporte, PSS e Pendências sobrevivem a link direto, recarga, histórico e sessão tardia sem vazar filtros nem abas restritas', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, { role: 'MODERADOR' });

    // Transporte: rotas, paradas e lgpd + histórico + recarga
    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    await page.click('#tabBtnTranspRotasFrota');
    await expect(page).toHaveURL(/#transporte\?tab=rotas$/);
    await expect(page.locator('#transpTabRotasFrota')).toBeVisible();

    await page.click('#tabBtnTranspParadas');
    await expect(page).toHaveURL(/#transporte\?tab=paradas$/);
    await expect(page.locator('#transpTabParadas')).toBeVisible();

    await page.click('#tabBtnTranspLgpdMigracao');
    await expect(page).toHaveURL(/#transporte\?tab=lgpd$/);
    await expect(page.locator('#transpTabLgpdMigracao')).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/#transporte\?tab=lgpd$/);
    await expect(page.locator('#transpTabLgpdMigracao')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/#transporte\?tab=paradas$/);
    await expect(page.locator('#transpTabParadas')).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(/#transporte\?tab=lgpd$/);
    await expect(page.locator('#transpTabLgpdMigracao')).toBeVisible();

    // Allowlist descarta parâmetros desconhecidos / pessoais
    await page.goto('/#transporte?tab=invalida&cpf=12345678901');
    await expect(page).toHaveURL(/#transporte$/);
    await expect(page.locator('#transpTabPainel')).toBeVisible();

    // PSS: 2ª fase + recarga + histórico (seleciona fase 3 "Avaliação" antes, pois apenas abas da fase ficam visíveis — QA-07)
    await page.goto('/#processos-seletivos');
    await expect(page.locator('#page-processos-seletivos')).toBeVisible();
    await page.click('#pssUi5Wizard [data-pss-step="notas"]');
    await page.click('.pss-subtab-btn[data-pss-tab="segunda-fase"]');
    await expect(page).toHaveURL(/#processos-seletivos\?tab=segunda-fase$/);
    await expect(page.locator('#pssTabSegundaFase')).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/#processos-seletivos\?tab=segunda-fase$/);
    await expect(page.locator('#pssTabSegundaFase')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/#processos-seletivos\?tab=notas$/);
    await expect(page.locator('#pssTabNotas')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/#processos-seletivos$/);
    await expect(page.locator('#pssTabEditais')).toBeVisible();

    // Pendências: Kanban, Setor, PDDE + sem filtros pessoais na URL
    await page.goto('/#chamados');
    await expect(page.locator('#page-chamados')).toBeVisible();
    await page.click('#btnChamadosViewKanban');
    await expect(page).toHaveURL(/#chamados\?visao=kanban$/);
    await expect(page.locator('#chamadosKanbanRoot')).toBeVisible();

    await page.fill('#chamadosBuscaInput', 'filtro-pessoal-nao-expor');
    await expect(page).toHaveURL(/#chamados\?visao=kanban$/);

    await page.reload();
    await expect(page).toHaveURL(/#chamados\?visao=kanban$/);
    await expect(page.locator('#chamadosKanbanRoot')).toBeVisible();

    await page.goto('/#chamados?visao=setor');
    await expect(page.locator('#btnChamadosViewSetor')).toHaveClass(/is-active/);
    await expect(page.locator('#chamadosPrazosSetorRoot')).toBeVisible();

    await page.goto('/#chamados?visao=pdde');
    await expect(page.locator('#btnChamadosViewPdde')).toHaveClass(/is-active/);
    await expect(page.locator('#chamadosPddeRoot')).toBeVisible();

    // Regressões de Portarias e Ajustes
    await page.goto('/#portarias?tab=licencas');
    await expect(page.locator('#pageHeaderTitle')).toContainText(/Licenças/i);

    await page.goto('/#configuracoes?tab=personas');
    await expect(page.locator('#pageHeaderTitle')).toContainText(/Personas|Memórias/i);

    await page.goto('/#configuracoes?tab=auditoria');
    await expect(page.locator('#pageHeaderTitle')).toContainText(/Auditoria/i);

    // Perfil com transporte.ver mas sem transporte.auditar (GABINETE/MEMBRO) não restaura abas lgpd nem auditoria
    const ctxRestrito = await page.context().browser()!.newContext({ baseURL: 'http://127.0.0.1:4173' });
    const pageRestrito = await ctxRestrito.newPage();
    pageRestrito.on('pageerror', (err) => pageErrors.push(err.message));
    await setupOlymposE2EContext(pageRestrito, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'MEMBRO',
    });
    await pageRestrito.goto('/#transporte?tab=lgpd');
    await expect(pageRestrito).toHaveURL(/#transporte$/);
    await expect(pageRestrito.locator('#transpTabLgpdMigracao')).toBeHidden();
    await expect(pageRestrito.locator('#transpTabPainel')).toBeVisible();

    await pageRestrito.goto('/#transporte?tab=auditoria');
    await expect(pageRestrito).toHaveURL(/#transporte$/);
    await expect(pageRestrito.locator('#transpTabAuditoria')).toBeHidden();
    await expect(pageRestrito.locator('#transpTabPainel')).toBeVisible();
    await ctxRestrito.close();

    // Sessão tardia (hidratação atrasada em 350ms) preserva ?tab=rotas, ?tab=segunda-fase e ?visao=kanban
    const ctxTardia = await page.context().browser()!.newContext({ baseURL: 'http://127.0.0.1:4173' });
    const pageTardia = await ctxTardia.newPage();
    pageTardia.on('pageerror', (err) => pageErrors.push(err.message));
    await setupOlymposE2EContext(pageTardia, { role: 'MODERADOR' });
    await pageTardia.route('**/rest/v1/rpc/rpc_meu_contexto_acesso', async (route) => {
      await new Promise((r) => setTimeout(r, 350));
      await route.fallback();
    });
    await pageTardia.goto('/#transporte?tab=rotas');
    await expect(pageTardia).toHaveURL(/#transporte\?tab=rotas$/);
    await expect(pageTardia.locator('#transpTabRotasFrota')).toBeVisible();

    await pageTardia.goto('/#processos-seletivos?tab=segunda-fase');
    await expect(pageTardia).toHaveURL(/#processos-seletivos\?tab=segunda-fase$/);
    await expect(pageTardia.locator('#pssTabSegundaFase')).toBeVisible();

    await pageTardia.goto('/#chamados?visao=kanban');
    await expect(pageTardia).toHaveURL(/#chamados\?visao=kanban$/);
    await expect(pageTardia.locator('#chamadosKanbanRoot')).toBeVisible();
    await ctxTardia.close();

    expect(pageErrors).toEqual([]);
  });
});
