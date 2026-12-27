import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

async function conferirAtalhos(page: Page, quantidade: number) {
  const nav = page.getByRole('navigation', { name: 'Acessos rápidos' });
  const itens = nav.locator(':scope > :visible');
  await expect(itens).toHaveCount(quantidade);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const medidas = await itens.evaluateAll((links) => links.map((link) => {
      const { left, right, top, height } = link.getBoundingClientRect();
      return { top, height, cabe: left >= 0 && right <= innerWidth && link.scrollWidth <= link.clientWidth + 1 };
    }));
    expect(medidas.every((m) => m.cabe && m.height >= 44), JSON.stringify({ width, medidas })).toBeTruthy();
    expect(new Set(medidas.map((m) => m.top)).size).toBe(width < 768 ? Math.ceil(quantidade / 2) : 1);
  }
}

test('Portal usa datas homologadas e mantém serviços públicos separados da sessão', async ({ page }) => {
  await setupOlymposE2EContext(page, { authenticated: false });
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00-03:00'));
  await page.addInitScript(() => {
    localStorage.setItem('olympos_onboarding_seen_VISITANTE', 'v4.2-onda3');
    localStorage.setItem('olympos_calendario_agenda_custom', JSON.stringify([
      { titulo: 'REUNIÃO INTERNA DE TESTE', dataInicio: '2026-12-13', status: 'PENDENTE', custom: true },
    ]));
  });
  await page.goto('/#visao-geral');
  await expect(page.locator('#datasEscolaresPublicas')).toContainText('Exames Finais');
  await expect(page.locator('#page-visao-geral')).not.toContainText('REUNIÃO INTERNA DE TESTE');
  await expect(page.locator('#operacoesModularesSection')).toBeHidden();
  await expect(page.locator('#widgetAgendaVisaoGeral')).toBeHidden();
  await expect(page.locator('#heroDualActions a:visible')).toHaveCount(4);
  await expect(page.locator('#heroDualActions a[href="#escolas"]:visible')).toContainText('Encontrar escolas');
  await expect(page.locator('#heroDualActions a[href="#comunidade"]:visible')).toContainText('Vitrine pública');
  await expect(page.locator('#heroDualActions a[href="#diario-oficial"]:visible')).toContainText('Diário Oficial');
  await expect(page.locator('#heroDualActions .hub-transport')).toHaveAttribute('href', './transporte/');
  await expect(page.locator('#heroDualActions .hub-transport')).toContainText('Transporte do Estudante');
  await conferirAtalhos(page, 5);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator('#btnChatHeaderBadge')).toBeHidden();
  await expect(page.locator('#btnNotificacoesSino')).toBeHidden();
  await page.locator('#btnVisitanteIrAgenda').click();
  await expect(page.locator('#agendaEscolarTitulo')).toBeFocused();
  await page.locator('#btnVisitanteIrNoticias').click();
  await expect(page.locator('#municipalNewsTitle')).toBeFocused();
  await expect(page).toHaveURL(/#visao-geral$/);
  await page.getByRole('button', { name: 'Entrar com Conta Institucional' }).click();
  await expect(page.locator('#loginScreen')).toBeVisible();
});

test('Painel mantém os quatro destinos, a numeração e o retorno à Visão Geral', async ({ page }) => {
  await setupOlymposE2EContext(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('olympos_theme', 'dark'));
  await page.goto('/#visao-geral');
  await expect(page.locator('#painelExecutivoGabineteRoot')).toBeVisible();
  await expect(page.locator('#agendaEscolarPublica')).toBeHidden();
  await expect(page.locator('#reserveOficioBtn')).toBeVisible();
  await expect(page.locator('#reservePortariaBtn')).toBeVisible();
  await conferirAtalhos(page, 4);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
  await page.locator('#heroDualActions a[href="#diario-oficial"]:visible').click();
  await expect(page.locator('#page-diario-oficial')).toBeVisible();
  await expect(page.locator('#heroDualActions')).toBeHidden();
  await page.locator('#brandHomeLink').click();
  await expect(page.locator('#heroDualActions .hub-task:visible')).toHaveCount(4);
});

test('Setor pedagógico mantém a fila e não recebe os controles de gestão do transporte', async ({ page }) => {
  await setupOlymposE2EContext(page, { role: 'PEDAGOGICO_EVENTOS' });
  await page.goto('/#visao-geral');
  await expect(page.locator('#page-visao-geral')).toBeVisible();
  await expect(page.locator('#heroDualActions a[href="#transporte"]')).toBeHidden();
  await expect(page.locator('#heroTelemetryChamadosCard')).toBeVisible();
  await expect(page.locator('#statCardProximaPortaria')).toBeHidden();
  await expect(page.locator('#painelExecutivoGabineteRoot')).toBeHidden();
  await conferirAtalhos(page, 3);
});
