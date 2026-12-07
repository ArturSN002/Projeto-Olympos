/**
 * PWA Manager (Onda 21) — Controle de Atualização do Service Worker e Banner Offline Zero-PII
 */
import { formatOfflineTimestampBr, getLatestOfflineTimestamp } from './offlineCache';

let initialized = false;
let waitingWorkerRef: ServiceWorker | null = null;
let reloadOnControllerBound = false;
let userRequestedUpdate = false;

function ensureOfflineBannerElement(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  let banner = document.getElementById('olymposOfflineBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'olymposOfflineBanner';
    banner.className = 'olympos-offline-banner hidden';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    document.body.insertBefore(banner, document.body.firstChild);
  }
  return banner;
}

export function updateOfflineBanner(): void {
  const banner = ensureOfflineBannerElement();
  if (!banner || typeof navigator === 'undefined') return;
  const offline = navigator.onLine === false;
  if (!offline) {
    banner.classList.add('hidden');
    return;
  }
  const tsStr = formatOfflineTimestampBr(getLatestOfflineTimestamp());
  banner.textContent = tsStr
    ? `Modo offline — dados atualizados em ${tsStr}`
    : 'Modo offline — exibindo dados armazenados neste aparelho';
  banner.classList.remove('hidden');
}

export function applyWaitingUpdate(): void {
  userRequestedUpdate = true;
  if (waitingWorkerRef && typeof waitingWorkerRef.postMessage === 'function') {
    try {
      waitingWorkerRef.postMessage({ type: 'SKIP_WAITING' });
      return;
    } catch {
      // fallback reload
    }
  }
  const toast = document.getElementById('olymposSwUpdateToast');
  if (toast) {
    if (toast.hasAttribute('popover') && typeof toast.hidePopover === 'function') {
      try {
        toast.hidePopover();
      } catch {
        toast.classList.add('hidden');
      }
    } else {
      toast.classList.add('hidden');
    }
  }
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload();
  }
}

export function showUpdateBanner(waitingWorker?: ServiceWorker | null): void {
  if (waitingWorker) waitingWorkerRef = waitingWorker;
  if (typeof document === 'undefined' || !document.body) return;
  let toast = document.getElementById('olymposSwUpdateToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'olymposSwUpdateToast';
    toast.className = 'olympos-sw-toast hidden';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    const msg = document.createElement('span');
    msg.textContent = 'Nova versão disponível';

    const btnUpdate = document.createElement('button');
    btnUpdate.id = 'btnPwaAplicarAtualizacao';
    btnUpdate.type = 'button';
    btnUpdate.className = 'btn btn-primary btn-sm';
    btnUpdate.textContent = 'Atualizar';
    btnUpdate.addEventListener('click', () => applyWaitingUpdate());

    const btnClose = document.createElement('button');
    btnClose.id = 'btnPwaFecharAviso';
    btnClose.type = 'button';
    btnClose.className = 'btn btn-ghost btn-sm';
    btnClose.textContent = 'Depois';
    btnClose.addEventListener('click', () => {
      if (toast?.hasAttribute('popover') && typeof toast.hidePopover === 'function') {
        try {
          toast.hidePopover();
        } catch {
          toast.classList.add('hidden');
        }
      } else {
        toast?.classList.add('hidden');
      }
    });

    if (typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover')) {
      toast.setAttribute('popover', 'manual');
    }

    toast.appendChild(msg);
    toast.appendChild(btnUpdate);
    toast.appendChild(btnClose);
    document.body.appendChild(toast);
  }
  toast.classList.remove('hidden');
  if (toast.hasAttribute('popover') && typeof toast.showPopover === 'function') {
    try {
      if (!toast.matches(':popover-open')) toast.showPopover();
    } catch {
      // Fallback fixed
    }
  }
}

function attachServiceWorkerUpdateListeners(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  if (!reloadOnControllerBound) {
    reloadOnControllerBound = true;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!userRequestedUpdate || refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }

  navigator.serviceWorker
    .getRegistration?.()
    .then((reg) => {
      if (!reg) return;
      if (reg.waiting) {
        showUpdateBanner(reg.waiting);
      }
      reg.addEventListener?.('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(nw);
          }
        });
      });
    })
    .catch(() => {
      // ignore sandbox/test environments without SW
    });
}

export function initPwaManager(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  updateOfflineBanner();
  window.addEventListener('online', updateOfflineBanner);
  window.addEventListener('offline', updateOfflineBanner);
  window.addEventListener('olympos:sw-update-available', () => {
    showUpdateBanner(null);
  });
  attachServiceWorkerUpdateListeners();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    const registrar = () => { void navigator.serviceWorker.register('./sw.js').catch(() => {}); };
    if (document.readyState === 'complete') registrar();
    else window.addEventListener('load', registrar, { once: true });
  }
}

const pwaApi = {
  initPwaManager,
  showUpdateBanner,
  updateOfflineBanner,
  applyWaitingUpdate,
};

if (typeof window !== 'undefined') {
  window.OlymposPwa = pwaApi;
}

export default pwaApi;
