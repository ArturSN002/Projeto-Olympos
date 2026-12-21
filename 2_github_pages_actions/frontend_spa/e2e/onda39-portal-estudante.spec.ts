import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { OFFLINE_CARTEIRA_STORAGE_KEY } from '../src/shared/transporte/carteiraEngine';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

// Identificador sintético gerado para o ambiente simulado, sem CPF literal no repositório.
function cpfDeTeste(): string {
  const digitos = Array.from({ length: 9 }, (_, indice) => (7 * indice + 3) % 10);
  for (const peso of [10, 11]) {
    const soma = digitos.reduce((s, n, i) => s + n * (peso - i), 0);
    digitos.push(((soma * 10) % 11) % 10);
  }
  return digitos.join('').replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}
const cpf = cpfDeTeste();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const token = 'sessao-estudante-sintetica';
const residenciaAnterior = '11111111-1111-4111-8111-111111111111';
const residenciaNova = '22222222-2222-4222-8222-222222222222';

async function entrar(page: Page) {
  await abrirSecaoPortal(page, 'conta');
  await page.locator('#authLoginIdent').fill(cpf);
  await page.locator('#authLoginSenha').fill('senha-sintetica');
  await page.locator('#btnAuthEntrar').click();
  await expect(page.locator('#contaLogadaBox')).toContainText('Estudante de Homologação');
}

async function simularSessao(page: Page, expiraEm: string) {
  await page.route('**/functions/v1/transporte-auth', async (route) => {
    const { action } = route.request().postDataJSON();
    if (action === 'autenticar_campo') {
      await route.fulfill({ json: {
        ok: true, token, expiraEm,
        conta: {
          id: 'conta-e2e', papel: 'ESTUDANTE', estudanteId: 'estudante-e2e',
          nomeExibicao: 'Estudante de Homologação', identificadorMascarado: '***.104.837-**', primeiroAcesso: false,
        },
      } });
    } else {
      await route.fulfill({ json: { ok: true } });
    }
  });
}

test('renova a inscrição autenticada e retoma a substituição de PDF na mesma tentativa', async ({ page }) => {
  await simularSessao(page, new Date(Date.now() + 300_000).toISOString());
  const tentativas: Array<{ chave: string; tentativa: string }> = [];
  let uploads = 0;
  let confirmacoes = 0;
  let renovou = false;
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    const { action, payload } = route.request().postDataJSON();
    switch (action) {
      case 'getListsInscricao':
        await route.fulfill({ json: {
          ok: true, semestreAtual: { id: 'semestre-e2e', codigo: '2026_2', label: '2026.2' },
          rotas: [{ id: 'rota-e2e', codigo: '01', nome: 'Rota de Homologação' }],
          paradas: [{ id: 'ponto-e2e', rota_id: 'rota-e2e', nome: 'Ponto de homologação' }],
        } });
        return;
      case 'verificarCpfRenovacao':
        expect(route.request().headers()['x-transporte-session']).toBe(token);
        expect(payload.cpf).toBe(cpf);
        await route.fulfill({ json: {
          ok: true, dadosPreenchimento: {
            nomeCompleto: 'Estudante de Homologação', dataNascimento: '2005-02-08', email: 'estudante@example.test',
            telefone: '(84) 00000-0000', instituicaoEnsino: 'Instituição de Homologação', rotaId: 'rota-e2e', paradaPreferencialId: 'ponto-e2e',
            turnos: ['MATUTINO'], diasSemana: ['SEG'],
          },
        } });
        return;
      case 'preparar_upload_anexo':
        expect(route.request().headers()['x-transporte-session']).toBe(token);
        if (payload.substituirAnexoId) {
          expect(payload.substituirAnexoId).toBe(residenciaAnterior);
          expect(payload.mimeType).toBe('application/pdf');
          tentativas.push({ chave: payload.idempotencyKey, tentativa: payload.tentativaId });
          if (tentativas.length === 1) {
            await route.fulfill({ status: 503, json: { ok: false, mensagem: 'Reenvie o mesmo arquivo para retomar.' } });
            return;
          }
          await route.fulfill({ json: { ok: true, anexoId: residenciaNova, versao: 2 } });
          return;
        }
        uploads += 1;
        await route.fulfill({ json: { ok: true, anexoId: 'upload-inicial-' + uploads, versao: 1 } });
        return;
      case 'submeterInscricaoNativa':
        expect(route.request().headers()['x-transporte-session']).toBe(token);
        expect(payload.anexoIds).toHaveLength(4);
        expect(payload.semestreId).toBe('semestre-e2e');
        expect(payload.paradaPreferencialId).toBe('ponto-e2e');
        renovou = true;
        await route.fulfill({ json: { ok: true, idAluno: 'CM-E2E-039', mensagem: 'Renovação protocolada.' } });
        return;
      case 'consultarMinhaInscricao':
        expect(route.request().headers()['x-transporte-session']).toBe(token);
        expect(payload).toEqual({});
        await route.fulfill({ json: { ok: true, encontrado: true, dados: {
          idAluno: 'CM-E2E-039', nomeExibicao: 'Estudante de Homologação',
          anexos: [{ id: residenciaAnterior, tipoDocumento: 'COMPROVANTE_RESIDENCIA', nomeArquivo: 'anterior.pdf', versao: 1 }],
        } } });
        return;
      case 'submeterResgateDocumental':
        expect(route.request().headers()['x-transporte-session']).toBe(token);
        expect(payload.substituicoes).toEqual([{ novoAnexoId: residenciaNova, substituirAnexoId: residenciaAnterior }]);
        confirmacoes += 1;
        await route.fulfill({ json: { ok: true, mensagem: 'Substituição registrada.', statusValidacao: 'EM_ANALISE' } });
        return;
      default:
        await route.fulfill({ json: { ok: true, notificacoes: [] } });
    }
  });

  await page.goto('./transporte/');
  await entrar(page);
  await abrirSecaoPortal(page, 'inscricao');
  await page.locator('#inscTipoFluxo').selectOption('RENOVACAO');
  await page.locator('#inscCpfInput').fill(cpf);
  await page.locator('#btnStep1Avancar').click();
  await expect(page.locator('#inscNomeCompleto')).toHaveValue('Estudante de Homologação');
  await page.locator('#btnStep2Avancar').click();
  await expect(page.locator('#inscParadaRef')).toHaveValue('ponto-e2e');
  await page.locator('#btnStep3Avancar').click();
  for (const tipo of ['FOTO_3X4', 'IDENTIDADE', 'COMPROVANTE_RESIDENCIA', 'DECLARACAO_VINCULO']) {
    await page.locator('#fileSlot_' + tipo).setInputFiles({ name: 'documento.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('[data-slot-tipo="' + tipo + '"]')).toHaveAttribute('data-slot-status', 'sent');
  }
  await page.locator('#btnSubmeterInscricao').click();
  await expect(page.locator('#protocoloIdAluno')).toHaveText('CM-E2E-039');
  expect(renovou).toBe(true);

  await abrirSecaoPortal(page, 'resgate');
  await page.locator('#formResgateIdentificar button[type="submit"]').click();
  const input = page.locator('#resgateFile_COMPROVANTE_RESIDENCIA');
  const arquivo = { name: 'residencia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('arquivo inválido') };
  const status = page.locator('[data-resgate-status]').filter({ hasText: /anterior\.pdf/ });
  await expect(status).toBeVisible();
  await input.setInputFiles(arquivo);
  await expect(page.locator('[data-resgate-status]').filter({ hasText: 'PDF válido' })).toBeVisible();
  expect(tentativas).toHaveLength(0);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Documento sintético');
  const pdfValido = { ...arquivo, buffer: Buffer.from(await pdf.save()) };
  await input.setInputFiles(pdfValido);
  await expect(page.locator('[data-resgate-status]').filter({ hasText: 'Reenvie o mesmo arquivo' })).toBeVisible();
  await input.setInputFiles(pdfValido);
  await expect(page.getByText('Novo v2')).toBeVisible();
  expect(tentativas).toHaveLength(2);
  expect(tentativas[0]).toEqual(tentativas[1]);
  await page.locator('#btnConfirmarResgate').click();
  await expect(page.locator('#resgateListaBox')).toContainText('Cadastro em análise documental');
  expect(confirmacoes).toBe(1);
  expect(await page.locator('html').evaluate((el) => el.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

for (const motivo of ['prazo', 'revogação'] as const) {
  test('limpa a consulta e o armazenamento privado por ' + motivo, async ({ page }) => {
    const hoje = Date.now();
    await page.clock.install({ time: new Date(hoje) });
    await simularSessao(page, new Date(hoje + 120_000).toISOString());
    let consultas = 0;
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const { action } = route.request().postDataJSON();
      if (action === 'consultarMinhaInscricao') {
        consultas += 1;
        if (consultas > 1) {
          await route.fulfill({ status: 401, json: { ok: false, code: 'STUDENT_SESSION_REQUIRED' } });
        } else {
          await route.fulfill({ json: { ok: true, encontrado: true, dados: { idAluno: 'PRIVADO-39' } } });
        }
      } else {
        await route.fulfill({ json: { ok: true, notificacoes: [] } });
      }
    });
    await page.goto('./transporte/');
    await entrar(page);
    await abrirSecaoPortal(page, 'consulta');
    await page.locator('#btnConsultarCpf').click();
    await expect(page.locator('#consultaResultadoBox')).toContainText('PRIVADO-39');
    const carteira = OFFLINE_CARTEIRA_STORAGE_KEY + ':v2:aparelho-e2e:conta-e2e';
    await page.evaluate((chave) => {
      localStorage.setItem('olympos_transporte_aparelho', 'aparelho-e2e');
      localStorage.setItem(chave, '{}');
    }, carteira);
    if (motivo === 'prazo') await page.clock.fastForward(120_001);
    else await page.locator('#btnConsultarCpf').click();
    await expect(page.locator('#consultaResultadoBox')).toBeEmpty();
    await abrirSecaoPortal(page, 'conta');
    await expect(page.locator('#formContaLogin')).toBeVisible();
    expect(await page.evaluate((chave) => ({
      sessao: sessionStorage.getItem('olympos_transporte_campo_session'),
      carteira: localStorage.getItem(chave),
    }), carteira)).toEqual({ sessao: null, carteira: null });
  });
}
