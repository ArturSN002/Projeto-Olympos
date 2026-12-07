/**
 * Hub Olympos V6.5.0 — Ponte Lazy UI5 Web Components (Tema, i18n pt_BR & Chunks Isolados)
 * Carregado exclusivamente sob demanda nas rotas piloto, mantendo 0 B no entry main-*.js.
 */
import { defineImmutableGlobal } from './consoleSecurity';

export type Ui5ThemeId = 'sap_horizon' | 'sap_horizon_dark' | 'sap_horizon_hcb';

let runtimeInitPromise: Promise<void> | null = null;
let tabContainerPromise: Promise<void> | null = null;
let timelinePromise: Promise<void> | null = null;
let wizardPromise: Promise<void> | null = null;
let multiComboPromise: Promise<void> | null = null;
let illustratedPromise: Promise<void> | null = null;
let themeObserverInstalled = false;
let assetsRegistered = false;
let currentAppliedTheme: Ui5ThemeId = 'sap_horizon';

function ensureUi5NoDefaultFontConfig(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector('[data-ui5-config], [data-id="sap-ui-config"]')) return;
  const configEl = document.createElement('script');
  configEl.type = 'application/json';
  configEl.setAttribute('data-ui5-config', '');
  configEl.textContent = JSON.stringify({ defaultFontLoading: false });
  (document.head || document.documentElement).appendChild(configEl);
}

async function registerSelectiveUi5Assets(): Promise<void> {
  if (assetsRegistered) return;
  assetsRegistered = true;

  const [{ registerThemePropertiesLoader }, { registerI18nLoader }, { registerLocaleDataLoader }] = await Promise.all([
    import('@ui5/webcomponents-base/dist/asset-registries/Themes.js'),
    import('@ui5/webcomponents-base/dist/asset-registries/i18n.js'),
    import('@ui5/webcomponents-base/dist/asset-registries/LocaleData.js'),
  ]);

  const themingThemeLoaders: Record<Ui5ThemeId, () => Promise<string>> = {
    sap_horizon: async () =>
      (await import('@ui5/webcomponents-theming/dist/generated/assets/themes/sap_horizon/parameters-bundle.css.json'))
        .default as string,
    sap_horizon_dark: async () =>
      (
        await import(
          '@ui5/webcomponents-theming/dist/generated/assets/themes/sap_horizon_dark/parameters-bundle.css.json'
        )
      ).default as string,
    sap_horizon_hcb: async () =>
      (
        await import(
          '@ui5/webcomponents-theming/dist/generated/assets/themes/sap_horizon_hcb/parameters-bundle.css.json'
        )
      ).default as string,
  };

  const wcThemeLoaders: Record<Ui5ThemeId, () => Promise<string>> = {
    sap_horizon: async () =>
      (await import('@ui5/webcomponents/dist/generated/assets/themes/sap_horizon/parameters-bundle.css.json'))
        .default as string,
    sap_horizon_dark: async () =>
      (await import('@ui5/webcomponents/dist/generated/assets/themes/sap_horizon_dark/parameters-bundle.css.json'))
        .default as string,
    sap_horizon_hcb: async () =>
      (await import('@ui5/webcomponents/dist/generated/assets/themes/sap_horizon_hcb/parameters-bundle.css.json'))
        .default as string,
  };

  const fioriThemeLoaders: Record<Ui5ThemeId, () => Promise<string>> = {
    sap_horizon: async () =>
      (await import('@ui5/webcomponents-fiori/dist/generated/assets/themes/sap_horizon/parameters-bundle.css.json'))
        .default as string,
    sap_horizon_dark: async () =>
      (await import('@ui5/webcomponents-fiori/dist/generated/assets/themes/sap_horizon_dark/parameters-bundle.css.json'))
        .default as string,
    sap_horizon_hcb: async () =>
      (await import('@ui5/webcomponents-fiori/dist/generated/assets/themes/sap_horizon_hcb/parameters-bundle.css.json'))
        .default as string,
  };

  (['sap_horizon', 'sap_horizon_dark', 'sap_horizon_hcb'] as Ui5ThemeId[]).forEach((themeName) => {
    registerThemePropertiesLoader('@ui5/webcomponents-theming', themeName, themingThemeLoaders[themeName]);
    registerThemePropertiesLoader('@ui5/webcomponents', themeName, wcThemeLoaders[themeName], 'host');
    registerThemePropertiesLoader('@ui5/webcomponents-fiori', themeName, fioriThemeLoaders[themeName], 'host');
  });

  const wcPt = async () =>
    (await import('@ui5/webcomponents/dist/generated/assets/i18n/messagebundle_pt.json'))
      .default as Record<string, string>;
  const wcEn = async () =>
    (await import('@ui5/webcomponents/dist/generated/assets/i18n/messagebundle_en.json'))
      .default as Record<string, string>;
  registerI18nLoader('@ui5/webcomponents', 'pt', wcPt);
  registerI18nLoader('@ui5/webcomponents', 'pt_BR', wcPt);
  registerI18nLoader('@ui5/webcomponents', 'en', wcEn);

  const fioriPt = async () =>
    (await import('@ui5/webcomponents-fiori/dist/generated/assets/i18n/messagebundle_pt.json'))
      .default as Record<string, string>;
  const fioriEn = async () =>
    (await import('@ui5/webcomponents-fiori/dist/generated/assets/i18n/messagebundle_en.json'))
      .default as Record<string, string>;
  registerI18nLoader('@ui5/webcomponents-fiori', 'pt', fioriPt);
  registerI18nLoader('@ui5/webcomponents-fiori', 'pt_BR', fioriPt);
  registerI18nLoader('@ui5/webcomponents-fiori', 'en', fioriEn);

  const iconsPt = async () =>
    (await import('@ui5/webcomponents-icons/dist/generated/assets/i18n/messagebundle_pt.json'))
      .default as Record<string, string>;
  const iconsEn = async () =>
    (await import('@ui5/webcomponents-icons/dist/generated/assets/i18n/messagebundle_en.json'))
      .default as Record<string, string>;
  registerI18nLoader('@ui5/webcomponents-icons', 'pt', iconsPt);
  registerI18nLoader('@ui5/webcomponents-icons', 'pt_BR', iconsPt);
  registerI18nLoader('@ui5/webcomponents-icons', 'en', iconsEn);

  const cldrPt = async () =>
    (await import('@ui5/webcomponents-localization/dist/generated/assets/cldr/pt.json'))
      .default as unknown as Record<string, object | boolean | string>;
  const cldrEn = async () =>
    (await import('@ui5/webcomponents-localization/dist/generated/assets/cldr/en.json'))
      .default as unknown as Record<string, object | boolean | string>;
  registerLocaleDataLoader('pt', cldrPt);
  registerLocaleDataLoader('pt_BR', cldrPt);
  registerLocaleDataLoader('en', cldrEn);
}

export function resolveUi5ThemeName(
  themeAttr?: string | null,
  contrastAttr?: string | null,
): Ui5ThemeId {
  if (String(contrastAttr || '').trim().toLowerCase() === 'high') {
    return 'sap_horizon_hcb';
  }
  if (String(themeAttr || '').trim().toLowerCase() === 'dark') {
    return 'sap_horizon_dark';
  }
  return 'sap_horizon';
}

export function getActiveUi5Theme(): Ui5ThemeId {
  return currentAppliedTheme;
}

export async function syncUi5ThemeFromDom(): Promise<Ui5ThemeId> {
  if (typeof document === 'undefined') {
    return currentAppliedTheme;
  }
  ensureUi5NoDefaultFontConfig();
  const root = document.documentElement;
  const target = resolveUi5ThemeName(
    root?.getAttribute('data-theme'),
    root?.getAttribute('data-contrast'),
  );
  currentAppliedTheme = target;
  try {
    const { setTheme } = await import('@ui5/webcomponents-base/dist/config/Theme.js');
    await setTheme(target);
  } catch {
    // fallback silencioso em ambientes sem DOM completo
  }
  return target;
}

function ensureThemeObserver(): void {
  if (themeObserverInstalled || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return;
  }
  themeObserverInstalled = true;
  const observer = new MutationObserver(() => {
    void syncUi5ThemeFromDom();
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-contrast'],
  });
}

export async function initUi5Runtime(): Promise<void> {
  if (typeof window === 'undefined') return;
  ensureUi5NoDefaultFontConfig();
  if (!runtimeInitPromise) {
    runtimeInitPromise = (async () => {
      await Promise.all([
        import('../styles/onda25_ui5.css'),
        registerSelectiveUi5Assets(),
      ]);

      try {
        const { setDefaultFontLoading } = await import('@ui5/webcomponents-base/dist/config/Fonts.js');
        setDefaultFontLoading(false);
      } catch {
        // fallback silencioso em ambientes sem DOM completo
      }

      try {
        const { setLanguage } = await import('@ui5/webcomponents-base/dist/config/Language.js');
        await setLanguage('pt_BR');
      } catch {
        // idioma padrão pt_BR em fallback silencioso
      }

      await syncUi5ThemeFromDom();
      ensureThemeObserver();

      defineImmutableGlobal('OlymposUi5Bridge', {
        getActiveTheme: getActiveUi5Theme,
        syncTheme: syncUi5ThemeFromDom,
      });
    })();
  }
  return runtimeInitPromise;
}

export async function ensureUi5TabContainer(): Promise<void> {
  if (typeof window === 'undefined') return;
  await initUi5Runtime();
  if (!tabContainerPromise) {
    tabContainerPromise = Promise.all([
      import('@ui5/webcomponents/dist/TabContainer.js'),
      import('@ui5/webcomponents/dist/Tab.js'),
      import('@ui5/webcomponents-icons/dist/action-settings.js'),
      import('@ui5/webcomponents-icons/dist/lightbulb.js'),
      import('@ui5/webcomponents-icons/dist/palette.js'),
      import('@ui5/webcomponents-icons/dist/group.js'),
      import('@ui5/webcomponents-icons/dist/collaborate.js'),
      import('@ui5/webcomponents-icons/dist/bell.js'),
      import('@ui5/webcomponents-icons/dist/shield.js'),
    ]).then(() => undefined);
  }
  await tabContainerPromise;
}

export async function ensureUi5Timeline(): Promise<void> {
  if (typeof window === 'undefined') return;
  await initUi5Runtime();
  if (!timelinePromise) {
    timelinePromise = Promise.all([
      import('@ui5/webcomponents-fiori/dist/Timeline.js'),
      import('@ui5/webcomponents-fiori/dist/TimelineItem.js'),
      import('@ui5/webcomponents-icons/dist/history.js'),
      import('@ui5/webcomponents-icons/dist/shield.js'),
      import('@ui5/webcomponents-icons/dist/document-text.js'),
    ]).then(() => undefined);
  }
  await timelinePromise;
}

export async function ensureUi5Wizard(): Promise<void> {
  if (typeof window === 'undefined') return;
  await initUi5Runtime();
  if (!wizardPromise) {
    wizardPromise = Promise.all([
      import('@ui5/webcomponents-fiori/dist/Wizard.js'),
      import('@ui5/webcomponents-fiori/dist/WizardStep.js'),
      import('@ui5/webcomponents-icons/dist/document.js'),
      import('@ui5/webcomponents-icons/dist/checklist.js'),
      import('@ui5/webcomponents-icons/dist/activate.js'),
      import('@ui5/webcomponents-icons/dist/paper-plane.js'),
    ]).then(() => undefined);
  }
  await wizardPromise;
}

export async function ensureUi5MultiComboBox(): Promise<void> {
  if (typeof window === 'undefined') return;
  await initUi5Runtime();
  if (!multiComboPromise) {
    multiComboPromise = Promise.all([
      import('@ui5/webcomponents/dist/MultiComboBox.js'),
      import('@ui5/webcomponents/dist/MultiComboBoxItem.js'),
      import('@ui5/webcomponents-icons/dist/filter.js'),
    ]).then(() => undefined);
  }
  await multiComboPromise;
}

export async function ensureUi5IllustratedMessage(): Promise<void> {
  if (typeof window === 'undefined') return;
  await initUi5Runtime();
  if (!illustratedPromise) {
    illustratedPromise = Promise.all([
      import('@ui5/webcomponents-fiori/dist/IllustratedMessage.js'),
      import('@ui5/webcomponents-fiori/dist/illustrations/NoSearchResults.js'),
      import('@ui5/webcomponents-fiori/dist/illustrations/BeforeSearch.js'),
    ]).then(() => undefined);
  }
  await illustratedPromise;
}
