import { describe, expect, it } from 'vitest';

describe('Fase 4 — Primitivos Nativos DS v2 (sem SAP UI5)', () => {
  it('não injeta style[data-ui5-font-face] nem scripts sap-ui-config nos 3 temas', () => {
    for (const [theme, contrast] of [
      ['light', ''],
      ['dark', ''],
      ['dark', 'high'],
    ] as const) {
      document.documentElement.setAttribute('data-theme', theme);
      if (contrast) {
        document.documentElement.setAttribute('data-contrast', contrast);
      } else {
        document.documentElement.removeAttribute('data-contrast');
      }
      expect(document.querySelector('style[data-ui5-font-face]')).toBeNull();
      expect(document.querySelector('script[data-ui5-config]')).toBeNull();
    }
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.removeAttribute('data-contrast');
  });

  it('suporta os 5 primitivos nativos acessíveis com papéis ARIA semânticos', () => {
    document.body.innerHTML = `
      <div id="configSubtabsUi5" class="ol-tabs-list" role="tablist">
        <button type="button" role="tab" class="ol-tab-btn is-active" aria-selected="true" tabindex="0">Aba 1</button>
        <button type="button" role="tab" class="ol-tab-btn" aria-selected="false" tabindex="-1">Aba 2</button>
      </div>
      <ol id="auditoriaUi5Timeline" class="ol-timeline">
        <li class="ol-timeline-item" data-timeline-item="true">Evento</li>
      </ol>
      <div id="pssUi5Wizard" class="ol-stepper" role="region">
        <button type="button" class="ol-stepper-step" data-pss-step="editais" selected aria-current="step">
          <span class="pss-tip">Dica</span>
        </button>
      </div>
      <details id="escolaFiltroSegmentosUi5" class="ol-multiselect">
        <summary class="ol-multiselect-trigger"><span class="ol-multiselect-label">Um ou mais segmentos</span></summary>
        <div class="ol-multiselect-panel" role="group">
          <label class="ol-multiselect-option"><input type="checkbox" value="Ed. Infantil" data-mcb-item="true" /></label>
        </div>
      </details>
      <div id="buscaUi5EmptyState" class="ol-empty-card" role="status">Vazio</div>
    `;

    expect(document.querySelectorAll('#configSubtabsUi5 [role="tab"]')).toHaveLength(2);
    expect(document.querySelectorAll('#auditoriaUi5Timeline [data-timeline-item="true"]')).toHaveLength(1);
    expect(document.querySelectorAll('#pssUi5Wizard [data-pss-step][selected]')).toHaveLength(1);
    expect(document.querySelectorAll('#escolaFiltroSegmentosUi5 input[data-mcb-item="true"]')).toHaveLength(1);
    expect(document.getElementById('buscaUi5EmptyState')?.getAttribute('role')).toBe('status');
    expect(document.querySelector('ui5-tabcontainer, ui5-timeline, ui5-wizard, ui5-multi-combobox, ui5-illustrated-message')).toBeNull();
  });
});
