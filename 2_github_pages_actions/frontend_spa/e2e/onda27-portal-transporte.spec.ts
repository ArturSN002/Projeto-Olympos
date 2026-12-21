import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { abrirSecaoPortal, alternarTemaPortal } from './helpers/portalTransporteNav';

function gerarCpfSinteticoE2E(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

test.describe('Onda 27 — Portal Dual-PWA (/transporte/) E2E & WCAG 2.2 AA', () => {
  test('protege a consulta e o resgate com sessão, preserva a inscrição pública e verifica os três temas', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfAluno = gerarCpfSinteticoE2E('318492056');
    const cpfMask = `***.${cpfAluno.slice(3, 6)}.${cpfAluno.slice(6, 9)}-**`;
    let anexoSeq = 1;
    let statusValidacaoAtual = 'PENDENTE';
    const pinRequests: string[] = [];
    const temporaryUploads = new Map<string, { tentativa: string; chave: string }>();
    let substituicaoPendente = '';

    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as { action?: string; payload?: Record<string, any> };
      const action = body?.action || '';
      const payload = body?.payload || {};

      if (action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestreAtual: { id: 'sem-2026-1', codigo: '2026_1', label: '2026.1' },
            rotas: [{ id: 'rota-1', codigo: 'ROTA_NATAL_01', nome: 'Rota Natal Campus Central' }],
            paradas: [{ id: 'par-1', nome: 'Praça da Matriz', bairro: 'Centro', rota_id: 'rota-1' }],
          }),
        });
        return;
      }

      if (action === 'consultarMinhaInscricao') {
        expect(route.request().headers()['x-transporte-session']).toBe('session-campo-token-e2e');
        expect(payload).toEqual({});
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            encontrado: true,
            dados: {
              idAluno: 'CM-2026-0001',
              cpfMascarado: cpfMask,
              nomeExibicao: 'Estudante Exemplo SMEB',
              semestreCodigo: '2026_1',
              semestreLabel: '2026.1',
              rotaNome: 'Rota Natal Campus Central',
              statusAtividade: 'PENDENTE',
              statusValidacao: statusValidacaoAtual,
              statusDocs: 'PENDENTE',
              parecerEstudante: 'Envie comprovante atualizado caso necessário.',
              podeResgatarDocumentos: true,
              anexos: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  tipoDocumento: 'COMPROVANTE_RESIDENCIA',
                  versao: 1,
                  nomeArquivo: 'residencia_v1.png',
                  statusUpload: 'CONFIRMADO',
                },
              ],
            },
          }),
        });
        return;
      }

      if (action === 'verificarDuplicidadeCPF') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, duplicado: false, estudanteExistente: false }),
        });
        return;
      }

      if (action === 'preparar_upload_anexo') {
        const idNum = anexoSeq++;
        const anexoId = `22222222-2222-4222-8222-22222222220${idNum}`;
        const versao = payload.substituirAnexoId ? 2 : 1;
        if (!route.request().headers()['x-transporte-session']) {
          const anterior = temporaryUploads.get(String(payload.substituirAnexoId || ''));
          if (anterior) {
            expect(payload.tentativaId).toBe(anterior.tentativa);
            expect(payload.idempotencyKey).not.toBe(anterior.chave);
            if (!substituicaoPendente) {
              substituicaoPendente = String(payload.idempotencyKey);
              await route.fulfill({
                status: 503,
                json: { ok: false, code: 'DRIVE_UPLOAD_PENDING', mensagem: 'Reenvie o mesmo arquivo para retomar.' },
              });
              return;
            }
            expect(payload.idempotencyKey).toBe(substituicaoPendente);
          }
          temporaryUploads.set(anexoId, {
            tentativa: String(payload.tentativaId),
            chave: String(payload.idempotencyKey),
          });
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            idempotente: false,
            anexoId,
            tipoDocumento: payload.tipoDocumento,
            versao,
            nomeArquivo: payload.nomeArquivo || 'arquivo.png',
            tamanhoBytes: 120,
            statusUpload: 'CONFIRMADO',
          }),
        });
        return;
      }

      if (action === 'submeterInscricaoNativa') {
        expect(payload.paradaPreferencialId).toBe('par-1');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            idAluno: 'CM-2026-0001',
            inscricaoId: '33333333-3333-4333-8333-333333333333',
            semestreLabel: '2026.1',
            statusValidacao: 'PENDENTE',
            mensagem: 'Inscrição protocolada (CM-2026-0001).',
          }),
        });
        return;
      }

      if (action === 'submeterResgateDocumental') {
        statusValidacaoAtual = 'EM_ANALISE';
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            inscricaoId: '33333333-3333-4333-8333-333333333333',
            statusValidacao: 'EM_ANALISE',
            anexosVinculados: 1,
            mensagem: 'Substituição pontual registrada! O cadastro voltou para análise documental (EM_ANALISE).',
          }),
        });
        return;
      }

      await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
    });

    await page.route('**/functions/v1/transporte-auth', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      const action = body?.action || '';

      if (action === 'autenticar_campo') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            token: 'session-campo-token-e2e',
            expiraEm: new Date(Date.now() + 86400000).toISOString(),
            conta: {
              id: 'conta-1',
              papel: 'ESTUDANTE',
              estudanteId: 'est-1',
              identificadorMascarado: cpfMask,
              nomeExibicao: 'Estudante Exemplo SMEB',
              primeiroAcesso: false,
            },
          }),
        });
        return;
      }

      if (action === 'solicitar_recuperacao') {
        pinRequests.push('SOLICITADO');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            mensagem: 'Se existir cadastro ativo com e-mail vinculado, enviaremos um código PIN válido por 15 minutos.',
          }),
        });
        return;
      }

      if (action === 'invalidar_sessao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
        return;
      }

      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/transporte/index.html');
    await expect(page.locator('#viewInicio')).toBeVisible();
    await abrirSecaoPortal(page, 'consulta');
    await expect(page.locator('#viewConsulta')).toBeVisible();

    // Visitantes recebem orientação para entrar na Área do Estudante.
    await page.click('#btnConsultarCpf');
    await expect(page.locator('#authLoginIdent')).toBeVisible();
    await expect(page.locator('#authLoginPapel')).toHaveValue('ESTUDANTE');
    await page.click('#btnFecharPortalLoginModal');

    // 2. Stepper de Inscrição (4 etapas + substituição pontual na etapa 4)
    await abrirSecaoPortal(page, 'inscricao');
    await expect(page.locator('#viewInscricao')).toBeVisible();
    await page.fill('#inscCpfInput', cpfAluno);
    await page.click('#btnStep1Avancar');

    await expect(page.locator('#inscStep2')).toBeVisible();
    await page.fill('#inscNomeCompleto', 'Estudante Exemplo SMEB');
    await page.fill('#inscDataNasc', '2004-05-10');
    await page.fill('#inscEmail', 'estudante@exemplo.edu.br');
    await page.fill('#inscTelefone', '84999998888');
    await page.fill('#inscInstituicao', 'UFRN Campus Central');
    await page.click('#btnStep2Avancar');

    await expect(page.locator('#inscStep3')).toBeVisible();
    await page.selectOption('#inscRotaId', 'rota-1');
    await page.selectOption('#inscParadaRef', 'par-1');
    await page.check('input[name="inscTurnos"][value="NOTURNO"]');
    await page.check('input[name="inscDias"][value="SEG"]');
    await page.click('#btnStep3Avancar');

    await expect(page.locator('#inscStep4')).toBeVisible();
    for (const tipo of ['FOTO_3X4', 'IDENTIDADE', 'COMPROVANTE_RESIDENCIA', 'DECLARACAO_VINCULO']) {
      await page.setInputFiles(`#fileSlot_${tipo}`, {
        name: `${tipo.toLowerCase()}.png`,
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await expect(page.locator(`[data-slot-tipo="${tipo}"] .portal-badge`)).toContainText('Enviado v1');
    }

    // Substituição pontual apenas do comprovante de residência mantendo os demais
    await page.setInputFiles('#fileSlot_COMPROVANTE_RESIDENCIA', {
      name: 'residencia_corrigida.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await expect(page.locator('[data-slot-info="COMPROVANTE_RESIDENCIA"]')).toContainText('Reenvie o mesmo arquivo');
    await expect(page.locator('[data-slot-tipo="COMPROVANTE_RESIDENCIA"]')).toHaveAttribute('data-slot-status', 'error');
    await page.setInputFiles('#fileSlot_COMPROVANTE_RESIDENCIA', {
      name: 'residencia_corrigida.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await expect(page.locator('[data-slot-tipo="COMPROVANTE_RESIDENCIA"] .portal-badge')).toContainText('Enviado v2');
    await expect(page.locator('[data-slot-tipo="FOTO_3X4"] .portal-badge')).toContainText('Enviado v1');

    await page.click('#btnSubmeterInscricao');
    await expect(page.locator('#protocoloIdAluno')).toHaveText('CM-2026-0001');
    await expect(page.getByRole('heading', { name: 'Inscrição protocolada' })).toBeFocused();

    // 3. Recuperação, ativação assistida e login de conta já ativada
    await abrirSecaoPortal(page, 'conta');
    await page.click('[data-auth-mode="recuperar"]');
    await page.fill('#authRecCpf', cpfAluno);
    await page.click('#btnSolicitarPin');
    await expect.poll(() => pinRequests.length).toBe(1);

    await page.click('[data-auth-mode="primeiro-acesso"]');
    await expect(page.locator('#contaPrimeiroAcessoBox')).toContainText('Procure a equipe do Transporte Escolar');
    await page.click('[data-auth-mode="login"]');
    await page.fill('#authLoginIdent', cpfAluno);
    await page.fill('#authLoginSenha', 'Olympos2027');
    await page.click('#btnAuthEntrar');
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Exemplo SMEB');

    // 4. Consulta e substituição de anexo com a sessão ativa
    await abrirSecaoPortal(page, 'consulta');
    await page.click('#btnConsultarCpf');
    await expect(page.locator('#consultaIdAluno')).toHaveText('CM-2026-0001');
    await expect(page.locator('#consultaResultadoBox a[href*="drive.google.com"]')).toHaveCount(0);
    await abrirSecaoPortal(page, 'resgate');
    await page.click('#btnResgateCarregar');
    await expect(page.locator('#resgateFile_COMPROVANTE_RESIDENCIA')).toBeVisible();
    await page.setInputFiles('#resgateFile_COMPROVANTE_RESIDENCIA', {
      name: 'residencia_v2.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await page.click('#btnConfirmarResgate');
    await expect(page.locator('#resgateListaBox .portal-badge')).toHaveText('Cadastro em análise documental');
    await expect(page.locator('#resgateListaBox')).not.toContainText('EM_ANALISE');
    await abrirSecaoPortal(page, 'conta');

    // 5. Auditoria WCAG 2.2 AA nos 2 temas (Claro e Escuro)
    for (const choice of ['light', 'dark'] as const) {
      await alternarTemaPortal(page, choice, 'conta');
      const axeRes = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG ${choice} falhou: ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    await page.click('#btnAuthSair');
    await expect(page.locator('#contaAnonBox')).toHaveCount(0);
    await expect(page.locator('#viewConta')).toBeHidden();
    await expect(page.locator('#viewInicio')).toBeVisible();
    await expect(page.locator('#portalAccessName')).toHaveText('Entrar');
    await expect(page.locator('#consultaIdAluno')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});
