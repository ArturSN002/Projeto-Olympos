import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

const arquivosPublicados = ['index.html', 'sw.js', 'transporte/index.html', 'transporte/sw.js'];

test('publica as duas entradas e os service workers da revisão esperada', async ({ request }) => {
  const esperado = process.env.OLYMPOS_PAGES_COMMIT;
  const cacheBuster = esperado ? `?rev=${encodeURIComponent(esperado)}` : '';
  let hashes: Record<string, string> = {};

  await expect(async () => {
    const manifesto = await request.get(`./build-info.json${cacheBuster}`, { timeout: 10_000 });
    expect(manifesto.status()).toBe(200);
    const publicado = await manifesto.json();
    expect(publicado.commit).toMatch(/^[0-9a-f]{40}$/);
    if (esperado) expect(publicado.commit).toBe(esperado);
    hashes = publicado.sha256;
  }).toPass({ timeout: 60_000 });

  await Promise.all(arquivosPublicados.map(async (arquivo) => {
    const resposta = await request.get(`./${arquivo}${cacheBuster}`, { timeout: 10_000 });
    expect(resposta.status(), arquivo).toBe(200);
    const hash = createHash('sha256').update(await resposta.body()).digest('hex');
    expect(hash, arquivo).toBe(hashes[arquivo]);
  }));
});

test('abre o Portal pelo Hub e verifica o acesso de visitante no backend ativo', async ({ page }) => {
  const tour = page.getByRole('dialog', { name: 'Bem-vindo ao Hub Olympos SMEB' });
  await page.addLocatorHandler(tour, () => tour.getByRole('button', { name: 'Close', exact: true }).click());
  await page.goto('./');
  await page.getByRole('link', { name: 'Transporte do Estudante', exact: true }).click();
  await expect(page).toHaveURL(/\/transporte\/(?:[?#].*)?$/);
  await expect(page.getByRole('banner').getByText('Portal do Transporte', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Transporte escolar e universitário', level: 1, exact: true })).toBeVisible();

  const catalogo = page.waitForResponse((response) => {
    const req = response.request();
    return req.method() === 'POST'
      && new URL(response.url()).pathname.endsWith('/functions/v1/transporte-publico')
      && req.postDataJSON()?.action === 'obterCatalogoRotasEMural';
  });
  await abrirSecaoPortal(page, 'rotas-mural');
  const resposta = await catalogo;
  expect(resposta.status()).toBe(200);
  expect((await resposta.json()).ok).toBe(true);

  const endpoint = new URL(resposta.url());
  expect(endpoint.protocol).toBe('https:');
  expect(endpoint.hostname).toMatch(/\.supabase\.co$/);
  const apikey = await resposta.request().headerValue('apikey');
  if (!apikey) throw new Error('O Portal deixou de enviar a chave pública do Supabase.');

  const bloqueios = await page.evaluate(async ({ endpoint, apikey }) => {
    const casos = [
      { funcao: 'transporte-publico', action: 'consultarMinhaInscricao' },
      { funcao: 'transporte-auth', action: 'validar_sessao' },
      { funcao: 'gas-gateway', action: 'servidores_revelar_pii' },
    ];
    return Promise.all(casos.map(async ({ funcao, action }) => {
      const res = await fetch(new URL(`./${funcao}`, endpoint), {
        method: 'POST',
        headers: { apikey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload: {} }),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      const body = await res.json();
      return { action, status: res.status, ok: body.ok, code: body.code };
    }));
  }, { endpoint: endpoint.href, apikey });
  expect(bloqueios).toEqual([
    { action: 'consultarMinhaInscricao', status: 401, ok: false, code: 'STUDENT_SESSION_REQUIRED' },
    { action: 'validar_sessao', status: 401, ok: false, code: 'SESSION_MISSING' },
    { action: 'servidores_revelar_pii', status: 401, ok: false, code: 'AUTH_REQUIRED' },
  ]);

  await abrirSecaoPortal(page, 'conta');
  await page.getByRole('button', { name: 'Primeiro Acesso' }).click();
  await page.getByRole('button', { name: 'Definir senha por PIN' }).click();
  await expect(page.getByRole('button', { name: 'Solicitar PIN' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Código PIN/ })).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(page.getByRole('button', { name: 'Redefinir Senha' })).toBeVisible();
});
