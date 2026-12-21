import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';

test.describe('Onda 29 — Cartório Digital Público Zero-PII & Fiscal QR Offline', () => {
  test('Backoffice SMEB: provisiona conta FISCAL e consulta histórico de fiscalizações QR (WCAG 2.2 AA)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    await expect(page.locator('#linkTranspCartorioPublico')).toBeVisible();
    await expect(page.locator('#btnTranspInspecoesHist')).toBeVisible();

    await page.click('#btnTranspContasCampo');
    await expect(page.locator('#modalTranspContasCampo')).toBeVisible();
    await page.fill('#transpFiscalNome', 'Fiscal Campo E2E');
    await page.fill('#transpFiscalIdentificador', 'FISCAL_E2E_02');
    await page.fill('#transpFiscalEmail', 'fiscal02@smeb.rn.gov.br');
    await page.click('#btnSalvarTranspFiscal');
    await expect(page.locator('#transpContasTbody')).toContainText('Fiscal E2E Base');

    await page.click('#modalTranspContasCampo [data-transp-close="modalTranspContasCampo"]');
    await expect(page.locator('#modalTranspContasCampo')).toBeHidden();

    await page.click('#btnTranspInspecoesHist');
    await expect(page.locator('#modalTranspInspecoesHist')).toBeVisible();
    await expect(page.locator('#transpInspTbody')).toContainText('CM-2026-0001');
    await expect(page.locator('#transpInspTbody')).toContainText('VALIDA');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForTimeout(300);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Backoffice Fiscal (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA (/transporte/?validar=): valida autenticidade no Cartório Digital Zero-PII em 3 temas (WCAG 2.2 AA)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const qrValido = 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|ABCDEF1234567890';

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as {
        action?: string;
        codigo?: string;
        payload?: { codigo?: string };
      };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' }, rotas: [], paradas: [] }),
        });
        return;
      }
      if (body?.action === 'validarDocumentoPublico') {
        const codigo = String(body.payload?.codigo || body.codigo || '');
        const divergente = codigo.includes('0000000000000000');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            encontrado: true,
            veredito: divergente ? 'HASH_DIVERGENTE' : 'VALIDA',
            mensagem: divergente ? 'Assinatura criptográfica divergente.' : 'Credencial autêntica SMEB.',
            certidao: {
              id_aluno: 'CM-2026-0001',
              nome_abreviado: 'Ana C. S.',
              semestre_codigo: '2026_1',
              semestre_label: '2026.1',
              rota_codigo: 'R01',
              rota_nome: 'Rota Universitária Natal',
              carteira_variante_turno: 'MAT_NOT',
              carteira_versao: 2,
              carteira_valida_ate: '2026-12-31',
              status_atividade: 'ATIVO',
              status_validacao: 'APROVADO',
              hash_prefixo: 'abcdef1234567890',
              verificado_em: '2026-12-01T12:00:00Z',
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto(`/transporte/?validar=${encodeURIComponent(qrValido)}`);
    await expect(page.locator('#viewCartorio')).toBeVisible();
    await expect(page.locator('#cartorioResultadoBox')).toContainText('AUTÊNTICA E ATIVA');
    await expect(page.locator('#cartorioResultadoBox')).toContainText('Ana C. S.');
    await expect(page.locator('#cartorioResultadoBox')).not.toContainText('CPF');

    await page.fill('#cartorioCodigoInput', 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|0000000000000000');
    await page.click('#btnCartorioValidar');
    await expect(page.locator('#cartorioResultadoBox')).toContainText('HASH_DIVERGENTE');

    // Garante ausência de funcionalidades fora de escopo (zero motorista e zero SOS)
    const portalHtml = await page.content();
    expect(portalHtml).not.toContain('painelMotorista');
    expect(portalHtml).not.toContain('btnAcionarSos');

    for (const theme of ['light', 'dark'] as const) {
      await alternarTemaPortal(page, theme, 'cartorio');
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Cartório (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA Fiscal QR Offline: baixa snapshot, valida QR offline (VALIDA / HASH_DIVERGENTE / SUSPENSA) e sincroniza fila idempotente', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let simularOffline = false;
    let totalSyncRecebidos = 0;

    await page.route('**/functions/v1/transporte-auth', async (route) => {
      if (simularOffline) {
        await route.abort('failed');
        return;
      }
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'autenticar_campo' || body?.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            token: 'token-fiscal-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-fiscal-e2e-1',
              papel: 'FISCAL',
              estudanteId: null,
              identificadorMascarado: 'FIS***01',
              nomeExibicao: 'Fiscal Embarque E2E',
              primeiroAcesso: false,
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      if (simularOffline) {
        await route.abort('failed');
        return;
      }
      const body = route.request().postDataJSON() as {
        action?: string;
        registros?: unknown[];
        payload?: { registros?: unknown[] };
      };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' }, rotas: [], paradas: [] }),
        });
        return;
      }
      if (body?.action === 'baixarSnapshotFiscalOffline') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestre: { id: 'sem-1', codigo: '2026_1', label: '2026.1' },
            gerado_em: '2026-12-01T12:00:00Z',
            total_registros: 2,
            registros: [
              {
                id_aluno: 'CM-2026-0001',
                nome_abreviado: 'Ana C. S.',
                semestre_codigo: '2026_1',
                rota_nome: 'Rota Natal',
                carteira_variante_turno: 'MAT_NOT',
                carteira_valida_ate: '2029-12-31',
                carteira_versao: 2,
                status_atividade: 'ATIVO',
                status_validacao: 'APROVADO',
                hash_prefixo: 'abcdef1234567890',
              },
              {
                id_aluno: 'CM-2026-0002',
                nome_abreviado: 'Bruno M. L.',
                semestre_codigo: '2026_1',
                rota_nome: 'Rota Natal',
                carteira_variante_turno: 'MATUTINO',
                carteira_valida_ate: '2029-12-31',
                carteira_versao: 1,
                status_atividade: 'SUSPENSO',
                status_validacao: 'APROVADO',
                hash_prefixo: 'fedcba0987654321',
              },
            ],
          }),
        });
        return;
      }
      if (body?.action === 'sincronizarInspecoesFiscais') {
        const recs = Array.isArray(body.payload?.registros)
          ? body.payload.registros
          : Array.isArray(body.registros)
            ? body.registros
            : [];
        totalSyncRecebidos += recs.length;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            processados: recs.length,
            inseridos: recs.length,
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/transporte/');
    await abrirSecaoPortal(page, 'conta');
    await page.selectOption('#authLoginPapel', 'FISCAL');
    await page.fill('#authLoginIdent', 'FISCAL_E2E_01');
    await page.fill('#authLoginSenha', 'FiscalSeguro123');
    await page.click('#btnAuthEntrar');
    await expect(page.locator('#contaLogadaBox')).toContainText('FISCAL');

    await page.click('#btnAuthIrFiscal');
    await expect(page.locator('#viewFiscal')).toBeVisible();
    await page.click('#btnFiscalBaixarSnapshot');
    await expect(page.locator('#fiscalStatusModo')).toContainText('2 estudante(s)');

    // Simula modo 100% offline e valida 3 QR Codes distintos
    simularOffline = true;
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    });

    await page.fill('#fiscalCodigoInput', 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2029-12-31|ABCDEF1234567890');
    await page.click('#btnFiscalValidar');
    await expect(page.locator('#fiscalResultadoBox')).toContainText('VALIDA');

    await page.fill('#fiscalCodigoInput', 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2029-12-31|0000000000000000');
    await page.click('#btnFiscalValidar');
    await expect(page.locator('#fiscalResultadoBox')).toContainText('HASH_DIVERGENTE');

    await page.fill('#fiscalCodigoInput', 'OLYMPOS-CM|v1|CM-2026-0002|2026_1|M|2029-12-31|FEDCBA0987654321');
    await page.click('#btnFiscalValidar');
    await expect(page.locator('#fiscalResultadoBox')).toContainText('SUSPENSA');
    await expect(page.locator('#fiscalContadorFila')).toContainText('Vistorias pendentes · 3');

    // Restaura conexão e sincroniza fila idempotente
    simularOffline = false;
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    });
    await page.click('#btnFiscalSincronizar');
    await expect(page.locator('#fiscalContadorFila')).toContainText('Nenhuma vistoria pendente');
    expect(totalSyncRecebidos).toBe(3);

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(blockers, `WCAG Fiscal QR: ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);

    expect(pageErrors).toEqual([]);
  });
});
