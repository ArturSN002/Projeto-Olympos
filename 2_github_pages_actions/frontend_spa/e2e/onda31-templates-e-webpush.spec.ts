import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

function gerarCpfSinteticoO31(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test.describe('Onda 31 — Respostas Pré-Prontas (Humanas) & Web Push VAPID W3C (Zero OCR/IA/FCM)', () => {
  test('Backoffice SMEB: cria template padronizado, aplica parecer interpolado na auditoria e cumpre WCAG 2.2 AA', async ({ page }) => {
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

    await page.click('#tabBtnTranspTemplates');
    await expect(page.locator('#transpTabTemplates')).toBeVisible();
    await expect(page.locator('#transpTemplatesTbody')).toContainText('FOTO_ILEGIVEL');

    await page.click('#btnTranspNovoTemplate');
    await expect(page.locator('#modalTranspTemplateMsg')).toBeVisible();
    await page.fill('#transpTmplCodigo', 'ESTAGIO_ASSINATURA_PENDENTE');
    await page.selectOption('#transpTmplCategoria', 'ESTAGIO');
    await page.fill('#transpTmplTitulo', 'Termo de estágio sem assinatura da coordenação');
    await page.fill(
      '#transpTmplCorpo',
      'Olá, {{nome}}. O termo vinculado ao protocolo {{protocolo}} ({{semestre}}) precisa do carimbo da concedente.',
    );
    await page.click('#btnSalvarTranspTemplate');

    await expect(page.locator('#modalTranspTemplateMsg')).toBeHidden();
    await expect(page.locator('#transpTemplatesTbody')).toContainText('ESTAGIO_ASSINATURA_PENDENTE');

    await page.click('#tabBtnTranspAuditoria');
    await expect(page.locator('#transpAuditoriaTbody')).toContainText('CM-2026-0001');
    await page.click('.transp-btn-abrir-auditoria');
    await expect(page.locator('#modalTranspAuditoriaDetalhe')).toBeVisible();

    await page.selectOption('#transpAudTemplateSelect', 'APROVACAO_CARTEIRA_LIBERADA');
    await page.click('#btnTranspAudAplicarTemplate');

    const parecerVal = await page.locator('#transpAudParecer').inputValue();
    expect(parecerVal).toContain('Estudante Auditoria E2E');
    expect(parecerVal).toContain('CM-2026-0001');
    expect(parecerVal).not.toContain('{{nome}}');
    expect(parecerVal).not.toContain('{{protocolo}}');

    await page.click('#btnTranspAudAprovar');
    await expect(page.locator('#transpAudCarteiraPreview')).toContainText('VALIDA');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForTimeout(300);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Backoffice Templates (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA (/transporte/): exibe notificações padronizadas SMEB, alterna Web Push VAPID e cumpre WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfEstudante = gerarCpfSinteticoO31('735190246');
    const cpfMask = `***.${cpfEstudante.slice(3, 6)}.${cpfEstudante.slice(6, 9)}-**`;
    let inscricoesAtivas = 1;

    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'autenticar_campo' || body?.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            token: 'token-campo-push-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-est-push-1',
              papel: 'ESTUDANTE',
              estudanteId: 'est-aud-1',
              identificadorMascarado: cpfMask,
              nomeExibicao: 'Estudante Notificações E2E',
              primeiroAcesso: false,
            },
            resumoInscricao: {
              rotaNome: 'Rota Natal — Campus Central',
              statusValidacao: 'PENDENCIA',
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as {
        action?: string;
        modo?: string;
        payload?: { modo?: string };
      };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' }, rotas: [], paradas: [] }),
        });
        return;
      }
      if (body?.action === 'gerenciarPushVapid') {
        const modo = body.modo || body.payload?.modo || 'status';
        if (modo === 'revogar') {
          inscricoesAtivas = 0;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ ok: true, revogadas: 1 }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            vapidConfigurado: true,
            vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa_MockVapidPublicKeyForPlaywrightTest0000000000000000',
            inscricoesAtivas,
          }),
        });
        return;
      }
      if (body?.action === 'listarNotificacoesEstudante') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            notificacoes: [
              {
                id: 'notif-1',
                template_codigo: 'FOTO_ILEGIVEL',
                titulo: 'Atualização na auditoria documental',
                mensagem: 'Olá, Estudante Notificações E2E. Reenvie sua foto 3x4 pela aba Substituir Anexos.',
                canal: 'PORTAL_MURAL',
                status_entrega: 'REGISTRADO',
                push_estado: 'ACEITO',
                criado_em: '2026-12-02T11:15:00Z',
              },
            ],
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('./transporte/');
    await abrirSecaoPortal(page, 'conta');
    await page.fill('#authLoginIdent', cpfEstudante);
    await page.fill('#authLoginSenha', 'SenhaForte@2026');
    await page.click('#formContaLogin button[type="submit"]');

    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Notificações E2E');
    await expect(page.locator('#contaNotificacoesBox')).toContainText('Atualização na auditoria documental');
    await expect(page.locator('#contaNotificacoesBox')).toContainText('Reenvie sua foto 3x4');
    await expect(page.locator('#contaNotificacoesBox')).toContainText('Publicado no painel');
    await expect(page.locator('#contaNotificacoesBox')).toContainText('Alerta aceito pelo serviço de envio');
    await expect(page.locator('#contaNotificacoesLista time')).toHaveAttribute('datetime', '2026-12-02T11:15:00.000Z');
    await expect(page.getByRole('status').filter({ hasText: '1 comunicado' })).toBeVisible();
    await expect(page.locator('#pushVapidStatusText')).toContainText('1 assinatura registrada neste perfil');
    await expect(page.locator('#btnPushVapidToggle')).toHaveAccessibleName('Desativar alertas do perfil');

    await page.click('#btnPushVapidToggle');
    await expect(page.locator('#pushVapidStatusText')).toContainText('Ative os alertas para registrar este navegador.');
    await expect(page.locator('#btnPushVapidToggle')).toHaveAccessibleName('Ativar alertas');
    await expect(page.locator('#contaNotificacoesBox')).toContainText('Atualização na auditoria documental');

    let falhaNaAtualizacao = true;
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      if (route.request().method() !== 'POST' || route.request().postDataJSON()?.action !== 'listarNotificacoesEstudante') {
        await route.fallback();
        return;
      }
      await route.fulfill(falhaNaAtualizacao
        ? { status: 503, json: { ok: false, mensagem: 'Serviço indisponível' } }
        : { json: { ok: true, notificacoes: [] } });
    });
    const atualizarComunicados = page.getByRole('button', { name: 'Atualizar comunicados' });
    await atualizarComunicados.click();
    await expect(page.locator('#contaNotificacoesStatus')).toContainText('Exibindo os comunicados já carregados');
    await expect(page.locator('#contaNotificacoesLista article')).toHaveCount(1);

    const pageContent = (await page.content()).toLowerCase();
    expect(pageContent).not.toContain('firebase-messaging');
    expect(pageContent).not.toContain('tesseract.js');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Dual-PWA Push & Notificações (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    falhaNaAtualizacao = false;
    await atualizarComunicados.click();
    await expect(page.locator('#contaNotificacoesStatus')).toContainText('Nenhum comunicado');
    await expect(page.locator('#contaNotificacoesLista article')).toHaveCount(0);
    expect(await page.locator('#contaNotificacoesBox').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

    expect(pageErrors).toEqual([]);
  });
});
