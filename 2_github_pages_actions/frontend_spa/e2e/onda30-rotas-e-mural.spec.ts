import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

function gerarCpfSinteticoO30(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test.describe('Onda 30 — Catálogo de Rotas Disponíveis & Mural Moderado (Zero GPS / Zero Check-in)', () => {
  test('Backoffice SMEB: modera aviso comunitário, publica aviso fixado e cumpre WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();

    await page.click('#tabBtnTranspMural');
    await expect(page.locator('#transpTabMural')).toBeVisible();
    await expect(page.locator('#transpMuralTbody')).toContainText('Embarque Matutino na Praça da Matriz');
    await expect(page.locator('#transpMuralTbody')).toContainText('PENDENTE_MODERACAO');

    await page.click('.transp-btn-mural-aprovar');
    await expect(page.locator('#transpMuralTbody')).not.toContainText('PENDENTE_MODERACAO');

    await page.click('#btnTranspNovoAvisoMural');
    await expect(page.locator('#modalTranspMuralAviso')).toBeVisible();
    await page.fill('#transpMuralTitulo', 'Comunicado Oficial Embarque UFERSA');
    await page.selectOption('#transpMuralCategoria', 'HORARIO');
    await page.fill('#transpMuralTexto', 'Saída do turno noturno antecipada para 17:45 durante a semana de provas.');
    await page.check('#transpMuralFixado');
    await page.click('#btnSalvarTranspMural');

    await expect(page.locator('#modalTranspMuralAviso')).toBeHidden();
    await expect(page.locator('#transpMuralTbody')).toContainText('[FIXADO] Comunicado Oficial Embarque UFERSA');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForTimeout(300);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Backoffice Mural (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA (/transporte/): filtra rotas, vota no mural, persiste offline, envia contribuição moderada e cumpre WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfEstudante = gerarCpfSinteticoO30('482910375');
    const cpfMask = `***.${cpfEstudante.slice(3, 6)}.${cpfEstudante.slice(6, 9)}-**`;
    let simularOffline = false;
    let votosPositivos = 4;

    const rotasCatalogo = [
      {
        id: '11111111-1111-4111-8111-111111111101',
        codigo: 'ROTA_NATAL_01',
        nome: 'Rota Natal — Campus Central',
        turnos: ['MATUTINO', 'NOTURNO'],
        dias_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
        origem: 'Ceará-Mirim Centro',
        destino: 'UFRN / IFRN Natal',
        instituicoes_atendidas: ['UFRN', 'IFRN'],
      },
      {
        id: '11111111-1111-4111-8111-111111111102',
        codigo: 'ROTA_ZN_02',
        nome: 'Rota Zona Norte — UNP',
        turnos: ['VESPERTINO'],
        dias_semana: ['SEG', 'QUA', 'SEX'],
        origem: 'Bairro Novos Tempos',
        destino: 'UNP Zona Norte',
        instituicoes_atendidas: ['UNP'],
      },
    ];

    const paradasCatalogo = [
      { id: 'p-1', rota_id: rotasCatalogo[0].id, nome: 'Praça da Matriz', bairro: 'Centro', referencia: 'Igreja Matriz', latitude: -5.634, longitude: -35.428, ordem_rota: 1 },
      { id: 'p-2', rota_id: rotasCatalogo[0].id, nome: 'IFRN Central', bairro: 'Tirol', referencia: 'Av. Sen. Salgado Filho', latitude: -5.7945, longitude: -35.2065, ordem_rota: 2 },
    ];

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
            token: 'token-campo-mural-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-est-mural-1',
              papel: 'ESTUDANTE',
              estudanteId: 'est-aud-1',
              identificadorMascarado: cpfMask,
              nomeExibicao: 'Estudante Rotas Mural E2E',
              primeiroAcesso: false,
            },
            resumoInscricao: null,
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
      const body = route.request().postDataJSON() as { action?: string; payload?: Record<string, unknown> };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' }, rotas: rotasCatalogo, paradas: paradasCatalogo }),
        });
        return;
      }
      if (body?.action === 'obterCatalogoRotasEMural') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            atualizado_em: '2026-12-02T10:00:00Z',
            rotas: rotasCatalogo,
            paradas: paradasCatalogo,
            avisos: [
              {
                id: '22222222-2222-4222-8222-222222222201',
                rota_id: rotasCatalogo[0].id,
                rota_nome: 'Rota Natal — Campus Central',
                semana_id: '2026-W49',
                categoria: 'AVISO_GERAL',
                titulo: 'Embarque Praça da Matriz 06:00',
                texto: 'Comparecer com 10 minutos de antecedência.',
                autor_papel: 'STAFF_SMEB',
                autor_exibicao: 'Coordenação Transporte SMEB',
                fixado: true,
                votos_positivos: votosPositivos,
                votos_negativos: 0,
                criado_em: '2026-12-01T08:00:00Z',
              },
            ],
          }),
        });
        return;
      }
      if (body?.action === 'votarAvisoMural') {
        votosPositivos += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, avisoId: '22222222-2222-4222-8222-222222222201', votosPositivos, votosNegativos: 0 }),
        });
        return;
      }
      if (body?.action === 'publicarMensagemMural') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            avisoId: '22222222-2222-4222-8222-222222222299',
            statusModeracao: 'PENDENTE_MODERACAO',
            mensagem: 'Mensagem enviada! Ela ficará visível após revisão da equipe SMEB.',
          }),
        });
        return;
      }
      if (body?.action === 'gerenciarPushVapid') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, vapidConfigurado: false, vapidPublicKey: null, inscricoesAtivas: 0 }),
        });
        return;
      }
      if (body?.action === 'listarNotificacoesEstudante') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, notificacoes: [] }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/transporte/');
    await abrirSecaoPortal(page, 'rotas-mural');
    await expect(page.locator('#viewRotasMural')).toBeVisible();
    await expect(page.locator('#rotasMapaSection')).toBeVisible();
    await expect(page.locator('#mapaParadasPortal')).toBeVisible();
    await expect(page.locator('#fiscalMapaToolbar')).toBeHidden();
    await expect(page.locator('#rotasMapaStopTitle')).toHaveText('Praça da Matriz');
    await page.locator('.portal-stop-list-item[data-map-stop-id="p-2"]').click();
    await expect(page.locator('#rotasMapaStopTitle')).toHaveText('IFRN Central');
    await expect(page.locator('.portal-stop-list-item[data-map-stop-id="p-2"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#catalogoRotasBox')).toContainText('Rota Natal — Campus Central');
    await expect(page.locator('#catalogoRotasBox')).toContainText('Praça da Matriz → IFRN Central');
    await expect(page.locator('#muralAvisosBox')).toContainText('[FIXADO] Embarque Praça da Matriz 06:00');

    await page.selectOption('#rotasMuralTurnoFilter', 'VESPERTINO');
    await expect(page.locator('#catalogoRotasBox')).toContainText('Rota Zona Norte — UNP');
    await expect(page.locator('#catalogoRotasBox')).not.toContainText('Rota Natal — Campus Central');

    await page.selectOption('#rotasMuralTurnoFilter', '');
    await page.fill('#rotasMuralBusca', 'UFRN');
    await expect(page.locator('#catalogoRotasBox')).toContainText('Rota Natal — Campus Central');
    await page.fill('#rotasMuralBusca', '');

    await page.locator('.mural-btn-voto[data-voto-tipo="POSITIVO"]').first().click();
    await expect(page.locator('#muralAvisosBox')).toContainText('Útil (5)');

    simularOffline = true;
    await page.reload();
    await abrirSecaoPortal(page, 'rotas-mural');
    await expect(page.locator('#catalogoRotasBox')).toContainText('Rota Natal — Campus Central');
    await expect(page.locator('#muralAvisosBox')).toContainText('[FIXADO] Embarque Praça da Matriz 06:00');

    simularOffline = false;
    await abrirSecaoPortal(page, 'conta');
    await page.fill('#authLoginIdent', cpfEstudante);
    await page.fill('#authLoginSenha', 'SenhaForte@2026');
    await page.click('#formContaLogin button[type="submit"]');
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Rotas Mural E2E');

    await abrirSecaoPortal(page, 'rotas-mural');
    await expect(page.locator('#formMuralContribuir')).toBeVisible();
    await page.fill('#muralInputTitulo', 'Parada temporária no anexo');
    await page.fill('#muralInputTexto', 'O embarque de sexta-feira ocorrerá na esquina da biblioteca.');
    await page.click('#btnMuralEnviarMsg');
    await expect(page.locator('#portalToast')).toContainText('revisão da equipe SMEB');

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toLowerCase()).not.toContain('painel do motorista');
    expect(bodyText.toLowerCase()).not.toContain('botão sos');
    expect(bodyText.toLowerCase()).not.toContain('rastreamento gps em tempo real');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Dual-PWA Rotas & Mural (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

    expect(pageErrors).toEqual([]);
  });

  test('Dual-PWA (/transporte/): fiscal acrescenta, edita e remove pontos de embarque no mapa Carto com WCAG 2.2 AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const rotasCatalogo = [
      {
        id: '11111111-1111-4111-8111-111111111101',
        codigo: 'ROTA_NATAL_01',
        nome: 'Rota Natal — Campus Central',
        turnos: ['MATUTINO', 'NOTURNO'],
        dias_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
        origem: 'Ceará-Mirim Centro',
        destino: 'UFRN / IFRN Natal',
        instituicoes_atendidas: ['UFRN', 'IFRN'],
      },
    ];

    let paradasCatalogo = [
      {
        id: '33333333-3333-4333-8333-333333333301',
        rota_id: rotasCatalogo[0].id,
        nome: 'Praça da Matriz',
        bairro: 'Centro',
        referencia: 'Igreja Matriz',
        latitude: -5.634,
        longitude: -35.428,
        ordem_rota: 1,
        turnos: ['MATUTINO'],
      },
    ];

    await page.route('https://unpkg.com/**', async (route) => {
      await route.abort('failed');
    });

    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'autenticar_campo' || body?.action === 'validar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            token: 'token-fiscal-mapa-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-fiscal-mapa-1',
              papel: 'FISCAL',
              estudanteId: null,
              identificadorMascarado: 'FISCAL_MAPA_01',
              nomeExibicao: 'Fiscal de Rotas E2E',
              primeiroAcesso: false,
            },
            resumoInscricao: null,
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as { action?: string; payload?: Record<string, any> };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' }, rotas: rotasCatalogo, paradas: paradasCatalogo }),
        });
        return;
      }
      if (body?.action === 'obterCatalogoRotasEMural') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, atualizado_em: new Date().toISOString(), rotas: rotasCatalogo, paradas: paradasCatalogo, avisos: [] }),
        });
        return;
      }
      if (body?.action === 'gerenciarParadaFiscal') {
        expect(route.request().headers()['x-transporte-session']).toBe('token-fiscal-mapa-e2e');
        const p = body.payload || {};
        const modo = String(p.modo || '').toUpperCase();
        if (modo === 'CRIAR') {
          const nova = {
            id: '33333333-3333-4333-8333-333333333302',
            rota_id: p.rota_id || rotasCatalogo[0].id,
            nome: String(p.nome),
            bairro: p.bairro || null,
            referencia: p.referencia || null,
            latitude: Number(p.latitude),
            longitude: Number(p.longitude),
            ordem_rota: Number(p.ordem_rota || 2),
            turnos: Array.isArray(p.turnos) ? p.turnos : ['MATUTINO'],
          };
          paradasCatalogo.push(nova);
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, modo: 'CRIAR', parada: nova, paradaId: nova.id, mensagem: 'Ponto de embarque cadastrado com sucesso.' }) });
          return;
        }
        if (modo === 'ATUALIZAR') {
          const alvo = paradasCatalogo.find((item) => item.id === p.id);
          if (alvo) {
            alvo.nome = String(p.nome);
            alvo.bairro = p.bairro || null;
            alvo.referencia = p.referencia || null;
            alvo.latitude = Number(p.latitude);
            alvo.longitude = Number(p.longitude);
            alvo.ordem_rota = Number(p.ordem_rota || alvo.ordem_rota);
          }
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, modo: 'ATUALIZAR', parada: alvo, paradaId: alvo?.id, mensagem: 'Ponto de embarque atualizado com sucesso.' }) });
          return;
        }
        if (modo === 'REMOVER') {
          paradasCatalogo = paradasCatalogo.filter((item) => item.id !== p.id);
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, modo: 'REMOVER', parada: null, paradaId: p.id, mensagem: 'Ponto de embarque removido do mapa.' }) });
          return;
        }
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/transporte/');
    await page.locator('#portalAccessBtn').click();
    await page.locator('#portalAccessMenu [data-portal-access="FISCAL"]').click();
    await expect(page.locator('#portalLoginDialog')).toBeVisible();
    await page.selectOption('#authLoginPapel', 'FISCAL');
    await page.fill('#authLoginIdent', 'FISCAL_MAPA_01');
    await page.fill('#authLoginSenha', 'FiscalMapa2026');
    await page.click('#btnAuthEntrar');
    await expect(page.locator('#contaLogadaBox')).toContainText('Fiscal de Rotas E2E');

    await abrirSecaoPortal(page, 'rotas-mural');
    await expect(page.locator('#fiscalMapaToolbar')).toBeVisible();
    await expect(page.locator('#btnFiscalNovaParada')).toBeVisible();

    // 1. Acrescentar ponto de embarque
    await page.click('#btnFiscalNovaParada');
    await expect(page.locator('#portalParadaDialog')).toBeVisible();
    await page.fill('#paradaNomeInput', 'Parada Rodoviária Nova');
    await page.selectOption('#paradaRotaSelect', rotasCatalogo[0].id);
    await page.fill('#paradaBairroInput', 'São Geraldo');
    await page.fill('#paradaRefInput', 'Em frente ao terminal');
    await page.fill('#paradaOrdemInput', '2');
    await page.fill('#paradaLatInput', '-5.635200');
    await page.fill('#paradaLngInput', '-35.427100');
    await page.click('#btnSalvarParadaFiscal');
    await expect(page.locator('#portalParadaDialog')).toBeHidden();
    await expect(page.locator('#rotasParadasList')).toContainText('Parada Rodoviária Nova');

    // 2. Editar ponto de embarque
    await page.locator('[data-fiscal-editar-parada="33333333-3333-4333-8333-333333333302"]').click();
    await expect(page.locator('#portalParadaDialog')).toBeVisible();
    await page.fill('#paradaNomeInput', 'Parada Rodoviária Atualizada');
    await page.click('#btnSalvarParadaFiscal');
    await expect(page.locator('#portalParadaDialog')).toBeHidden();
    await expect(page.locator('#rotasParadasList')).toContainText('Parada Rodoviária Atualizada');
    await expect(page.locator('#rotasMapaStopTitle')).toHaveText('Parada Rodoviária Atualizada');

    // 3. Remover ponto de embarque
    await page.locator('[data-fiscal-remover-parada="33333333-3333-4333-8333-333333333302"]').click();
    await expect(page.locator('#portalConfirmarRemoverParadaDialog')).toBeVisible();
    await page.click('#btnConfirmarRemoverParada');
    await expect(page.locator('#portalConfirmarRemoverParadaDialog')).toBeHidden();
    await expect(page.locator('#rotasParadasList')).not.toContainText('Parada Rodoviária Atualizada');

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Fiscal Mapa Paradas (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });
});
