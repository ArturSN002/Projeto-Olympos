import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

function gerarCpfSinteticoO32(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  nums.push(r1 === 10 ? 0 : r1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  nums.push(r2 === 10 ? 0 : r2);
  return nums.join('');
}

test.describe('Onda 32 — Governança LGPD & Migração System Maestro V12', () => {
  test('Backoffice SMEB: exporta portabilidade JSON, anonimiza titular LGPD e importa lote Maestro V12 com Dry-Run (WCAG 2.2 AA)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'MODERADOR',
      setorCodigo: 'GABINETE',
      cargoSetor: 'MODERADOR',
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();

    await page.click('#tabBtnTranspLgpdMigracao');
    await expect(page.locator('#transpTabLgpdMigracao')).toBeVisible();
    await expect(page.locator('#transpLgpdTbody')).toContainText('CM-2026-0099');

    await page.fill('#transpLgpdBusca', 'CM-2026-0099');
    await page.click('#btnTranspLgpdBuscar');
    await expect(page.locator('#transpLgpdTbody')).toContainText('Titular LGPD Revogação E2E');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.transp-btn-lgpd-export').first().click(),
    ]);
    expect(download.suggestedFilename()).toContain('lgpd_portabilidade_CM-2026-0099');

    await page.fill('#transpLgpdJustificativa', 'Solicitação formal do titular conforme Art. 18 LGPD.');
    await page.locator('.transp-btn-lgpd-anon').first().click();
    await page.getByRole('button', { name: 'Anonimizar Definitivamente' }).click();

    await expect(page.locator('#transpLgpdTbody')).toContainText('ANONIMIZADO');
    await expect(page.locator('#transpLgpdTbody')).toContainText('Titular Anonimizado (LGPD)');

    const cpfValidoMaestro = gerarCpfSinteticoO32('519283746');
    const maestroPayloadJson = [
      {
        dados_pessoais: {
          nome_aluno: 'Estudante Legado Maestro E2E',
          cpf_aluno: cpfValidoMaestro,
          email_aluno: 'legado.e2e@smeb.rn.gov.br',
          contato_aluno: '84999991111',
          data_nascimento: '2003-08-14',
        },
        dados_academicos: {
          instituicao_aluno: 'UFRN',
          matricula_aluno: '2025009988',
        },
        logistica: {
          rota_aluno: 'Rota Natal — Campus Central',
          turno_aluno: ['NOTURNO'],
          dias_aluno: ['SEG', 'TER', 'QUI'],
        },
        status_sistema: {
          status_atividade: 'ATIVO',
          status_validacao: 'APROVADO',
          status_docs: 'GERADO',
        },
        metadados: {
          id_aluno: 'CM-2025-8801',
          hash_validacao_declaracao: 'maestro-hash-001',
        },
      },
      {
        dados_pessoais: {
          nome_aluno: 'Registro Invalido Sem CPF',
          cpf_aluno: '11111111111',
        },
        metadados: {
          id_aluno: 'CM-2025-9999',
        },
      },
    ];

    await page.setInputFiles('#transpMaestroFileInput', {
      name: 'maestro_v12.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(maestroPayloadJson), 'utf8'),
    });

    await expect(page.locator('#btnTranspMaestroImportar')).toBeDisabled();
    await page.click('#btnTranspMaestroDryRun');
    await expect(page.locator('#transpMaestroDryRunBox')).toContainText('1 válido(s)');
    await expect(page.locator('#transpMaestroDryRunBox')).toContainText('1 rejeitado(s)');
    await expect(page.locator('#btnTranspMaestroImportar')).toBeEnabled();

    await page.click('#btnTranspMaestroImportar');
    await expect(page.locator('#transpMaestroLotesTbody')).toContainText('maestro_v12.json');
    await expect(page.locator('#transpMaestroLotesTbody')).toContainText('+1 novos');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blockers = axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(blockers, `WCAG Backoffice LGPD & Maestro (${theme}): ${JSON.stringify(blockers.map((b) => b.id))}`).toEqual([]);
    }

    expect(pageErrors).toEqual([]);
  });
});
