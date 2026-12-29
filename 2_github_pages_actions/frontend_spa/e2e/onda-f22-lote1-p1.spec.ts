import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const MIN_GL_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e2e8f0' } }],
};

const ROTA_SINTETICA = {
  id: 'rota-f22-01',
  codigo: 'ROTA_NATAL_01',
  nome: 'Rota Natal — Campus Central',
  origem: 'Ceará-Mirim Centro',
  destino: 'UFRN Campus Central',
  turnos: ['MATUTINO', 'NOTURNO'],
  dias_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
  instituicoes_atendidas: ['UFRN'],
};

const PARADAS_SINTETICAS = [
  {
    id: 'parada-f22-01',
    rota_id: 'rota-f22-01',
    nome: 'Praça da Matriz',
    bairro: 'Centro',
    referencia: 'Em frente à igreja',
    ordem_rota: 1,
    latitude: -5.6345,
    longitude: -35.4256,
    turnos: ['MATUTINO', 'NOTURNO'],
  },
  {
    id: 'parada-f22-02',
    rota_id: 'rota-f22-01',
    nome: 'Terminal Rodoviário',
    bairro: 'São Geraldo',
    referencia: 'Plataforma B',
    ordem_rota: 2,
    latitude: -5.6312,
    longitude: -35.4301,
    turnos: ['MATUTINO', 'NOTURNO'],
  },
];

async function mockTransportePublicoF22(page: import('@playwright/test').Page): Promise<void> {
  await page.route('**/functions/v1/transporte-publico', async (route) => {
    const body = (route.request().postDataJSON?.() || {}) as { action?: string };
    if (body.action === 'getListsInscricao') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          semestreAtual: { id: 'sem-f22', codigo: '2026_2', label: '2026.2' },
          rotas: [ROTA_SINTETICA],
          paradas: PARADAS_SINTETICAS,
        }),
      });
      return;
    }
    if (body.action === 'obterCatalogoRotasEMural') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          semestreAtual: { id: 'sem-f22', codigo: '2026_2', label: '2026.2' },
          rotas: [ROTA_SINTETICA],
          paradas: PARADAS_SINTETICAS,
          avisos: [],
          eventosMunicipais: [],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, notificacoes: [] }),
    });
  });

  await page.route(/basemaps\.cartocdn\.com/i, async (route) => {
    const url = route.request().url();
    if (url.includes('style.json')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MIN_GL_STYLE),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: PNG_1X1,
    });
  });
}

async function getCenter(
  page: import('@playwright/test').Page,
  selector: string,
): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) {
    throw new Error(`Seletor sem boundingBox: ${selector}`);
  }
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

test.describe('Onda F22 — Lote F22.1 (P1: QA-06, QA-02 e QA-01)', () => {
  test('QA-06: último clique prevalece no Hub e no Portal (20 pares + sequências completas)', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1363, height: 936 });

    const resultados: Array<Record<string, unknown>> = [];
    const falhas: Array<Record<string, unknown>> = [];
    const pausas = [0, 100, 250, 500, 1000] as const;

    await setupOlymposE2EContext(page, { authenticated: false, role: 'VISITANTE' });
    await mockTransportePublicoF22(page);

    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion });

      // 1) Hub: Visão Geral -> (Diário Oficial -> Comunidade)
      for (const esperaMs of pausas) {
        await page.goto('/#visao-geral');
        await expect(page.locator('#page-visao-geral')).toBeVisible();
        const histAntes = await page.evaluate(() => window.history.length);

        const cliques = await page.evaluate(() => {
          const arr: Array<{ ms: number; alvo: string; rota: string | null }> = [];
          (window as any).__f22Cliques = arr;
          const fn = (e: MouseEvent) => {
            const target = e.target as HTMLElement | null;
            const link = target?.closest?.('a[data-page], button[data-portal-tab]') as HTMLElement | null;
            arr.push({
              ms: Math.round(performance.now()),
              alvo: target?.tagName || 'NULL',
              rota: link?.getAttribute('data-page') || link?.getAttribute('data-portal-tab') || null,
            });
          };
          document.addEventListener('click', fn, true);
          return arr.length;
        });
        expect(cliques).toBe(0);

        const diarioSel = 'header nav a[data-page="diario-oficial"]';
        const comunidadeSel = 'header nav a[data-page="comunidade"]';
        await expect(page.locator(diarioSel)).toBeVisible();
        await expect(page.locator(comunidadeSel)).toBeVisible();

        const diarioPt = await getCenter(page, diarioSel);
        const comunidadePt = await getCenter(page, comunidadeSel);
        await page.mouse.click(diarioPt.x, diarioPt.y);
        if (esperaMs > 0) await page.waitForTimeout(esperaMs);
        await page.mouse.click(comunidadePt.x, comunidadePt.y);
        await page
          .waitForFunction(
            () => document.getElementById('view-root')?.getAttribute('aria-busy') !== 'true',
            undefined,
            { timeout: 3000 },
          )
          .catch(() => {});
        await page.waitForTimeout(250);

        const estado = await page.evaluate(() => {
          const cliquesLog = ((window as any).__f22Cliques || []) as Array<{
            ms: number;
            alvo: string;
            rota: string | null;
          }>;
          const sec = document.getElementById('page-comunidade');
          return {
            hash: window.location.hash,
            titulo: document.getElementById('pageHeaderTitle')?.textContent?.trim() || '',
            areaVisivel: Boolean(sec && !sec.classList.contains('hidden') && sec.offsetParent !== null),
            foco: document.activeElement?.tagName || 'NONE',
            intervalo: cliquesLog.length >= 2 ? cliquesLog[1].ms - cliquesLog[0].ms : -1,
            cliques: cliquesLog,
            histDepois: window.history.length,
          };
        });

        const histDelta = estado.histDepois - histAntes;
        const ok =
          estado.hash === '#comunidade' &&
          estado.areaVisivel &&
          estado.foco !== 'BODY' &&
          /Vitrine|Comunidade/i.test(estado.titulo) &&
          histDelta <= 2;
        const item = {
          app: 'Hub',
          reducedMotion,
          esperaMs,
          ...estado,
          histDelta,
          ok,
        };
        resultados.push(item);
        if (!ok) falhas.push(item);
      }

      // Sequência completa no Hub: Diário -> Comunidade -> Escolas -> Ajustes -> Visão Geral
      await page.goto('/#visao-geral');
      await expect(page.locator('#page-visao-geral')).toBeVisible();
      const seqHub = ['diario-oficial', 'comunidade', 'escolas', 'configuracoes', 'visao-geral'];
      const seqHubPts = await Promise.all(seqHub.map((rota) => getCenter(page, `header nav a[data-page="${rota}"]`)));
      for (const pt of seqHubPts) {
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(100);
      }
      await page
        .waitForFunction(
          () => document.getElementById('view-root')?.getAttribute('aria-busy') !== 'true',
          undefined,
          { timeout: 3000 },
        )
        .catch(() => {});
      await page.waitForTimeout(250);
      const hubSeqFinal = await page.evaluate(() => ({
        hash: window.location.hash,
        areaVisivel: Boolean(
          document.getElementById('page-visao-geral') &&
            !document.getElementById('page-visao-geral')!.classList.contains('hidden'),
        ),
        foco: document.activeElement?.tagName || 'NONE',
      }));
      const seqHubOk = hubSeqFinal.hash === '#visao-geral' && hubSeqFinal.areaVisivel;
      if (!seqHubOk) {
        falhas.push({ app: 'Hub-Seq', reducedMotion, ...hubSeqFinal, ok: false });
      }

      // 2) Portal: Ajustes -> (Cartório -> Início)
      for (const esperaMs of pausas) {
        await page.goto('/transporte/#ajustes');
        await expect(page.locator('#viewAjustes')).toBeVisible();
        const histAntes = await page.evaluate(() => window.history.length);

        await page.evaluate(() => {
          const arr: Array<{ ms: number; alvo: string; rota: string | null }> = [];
          (window as any).__f22Cliques = arr;
          document.addEventListener(
            'click',
            (e) => {
              const target = e.target as HTMLElement | null;
              const btn = target?.closest?.('button[data-portal-tab]') as HTMLElement | null;
              arr.push({
                ms: Math.round(performance.now()),
                alvo: btn?.id || target?.tagName || 'NULL',
                rota: btn?.getAttribute('data-portal-tab') || null,
              });
            },
            true,
          );
        });

        const cartorioPt = await getCenter(page, '#tabCartorio');
        const inicioPt = await getCenter(page, '#tabInicio');
        await page.mouse.click(cartorioPt.x, cartorioPt.y);
        if (esperaMs > 0) await page.waitForTimeout(esperaMs);
        await page.mouse.click(inicioPt.x, inicioPt.y);
        await page.waitForTimeout(450);

        const estado = await page.evaluate(() => {
          const cliquesLog = ((window as any).__f22Cliques || []) as Array<{
            ms: number;
            alvo: string;
            rota: string | null;
          }>;
          const sec = document.getElementById('viewInicio');
          return {
            hash: window.location.hash,
            titulo: document.querySelector('.portal-home-title')?.textContent?.trim() || '',
            areaVisivel: Boolean(sec && !sec.classList.contains('hidden') && sec.offsetParent !== null),
            foco: document.activeElement?.tagName || 'NONE',
            intervalo: cliquesLog.length >= 2 ? cliquesLog[1].ms - cliquesLog[0].ms : -1,
            cliques: cliquesLog,
            histDepois: window.history.length,
          };
        });

        const histDelta = estado.histDepois - histAntes;
        const ok =
          estado.hash === '#inicio' &&
          estado.areaVisivel &&
          estado.foco !== 'BODY' &&
          histDelta <= 2;
        const item = {
          app: 'Portal',
          reducedMotion,
          esperaMs,
          ...estado,
          histDelta,
          ok,
        };
        resultados.push(item);
        if (!ok) falhas.push(item);
      }

      // Sequência completa no Portal: Rotas -> Ajustes -> Cartório -> Início
      await page.goto('/transporte/#inicio');
      await expect(page.locator('#viewInicio')).toBeVisible();
      const seqPortalPts = await Promise.all(
        ['#tabRotasMural', '#tabAjustes', '#tabCartorio', '#tabInicio'].map((id) => getCenter(page, id)),
      );
      for (const pt of seqPortalPts) {
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(100);
      }
      await page.waitForTimeout(500);
      const portalSeqFinal = await page.evaluate(() => ({
        hash: window.location.hash,
        areaVisivel: Boolean(
          document.getElementById('viewInicio') &&
            !document.getElementById('viewInicio')!.classList.contains('hidden'),
        ),
        foco: document.activeElement?.tagName || 'NONE',
      }));
      const seqPortalOk = portalSeqFinal.hash === '#inicio' && portalSeqFinal.areaVisivel;
      if (!seqPortalOk) {
        falhas.push({ app: 'Portal-Seq', reducedMotion, ...portalSeqFinal, ok: false });
      }
    }

    console.log(`[F22-QA06] ${JSON.stringify({ totalPares: resultados.length, falhasCount: falhas.length, falhas })}`);
    expect(falhas, `QA-06 falhou em ${falhas.length} caso(s)`).toEqual([]);
  });

  test('QA-02: mapa de Rotas e mural estável com e sem WebGL (ciclos, temas, filtros, zoom e recarga)', async ({
    browser,
  }) => {
    test.setTimeout(90000);
    const resumo: Array<Record<string, unknown>> = [];

    for (const semWebGL of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 1363, height: 936 } });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      if (semWebGL) {
        await page.addInitScript(() => {
          const orig = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type: string, ...args: any[]) {
            if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
              return null;
            }
            return (orig as any).apply(this, [type, ...args]);
          } as any;
        });
      }

      await mockTransportePublicoF22(page);
      await page.goto('/transporte/#rotas-mural');
      await expect(page.locator('#mapaParadasPortal')).toBeVisible();
      await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(2);
      await expect(page.locator('#mapaParadasPortal .portal-map-pin-marker')).toHaveCount(2, { timeout: 10000 });
      await page.waitForTimeout(400);

      const canvasInicial = await page.locator('#mapaParadasPortal canvas').count();
      const rasterTilesInicial = await page.locator('#mapaParadasPortal .leaflet-tile-pane img.leaflet-tile').count();

      // 10 ciclos espaçados Rotas <-> Ajustes
      for (let i = 0; i < 10; i++) {
        await page.locator('#tabAjustes').click();
        await expect(page.locator('#viewAjustes')).toBeVisible();
        await page.waitForTimeout(80);
        await page.locator('#tabRotasMural').click();
        await expect(page.locator('#viewRotasMural')).toBeVisible();
        await page.waitForTimeout(120);
      }

      // 10 ciclos rápidos Rotas <-> Ajustes
      for (let i = 0; i < 10; i++) {
        await page.locator('#tabAjustes').click();
        await page.locator('#tabRotasMural').click();
      }
      await expect(page.locator('#viewRotasMural')).toBeVisible();
      await page.waitForTimeout(250);

      // 5 trocas de tema
      for (let i = 0; i < 5; i++) {
        const nextTheme = i % 2 === 0 ? 'dark' : 'light';
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), nextTheme);
        await page.waitForTimeout(120);
      }

      // 3 filtros (turno matutino -> busca "Terminal" -> limpar)
      await page.selectOption('#rotasMuralTurnoFilter', 'MATUTINO');
      await page.waitForTimeout(100);
      await page.fill('#rotasMuralBusca', 'Terminal');
      await page.waitForTimeout(100);
      await page.fill('#rotasMuralBusca', '');
      await page.selectOption('#rotasMuralTurnoFilter', '');
      await page.waitForTimeout(150);

      // Zoom + e -
      await page.locator('#mapaParadasPortal .leaflet-control-zoom-in').click();
      await page.waitForTimeout(150);
      await page.locator('#mapaParadasPortal .leaflet-control-zoom-out').click();
      await page.waitForTimeout(250);

      const canvasAposCiclos = await page.locator('#mapaParadasPortal canvas').count();
      const marcadoresAposCiclos = await page.locator('#mapaParadasPortal .portal-map-pin-marker').count();
      const listaAposCiclos = await page.locator('#rotasParadasList .portal-stop-list-item').count();
      const rasterTilesAposCiclos = await page.locator('#mapaParadasPortal .leaflet-tile-pane img.leaflet-tile').count();

      // Recarga
      await page.reload();
      await expect(page.locator('#mapaParadasPortal')).toBeVisible();
      await expect(page.locator('#mapaParadasPortal .portal-map-pin-marker')).toHaveCount(2, { timeout: 10000 });
      await page.waitForTimeout(300);
      const canvasPosReload = await page.locator('#mapaParadasPortal canvas').count();

      const item = {
        semWebGL,
        erros: pageErrors,
        canvasInicial,
        canvasAposCiclos,
        canvasPosReload,
        marcadoresAposCiclos,
        listaAposCiclos,
        rasterTilesInicial,
        rasterTilesAposCiclos,
      };
      resumo.push(item);

      expect(pageErrors, `QA-02 semWebGL=${semWebGL} lançou exceção`).toEqual([]);
      expect(canvasAposCiclos, `QA-02 semWebGL=${semWebGL} cresceu canvas`).toBeLessThanOrEqual(
        Math.max(1, canvasInicial),
      );
      expect(canvasPosReload, `QA-02 semWebGL=${semWebGL} canvas após reload`).toBeLessThanOrEqual(1);
      expect(marcadoresAposCiclos).toBe(2);
      expect(listaAposCiclos).toBe(2);
      expect(rasterTilesAposCiclos).toBeGreaterThan(0);

      await context.close();
    }

    console.log(`[F22-QA02] ${JSON.stringify(resumo)}`);
  });

  test('QA-01: botões +1 Reservar atingem contraste >= 4,5:1 em 16 combinações e bloqueiam sem número', async ({
    page,
  }) => {
    const medicoes: Array<Record<string, unknown>> = [];
    const escritasReserva: string[] = [];

    await setupOlymposE2EContext(page, { role: 'MODERADOR' });
    await page.route('**/functions/v1/gas-gateway', async (route) => {
      const post = (route.request().postDataJSON?.() || {}) as { action?: string };
      if (post.action === 'overview_get') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            data: {
              numeracao: {
                origem: 'MEMORIA_APOLO',
                fonteApoloDisponivel: true,
                proximoOficio2026: 199,
                ultimoOficio2026: 198,
                proximaPortaria2026: 210,
                ultimaPortaria2026: 209,
              },
            },
          }),
        });
        return;
      }
      if (/reserve|reservar/i.test(String(post.action || ''))) {
        escritasReserva.push(String(post.action));
        await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/#visao-geral');
    await expect(page.locator('#reserveOficioBtn')).toBeEnabled({ timeout: 10000 });
    await expect(page.locator('#reservePortariaBtn')).toBeEnabled({ timeout: 10000 });

    const medirContraste = async (selector: string) =>
      page.evaluate((sel) => {
        const parseRgba = (s: string): [number, number, number, number] => {
          const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
          if (!m) return [255, 255, 255, 1];
          return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
        };
        const lum = ([r, g, b]: [number, number, number]) => {
          const c = (v: number) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
        };
        const ratio = (c1: [number, number, number], c2: [number, number, number]) => {
          const l1 = lum(c1);
          const l2 = lum(c2);
          return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(3));
        };
        const effectiveBg = (el: Element): [number, number, number] => {
          const chain: Array<[number, number, number, number]> = [];
          let cur: Element | null = el;
          while (cur) {
            const bg = parseRgba(getComputedStyle(cur).backgroundColor);
            if (bg[3] > 0) chain.unshift(bg);
            if (bg[3] >= 1) break;
            cur = cur.parentElement;
          }
          let out: [number, number, number] = [255, 255, 255];
          for (const [r, g, b, a] of chain) {
            out = [
              Math.round(r * a + out[0] * (1 - a)),
              Math.round(g * a + out[1] * (1 - a)),
              Math.round(b * a + out[2] * (1 - a)),
            ];
          }
          return out;
        };

        const el = document.querySelector(sel)!;
        const cs = getComputedStyle(el);
        const fg = parseRgba(cs.color);
        const bg = effectiveBg(el);
        return {
          frente: cs.color,
          fundo: cs.backgroundColor,
          fundoComposto: `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`,
          contraste: ratio([fg[0], fg[1], fg[2]], bg),
          fonte: cs.fontSize,
        };
      }, selector);

    const abaixo45: Array<Record<string, unknown>> = [];

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await page.waitForTimeout(100);

      for (const id of ['reserveOficioBtn', 'reservePortariaBtn'] as const) {
        const sel = `#${id}`;
        const btn = page.locator(sel);

        // 1. Repouso
        await page.mouse.move(5, 5);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
        await page.waitForTimeout(250);
        const mRepouso = await medirContraste(sel);
        medicoes.push({ id, theme, estado: 'repouso', ...mRepouso });
        if (mRepouso.contraste < 4.5) abaixo45.push({ id, theme, estado: 'repouso', ...mRepouso });

        // 2. Hover
        await btn.hover();
        await page.waitForTimeout(250);
        const mHover = await medirContraste(sel);
        medicoes.push({ id, theme, estado: 'hover', ...mHover });
        if (mHover.contraste < 4.5) abaixo45.push({ id, theme, estado: 'hover', ...mHover });

        // 3. Foco visível (Tab)
        await page.mouse.move(5, 5);
        await btn.focus();
        await page.waitForTimeout(250);
        const mFoco = await medirContraste(sel);
        medicoes.push({ id, theme, estado: 'foco', ...mFoco });
        if (mFoco.contraste < 4.5) abaixo45.push({ id, theme, estado: 'foco', ...mFoco });

        // 4. Pressionado (mouse down sem disparar click/reserva)
        const box = await btn.boundingBox();
        if (!box) throw new Error(`Botão sem boundingBox: ${sel}`);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(250);
        const mActive = await medirContraste(sel);
        await page.mouse.move(5, 5);
        await page.mouse.up();
        medicoes.push({ id, theme, estado: 'pressionado', ...mActive });
        if (mActive.contraste < 4.5) abaixo45.push({ id, theme, estado: 'pressionado', ...mActive });
      }
    }

    console.log(`[F22-QA01] ${JSON.stringify({ total: medicoes.length, abaixo45, escritasReserva, medicoes })}`);
    expect(escritasReserva).toEqual([]);
    expect(abaixo45, `QA-01 falhou em ${abaixo45.length}/16 combinações`).toEqual([]);

    // Estado sem número permanece bloqueado
    await page.unroute('**/functions/v1/gas-gateway');
    await page.route('**/functions/v1/gas-gateway', async (route) => {
      const post = (route.request().postDataJSON?.() || {}) as { action?: string };
      if (post.action === 'overview_get') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            data: { numeracao: { origem: 'INDISPONIVEL', fonteApoloDisponivel: false } },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    await page.reload();
    await page.goto('/#visao-geral');
    await expect(page.locator('#reserveOficioBtn')).toBeDisabled();
    await expect(page.locator('#reservePortariaBtn')).toBeDisabled();
  });
});
