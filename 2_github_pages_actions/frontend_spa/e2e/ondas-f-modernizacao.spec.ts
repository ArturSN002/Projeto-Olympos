import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';
import { abrirSecaoPortal } from './helpers/portalTransporteNav';

test.describe('Ondas F5–F8 — Modernização Nativa (Top Layer, <dialog>, View Transitions, Switch & PWA)', () => {
  test('1. Toasts Popover Top Layer acima de <dialog>, <dialog> de domínio com Escape/foco e Switch acessível', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.addListener('console', (msg) => {
      if (
        msg.type() === 'error' &&
        /content security policy|violates/i.test(msg.text())
      ) {
        cspErrors.push(msg.text());
      }
    });

    await setupOlymposE2EContext(page);
    await page.goto('/#visao-geral');

    // 1.1 Abrir Paleta (<dialog open>) e disparar toast no Top Layer (popover="manual")
    await page.keyboard.press('Control+k');
    const cmdk = page.locator('#olymposCommandPaletteModal');
    await expect(cmdk).toBeVisible();
    await expect(cmdk).toHaveAttribute('open', '');

    await page.evaluate(() => {
      window.OlymposApp?.showToast?.('Notificação Top Layer acima de dialog');
    });

    const toastInfo = await page.evaluate(() => {
      const stack = document.querySelector('olympos-toast-stack');
      if (!stack) return null;
      const cs = getComputedStyle(stack);
      return {
        supportsPopover: 'showPopover' in HTMLElement.prototype,
        popoverAttr: stack.getAttribute('popover'),
        roleAttr: stack.getAttribute('role'),
        hasPopoverOpen: stack.matches(':popover-open'),
        text: stack.textContent || '',
        display: cs.display,
      };
    });
    expect(toastInfo).not.toBeNull();
    expect(toastInfo?.popoverAttr).toBe('manual');
    expect(toastInfo?.roleAttr).toBe('region');
    expect(toastInfo?.text).toContain('Notificação Top Layer acima de dialog');
    if (toastInfo?.supportsPopover) {
      expect(toastInfo.hasPopoverOpen).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(cmdk).toBeHidden();

    // 1.2 Modal de domínio (#modalNovaPublicacaoMural) como <dialog> nativo + foco devolvido ao gatilho
    await page.goto('/#mural');
    const btnNovaPub = page.locator('#btnNovaPublicacaoMural');
    await expect(btnNovaPub).toBeVisible();
    await btnNovaPub.focus();
    await btnNovaPub.press('Enter');

    const modalMural = page.locator('#modalNovaPublicacaoMural');
    await expect(modalMural).toBeVisible();
    expect(await modalMural.evaluate((el) => el.tagName.toLowerCase())).toBe('dialog');
    await expect(modalMural).toHaveAttribute('open', '');

    await page.keyboard.press('Escape');
    await expect(modalMural).toBeHidden();
    await expect(btnNovaPub).toBeFocused();

    // 1.3 Modal de domínio em Transporte (#modalTranspRota) como <dialog>
    await page.goto('/#transporte');
    const btnNovaRota = page.getByRole('button', { name: /Nova rota/i });
    await expect(btnNovaRota).toBeVisible();
    await btnNovaRota.click();
    const modalRota = page.locator('#modalTranspRota');
    await expect(modalRota).toBeVisible();
    expect(await modalRota.evaluate((el) => el.tagName.toLowerCase())).toBe('dialog');
    await expect(modalRota).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(modalRota).toBeHidden();
    await expect(btnNovaRota).toBeFocused();

    // 1.4 Switch nativo [role="switch"] em Configurações -> Aparência
    await page.goto('/#configuracoes?tab=aparencia');
    const switchContraste = page.locator('#configAltoContrasteToggle');
    await expect(switchContraste).toBeVisible();
    await expect(switchContraste).toHaveAttribute('role', 'switch');
    const initialChecked = await switchContraste.isChecked();
    await switchContraste.focus();
    await page.keyboard.press('Space');
    expect(await switchContraste.isChecked()).toBe(!initialChecked);
    await expect(switchContraste).toHaveAttribute('aria-checked', String(!initialChecked));

    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
  });

  test('2. View Transitions respeitando prefers-reduced-motion e Web Share no link público ?validar= (Portal /transporte/)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      (window as unknown as { __sharedPayloads?: unknown[] }).__sharedPayloads = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        writable: true,
        value: async (payload: unknown) => {
          (window as unknown as { __sharedPayloads: unknown[] }).__sharedPayloads.push(payload);
        },
      });
    });

    const qrValido = 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|ABCDEF1234567890';
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body?.action === 'getListsInscricao') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            semestreAtual: { id: 'sem-1', codigo: '2026_1', label: '2026.1' },
            rotas: [],
            paradas: [],
          }),
        });
        return;
      }
      if (body?.action === 'validarDocumentoPublico') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            encontrado: true,
            veredito: 'VALIDA',
            mensagem: 'Credencial autêntica SMEB.',
            certidao: {
              id_aluno: 'CM-2026-0001',
              nome_abreviado: 'Ana C. S.',
              semestre_codigo: '2026_1',
              semestre_label: '2026.1',
              rota_codigo: 'R01',
              rota_nome: 'Rota Universitária Natal',
              carteira_variante_turno: 'MAT_NOT',
              carteira_versao: 2,
              carteira_valida_ate: '2026-12-31',
              status_atividade: 'ATIVO',
              status_validacao: 'APROVADO',
              hash_prefixo: 'abcdef1234567890',
              verificado_em: '2026-12-01T12:00:00Z',
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.goto(`/transporte/?validar=${encodeURIComponent(qrValido)}`);
    await expect(page.locator('#viewCartorio')).toBeVisible();

    const btnShare = page.locator('#cartorioResultadoBox [data-share-validar="CM-2026-0001"]');
    await expect(btnShare).toBeVisible();
    await btnShare.click();

    const sharedPayloads = await page.evaluate(
      () => (window as unknown as { __sharedPayloads?: Array<{ url?: string; text?: string }> }).__sharedPayloads || []
    );
    expect(sharedPayloads.length).toBe(1);
    expect(sharedPayloads[0].url).toContain('?validar=CM-2026-0001');
    expect(sharedPayloads[0].url).not.toMatch(/cpf/i);

    // Alternar abas com reduced-motion ativo não deve lançar erro nem travar exibição
    await abrirSecaoPortal(page, 'consulta');
    await expect(page.locator('#viewConsulta')).toBeVisible();
    await abrirSecaoPortal(page, 'cartorio');
    await expect(page.locator('#viewCartorio')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('3. Ondas F9–F10 — Mobile 360px sem overflow, filtros Diário, Densidade Compacta, Ctrl+K 2.0, Ctrl+Enter e Strip de Rascunhos', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page);

    // 3.1 Mobile 360x780: Diário Oficial colapsa filtros avançados e mantém busca + zero overflow horizontal
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/#diario-oficial');
    const searchInput = page.locator('#prometheusSearchInput');
    const toggleFiltrosBtn = page.locator('#diarioToggleFiltrosMobileBtn');
    const filtrosWrap = page.locator('#diarioFiltrosAvancadosWrap');
    await expect(searchInput).toBeVisible();
    await expect(toggleFiltrosBtn).toBeVisible();
    await expect(toggleFiltrosBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(filtrosWrap).toBeHidden();

    await toggleFiltrosBtn.click();
    await expect(toggleFiltrosBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(filtrosWrap).toBeVisible();

    const mobileOverflowDiario = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflowDiario.scrollWidth).toBeLessThanOrEqual(mobileOverflowDiario.innerWidth + 1);

    // 3.2 Mobile 360x780: Modal <dialog> em Mural colapsa grids sem overflow horizontal
    await page.goto('/#mural');
    await page.locator('#btnNovaPublicacaoMural').click();
    const modalMural = page.locator('#modalNovaPublicacaoMural');
    await expect(modalMural).toBeVisible();
    const modalOverflow = await modalMural.evaluate((el) => {
      const card = el.querySelector('.modal-card') as HTMLElement | null;
      return {
        docScroll: document.documentElement.scrollWidth,
        docWin: window.innerWidth,
        cardScroll: card ? card.scrollWidth : 0,
        cardClient: card ? card.clientWidth : 0,
      };
    });
    expect(modalOverflow.docScroll).toBeLessThanOrEqual(modalOverflow.docWin + 1);
    expect(modalOverflow.cardScroll).toBeLessThanOrEqual(modalOverflow.cardClient + 2);
    await page.keyboard.press('Escape');
    await expect(modalMural).toBeHidden();

    // 3.3 Desktop 1280x800: Switch de Densidade Compacta em Configurações -> Aparência
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/#configuracoes?tab=aparencia');
    const switchDensidade = page.locator('#configDensidadeCompactaToggle');
    await expect(switchDensidade).toBeVisible();
    await expect(switchDensidade).toHaveAttribute('role', 'switch');
    await switchDensidade.focus();
    await page.keyboard.press('Space');
    await expect(switchDensidade).toBeChecked();
    await expect(switchDensidade).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-density'))).toBe('compact');
    expect(await page.evaluate(() => localStorage.getItem('olympos_density'))).toBe('compact');

    // 3.4 Command Palette 2.0 (Ctrl+K): categorias + histórico Recentes sem PII
    await page.keyboard.press('Control+k');
    const cmdk = page.locator('#olymposCommandPaletteModal');
    await expect(cmdk).toBeVisible();
    const groupsText = await page.locator('.olympos-cmdk-group').allTextContents();
    expect(groupsText.some((t) => t.includes('Módulos'))).toBe(true);
    expect(groupsText.some((t) => t.includes('Preferências'))).toBe(true);

    const cmdkInput = page.locator('#olymposCmdkInput');
    await cmdkInput.fill('oficios');
    await page.keyboard.press('Enter');
    await expect(cmdk).toBeHidden();
    await expect(page.locator('#oficioAssuntoInput')).toBeVisible();

    await page.keyboard.press('Control+k');
    await expect(cmdk).toBeVisible();
    const firstGroup = await page.locator('.olympos-cmdk-group').first().textContent();
    expect(firstGroup?.trim()).toBe('Recentes');
    await page.keyboard.press('Escape');
    await expect(cmdk).toBeHidden();

    // 3.5 DraftGuard + Ctrl+Enter em Ofícios e Strip "Retomar rascunhos" em Visão Geral
    const assuntoInput = page.locator('#oficioAssuntoInput');
    await assuntoInput.fill('Solicitação de Transporte Rural F10');
    await page.waitForFunction(() => Boolean(sessionStorage.getItem('olympos_draft:oficio_novo')));

    await page.evaluate(() => {
      const btn = document.getElementById('gerarOficioRapidoBtn');
      (window as unknown as { __ctrlEnterClicked?: boolean }).__ctrlEnterClicked = false;
      btn?.addEventListener(
        'click',
        (ev) => {
          ev.stopImmediatePropagation();
          (window as unknown as { __ctrlEnterClicked?: boolean }).__ctrlEnterClicked = true;
        },
        { capture: true, once: true },
      );
    });
    await assuntoInput.focus();
    await page.keyboard.press('Control+Enter');
    expect(await page.evaluate(() => (window as unknown as { __ctrlEnterClicked?: boolean }).__ctrlEnterClicked)).toBe(
      true,
    );

    await page.goto('/#visao-geral');
    const strip = page.locator('#visaoGeralDraftsStrip');
    await expect(strip).toBeVisible();
    const chip = strip.locator('button[data-draft-key="oficio_novo"]');
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page.locator('#oficioAssuntoInput')).toHaveValue('Solicitação de Transporte Rural F10');

    // Limpeza local para não poluir storage em testes subsequentes
    await page.evaluate(() => {
      window.OlymposDraftGuard?.clearAllDrafts?.();
      window.OlymposShortcuts?.setCompactDensity?.(false, false);
    });

    expect(pageErrors).toEqual([]);
  });
});
