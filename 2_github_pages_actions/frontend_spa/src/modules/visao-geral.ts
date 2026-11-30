import visaoGeralHtml from '../templates/pages/visao-geral.html?raw';
import '../data/memoriasCatalogo';
import './visaoGeralView';

export const routeId = 'visao-geral';
export const htmlTemplate = visaoGeralHtml;

let painelExecutivoAuthBound = false;

export async function mount(): Promise<void> {
  // visaoGeralView.ts registra window.OlymposViews.visaoGeral
  const carregarPainelExecutivo = () => {
    void import('./painelExecutivoGabinete').then((mod) =>
      mod.mountPainelExecutivoGabinete('painelExecutivoGabineteRoot')
    );
  };
  carregarPainelExecutivo();
  if (!painelExecutivoAuthBound && typeof window !== 'undefined') {
    painelExecutivoAuthBound = true;
    window.addEventListener('olympos:auth-changed', carregarPainelExecutivo);
  }
}
