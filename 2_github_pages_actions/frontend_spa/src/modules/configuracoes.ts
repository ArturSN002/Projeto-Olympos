import configuracoesHtml from '../templates/pages/configuracoes.html?raw';
import { getJwtToken } from '../services/supabaseClient';
import usuariosModalsHtml from '../templates/modals/usuariosModals.html?raw';
import memoriaModalHtml from '../templates/modals/memoriaModal.html?raw';
import { mountMemoriasGovernanca } from '../core/memoriasGovernanca';
import { mountTelegramConfig } from './telegramConfig';
import { reverTourGuiado } from '../core/onboardingTour';
import { isHighContrastEnabled, setHighContrast } from '../core/shortcuts';
import type { RevogarAparelhoResultado } from '../core/deviceTrust';
import '../data/memoriasCatalogo';
import './personasView';
import './configuracoesView';
import './ajustesView';

export const routeId = 'configuracoes';
export const htmlTemplate = configuracoesHtml;
export const modalTemplates = [
  { id: 'modalNovoUsuario', html: usuariosModalsHtml },
  { id: 'memoriaModal', html: memoriaModalHtml }
];

function descreverResultadoRevogacao(
  res: RevogarAparelhoResultado | undefined,
  todos: boolean,
): { texto: string; isErr: boolean } {
  if (res?.remoteConfirmed) {
    return {
      texto: todos
        ? 'Revogação de todos os aparelhos confiáveis confirmada no servidor.'
        : 'Revogação do aparelho confirmada no servidor.',
      isErr: false,
    };
  }
  const motivoMap: Record<string, string> = {
    missing_token: 'sessão sem token válido',
    unauthorized: 'sessão expirada (401)',
    forbidden: 'permissão recusada pelo servidor (403)',
    network_error: 'falha de rede ao contactar o servidor',
    server_error: 'erro no servidor',
  };
  const detalhe = res?.reason ? motivoMap[res.reason] || res.reason : 'indisponibilidade do serviço';
  const baseLocal = res?.localCleared
    ? 'Apenas os dados locais deste navegador foram limpos.'
    : 'Não foi possível confirmar a limpeza local nem a revogação remota.';
  return {
    texto: `${baseLocal} A revogação remota não foi confirmada (${detalhe}).`,
    isErr: true,
  };
}

function atualizarStatusRevogacao(texto: string, isErr: boolean): void {
  const el = document.getElementById('statusRevogacaoDispositivosConfig');
  if (!el) return;
  if (!texto) {
    el.textContent = '';
    el.classList.add('hidden');
    el.style.color = '';
    return;
  }
  el.textContent = texto;
  el.classList.remove('hidden');
  el.style.color = isErr ? 'var(--danger)' : 'var(--success, var(--accent-primary))';
}

async function atualizarPainelSegurancaMfaSessoes(): Promise<void> {
  const badge = document.getElementById('configMfaAalBadge');
  const listaEl = document.getElementById('listaSessoesAtivasConfig');
  const supa = window.OlymposSupabase;
  const guard = window.OlymposSessionGuard;

  if (badge && supa && typeof supa.checkMfaStatus === 'function') {
    try {
      const st = await supa.checkMfaStatus();
      const aal = String(st?.currentAal || st?.currentLevel || 'aal1').toUpperCase();
      badge.textContent = aal;
      badge.className = aal === 'AAL2' ? 'pill-badge pill-green' : 'pill-badge pill-gold';
    } catch {
      badge.textContent = 'AAL1';
    }
  }

  if (listaEl && guard && typeof guard.listarSessoesAtivas === 'function') {
    const sessao = window.OlymposApp?.getSession?.();
    if (!sessao || !sessao.perfil) {
      listaEl.textContent = 'Faça login para consultar sessões ativas registradas.';
    } else {
      const rows = await guard.listarSessoesAtivas();
      if (!rows || rows.length === 0) {
        listaEl.textContent = 'Nenhuma sessão adicional registrada nesta competência.';
      } else {
        const esc = window.OlymposApp?.escapeHtml || ((s: string) => String(s || ''));
        listaEl.innerHTML = rows
          .map((r: any) => {
            const dt = r.last_seen_at ? new Date(r.last_seen_at).toLocaleString('pt-BR') : '--';
            const agente = String(r.user_agent || '');
          const navegador = /Edg\//.test(agente) ? 'Edge' : /Firefox/.test(agente) ? 'Firefox' : /Chrome/.test(agente) ? 'Chrome' : /Safari/.test(agente) ? 'Safari' : 'Navegador';
          const plataforma = /Android/.test(agente) ? 'Android' : /Windows/.test(agente) ? 'Windows' : /iPhone|iPad/.test(agente) ? 'iOS' : /Mac OS/.test(agente) ? 'macOS' : /Linux/.test(agente) ? 'Linux' : '';
          const ua = esc([navegador, plataforma].filter(Boolean).join(' · '));
            const aal = esc(String(r.aal || 'aal1').toUpperCase());
            return `<div style="padding:6px 0; border-bottom:1px solid var(--border-hairline); display:flex; justify-content:space-between; gap:8px;"><span>${ua}</span><strong>${aal} • ${esc(dt)}</strong></div>`;
          })
          .join('');
      }
    }
  }

  const devEl = document.getElementById('listaDispositivosConfiaveisConfig');
  if (devEl && window.OlymposDeviceTrust) {
    const jwt = (await getJwtToken()) || '';
    if (!jwt) {
      devEl.textContent = 'Autentique-se para visualizar ou revogar aparelhos confiáveis.';
      return;
    }
    try {
      const devices = await window.OlymposDeviceTrust.listarAparelhosConfiaveis?.(jwt);
      const ativos = (devices || []).filter((d: any) => !d.revoked_at);
      if (ativos.length === 0) {
        devEl.textContent = 'Nenhum aparelho confiável ativo registrado no momento.';
        return;
      }
      const esc = window.OlymposApp?.escapeHtml || ((s: string) => String(s || ''));
      devEl.innerHTML =
        '<div class="olympos-device-list">' +
        ativos
          .map((d: any) => {
            const ate = d.trusted_until ? new Date(d.trusted_until).toLocaleString('pt-BR') : 'Janela inativa';
            return `<div class="olympos-device-item"><div><strong>${esc(d.device_label || 'Navegador')}</strong><div style="font-size:0.75rem; color:var(--text-muted);">Janela curta até: ${esc(ate)}</div></div><button type="button" class="btn btn-ghost btn-sm btn-revogar-device-trust" data-device-id="${esc(d.id)}">Revogar</button></div>`;
          })
          .join('') +
        '</div>';
      devEl.querySelectorAll('.btn-revogar-device-trust').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-device-id') || '';
          const ok = window.OlymposDialog?.confirmarAcao
            ? await window.OlymposDialog.confirmarAcao({
                title: 'Revogar Aparelho Confiável',
                message: 'Este navegador voltará a exigir o código 2FA imediatamente após o próximo login.',
                confirmLabel: 'Revogar aparelho',
                danger: true,
              })
            : true;
          if (!ok) return;
          const uid = window.OlymposApp?.getSession?.()?.user?.id || '';
          const res = await window.OlymposDeviceTrust?.revogarAparelho?.(jwt, { userId: uid, deviceId: id });
          const feedback = descreverResultadoRevogacao(res, false);
          atualizarStatusRevogacao(feedback.texto, feedback.isErr);
          window.OlymposApp?.showToast?.(feedback.texto, feedback.isErr);
          void atualizarPainelSegurancaMfaSessoes();
        });
      });
    } catch {
      devEl.textContent = 'Não foi possível consultar os aparelhos confiáveis.';
    }
  }
}

let oraculoLoadPromise: Promise<void> | null = null;
let buscaLoadPromise: Promise<void> | null = null;
let auditoriaLoadPromise: Promise<void> | null = null;
let rbacLoadPromise: Promise<void> | null = null;
let iaGovLoadPromise: Promise<void> | null = null;
let telemetriaLoadPromise: Promise<void> | null = null;
let consoleAtendimentoLoadPromise: Promise<void> | null = null;
let reavaliarConsoleAtendimentoRef: (() => void) | null = null;

async function mountConsoleAtendimentoEmAjustes(): Promise<void> {
  const root = document.getElementById('configAtendimentoConversacionalRoot');
  if (!root) return;
  if (consoleAtendimentoLoadPromise) return consoleAtendimentoLoadPromise;
  consoleAtendimentoLoadPromise = (async () => {
    const mod = await import('./comunicacao/consoleAtendimentoConversacional');
    reavaliarConsoleAtendimentoRef = () => {
      void mod.reavaliarConsoleAtendimentoConversacional();
    };
    await mod.mountConsoleAtendimentoConversacional('configAtendimentoConversacionalRoot');
  })();
  try {
    await consoleAtendimentoLoadPromise;
  } finally {
    consoleAtendimentoLoadPromise = null;
  }
}

async function mountPipelineTelemetriaEmAjustes(): Promise<void> {
  const root = document.getElementById('pipelineTelemetriaPanelRoot');
  if (!root) return;
  if (telemetriaLoadPromise) return telemetriaLoadPromise;
  telemetriaLoadPromise = (async () => {
    const mod = await import('./pipelineTelemetria');
    await mod.mountPipelineTelemetria('pipelineTelemetriaPanelRoot');
  })();
  try {
    await telemetriaLoadPromise;
  } finally {
    telemetriaLoadPromise = null;
  }
}

async function mountIaGovernancaEmAjustes(): Promise<void> {
  const root = document.getElementById('iaGovernancaPanelRoot');
  if (!root) return;
  if (iaGovLoadPromise) return iaGovLoadPromise;
  iaGovLoadPromise = (async () => {
    const mod = await import('./iaGovernancaAdmin');
    await mod.mountIaGovernancaAdmin('iaGovernancaPanelRoot');
  })();
  try {
    await iaGovLoadPromise;
  } finally {
    iaGovLoadPromise = null;
  }
}

async function mountRbacAdminEmAjustes(): Promise<void> {
  const root = document.getElementById('rbacAdminPanelRoot');
  if (!root) return;
  if (rbacLoadPromise) return rbacLoadPromise;
  rbacLoadPromise = (async () => {
    const mod = await import('./rbacAdmin');
    await mod.mountRbacAdmin('rbacAdminPanelRoot');
  })();
  try {
    await rbacLoadPromise;
  } finally {
    rbacLoadPromise = null;
  }
}

async function mountOnboardingSetorialEmAjustes(): Promise<void> {
  const root = document.getElementById('onboardingSetorialRoot');
  if (!root) return;
  const mod = await import('./onboardingSetorial');
  await mod.mountOnboardingSetorial('onboardingSetorialRoot');
}

async function mountOraculoEmAjustes(): Promise<void> {
  const host = document.getElementById('configOraculoHost');
  if (!host) return;

  if (host.dataset.oraculoMounted === '1') {
    await import('./oraculo').then((mod) => mod.mount());
    return;
  }

  if (oraculoLoadPromise) return oraculoLoadPromise;

  oraculoLoadPromise = (async () => {
    const mod = await import('./oraculo');
    // Remove instância standalone caso #oraculo tenha sido montado diretamente antes
    const standalone = document.getElementById('page-oraculo');
    if (standalone && !host.contains(standalone)) {
      standalone.remove();
    }

    const tpl = document.createElement('template');
    tpl.innerHTML = String(mod.htmlTemplate || '').trim();
    const section = tpl.content.querySelector('#page-oraculo');
    host.innerHTML = section ? section.innerHTML : tpl.innerHTML;
    host.dataset.oraculoMounted = '1';

    await mod.mount();
    if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
      window.OlymposIcons.hydrateAll();
    }
  })();

  try {
    await oraculoLoadPromise;
  } finally {
    oraculoLoadPromise = null;
  }
}

async function mountBuscaEmAjustes(): Promise<void> {
  const host = document.getElementById('configBuscaHost');
  if (!host) return;

  if (host.dataset.buscaMounted === '1') {
    const mountedSection = host.querySelector<HTMLElement>('#page-busca');
    if (mountedSection) {
      mountedSection.classList.remove('hidden');
      mountedSection.classList.add('active');
    }
    await import('./buscaView').then((mod) => mod.init());
    return;
  }

  if (buscaLoadPromise) return buscaLoadPromise;

  buscaLoadPromise = (async () => {
    const [routeMod, viewMod] = await Promise.all([import('./busca'), import('./buscaView')]);
    const standalone = document.getElementById('page-busca');
    if (standalone && !host.contains(standalone)) {
      standalone.remove();
    }

    const tpl = document.createElement('template');
    tpl.innerHTML = String(routeMod.htmlTemplate || '').trim();
    const section = tpl.content.querySelector<HTMLElement>('#page-busca');
    if (section) {
      section.classList.remove('hidden');
      section.classList.add('active');
      host.replaceChildren(section);
    } else {
      host.innerHTML = tpl.innerHTML;
    }
    host.dataset.buscaMounted = '1';

    viewMod.init();
    if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
      window.OlymposIcons.hydrateAll();
    }
  })();

  try {
    await buscaLoadPromise;
  } finally {
    buscaLoadPromise = null;
  }
}

async function mountAuditoriaEmAjustes(): Promise<void> {
  const host = document.getElementById('configAuditoriaHost');
  if (!host) return;

  if (auditoriaLoadPromise) return auditoriaLoadPromise;

  if (host.dataset.auditoriaMounted === '1') {
    await import('./auditoria').then((mod) => mod.mount());
    return;
  }

  auditoriaLoadPromise = (async () => {
    const mod = await import('./auditoria');
    const standalone = document.getElementById('page-auditoria');
    if (standalone && !host.contains(standalone)) {
      standalone.remove();
    }

    const tpl = document.createElement('template');
    tpl.innerHTML = String(mod.htmlTemplate || '').trim();
    const section = tpl.content.querySelector('#page-auditoria');
    host.innerHTML = section ? section.innerHTML : tpl.innerHTML;
    host.dataset.auditoriaMounted = '1';

    await mod.mount();
    if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
      window.OlymposIcons.hydrateAll();
    }
    window.OlymposApp?.aplicarControleAcessoModularEDrive?.();
  })();

  try {
    await auditoriaLoadPromise;
  } finally {
    auditoriaLoadPromise = null;
  }
}

if (typeof window !== 'undefined') {
  (window as any).OlymposConfigOraculoMount = () => {
    void mountOraculoEmAjustes();
  };
  (window as any).OlymposConfigBuscaMount = () => {
    void mountBuscaEmAjustes();
  };
  (window as any).OlymposConfigAuditoriaMount = () => {
    void mountAuditoriaEmAjustes();
  };
  (window as any).OlymposConfigRbacMount = () => {
    void mountRbacAdminEmAjustes();
  };
  (window as any).OlymposConfigIaGovMount = () => {
    void mountIaGovernancaEmAjustes();
  };
  (window as any).OlymposConfigTelemetriaMount = () => {
    void mountPipelineTelemetriaEmAjustes();
  };
  (window as any).OlymposConfigPersonasMount = () => {
    mountMemoriasGovernanca();
    const renderConstelacao = () => {
      if (
        window.OlymposViews?.visaoGeral &&
        typeof window.OlymposViews.visaoGeral.renderizarConstelacaoMemorias === 'function'
      ) {
        window.OlymposViews.visaoGeral.renderizarConstelacaoMemorias();
      } else {
        void import('./visaoGeralView').then((m) => {
          m.visaoGeralView?.renderizarConstelacaoMemorias?.();
        });
      }
      const btnVoltar = document.getElementById('homeOpenAllMemoriasBtn') as (HTMLButtonElement & { _boundScroll?: boolean }) | null;
      if (btnVoltar && !btnVoltar._boundScroll) {
        btnVoltar._boundScroll = true;
        btnVoltar.addEventListener('click', () => {
          const target = document.getElementById('subpaneAjustesPersonas') || document.getElementById('memoriasGrid');
          target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        });
      }
      window.OlymposApp?.aplicarControleAcessoModularEDrive?.();
    };
    renderConstelacao();
  };
  (window as any).OlymposConfigAutomacoesMount = () => {
    mountTelegramConfig('configTelegramRoot');
    void mountConsoleAtendimentoEmAjustes();
    void mountIaGovernancaEmAjustes();
    void mountPipelineTelemetriaEmAjustes();
  };
  (window as any).OlymposConfigOnboardingMount = () => {
    void mountOnboardingSetorialEmAjustes();
  };
}

function bindSecurityPanelEvents(): void {
  const bindOnce = (id: string, fn: () => void) => {
    const el = document.getElementById(id) as any;
    if (el && !el._boundSec) {
      el._boundSec = true;
      el.addEventListener('click', fn);
    }
  };

  bindOnce('btnModoKiosk', () => {
    window.OlymposRouter?.navegarPara?.('kiosk');
  });

  bindOnce('btnAtivarMfaConfig', () => {
    if (window.OlymposApp && typeof window.OlymposApp.solicitarMfaObrigatorio === 'function') {
      window.OlymposApp.solicitarMfaObrigatorio();
    }
  });

  bindOnce('btnAtualizarSessoesConfig', () => {
    atualizarPainelSegurancaMfaSessoes();
  });

  bindOnce('btnEncerrarTodasSessoesConfig', async () => {
    const confirmed = window.OlymposDialog?.confirmarAcao
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Encerrar Sessões Ativas',
          message: 'Encerrar todas as sessões e revogar os aparelhos confiáveis deste usuário em todos os dispositivos?',
          confirmLabel: 'Encerrar tudo',
          danger: true,
        })
      : false;
    if (!confirmed) {
      return;
    }
    if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.encerrarEmTodosDispositivos === 'function') {
      await window.OlymposSessionGuard.encerrarEmTodosDispositivos();
    }
  });

  bindOnce('btnRevogarTodosDispositivosConfig', async () => {
    const confirmed = window.OlymposDialog?.confirmarAcao
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Revogar Aparelhos Confiáveis',
          message: 'Todos os navegadores confiáveis serão revogados e voltarão a solicitar 2FA no próximo acesso.',
          confirmLabel: 'Revogar todos',
          danger: true,
        })
      : false;
    if (!confirmed) return;
    const jwt = (await getJwtToken()) || '';
    const uid = window.OlymposApp?.getSession?.()?.user?.id || '';
    const res = await window.OlymposDeviceTrust?.revogarAparelho?.(jwt, { userId: uid, allDevices: true });
    const feedback = descreverResultadoRevogacao(res, true);
    atualizarStatusRevogacao(feedback.texto, feedback.isErr);
    window.OlymposApp?.showToast?.(feedback.texto, feedback.isErr);
    void atualizarPainelSegurancaMfaSessoes();
  });

  bindOnce('btnReverTourGuiadoConfig', () => {
    const triggerEl = document.getElementById('btnReverTourGuiadoConfig');
    void reverTourGuiado(undefined, triggerEl);
  });

  bindOnce('btnAbrirGestaoChavesAtos', () => {
    void import('./documentos/assinaturaVerificavelBridge')
      .then((mod) => mod.abrirDialogoChavesAssinatura())
      .catch(() => {
        window.OlymposApp?.showToast?.('Não foi possível abrir a gestão de chaves institucionais.', true);
      });
  });


}

let authListenerBound = false;

export async function mount(): Promise<void> {
  bindSecurityPanelEvents();
  atualizarPainelSegurancaMfaSessoes();

  const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
  window.OlymposApp?.definirTema?.(currentTheme);
  setHighContrast(isHighContrastEnabled(), false);
  window.OlymposApp?.bindDynamicControls?.();
  window.OlymposApp?.aplicarControleAcessoModularEDrive?.();


  if (!authListenerBound && typeof window !== 'undefined') {
    authListenerBound = true;
    window.addEventListener('olympos:auth-changed', () => {
      window.OlymposViews?.busca?.limparEstado?.();
      window.OlymposViews?.configuracoes?.carregarValoresAtuais?.();
      if (!window.OlymposApp?.getSession?.()?.perfil) {
        atualizarStatusRevogacao('', false);
      }
      atualizarPainelSegurancaMfaSessoes();
      reavaliarConsoleAtendimentoRef?.();

      window.OlymposApp?.aplicarControleAcessoModularEDrive?.();
      window.OlymposViews?.configuracoes?.revalidarSubtabAtiva?.();
    });
  }
  window.OlymposViews?.configuracoes?.revalidarSubtabAtiva?.();
}
