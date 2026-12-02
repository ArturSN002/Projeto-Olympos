import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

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
  test('executa consulta pública sem vazar Drive URL, inscrição em 4 etapas com substituição pontual, resgate e auth campo em 3 temas AA', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cpfAluno = gerarCpfSinteticoE2E('318492056');
    const cpfMask = `***.${cpfAluno.slice(3, 6)}.${cpfAluno.slice(6, 9)}-**`;
    let anexoSeq = 1;
    let statusValidacaoAtual = 'PENDENTE';
    const pinRequests: string[] = [];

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

      if (action === 'consultarStatusCPF') {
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
        const versao = payload.substituirAnexoId ? 2 : 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            idempotente: false,
            anexoId: `22222222-2222-4222-8222-22222222220${idNum}`,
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

      if (action === 'definir_senha_primeiro_acesso' || action === 'autenticar_campo') {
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
    await expect(page.locator('#viewConsulta')).toBeVisible();

    // 1. Consulta pública por CPF e verificação de ausência de link Drive no DOM
    await page.fill('#consultaCpfInput', cpfAluno);
    await page.click('#btnConsultarCpf');
    await expect(page.locator('#consultaIdAluno')).toHaveText('CM-2026-0001');
    const htmlConsulta = await page.locator('#consultaResultadoBox').innerHTML();
    expect(htmlConsulta).not.toContain('drive.google.com');

    // 2. Stepper de Inscrição (4 etapas + substituição pontual na etapa 4)
    await page.click('#tabInscricao');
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
    await expect(page.locator('[data-slot-tipo="COMPROVANTE_RESIDENCIA"] .portal-badge')).toContainText('Enviado v2');
    await expect(page.locator('[data-slot-tipo="FOTO_3X4"] .portal-badge')).toContainText('Enviado v1');

    await page.click('#btnSubmeterInscricao');
    await expect(page.locator('#protocoloIdAluno')).toHaveText('CM-2026-0001');

    // 3. Resgate / Substituição Pontual pós-protocolo
    await page.click('#tabResgate');
    await page.fill('#resgateCpfInput', cpfAluno);
    await page.fill('#resgateDataNascInput', '2004-05-10');
    await page.click('#btnResgateCarregar');
    await expect(page.locator('#resgateFile_COMPROVANTE_RESIDENCIA')).toBeVisible();
    await page.setInputFiles('#resgateFile_COMPROVANTE_RESIDENCIA', {
      name: 'residencia_v2.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await page.click('#btnConfirmarResgate');
    await expect(page.locator('#resgateListaBox')).toContainText('EM_ANALISE');

    // 4. Área do Estudante (PIN anti-enumeração + Primeiro Acesso + Logout)
    await page.click('#tabConta');
    await page.click('[data-auth-mode="recuperar"]');
    await page.fill('#authRecCpf', cpfAluno);
    await page.click('#btnSolicitarPin');
    expect(pinRequests.length).toBe(1);

    await page.click('[data-auth-mode="primeiro-acesso"]');
    await page.fill('#authFirstCpf', cpfAluno);
    await page.fill('#authFirstNasc', '2004-05-10');
    await page.fill('#authFirstSenha', 'Olympos2027');
    await page.click('#btnAuthPrimeiroAcesso');
    await expect(page.locator('#contaLogadaBox')).toContainText('Estudante Exemplo SMEB');

    // 5. Auditoria WCAG 2.2 AA nos 3 temas (Claro, Escuro, Alto Contraste)
    for (const choice of ['light', 'dark', 'high-contrast']) {
      await page.click(`[data-theme-choice="${choice}"]`);
      const axeRes = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG ${choice} falhou: ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    await page.click('#btnAuthSair');
    await expect(page.locator('#contaAnonBox')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
