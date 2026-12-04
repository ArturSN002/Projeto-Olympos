import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test('Modo TV mascara contatos, expira a contingência e descarta o painel na troca de sessão', async ({ page }) => {
  await setupOlymposE2EContext(page);
  await page.clock.install();

  let conectada = true;
  await page.route(/\/rest\/v1\/(pendencias_solicitacoes|publicacoes_diario|calendario_agenda|mural_publicacoes)\?/, async (route) => {
    if (!conectada) {
      await route.fulfill({ status: 503, json: { message: 'Indisponibilidade de teste' } });
      return;
    }
    if (!route.request().url().includes('/rest/v1/calendario_agenda?')) {
      await route.fallback();
      return;
    }
    await route.fulfill({ json: [{
      data_inicio: '2026-12-04',
      titulo: 'Reunião regional — teste@example.com',
      setor: 'Planejamento',
      local: 'Sala administrativa, (84) 90000-0000',
    }] });
  });

  await page.goto('/#kiosk');
  const agenda = page.locator('#kioskAgendaList');
  const status = page.locator('#kioskSyncStatus');
  await expect(agenda).toContainText('Reunião regional — [CONTATO RESTRITO]');
  await expect(agenda).toContainText('[TELEFONE RESTRITO]');
  await expect(agenda).not.toContainText('teste@example.com');

  conectada = false;
  await page.locator('#kioskRefreshNowBtn').click();
  await expect(status).toContainText('Modo contingência');
  await expect(agenda).toContainText('Reunião regional');

  await page.clock.fastForward(4 * 60 * 1000 + 1);
  await expect(agenda).toBeEmpty();
  await expect(page.locator('#kioskKpiOficios')).toHaveText('—');

  conectada = true;
  await page.locator('#kioskRefreshNowBtn').click();
  await expect(agenda).toContainText('Reunião regional');
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('olympos:auth-changed', { detail: { sessao: null } }));
  });
  await expect(agenda).toBeEmpty();
  await expect(status).toHaveText('Aguardando dados da sessão atual.');
});
