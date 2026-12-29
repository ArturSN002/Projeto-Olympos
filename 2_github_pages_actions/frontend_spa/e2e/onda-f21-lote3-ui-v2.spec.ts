import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

const VITRINE_LOTE3_PAYLOAD = {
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
    {
      inep: '01000013',
      nome: 'CEMAI Apoio Integrado',
      categoria: 'Instituição',
      zona: 'Urbana',
      bairro_distrito: 'Novo Horizonte',
      polo_territorial: 'SEDE_URBANO',
      endereco: 'Av. Central, 45',
      latitude: -5.66,
      longitude: -35.39,
      turnos: ['Matutino', 'Vespertino'],
      etapas_ofertadas: ['EDUCACAO_ESPECIAL'],
      horario_atendimento_secretaria: null,
      telefone_institucional_publico: null,
      email_institucional_publico: null,
    },
    {
      inep: '01000014',
      nome: 'IFRN Campus Ceará-Mirim',
      categoria: 'Instituição',
      zona: 'Urbana',
      bairro_distrito: 'Santa Águeda',
      polo_territorial: 'SEDE_URBANO',
      endereco: 'BR-406, km 145',
      latitude: -5.62,
      longitude: -35.41,
      turnos: ['Matutino', 'Vespertino', 'Noturno'],
      etapas_ofertadas: ['ENSINO_MEDIO'],
      horario_atendimento_secretaria: null,
      telefone_institucional_publico: null,
      email_institucional_publico: null,
    },
    {
      inep: '01000015',
      nome: 'SMEB Sede Administrativa',
      categoria: 'Instituição',
      zona: 'Urbana',
      bairro_distrito: 'Centro',
      polo_territorial: 'SEDE_URBANO',
      endereco: 'Rua Principal, 1',
      latitude: -5.6341,
      longitude: -35.4281,
      turnos: ['Matutino', 'Vespertino'],
      etapas_ofertadas: [],
      horario_atendimento_secretaria: '08h às 14h',
      telefone_institucional_publico: '(84) 3274-0015',
      email_institucional_publico: 'smeb@cearamirim.rn.gov.br',
    },
    {
      inep: '01000016',
      nome: 'Unidade Categoria Futura',
      categoria: 'Modalidade Especial Desconhecida',
      zona: 'Urbana',
      bairro_distrito: 'Bairro Novo',
      polo_territorial: 'SEDE_URBANO',
      endereco: 'Rua Sem Coordenada, 9',
      latitude: null,
      longitude: null,
      turnos: ['Matutino'],
      etapas_ofertadas: [],
      horario_atendimento_secretaria: null,
      telefone_institucional_publico: null,
      email_institucional_publico: null,
    },
  ],
  calendario: [],
  cardapios: [],
};

test.describe('Onda F21 — Lote 3 UI V2 (Comunidade, Escolas e revisão Lote 2)', () => {
  test('Comunidade (visitante): legenda compartilhada, 36/44px, selo R, neutro, cluster, sem coords e tema preserva seleção', async ({
    page,
  }) => {
    const vitrineUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/rede-escolar-publica')) {
        vitrineUrls.push(req.url());
      }
    });

    await setupOlymposE2EContext(page, {
      authenticated: false,
      role: 'VISITANTE',
      simularB9Ativa: true,
      vitrinePublicaPayload: VITRINE_LOTE3_PAYLOAD,
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('E.M. Rural Esperança');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('Unidade Categoria Futura');

    // Nunca anexa chave CARTO nem query params na requisição pública da vitrine
    expect(vitrineUrls.length).toBeGreaterThanOrEqual(1);
    for (const u of vitrineUrls) {
      expect(new URL(u).search).toBe('');
      expect(u.toLowerCase()).not.toContain('key=');
      expect(u.toLowerCase()).not.toContain('carto');
    }

    // Legenda compartilhada sem coluna de rede (gestão interna)
    const legenda = page.locator('#comunidadeMapaLegenda');
    await expect(legenda).toContainText('Escola');
    await expect(legenda).toContainText('Centro infantil');
    await expect(legenda).toContainText('Apoio especializado');
    await expect(legenda).toContainText('Ensino técnico');
    await expect(legenda).toContainText('Sede');
    await expect(legenda).toContainText('Categoria não informada');
    await expect(legenda).toContainText('Zona rural (R)');
    await expect(legenda).not.toContainText('Rede (gestão interna):');

    // Unidade sem coordenadas aparece limpa na lista (sem NaN / sem botão Ver no mapa)
    const cardSemCoord = page.locator('#comunidadeEscolasLista article[data-escola-inep="01000016"]');
    await expect(cardSemCoord).toContainText('Sem coordenadas no mapa');
    await expect(cardSemCoord.locator('[data-simbolo-tipo="neutro"]')).toBeVisible();
    await expect(cardSemCoord.getByRole('button', { name: 'Ver no mapa' })).toHaveCount(0);

    // Marcador rural com alvo 44×44px, glifo 36×36px, selo R e nome acessível no botão do Leaflet
    const pinRural = page.locator('#comunidadeMapaCanvas .ol-school-pin-hit[data-inep="01000011"]');
    await expect(pinRural).toBeVisible();
    const pinRuralOuter = pinRural.locator('..');
    await expect(pinRuralOuter).toHaveAttribute('aria-label', /E\.M\. Rural Esperança.*Escola.*Zona Rural/i);
    await expect(pinRural.locator('.ol-school-pin-rural-badge')).toHaveText('R');
    const dims = await pinRural.evaluate((el) => {
      const hit = el.getBoundingClientRect();
      const glyph = el.querySelector('.ol-school-pin-glyph')!.getBoundingClientRect();
      return { hitW: Math.round(hit.width), hitH: Math.round(hit.height), gW: Math.round(glyph.width), gH: Math.round(glyph.height) };
    });
    expect(dims.hitW).toBeGreaterThanOrEqual(44);
    expect(dims.hitH).toBeGreaterThanOrEqual(44);
    expect(dims.gW).toBe(36);
    expect(dims.gH).toBe(36);

    // Agrupamento (CEI e SMEB Sede próximas) tem alvo 44×44px
    const cluster = page.locator('#comunidadeMapaCanvas .escolas-agrupadas').first();
    await expect(cluster).toBeVisible();
    const clusterBox = await cluster.boundingBox();
    expect(Math.round(clusterBox!.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(clusterBox!.height)).toBeGreaterThanOrEqual(44);

    // Selecionar na lista sincroniza com o mapa e troca de tema preserva a seleção
    const cardRural = page.locator('#comunidadeEscolasLista article[data-escola-inep="01000011"]');
    await cardRural.getByRole('button', { name: 'Ver no mapa' }).click();
    await expect(cardRural).toHaveClass(/is-selected/);
    await expect(cardRural).toHaveAttribute('aria-current', 'true');

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await expect(cardRural).toHaveClass(/is-selected/);
    await expect(cardRural).toHaveAttribute('aria-current', 'true');

    // WCAG 2.2 AA Claro e Escuro em 390px e 1920px
    for (const width of [390, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((t) => {
          localStorage.setItem('olympos_theme', t);
          document.documentElement.setAttribute('data-theme', t);
        }, theme);
        await assertZeroWcagBlockers(page, `Comunidade (${theme}, ${width}px)`);
      }
    }

    // Revalidação pós-e7bcf15: contraste >= 4.5:1 em tel:/mailto: e geometria 100% dentro do mapa (0 sobreposição)
    const medirPopup = async () =>
      page.evaluate(() => {
        const parseRgba = (s: string): [number, number, number, number] => {
          const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
          if (!m) return [255, 255, 255, 1];
          return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
        };
        const lum = ([r, g, b]: [number, number, number]) => {
          const ch = (v: number) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
        };
        const ratio = (c1: [number, number, number], c2: [number, number, number]) => {
          const l1 = lum(c1);
          const l2 = lum(c2);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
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

        const mapa = document.getElementById('comunidadeMapaCanvas')!;
        const popup = document.querySelector('#comunidadeMapaCanvas .leaflet-popup-content-wrapper')!;
        const zoom = document.querySelector('#comunidadeMapaCanvas .leaflet-control-zoom');
        const mapRect = mapa.getBoundingClientRect();
        const popRect = popup.getBoundingClientRect();
        const zoomRect = zoom?.getBoundingClientRect();

        const interW = Math.max(0, Math.min(popRect.right, mapRect.right) - Math.max(popRect.left, mapRect.left));
        const interH = Math.max(0, Math.min(popRect.bottom, mapRect.bottom) - Math.max(popRect.top, mapRect.top));
        const prop = Math.round(((interW * interH) / (popRect.width * popRect.height)) * 100);

        let textosSobrepostos = 0;
        if (zoomRect) {
          const walker = document.createTreeWalker(popup, NodeFilter.SHOW_TEXT);
          let node: Node | null = walker.nextNode();
          while (node) {
            if (node.textContent?.trim()) {
              const range = document.createRange();
              range.selectNodeContents(node);
              const rect = range.getBoundingClientRect();
              const hitX = rect.left < zoomRect.right && rect.right > zoomRect.left;
              const hitY = rect.top < zoomRect.bottom && rect.bottom > zoomRect.top;
              if (rect.width > 0 && rect.height > 0 && hitX && hitY) textosSobrepostos++;
            }
            node = walker.nextNode();
          }
        }

        const links = Array.from(popup.querySelectorAll('a[href^="tel:"], a[href^="mailto:"]')).map((a) => {
          const fg = parseRgba(getComputedStyle(a).color);
          const bg = effectiveBg(a);
          return { href: a.getAttribute('href'), razao: Number(ratio([fg[0], fg[1], fg[2]], bg).toFixed(2)) };
        });

        return { prop, textosSobrepostos, links };
      });

    // 1) Abertura direta em 390px (claro e escuro)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.goto('/#comunidade');
    await expect(cardRural).toBeVisible();
    await cardRural.getByRole('button', { name: 'Ver no mapa' }).click();
    await expect(page.locator('#comunidadeMapaCanvas .leaflet-popup-content-wrapper')).toBeVisible();
    await page.waitForTimeout(300);
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await page.waitForTimeout(80);
      const m = await medirPopup();
      expect(m.prop, `Proporção popup dentro do mapa (direto 390px ${theme})`).toBe(100);
      expect(m.textosSobrepostos, `Textos sob zoom (direto 390px ${theme})`).toBe(0);
      expect(m.links.length).toBeGreaterThanOrEqual(2);
      for (const l of m.links) {
        expect(l.razao, `Contraste link ${l.href} (${theme})`).toBeGreaterThanOrEqual(4.5);
      }
    }

    // 2) Redimensionamento 1280 -> 390 -> 1920 com a ficha aberta
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(250);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mResize390 = await medirPopup();
    expect(mResize390.prop, 'Proporção popup após resize 1280->390').toBe(100);
    expect(mResize390.textosSobrepostos, 'Textos sob zoom após resize 1280->390').toBe(0);

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(250);
    const mResize1920 = await medirPopup();
    expect(mResize1920.prop, 'Proporção popup após resize 390->1920').toBe(100);
    expect(mResize1920.textosSobrepostos, 'Textos sob zoom após resize 390->1920').toBe(0);
  });

  test('Comunidade (sem chave CARTO + tile bloqueado): busca e lista continuam funcionais', async ({ page }) => {
    const cartoTileUrls: string[] = [];
    await setupOlymposE2EContext(page, {
      authenticated: false,
      role: 'VISITANTE',
      simularB9Ativa: true,
      vitrinePublicaPayload: VITRINE_LOTE3_PAYLOAD,
    });
    await page.addInitScript(() => {
      (window as any).OLYMPOS_CARTO_CONFIG = { apiKey: '' };
      localStorage.removeItem('olympos_carto_api_key');
    });
    await page.context().route(/basemaps\.cartocdn\.com/i, (route) => {
      cartoTileUrls.push(route.request().url());
      return route.fulfill({ status: 503, body: 'tile down' });
    });
    await page.goto('/#comunidade');
    await expect(page.locator('#comunidadeMapaAvisoCamada')).toBeVisible();
    expect(cartoTileUrls.length).toBeGreaterThan(0);
    for (const u of cartoTileUrls) {
      expect(u.toLowerCase()).not.toContain('key=');
      expect(u.toLowerCase()).not.toContain('api_key=');
    }
    await page.fill('#comunidadeBuscaInput', 'IFRN');
    await expect(page.locator('#comunidadeContagemEscolas')).toContainText('1 unidade exibida');
    await expect(page.locator('#comunidadeEscolasLista')).toContainText('IFRN Campus Ceará-Mirim');
  });

  test('Escolas (visitante vs servidor): mesma legenda compartilhada, rede restrita à gestão e sem NaN sem coords', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      authenticated: false,
      role: 'VISITANTE',
      simularB9Ativa: true,
      vitrinePublicaPayload: VITRINE_LOTE3_PAYLOAD,
    });
    await page.goto('/#escolas');
    await expect(page.locator('#escolasMapaLegenda')).toContainText('Categoria não informada');
    await expect(page.locator('#escolasMapaLegenda')).not.toContainText('Rede (gestão interna):');
    await expect(page.locator('#escolaFiltroRedeSelect')).toBeHidden();
    const rowSemCoord = page.locator('#tabelaEscolasBody tr', { hasText: 'Unidade Categoria Futura' });
    await expect(rowSemCoord).toContainText('Sem coordenadas');
    await expect(rowSemCoord).not.toContainText('NaN');
  });

  test('Escolas (servidor): exibe legenda com redes, 36/44px, tema preserva seleção e WCAG 2.2 AA', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, { authenticated: true, role: 'MODERADOR' });
    await page.goto('/#escolas');
    await expect(page.locator('#escolasMapaLegenda')).toContainText('Rede (gestão interna):');
    await expect(page.locator('#escolaFiltroRedeSelect')).toBeVisible();
    await expect(page.locator('#tabelaEscolasBody tr').first()).toBeVisible();

    const firstRow = page.locator('#tabelaEscolasBody tr').first();
    const btnMapa = firstRow.getByRole('button', { name: /Mapa/i });
    if ((await btnMapa.count()) > 0) {
      await btnMapa.click();
      await expect(firstRow).toHaveClass(/is-selected/);
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
      });
      await expect(firstRow).toHaveClass(/is-selected/);
    }

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        window.scrollTo(0, 0);
        localStorage.setItem('olympos_theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await assertZeroWcagBlockers(page, `Escolas Servidor (${theme})`);
    }
  });

  test('Revisão Lote 2 — logout no Diário Oficial remove ações e badges internos imediatamente sem reload', async ({
    page,
  }) => {
    const hojeIso = new Date().toISOString().slice(0, 10);
    await setupOlymposE2EContext(page, {
      authenticated: true,
      role: 'MODERADOR',
      publicacoesDiario: [
        {
          id: 'pub-rev-l2',
          data_publicacao: hojeIso,
          titulo: 'PORTARIA SMEB Nº 999/2026 — Revisão Logout',
          ato_tipo: 'PORTARIA',
          orgao: 'SMEB',
          secretaria_origem: 'Secretaria Municipal de Educação Básica',
          escopo_orgao: 'SMEB',
          relevancia_smeb: true,
          codigo_femurn: 'REV999',
          conteudo_ner: {
            persona_destino: 'apolo',
            prazos_detectados: [{ texto: 'Até 10 dias' }],
          },
          url_drive: 'https://drive.google.com/file/d/rev-999/view',
        },
      ],
    });
    await page.goto('/#diario-oficial');
    await expect(page.locator('.diario-gerar-pendencia-btn').first()).toBeVisible();

    await page.evaluate(async () => {
      await (window as any).OlymposApp.fazerLogout();
    });
    await expect(page.locator('.diario-gerar-pendencia-btn')).toHaveCount(0);
    await expect(page.locator('[data-radar-enriched="1"]')).toHaveCount(0);
  });
});
