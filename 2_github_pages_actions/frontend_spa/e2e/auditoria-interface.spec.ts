import { test, expect } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test('Certificado inválido mantém a consulta pública sem oferecer emissão', async ({ page }) => {
  await setupOlymposE2EContext(page, { authenticated: false });
  await page.goto('/#certificados?v=TESTE');
  await expect(page.locator('#liraCryptoValidationBadge')).toContainText(/Assinatura Inválida/i);
  await expect(page.locator('#loginScreen')).toBeHidden();
  await expect(page.locator('#liraNovaAbaBtn')).toBeHidden();
  await expect(page).toHaveURL(/#certificados\?v=TESTE$/);
});

test('Auditoria carrega uma vez e o seletor móvel acompanha a seção', async ({ page }) => {
  await setupOlymposE2EContext(page);
  await page.setViewportSize({ width: 320, height: 740 });
  let chamadas = 0;
  page.on('request', r => { if (r.url().includes('/audit_logs') && r.method() === 'GET') chamadas++; });
  await page.goto('/#auditoria');
  await expect(page.locator('#ajustesSecao')).toHaveValue('auditoria');
  await expect.poll(() => chamadas).toBe(1);
  await page.selectOption('#ajustesSecao', 'aparencia');
  await expect(page.locator('#subpaneAjustesAparencia')).toBeVisible();
  await expect(page).toHaveURL(/#configuracoes\?tab=aparencia$/);
  expect(chamadas).toBe(1);
});

test('Chat sem sala mantém seletor e área de anexo inativos', async ({ page }) => {
  await setupOlymposE2EContext(page);
  await page.goto('/#chat');
  await expect(page.locator('#chatInputAnexo')).toBeDisabled();
  await expect(page.locator('olympos-dropzone:has(#chatInputAnexo)')).toHaveAttribute('aria-disabled', 'true');
});

for (const total of [0, 9]) {
  test('Painel TV em 720p com ' + total + ' pendências abertas', async ({ page }) => {
    await setupOlymposE2EContext(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route('**/rest/v1/pendencias_solicitacoes*', async route => {
      const params = new URL(route.request().url()).searchParams;
      const n = params.get('status') === 'eq.RESOLVIDO' ? 0 : total;
      const data = Array.from({ length: Math.min(n, Number(params.get('limit') ?? n)) },
        (_, i) => ({ numero_protocolo: 'TESTE-' + i, assunto_tipo: 'TESTE', status: 'PENDENTE', setor: 'Teste' }));
      await route.fulfill({ status: 200, contentType: 'application/json',
        headers: { 'access-control-expose-headers': 'Content-Range', 'content-range': '*/' + n },
        body: route.request().method() === 'HEAD' ? '' : JSON.stringify(data) });
    });
    await page.goto('/#kiosk');
    await expect(page.locator('#kioskKpiPendencias')).toHaveText(String(total));
    await expect(page.locator('#kioskKpiSlaRate')).toHaveText(total ? '0%' : '—');
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(720);
  });
}
