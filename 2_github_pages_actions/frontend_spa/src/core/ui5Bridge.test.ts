import { describe, expect, it } from 'vitest';
import { initUi5Runtime, resolveUi5ThemeName } from './ui5Bridge';

describe('Onda 25 — ui5Bridge (Mapeamento de Temas UI5)', () => {
  it('mapeia corretamente temas Claro, Escuro e Alto Contraste para sap_horizon*', () => {
    expect(resolveUi5ThemeName('light', null)).toBe('sap_horizon');
    expect(resolveUi5ThemeName('dark', null)).toBe('sap_horizon_dark');
    expect(resolveUi5ThemeName('light', 'high')).toBe('sap_horizon_hcb');
    expect(resolveUi5ThemeName('dark', 'high')).toBe('sap_horizon_hcb');
    expect(resolveUi5ThemeName(undefined, undefined)).toBe('sap_horizon');
  });

  it('desabilita defaultFontLoading antes do boot UI5 e não injeta style[data-ui5-font-face]', async () => {
    await initUi5Runtime();
    const { getDefaultFontLoading } = await import('@ui5/webcomponents-base/dist/config/Fonts.js');
    expect(document.querySelector('script[data-ui5-config]')?.textContent).toContain('"defaultFontLoading":false');
    expect(getDefaultFontLoading()).toBe(false);
    expect(document.querySelector('style[data-ui5-font-face]')).toBeNull();
    const hasAdoptedFontFace = (document.adoptedStyleSheets || []).some(
      (sheet) => (sheet as { _ui5StyleId?: string })._ui5StyleId === 'data-ui5-font-face',
    );
    expect(hasAdoptedFontFace).toBe(false);
  });
});
