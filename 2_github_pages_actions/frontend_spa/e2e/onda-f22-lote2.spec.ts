import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const VITRINE_F22_PAYLOAD = {
  ok: true,
  data_referencia: '2026-12-28',
  escolas: [
    {
      inep: '01000011',
      nome: 'E.M. Rural Esperança',
      categoria: 'Escola',
      zona: 'Rural',
      bairro_distrito: 'Gravatá',
      polo_territorial: 'POLO_GRAVATA',
      endereco: 'Estrada Rural, km 3',
      latitude: -5.58,
      longitude: -35.46,
      turnos: ['Matutino', 'Vespertino'],
      etapas_ofertadas: ['ANOS_INICIAIS', 'ANOS_FINAIS'],
      horario_atendimento_secretaria: '07h30 às 13h30',
      telefone_institucional_publico: '(84) 3274-0011',
      email_institucional_publico: 'rural@smeb.cearamirim.rn.gov.br',
    },
    {
      inep: '01000012',
      nome: 'CEI Pequeno Horizonte',
      categoria: 'Centro de Educação Infantil',
      zona: 'Urbana',
      bairro_distrito: 'Centro',
      polo_territorial: 'SEDE_URBANO',
      endereco: 'Rua das Flores, 12',
      latitude: -5.634,
      longitude: -35.428,
      turnos: ['Matutino'],
      etapas_ofertadas: ['EDUCACAO_INFANTIL'],
      horario_atendimento_secretaria: '07h às 13h',
      telefone_institucional_publico: null,
      email_institucional_publico: null,
    },
  ],
  calendario: [],
  cardapios: [],
};

async function medirGeometriaCompleta(
  page: import('@playwright/test').Page,
  mapSelector: string,
) {
  return page.evaluate((sel) => {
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
      return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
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

    const mapa = document.querySelector(sel) as HTMLElement;
    const popups = Array.from(mapa.querySelectorAll('.leaflet-popup-content-wrapper')) as HTMLElement[];
    const popup = popups[popups.length - 1];
    const closeBtns = Array.from(mapa.querySelectorAll('.leaflet-popup-close-button')) as HTMLElement[];
    const closeBtn = closeBtns[closeBtns.length - 1] || null;
    const zoom = mapa.querySelector('.leaflet-control-zoom') as HTMLElement | null;
    const attr = mapa.querySelector('.leaflet-control-attribution') as HTMLElement | null;

    const mapRect = mapa.getBoundingClientRect();
    const popRect = popup.getBoundingClientRect();
    const closeRect = closeBtn?.getBoundingClientRect() || null;

    const excedenteEsq = Math.max(0, Math.round(mapRect.left - popRect.left));
    const excedenteDir = Math.max(0, Math.round(popRect.right - mapRect.right));
    const excedenteTopo = Math.max(0, Math.round(mapRect.top - popRect.top));
    const excedenteBase = Math.max(0, Math.round(popRect.bottom - mapRect.bottom));

    const interW = Math.max(0, Math.min(popRect.right, mapRect.right) - Math.max(popRect.left, mapRect.left));
    const interH = Math.max(0, Math.min(popRect.bottom, mapRect.bottom) - Math.max(popRect.top, mapRect.top));
    const proporcaoFicha = Math.round(((interW * interH) / (popRect.width * popRect.height)) * 100);

    const larguraBotao = closeRect ? Math.round(closeRect.width) : 0;
    const visW = closeRect
      ? Math.max(0, Math.min(closeRect.right, mapRect.right) - Math.max(closeRect.left, mapRect.left))
      : 0;
    const visH = closeRect
      ? Math.max(0, Math.min(closeRect.bottom, mapRect.bottom) - Math.max(closeRect.top, mapRect.top))
      : 0;
    const larguraVisivelBotao = Math.round(visW);
    const botaoExcedenteDir = closeRect ? Math.max(0, Math.round(closeRect.right - mapRect.right)) : 999;
    const botaoExcedenteEsq = closeRect ? Math.max(0, Math.round(mapRect.left - closeRect.left)) : 999;
    const botaoExcedenteTopo = closeRect ? Math.max(0, Math.round(mapRect.top - closeRect.top)) : 999;
    const botaoExcedenteBase = closeRect ? Math.max(0, Math.round(closeRect.bottom - mapRect.bottom)) : 999;

    const obstaculos = [zoom?.getBoundingClientRect(), attr?.getBoundingClientRect()].filter(
      (r): r is DOMRect => Boolean(r && r.width > 0 && r.height > 0),
    );
    const clipRect = popup.querySelector('.leaflet-popup-content')?.getBoundingClientRect() || popRect;
    let textosSobrepostos = 0;
    const walker = document.createTreeWalker(popup, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node) {
      if (node.textContent?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const raw = range.getBoundingClientRect();
        const left = Math.max(raw.left, clipRect.left);
        const right = Math.min(raw.right, clipRect.right);
        const top = Math.max(raw.top, clipRect.top);
        const bottom = Math.min(raw.bottom, clipRect.bottom);
        if (right > left && bottom > top) {
          for (const obs of obstaculos) {
            if (left < obs.right && right > obs.left && top < obs.bottom && bottom > obs.top) {
              textosSobrepostos++;
            }
          }
        }
      }
      node = walker.nextNode();
    }

    const links = Array.from(popup.querySelectorAll('a[href^="tel:"], a[href^="mailto:"]')).map((a) => {
      const fg = parseRgba(getComputedStyle(a).color);
      const bg = effectiveBg(a);
      return { href: a.getAttribute('href'), razao: ratio([fg[0], fg[1], fg[2]], bg) };
    });

    const overflow = document.documentElement.scrollWidth - window.innerWidth;

    return {
      mapaW: Math.round(mapRect.width),
      fichaW: Math.round(popRect.width),
      proporcaoFicha,
      excedenteEsq,
      excedenteDir,
      excedenteTopo,
      excedenteBase,
      larguraBotao,
      larguraVisivelBotao,
      alturaVisivelBotao: Math.round(visH),
      botaoExcedenteEsq,
      botaoExcedenteDir,
      botaoExcedenteTopo,
      botaoExcedenteBase,
      textosSobrepostos,
      links,
      overflow,
    };
  }, mapSelector);
}

test.describe('Onda F22 — Lote F22.2 (Comunidade 320/360 px, UX-01 e UX-02)', () => {
  test('Comunidade e Escolas: ficha inteira e botão de fechar >= 24 px em 320 e 360 px, toque e teclado', async ({
    page,
  }) => {
    test.setTimeout(90000);
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.stack || e.message));
    await page.route(/basemaps\.cartocdn\.com/i, (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 }),
    );
    await setupOlymposE2EContext(page, {
      authenticated: false,
      role: 'VISITANTE',
      simularB9Ativa: true,
      vitrinePublicaPayload: VITRINE_F22_PAYLOAD,
    });

    const medicoes: Array<Record<string, unknown>> = [];
    const falhas: Array<Record<string, unknown>> = [];

    const validarPonto = async (label: string, mapSel: string) => {
      await expect.poll(async () => (await medirGeometriaCompleta(page, mapSel)).proporcaoFicha, { timeout: 5000 }).toBe(100);
      const m = await medirGeometriaCompleta(page, mapSel);
      medicoes.push({ label, ...m });
      const linksOk = m.links.every((l) => l.razao >= 4.5);
      const ok =
        m.excedenteEsq === 0 &&
        m.excedenteDir === 0 &&
        m.excedenteTopo === 0 &&
        m.excedenteBase === 0 &&
        m.larguraVisivelBotao >= 24 &&
        m.botaoExcedenteEsq === 0 &&
        m.botaoExcedenteDir === 0 &&
        m.botaoExcedenteTopo === 0 &&
        m.botaoExcedenteBase === 0 &&
        m.textosSobrepostos === 0 &&
        m.overflow <= 1 &&
        linksOk;
      if (!ok) falhas.push({ label, ...m });
    };

    // Abertura direta em 320x740 e 360x844 (claro e escuro) em #comunidade
    for (const vp of [
      { width: 320, height: 740 },
      { width: 360, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/#comunidade');
      const cardRural = page.locator('#comunidadeEscolasLista article[data-escola-inep="01000011"]');
      await expect(cardRural).toBeVisible();
      await expect(page.locator('#comunidadeMapaCanvas .ol-school-pin-hit').first()).toBeVisible({ timeout: 10000 });
      await cardRural.getByRole('button', { name: 'Ver no mapa' }).click();
      await expect(page.locator('#comunidadeMapaCanvas .leaflet-popup-content-wrapper').last()).toBeVisible();
      await page.waitForTimeout(300);

      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        await page.waitForTimeout(80);
        try {
          await validarPonto(`Comunidade direto ${vp.width}px ${theme}`, '#comunidadeMapaCanvas');
        } catch {
          const m = await medirGeometriaCompleta(page, '#comunidadeMapaCanvas');
          medicoes.push({ label: `Comunidade direto ${vp.width}px ${theme}`, ...m });
          falhas.push({ label: `Comunidade direto ${vp.width}px ${theme}`, ...m });
        }
      }
    }

    // Sequência de resize: 1280 -> 390 -> 360 -> 320 -> 844 -> 320 -> 1920
    const seq = [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 360, height: 844 },
      { width: 320, height: 740 },
      { width: 844, height: 390 },
      { width: 320, height: 740 },
      { width: 1920, height: 1080 },
    ];
    for (const vp of seq) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        await page.waitForTimeout(60);
        try {
          await validarPonto(`Comunidade resize ${vp.width}px ${theme}`, '#comunidadeMapaCanvas');
        } catch {
          const m = await medirGeometriaCompleta(page, '#comunidadeMapaCanvas');
          medicoes.push({ label: `Comunidade resize ${vp.width}px ${theme}`, ...m });
          falhas.push({ label: `Comunidade resize ${vp.width}px ${theme}`, ...m });
        }
      }
    }

    // Fechar no primeiro clique, reabrir, Tab/Enter/Escape em 320px
    await page.setViewportSize({ width: 320, height: 740 });
    await page.waitForTimeout(300);
    const closeBtn = page.locator('#comunidadeMapaCanvas .leaflet-popup-close-button').last();
    await closeBtn.click();
    await expect(page.locator('#comunidadeMapaCanvas .leaflet-popup-content-wrapper')).toHaveCount(0);

    const verMapaBtn = page
      .locator('#comunidadeEscolasLista article[data-escola-inep="01000011"]')
      .getByRole('button', { name: 'Ver no mapa' });
    await verMapaBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#comunidadeMapaCanvas .leaflet-popup-content-wrapper').last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#comunidadeMapaCanvas .leaflet-popup-content-wrapper')).toHaveCount(0);

    // Regressão em #escolas (320 e 360 px)
    for (const vp of [
      { width: 320, height: 740 },
      { width: 360, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/#escolas');
      await expect(page.locator('#mapaEscolasCearaMirim')).toBeVisible();
      await expect(page.locator('#mapaEscolasCearaMirim .ol-school-pin-hit').first()).toBeVisible({ timeout: 10000 });
      const btnVer = page
        .locator('#page-escolas tbody tr')
        .filter({ hasText: 'E.M. Rural Esperança' })
        .getByRole('button', { name: /mapa|ver|local/i })
        .first();
      if ((await btnVer.count()) > 0) {
        await btnVer.click();
      } else {
        await page.locator('#mapaEscolasCearaMirim .ol-school-pin-hit').first().click();
      }
      await expect(page.locator('#mapaEscolasCearaMirim .leaflet-popup-content-wrapper').last()).toBeVisible();
      await page.waitForTimeout(300);
      try {
        await validarPonto(`Escolas ${vp.width}px`, '#mapaEscolasCearaMirim');
      } catch {
        const m = await medirGeometriaCompleta(page, '#mapaEscolasCearaMirim');
        medicoes.push({ label: `Escolas ${vp.width}px`, ...m });
        falhas.push({ label: `Escolas ${vp.width}px`, ...m });
      }
    }

    const resumo320_360 = medicoes.filter((m) => /320px|360px/.test(String(m.label)));
    console.log(`[F22-L2-COMUNIDADE] ${JSON.stringify({ total: medicoes.length, falhasCount: falhas.length, falhas, resumo320_360 })}`);
    expect(falhas, `Comunidade/Escolas falhou em ${falhas.length} medição(ões)`).toEqual([]);
  });

  test('UX-01: Transporte no Hub distingue carregando, falha, vazio legítimo e cópia local datada', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      cargoSetor: 'ENCARREGADO',
    });

    // (a) Atraso na consulta: não pode mostrar "0" enquanto pendente
    let liberarConsulta!: () => void;
    const bloqueio = new Promise<void>((r) => {
      liberarConsulta = r;
    });
    const rotasDb = [
      {
        id: 'rota-ux01',
        codigo: 'R01',
        nome: 'Rota Teste UX-01',
        origem: 'Centro',
        destino: 'UFRN',
        turnos: ['NOTURNO'],
        capacidade_estimada: 44,
        ativa: true,
      },
    ];
    const paradasDb = [
      {
        id: 'parada-ux01',
        rota_id: 'rota-ux01',
        nome: 'Praça da Matriz',
        bairro: 'Centro',
        ordem_rota: 1,
        latitude: -5.634,
        longitude: -35.428,
        ativa: true,
      },
    ];
    let modo: 'atraso' | 'erro' | 'vazio' | 'valido' = 'atraso';

    await page.route(/\/rest\/v1\/(transporte_rotas|transporte_frota|transporte_paradas|transporte_semestres|rpc\/rpc_transporte_dashboard_stats)/i, async (route) => {
      const url = route.request().url();
      if (modo === 'atraso') {
        await bloqueio;
      }
      if (modo === 'erro') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Falha simulada' }) });
        return;
      }
      if (modo === 'vazio') {
        if (url.includes('rpc_transporte_dashboard_stats')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ semestre_atual: null, rotas_ativas: 0, veiculos_ativos: 0, paradas_ativas: 0, inscricoes_ativas: 0, anexos_confirmados: 0 }),
          });
        } else {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
        }
        return;
      }
      if (url.includes('rpc_transporte_dashboard_stats')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            semestre_atual: { id: 'sem-1', codigo: '2026_2', label: '2026.2', status: 'ATUAL' },
            rotas_ativas: 1,
            veiculos_ativos: 0,
            paradas_ativas: 1,
            inscricoes_ativas: 0,
            anexos_confirmados: 0,
          }),
        });
      } else if (url.includes('transporte_rotas')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rotasDb) });
      } else if (url.includes('transporte_paradas')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(paradasDb) });
      } else if (url.includes('transporte_semestres')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ id: 'sem-1', codigo: '2026_2', label: '2026.2', ano: 2026, periodo: 2, status: 'ATUAL' }]),
        });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
      }
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    const rotasLoading = (await page.locator('#transpKpiRotasAtivas').textContent())?.trim();
    const veicLoading = (await page.locator('#transpKpiVeiculosAtivos').textContent())?.trim();
    const paradasLoading = (await page.locator('#transpKpiParadasAtivas').textContent())?.trim();
    expect(rotasLoading, 'Durante consulta, Rotas não deve mostrar 0').not.toBe('0');
    expect(veicLoading, 'Durante consulta, Veículos não deve mostrar 0').not.toBe('0');
    expect(paradasLoading, 'Durante consulta, Paradas não deve mostrar 0').not.toBe('0');

    // (b) Falha sem cópia local: KPIs não podem mostrar "0"
    modo = 'erro';
    liberarConsulta();
    await expect(page.locator('#transpViewModeBadge')).toContainText(/indisponível|Falha|incompletos|erro/i);
    expect((await page.locator('#transpKpiRotasAtivas').textContent())?.trim()).not.toBe('0');
    expect((await page.locator('#transpKpiParadasAtivas').textContent())?.trim()).not.toBe('0');

    // (c) Resposta vazia legítima: somente agora exibe "0"
    modo = 'vazio';
    await page.locator('#btnTranspRecarregar').click();
    await expect(page.locator('#transpKpiRotasAtivas')).toHaveText('0');
    await expect(page.locator('#transpKpiParadasAtivas')).toHaveText('0');

    // (d) Resposta válida seguida de falha: usa cópia local com data/hora
    modo = 'valido';
    await page.locator('#btnTranspRecarregar').click();
    await expect(page.locator('#transpKpiRotasAtivas')).toHaveText('1');
    await expect(page.locator('#transpKpiParadasAtivas')).toHaveText('1');

    modo = 'erro';
    await page.locator('#btnTranspRecarregar').click();
    await expect(page.locator('#transpViewModeBadge')).toContainText(/cópia local/i);
    await expect(page.locator('#transpKpiRotasAtivas')).toHaveText('1');
    await expect(page.locator('#transpKpiRotasSub')).toContainText(/\d{2}\/\d{2}\/\d{4}/);
  });

  test('UX-02: Portal distingue total do catálogo e resultados filtrados (1 -> 0 -> 1) e limpa filtro', async ({
    page,
  }) => {
    const rotaNoturna = {
      id: 'rota-not-01',
      codigo: 'R_NOT_01',
      nome: 'Rota Noturna Campus',
      origem: 'Centro',
      destino: 'UFRN',
      turnos: ['NOTURNO'],
      dias_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
      instituicoes_atendidas: ['UFRN'],
    };
    const paradaNoturna = {
      id: 'par-not-01',
      rota_id: 'rota-not-01',
      nome: 'Praça da Matriz',
      bairro: 'Centro',
      ordem_rota: 1,
      latitude: -5.6345,
      longitude: -35.4256,
      turnos: ['NOTURNO'],
    };

    await page.route(/basemaps\.cartocdn\.com/i, (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 }),
    );
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = (route.request().postDataJSON?.() || {}) as { action?: string };
      if (body.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestreAtual: { id: 'sem-ux02', codigo: '2026_2', label: '2026.2' },
            rotas: [rotaNoturna],
            paradas: [paradaNoturna],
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
            rotas: [rotaNoturna],
            paradas: [paradaNoturna],
            avisos: [],
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto('/transporte/#rotas-mural');
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Catálogo:\s*1 rota/i);
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Exibindo:\s*1 rota/i);
    await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(1);

    // Todos -> Matutino: total continua 1, exibindo cai para 0
    await page.selectOption('#rotasMuralTurnoFilter', 'MATUTINO');
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Catálogo:\s*1 rota/i);
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Exibindo:\s*0 rotas/i);
    await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(0);
    await expect(page.locator('#rotasParadasList')).toContainText(/1 no catálogo/i);
    await expect(page.locator('#catalogoRotasBox')).toContainText(/1 no catálogo/i);

    // Matutino -> Noturno: volta para 1
    await page.selectOption('#rotasMuralTurnoFilter', 'NOTURNO');
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Catálogo:\s*1 rota/i);
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Exibindo:\s*1 rota/i);
    await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(1);

    // Matutino -> Limpar filtros: recupera para Todos (1)
    await page.selectOption('#rotasMuralTurnoFilter', 'MATUTINO');
    await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(0);
    await page.locator('#btnLimparFiltrosRotasMural').click();
    await expect(page.locator('#rotasMuralTurnoFilter')).toHaveValue('');
    await expect(page.locator('#rotasParadasList .portal-stop-list-item')).toHaveCount(1);
    await expect(page.locator('#rotasMuralStatusModo')).toContainText(/Exibindo:\s*1 rota/i);
  });
});
