import { describe, expect, it } from 'vitest';
import { resolveUi5ThemeName } from './ui5Bridge';

describe('Onda 25 — ui5Bridge (Mapeamento de Temas UI5)', () => {
  it('mapeia corretamente temas Claro, Escuro e Alto Contraste para sap_horizon*', () => {
    expect(resolveUi5ThemeName('light', null)).toBe('sap_horizon');
    expect(resolveUi5ThemeName('dark', null)).toBe('sap_horizon_dark');
    expect(resolveUi5ThemeName('light', 'high')).toBe('sap_horizon_hcb');
    expect(resolveUi5ThemeName('dark', 'high')).toBe('sap_horizon_hcb');
    expect(resolveUi5ThemeName(undefined, undefined)).toBe('sap_horizon');
  });
});
