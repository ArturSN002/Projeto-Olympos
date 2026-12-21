import type { Page } from '@playwright/test';

export type PortalTabSlug =
  | 'inicio'
  | 'consulta'
  | 'inscricao'
  | 'resgate'
  | 'conta'
  | 'carteira'
  | 'cartorio'
  | 'fiscal'
  | 'rotas-mural'
  | 'ajustes';

const DESKTOP_DROPDOWN_TRIGGER: Partial<Record<PortalTabSlug, string>> = {
  consulta: '#btnDropdownEstudante',
  conta: '#btnDropdownEstudante',
  carteira: '#btnDropdownEstudante',
  inscricao: '#btnDropdownInscricoes',
  resgate: '#btnDropdownInscricoes',
};

const MOBILE_DROPDOWN_BTN: Partial<Record<PortalTabSlug, string>> = {
  consulta: '#portalMobileDropdownEstudante > .portal-nav-dropdown-trigger',
  conta: '#portalMobileDropdownEstudante > .portal-nav-dropdown-trigger',
  carteira: '#portalMobileDropdownEstudante > .portal-nav-dropdown-trigger',
  inscricao: '#portalMobileDropdownInscricoes > .portal-nav-dropdown-trigger',
  resgate: '#portalMobileDropdownInscricoes > .portal-nav-dropdown-trigger',
};

export async function abrirSecaoPortal(page: Page, tab: PortalTabSlug): Promise<void> {
  const mobileMenuBtn = page.locator('#portalMobileMenuBtn');
  if (await mobileMenuBtn.isVisible()) {
    const sidebar = page.locator('#portalMobileSidebar');
    if ((await sidebar.getAttribute('aria-hidden')) !== 'false') {
      await mobileMenuBtn.click();
    }
    const mobileGroup = MOBILE_DROPDOWN_BTN[tab];
    if (mobileGroup) {
      const dd = sidebar.locator(mobileGroup);
      if ((await dd.getAttribute('aria-expanded')) !== 'true') {
        await dd.click();
      }
    }
    await sidebar.locator(`[data-portal-tab="${tab}"]`).click();
    return;
  }

  const triggerSel = DESKTOP_DROPDOWN_TRIGGER[tab];
  if (triggerSel) {
    const trigger = page.locator(triggerSel);
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
      await trigger.click();
    }
  }
  await page.locator(`.portal-nav [data-portal-tab="${tab}"]`).click();
}

export async function alternarTemaPortal(
  page: Page,
  theme: 'light' | 'dark',
  returnToTab?: PortalTabSlug,
): Promise<void> {
  if (!(await page.locator('#viewAjustes').isVisible())) {
    await abrirSecaoPortal(page, 'ajustes');
  }
  await page.locator(`#viewAjustes [data-theme-choice="${theme}"]`).click();
  if (returnToTab && returnToTab !== 'ajustes') {
    await abrirSecaoPortal(page, returnToTab);
  }
  await page.waitForFunction((esperado) => document.documentElement.dataset.theme === esperado, theme);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const finitas = document.getAnimations().filter((animacao) => {
      const duracao = animacao.effect?.getComputedTiming().endTime;
      return typeof duracao === 'number' && Number.isFinite(duracao) && animacao.playState === 'running';
    });
    await Promise.allSettled(finitas.map((animacao) => animacao.finished));
  });
}
