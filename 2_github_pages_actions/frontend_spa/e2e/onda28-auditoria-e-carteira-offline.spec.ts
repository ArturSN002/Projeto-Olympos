import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';

function gerarCpfSinteticoO28(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test.describe('Onda 28 — Mesa de Auditoria Humana, Visualizador Drive & Carteirinha Offline', () => {
  test('Backoffice: audita dossiê, visualiza anexo Base64 via HMAC sem expor Drive URL e aprova gerando prévia M+N (WCAG 2.2 AA)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // O semestre do dossiê simulado termina em 20/12/2026.
    await page.clock.setFixedTime(new Date('2026-12-10T12:00:00-03:00'));
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();

    await page.click('#tabBtnTranspAuditoria');
    await expect(page.locator('#transpTabAuditoria')).toBeVisible();
    await expect(page.locator('#transpAuditoriaTbody')).toContainText('CM-2026-0001');

    await page.click('.transp-btn-abrir-auditoria');
    await expect(page.locator('#modalTranspAuditoriaDetalhe')).toBeVisible();
    await expect(page.locator('#transpAudDossieResumo')).toContainText('M+N');

    await expect(page.locator('.transp-btn-ver-drive')).toHaveCount(0);
    await page.fill('#transpAudMotivoRevelacao', 'Validação do comprovante para auditoria.');
    await page.click('#btnTranspAudRevelar');
    await page.click('.transp-btn-ver-drive');
    await expect(page.locator('#transpDriveViewerPane img')).toBeVisible();
    const viewerHtml = await page.locator('#transpDriveViewerPane').innerHTML();
    expect(viewerHtml).not.toContain('drive.google.com');

    await page.fill('#transpAudParecer', 'Documentação validada manualmente.');
    await page.click('#btnTranspAudAprovar');
    await expect(page.locator('#transpAudCarteiraPreview')).toContainText('VALIDA');
    await expect(page.locator('#transpAudCarteiraPreview')).toContainText('M+N');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForTimeout(300);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Backoffice Auditoria (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA (/transporte/): baixa carteirinha M+N com QR, persiste offline após reload sem rede e cumpre WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfAluno = gerarCpfSinteticoO28('629408135');
    const cpfMask = `***.${cpfAluno.slice(3, 6)}.${cpfAluno.slice(6, 9)}-**`;
    let simularOffline = false;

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
            token: 'token-campo-carteira-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-carteira-1',
              papel: 'ESTUDANTE',
              estudanteId: 'est-aud-1',
              identificadorMascarado: cpfMask,
              nomeExibicao: 'Estudante Carteira Offline',
              primeiroAcesso: false,
            },
            resumoInscricao: {
              carteiraDisponivel: true,
              carteiraVarianteTurno: 'MAT_NOT',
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
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestreAtual: { id: 'sem-2026-1', codigo: '2026_1', label: '2026.1' },
            rotas: [],
            paradas: [],
          }),
        });
        return;
      }
      if (body?.action === 'obterCarteiraDigital') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            carteira: {
              idAluno: 'CM-2026-0001',
              inscricaoId: 'insc-aud-1',
              nomeCompleto: 'Estudante Carteira Offline',
              cpfMascarado: cpfMask,
              semestreCodigo: '2026_1',
              semestreLabel: '2026.1',
              rotaNome: 'Rota Natal — Campus Central',
              instituicaoEnsino: 'UFRN',
              turnos: ['MATUTINO', 'NOTURNO'],
              diasSemana: ['SEG', 'QUA'],
              transporte23h: false,
              pcd: false,
              estagioAtivo: false,
              statusAtividade: 'ATIVO',
              statusValidacao: 'APROVADO',
              statusDocs: 'GERADO',
              carteiraVarianteTurno: 'MAT_NOT',
              carteiraVersao: 1,
              carteiraValidaAte: '2026-12-31',
              hashValidacaoDeclaracao: 'E2EAUDIT1234567890ABCDEF12345678',
              fotoDataUrl: null,
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('./transporte/');
    await abrirSecaoPortal(page, 'carteira');
    await expect(page.locator('#btnCarteiraImprimir')).toBeDisabled();
    await expect(page.locator('#btnCarteiraLimparOffline')).toBeDisabled();
    await abrirSecaoPortal(page, 'conta');
    await page.fill('#authLoginIdent', cpfAluno);
    await page.fill('#authLoginSenha', 'Olympos2028');
    await page.click('#btnAuthEntrar');
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Carteira Offline');

    await abrirSecaoPortal(page, 'carteira');
    await expect(page.locator('#carteiraDigitalBox')).toContainText('M+N');
    await expect(page.locator('#carteiraDigitalBox .carteira-qr-img')).toBeVisible();
    await expect(page.locator('#carteiraStatusModo')).toContainText('disponível offline');
    await expect(page.locator('#btnCarteiraImprimir')).toBeEnabled();
    await expect(page.locator('#btnCarteiraLimparOffline')).toBeEnabled();

    // Simula perda total de rede (modo ônibus) e recarrega o Portal
    simularOffline = true;
    await page.reload();
    await abrirSecaoPortal(page, 'carteira');
    await expect(page.locator('#carteiraDigitalBox')).toContainText('CM-2026-0001');
    await expect(page.locator('#carteiraDigitalBox')).toContainText('Modo Offline');
    await expect(page.locator('#carteiraStatusModo')).toContainText('Cópia offline');
    await expect(page.locator('#carteiraDigitalBox .carteira-qr-img')).toBeVisible();
    expect(await page.locator('.carteira-card').evaluate((card) => card.scrollWidth - card.clientWidth)).toBeLessThanOrEqual(1);

    for (const choice of ['light', 'dark'] as const) {
      await alternarTemaPortal(page, choice, 'carteira');
      const axeRes = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Carteira (${choice}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    await page.click('#btnCarteiraLimparOffline');
    await expect(page.locator('#carteiraStatusModo')).toContainText('Cópia offline removida');
    await expect(page.locator('.carteira-card')).toHaveCount(0);
    await expect(page.locator('#btnCarteiraImprimir')).toBeDisabled();
    await expect(page.locator('#btnCarteiraAtualizar')).toBeFocused();
    expect(pageErrors).toEqual([]);
  });
});
