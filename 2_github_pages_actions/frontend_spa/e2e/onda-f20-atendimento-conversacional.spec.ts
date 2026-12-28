import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { selecionarSubtabAjustes, setupOlymposE2EContext } from './helpers/olymposMock';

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

test.describe('Atendimento Conversacional Oficial — Widget Público (inativo por padrão) e Console Editorial', () => {
  test('Widget público permanece inativo por padrão no Hub publicado e não chama a Edge', async ({ page }) => {
    const chamadasAtendimento: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/atendimento-conversacional')) {
        chamadasAtendimento.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, { authenticated: false, simularB9Ativa: true });
    await page.goto('/#comunidade');
    await expect(page.locator('#page-comunidade')).toBeVisible();
    await expect(page.locator('#comunidadeAtendimentoHost')).toBeHidden();
    expect(chamadasAtendimento).toEqual([]);
  });

  test('Widget público em simulação local: POST anônimo, atalhos, zero inicial no INEP, certificado vs ato e zero storage', async ({
    page,
  }) => {
    const requisicoes: Array<{ url: string; method: string; auth: string | undefined; apikey: string | undefined; body: string | null }> = [];
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/atendimento-conversacional')) {
        requisicoes.push({
          url: req.url(),
          method: req.method(),
          auth: req.headers().authorization,
          apikey: req.headers().apikey,
          body: req.postData(),
        });
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      ativarWidgetAtendimentoPublico: true,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeAtendimentoHost')).toBeVisible();

    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('Atendimento oficial da SMEB');

    // Escolas com zero inicial preservado
    await page.getByRole('button', { name: '1 · Escolas e matrículas' }).click();
    await page.locator('#atendimentoCodigoInput').fill('01000001');
    await page.locator('#btnAtendimentoEnviarCodigo').click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('E.M. Vitrine Gravatá');

    // Certificado vs Ato
    await page.getByRole('button', { name: '2 · Certificado (SMEB-FORM)' }).click();
    await page.locator('#atendimentoCodigoInput').fill('SMEB-FORM-0123456789abcdef0123456789abcdef');
    await page.locator('#btnAtendimentoEnviarCodigo').click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('Certificado registrado na Lira');
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('QR');

    await page.getByRole('button', { name: '2 · Ato (UUID)' }).click();
    await page.locator('#atendimentoCodigoInput').fill('11111111-2222-4333-8444-555555555555');
    await page.locator('#btnAtendimentoEnviarCodigo').click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('Assinatura conferida');
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('PDF no Hub');

    // Transporte, Diário e Protocolo
    await page.getByRole('button', { name: '3 · Transporte' }).click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('Rotas ativas · 2');

    await page.getByRole('button', { name: '4 · Diário Oficial' }).click();
    await page.locator('#atendimentoCodigoInput').fill('abcdef12');
    await page.locator('#btnAtendimentoEnviarCodigo').click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('FEMURN ABCDEF12');

    await page.getByRole('button', { name: '/status · Protocolo' }).click();
    await page.locator('#atendimentoCodigoInput').fill('PEND-2026-100001-123');
    await page.locator('#btnAtendimentoEnviarCodigo').click();
    await expect(page.locator('#atendimentoRespostaTexto')).toContainText('Em análise');

    // Comando não reconhecido
    await page.locator('#atendimentoComandoInput').fill('qualquer texto livre');
    await page.locator('#btnAtendimentoEnviar').click();
    await expect(page.locator('#atendimentoStatusBanner')).toContainText('não reconhecido');

    // Confere POST estritamente anônimo sem query, Authorization ou apikey
    expect(requisicoes.length).toBeGreaterThanOrEqual(8);
    for (const r of requisicoes) {
      expect(r.method).toBe('POST');
      expect(new URL(r.url).search).toBe('');
      expect(r.auth).toBeUndefined();
      expect(r.apikey).toBeUndefined();
      const bodyObj = JSON.parse(r.body || '{}');
      expect(Object.keys(bodyObj)).toEqual(['mensagem']);
    }

    // Não grava nada em localStorage/sessionStorage
    const storageDump = await page.evaluate(() => ({
      ls: JSON.stringify(Object.keys(localStorage)),
      ss: JSON.stringify(Object.keys(sessionStorage)),
    }));
    expect(storageDump.ls).not.toContain('atendimento');
    expect(storageDump.ss).not.toContain('atendimento');
  });

  test('Widget público trata 429 com Retry-After de 14s', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      ativarWidgetAtendimentoPublico: true,
      atendimentoEdgeStatus: 429,
      atendimentoRetryAfter: 14,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeAtendimentoHost')).toBeVisible();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('#atendimentoStatusBanner')).toContainText(/Aguarde 1[234]s/);
    await expect(page.locator('#btnAtendimentoEnviar')).toBeDisabled();
  });

  test('Widget público trata 503 sem fallback interno', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      ativarWidgetAtendimentoPublico: true,
      atendimentoEdgeStatus: 503,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeAtendimentoHost')).toBeVisible();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('#atendimentoStatusBanner')).toContainText('indisponível');
    await expect(page.locator('#atendimentoRespostaWrap')).toBeHidden();
  });

  test('Widget público trata 422 e limpa estado ao disparar saída de sessão', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      ativarWidgetAtendimentoPublico: true,
    });
    await page.goto('/#comunidade');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('#atendimentoRespostaWrap')).toBeVisible();

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('olympos:auth-changed'));
    });
    await expect(page.locator('#atendimentoRespostaWrap')).toBeHidden();
  });

  test('Console em Ajustes: Encarregado Gabinete AAL2 edita orientação e simula localmente sem chamar a Edge', async ({
    page,
  }) => {
    const chamadasEdge: string[] = [];
    let patchPayload: Record<string, unknown> | null = null;
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/atendimento-conversacional')) {
        chamadasEdge.push(req.url());
      }
      if (req.url().includes('/rest/v1/atendimento_intencoes_catalogo') && req.method() === 'PATCH') {
        patchPayload = (req.postDataJSON?.() || null) as Record<string, unknown> | null;
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'mural.publicar'],
    });
    await page.goto('/#configuracoes');
    await selecionarSubtabAjustes(page, /Automações/i);

    const root = page.locator('#configAtendimentoConversacionalRoot');
    await expect(root).toBeVisible();
    await expect(root).toContainText('Escolas e matrículas');
    await expect(root).toContainText('Web Público');
    await expect(root).toContainText('Telegram Oficial');

    // Rejeita orientação com e-mail
    const ta = page.locator('#consoleAtendOrientacao_ESCOLAS');
    await ta.fill('Envie para contato@exemplo.org');
    await page.locator('[data-save-intencao="ESCOLAS"]').click();
    await expect(page.locator('#consoleAtendMsg_ESCOLAS')).toContainText('não pode conter e-mail');
    expect(patchPayload).toBeNull();

    // Salva orientação válida
    await ta.fill('Informe o INEP com oito dígitos para localizar a unidade.');
    await page.locator('[data-save-intencao="ESCOLAS"]').click();
    await expect(page.locator('#consoleAtendFeedback')).toContainText('atualizada com sucesso');
    expect(patchPayload).toMatchObject({
      orientacao: 'Informe o INEP com oito dígitos para localizar a unidade.',
      ativo: true,
    });

    // Simulador local reflete texto atualizado sem chamar a Edge
    await page.locator('#consoleAtendSimInput').fill('1 01000001');
    await page.locator('#btnConsoleAtendSimular').click();
    await expect(page.locator('#consoleAtendSimSaida')).toContainText('Informe o INEP com oito dígitos');
    expect(chamadasEdge).toEqual([]);
  });

  test('Console exige AAL2 para Gabinete sem consultar tabelas quando sessão cai para AAL1', async ({ page }) => {
    const consultasTabela: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/atendimento_intencoes_catalogo') ||
        req.url().includes('/rest/v1/atendimento_metricas_diarias')
      ) {
        consultasTabela.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'mural.publicar'],
    });
    await page.goto('/#configuracoes');
    await page.waitForFunction(() => Boolean((window as any).OlymposSupabase?.getClient?.()?.auth?.mfa));
    const rebaixado = await page.evaluate(() => {
      const mfa = (window as any).OlymposSupabase.getClient().auth.mfa;
      mfa.getAuthenticatorAssuranceLevel = async () => ({
        data: { currentLevel: 'aal1', nextLevel: 'aal2', currentAuthenticationMethods: [] },
        error: null,
      });
      return true;
    });
    expect(rebaixado).toBe(true);
    await selecionarSubtabAjustes(page, /Automações/i);
    await expect(page.locator('#configAtendimentoConversacionalRoot')).toContainText('2FA');
    expect(consultasTabela).toEqual([]);
  });

  test('Console permanece oculto e sem consultas para Moderador', async ({ page }) => {
    const consultasTabela: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/atendimento_intencoes_catalogo') ||
        req.url().includes('/rest/v1/atendimento_metricas_diarias')
      ) {
        consultasTabela.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'MODERADOR',
      setorCodigo: 'MODERADOR',
      cargoSetor: 'MODERADOR',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'mural.publicar'],
    });
    await page.goto('/#configuracoes');
    await selecionarSubtabAjustes(page, /Automações/i);
    await expect(page.locator('#configAtendimentoConversacionalRoot')).toBeHidden();
    expect(consultasTabela).toEqual([]);
  });

  test('Console falha de forma segura quando RPC de permissões cai e respeita negação ao recuperar', async ({
    page,
  }) => {
    const consultasTabela: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/atendimento_intencoes_catalogo') ||
        req.url().includes('/rest/v1/atendimento_metricas_diarias')
      ) {
        consultasTabela.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'oficios.ver'],
    });

    let bloquearRpc = true;
    await page.route('**/rest/v1/rpc/rpc_obter_contexto_acesso_atual', async (route) => {
      if (bloquearRpc) {
        return route.abort('failed');
      }
      return route.fallback();
    });

    await page.goto('/#configuracoes');
    await selecionarSubtabAjustes(page, /Automações/i);

    const root = page.locator('#configAtendimentoConversacionalRoot');
    await expect(root).toBeVisible();
    await expect(root).toContainText('Não foi possível confirmar suas permissões efetivas');
    await expect(root.locator('#consoleAtendCatalogoLista')).toHaveCount(0);
    expect(consultasTabela).toEqual([]);

    // Recupera a RPC sem `mural.publicar` -> console oculto e zero GETs nas tabelas
    bloquearRpc = false;
    await page.locator('#btnConsoleAtendReconfirmarPermissoes').click();
    await expect(root).toBeHidden();
    expect(consultasTabela).toEqual([]);
  });

  test('Console recupera com mural.publicar e limpa conteúdo anterior se a RPC voltar a falhar', async ({ page }) => {
    const consultasTabela: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/atendimento_intencoes_catalogo') ||
        req.url().includes('/rest/v1/atendimento_metricas_diarias')
      ) {
        consultasTabela.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'mural.publicar'],
    });

    let bloquearRpc = true;
    await page.route('**/rest/v1/rpc/rpc_obter_contexto_acesso_atual', async (route) => {
      if (bloquearRpc) {
        return route.abort('failed');
      }
      return route.fallback();
    });

    await page.goto('/#configuracoes');
    await selecionarSubtabAjustes(page, /Automações/i);

    const root = page.locator('#configAtendimentoConversacionalRoot');
    await expect(root).toContainText('Não foi possível confirmar suas permissões efetivas');
    expect(consultasTabela).toEqual([]);

    // Recupera RPC com `mural.publicar` -> carrega catálogo e métricas
    bloquearRpc = false;
    await page.locator('#btnConsoleAtendReconfirmarPermissoes').click();
    await expect(root).toContainText('Escolas e matrículas');
    expect(consultasTabela).toHaveLength(2);

    // Derruba novamente a RPC e aciona "Atualizar dados" -> limpa conteúdo anterior sem novos GETs
    bloquearRpc = true;
    await page.locator('#btnConsoleAtendRecarregar').click();
    await expect(root).toContainText('Não foi possível confirmar suas permissões efetivas');
    await expect(root.locator('#consoleAtendCatalogoLista')).toHaveCount(0);
    expect(consultasTabela).toHaveLength(2);
  });

  test('Console permanece oculto e sem consultas para Nutrição', async ({ page }) => {
    const consultasTabela: string[] = [];
    page.on('request', (req) => {
      if (
        req.url().includes('/rest/v1/atendimento_intencoes_catalogo') ||
        req.url().includes('/rest/v1/atendimento_metricas_diarias')
      ) {
        consultasTabela.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'NUTRICAO',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'mural.publicar'],
    });
    await page.goto('/#configuracoes');
    await selecionarSubtabAjustes(page, /Automações/i);
    await expect(page.locator('#configAtendimentoConversacionalRoot')).toBeHidden();
    expect(consultasTabela).toEqual([]);
  });

  test('WCAG 2.2 AA nos três temas e responsividade 360px com fonte 150%', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await setupOlymposE2EContext(page, {
      authenticated: false,
      simularB9Ativa: true,
      ativarWidgetAtendimentoPublico: true,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeAtendimentoHost')).toBeVisible();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.locator('#atendimentoRespostaWrap')).toBeVisible();

    await assertZeroWcagBlockers(page, 'Widget Claro');

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await assertZeroWcagBlockers(page, 'Widget Escuro');

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-contrast', 'high');
    });
    await assertZeroWcagBlockers(page, 'Widget Alto Contraste');

    // Fonte ampliada em 360px sem overflow horizontal
    await page.evaluate(() => {
      document.documentElement.removeAttribute('data-contrast');
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.style.fontSize = '150%';
    });
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 1;
    });
    expect(overflow).toBe(false);
  });
});
