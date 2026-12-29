/// <reference types="vite/client" />

declare module '*.html?raw' {
  const content: string;
  export default content;
}

declare const google: {
  script?: {
    run?: {
      withSuccessHandler: (cb: (data: any) => void) => any;
      withFailureHandler?: (cb: (err: any) => void) => any;
      [fn: string]: any;
    };
  };
} | undefined;

interface Window {
  OlymposApp?: any;
  OlymposRouter?: any;
  OlymposApi?: any;
  OlymposAPI?: any;
  OlymposSupabase?: any;
  OlymposIcons?: any;
  OlymposSignals?: any;
  OlymposPagination?: any;
  OlymposPerfEngine?: any;
  OlymposCarto?: any;
  OLYMPOS_CARTO_CONFIG?: { apiKey: string };
  CARTO_API_KEY?: string;
  SlaEngine?: any;
  msCrypto?: Crypto;
  OlymposSetupModal?: any;
  OlymposPasswordSecurity?: any;
  OlymposPasswordGuard?: any;
  OlymposSlaEngine?: any;
  OlymposSLA?: any;
  OlymposViews?: Record<string, any>;
  OlymposRouteLoader?: any;
  OlymposLazyData?: any;
  OlymposPiiMask?: any;
  OlymposTermoSigilo?: any;
  OlymposSessionGuard?: any;
  OlymposRbac?: any;
  OlymposDocumentosAcervo?: any;
  OlymposOficioEditor?: any;
  OlymposNotifications?: any;
  OlymposModalManager?: any;
  OlymposShortcuts?: any;
  OlymposOnboarding?: any;
  OlymposDispatchContext?: any;
  OlymposSnippets?: any;
  OlymposPdfBundler?: any;
  OlymposTelegramConfig?: any;
  OlymposDiarioRadar?: any;
  OlymposMemoriasGovernanca?: any;
  OlymposChamadosKanban?: any;
  OlymposChamadosTimeline?: any;
  OlymposOraculo?: any;
  OlymposPss?: any;
  OlymposChatBadge?: any;
  OlymposMural?: any;
  OlymposChat?: any;
  OlymposInventario?: any;
  OlymposDialog?: any;
  OlymposCommandPalette?: any;
  OlymposDraftGuard?: any;
  OlymposFilterState?: any;
  OlymposDeviceTrust?: {
    registrarAparelhoConfiavel?: (jwtToken: string, userId: string, label?: string) => Promise<any>;
    marcarJanelaCurtaPosLogout?: (jwtToken: string, userId: string) => Promise<boolean>;
    tentarValidarAparelhoConfiavel?: (jwtToken: string, userId: string) => Promise<any>;
    listarAparelhosConfiaveis?: (jwtToken: string) => Promise<any[]>;
    revogarAparelho?: (
      jwtToken: string,
      opts?: { userId?: string; deviceId?: string; allDevices?: boolean }
    ) => Promise<{
      ok: boolean;
      remoteConfirmed: boolean;
      localCleared: boolean;
      status?: number;
      reason?: 'missing_token' | 'unauthorized' | 'forbidden' | 'network_error' | 'server_error';
      message?: string;
    }>;
    getActiveTrustToken?: () => string;
    setActiveTrustToken?: (token: string) => void;
    clearActiveTrustToken?: () => void;
  };
  OlymposOfflineCache?: any;
  OlymposPwa?: any;
  OlymposCertificadosCrypto?: any;
  CertificadosCrypto?: any;
  OlymposServidores?: any;
  OlymposUserDirectory?: any;
  OlymposAuthBootstrap?: any;
  OlymposNavigationShell?: any;
  OlymposMemoriasCatalogo?: any;
  OlymposApoloCache?: any;
  OlymposOficiosBridge?: any;
  _olymposOficiosApoloBound?: boolean;
  OLYMPOS_MEMORIAS_CATALOGO?: any;
  BANCO_SEMENTE_ESCOLAS?: any[];
  ESCOLAS_CEARA_MIRIM?: any[];
  DADOS_PERMUTAS_VIGENTES?: any;
  OLYMPOS_PERMUTAS_VIGENTES?: any;
  SERVIDORES_CEARA_MIRIM?: any[];
  SERVIDORES_ESTADO_RN?: any[];
  SERVIDORES_NATAL?: any[];
  SERVIDORES_PARNAMIRIM?: any[];
  SERVIDORES_SGA?: any[];
  OLYMPOS_SERVIDORES_UNIFICADOS?: any[];
  OLYMPOS_CARTAS?: any;
  __OLYMPOS_CARTO_API_KEY__?: string;
  __OLYMPOS_LAZY_LIBS__?: any;
  L?: any;
  XLSX?: any;
  QRCode?: any;
  jsPDF?: any;
  jspdf?: any;
  driver?: any;
  supabase?: any;
  fflate?: any;
  idbKeyval?: any;
  MiniSearch?: any;
  Clusterize?: any;
  finalizarChamado?: any;
  marcarAtendimentoChamado?: any;
  OlymposChamados?: any;
  _olymposVisaoAuthBound?: boolean;
  OLYMPOS_CONFIG?: any;
  OlymposConfigRbacMount?: any;
  OlymposConfigOraculoMount?: any;
  OlymposConfigBuscaMount?: any;
  OlymposConfigAuditoriaMount?: any;
  OlymposConfigPersonasMount?: any;
  OlymposConfigAutomacoesMount?: any;
  OlymposConfigOnboardingMount?: any;
  DOCENTES_CEARA_MIRIM?: any[];
  concluirEventoAgenda?: (id: string) => void;
  reabrirEventoAgenda?: (id: string) => void;
  maplibregl?: any;
  Papa?: any;
}
