import { installConsoleHardening, defineImmutableGlobal } from './core/consoleSecurity';

installConsoleHardening();

import './styles/ds/00-tokens.css';
import '../styles.css';
import './styles/onda16.css';
import './styles/onda23.css';
import './styles/onda23_5.css';
import './styles/hub.css';
import './styles/agenda.css';
import './styles/documentos.css';
import './styles/diario.css';
import './styles/modulos.css';
import './styles/componentes.css';
import './styles/revisao-interface.css';
import './styles/ds/01-app-shell.css';
import './styles/ds/02-surfaces-primitives.css';
import './styles/ds/03-core-pages.css';
import './styles/ds/04-secondary-pages.css';
import './styles/ds/05-native-primitives.css';

import { registerOlymposToastStack } from './components/olymposToastStack';
import { registerOlymposCopyChip } from './components/olymposCopyChip';
import { registerOlymposDropzone } from './components/olymposDropzone';
import { registerOlymposDatePicker } from './components/olymposDatePicker';
import { initDeclarativeTooltips } from './core/floatingOverlay';

// Injeta chave CARTO vinda do build env do Vite (GitHub Secrets -> VITE_CARTO_API_KEY)
if (typeof window !== 'undefined' && import.meta.env.VITE_CARTO_API_KEY) {
  window.__OLYMPOS_CARTO_API_KEY__ = String(import.meta.env.VITE_CARTO_API_KEY).trim();
}

// 1. Núcleo leve e reatividade (TypeScript estrito V5.9)
import './core/icons';
import './core/cartoConfig';
import './core/perfEngine';
import './core/setupModal';
import './core/passwordGuard';
import './services/supabaseClient';
import './services/gasApi';
import './core/signals';
import './core/pagination';
import './core/slaEngine';

// 2. Módulos core TypeScript (LGPD, Zero-Trust Session Guard, Termo de Sigilo, RBAC Onda 7, Roteador Lazy, Acessibilidade & Notificações)
import './core/piiMask';
import './core/termoSigilo';
import './core/sessionGuard';
import './core/rbacEngine';
import { initModalManager } from './core/modalManager';
import { initShortcuts } from './core/shortcuts';
import { initNotifications } from './core/notifications';
import { initChatBadge } from './core/chatBadge';
import { bindNavPrefetch } from './core/routeLoader';
import { initTableStandard } from './core/tableStandard';
import { initAccessibleFormValidation } from './core/formValidationA11y';
import './core/dialogService';
import './core/draftGuard';
import './core/deviceTrust';
import { initPwaManager } from './core/pwaManager';

// 3. Controlador central e roteador (carregam módulos de página sob demanda)
import './core/router';
import './core/appController';

registerOlymposToastStack();
registerOlymposCopyChip();
registerOlymposDropzone();
registerOlymposDatePicker();

initModalManager();
initShortcuts();
initNotifications();
initChatBadge();
bindNavPrefetch();
initTableStandard();
initAccessibleFormValidation();
initPwaManager();
initDeclarativeTooltips();

// Ponte lazy para Tour Guiado de Onboarding (mantém driver.js fora do entry bundle)
if (typeof window !== 'undefined' && !window.OlymposOnboarding) {
  defineImmutableGlobal('OlymposOnboarding', {
    iniciarSeNecessario: async (roleId?: string | null) => {
      const mod = await import('./core/onboardingTour');
      return mod.iniciarOnboardingSeNecessario(roleId);
    },
    reverTourGuiado: async (roleId?: string | null) => {
      const mod = await import('./core/onboardingTour');
      return mod.reverTourGuiado(roleId);
    }
  });
}
