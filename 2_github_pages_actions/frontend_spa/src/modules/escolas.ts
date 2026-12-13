import escolasHtml from '../templates/pages/escolas.html?raw';
import escolasModalsHtml from '../templates/modals/escolasModals.html?raw';
import { loadMapStack } from '../core/lazyLibs';
import { ensureEscolasSeedData } from '../core/lazyData';

export const routeId = 'escolas';
export const htmlTemplate = escolasHtml;
export const modalTemplates = [
  { id: 'modalCadastroEscola', html: escolasModalsHtml }
];

export async function mount(): Promise<void> {
  // O catálogo também deve funcionar quando o provedor do mapa estiver indisponível.
  await Promise.all([
    ensureEscolasSeedData(),
    loadMapStack().catch(() => {
      const map = document.querySelector('#page-escolas .escola-map-outer');
      if (!map || window.L) return;
      const aviso = document.createElement('p');
      aviso.className = 'hub-map-unavailable';
      aviso.setAttribute('role', 'status');
      aviso.textContent = 'Mapa indisponível. Você pode consultar as escolas na lista abaixo.';
      map.replaceWith(aviso);
      document.getElementById('btnRecentralizarMapaEscolas')?.classList.add('hidden');
    }),
  ]);
  await import('./escolas/index');
}
