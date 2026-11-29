import visaoGeralHtml from '../templates/pages/visao-geral.html?raw';
import '../data/memoriasCatalogo';
import './visaoGeralView';

export const routeId = 'visao-geral';
export const htmlTemplate = visaoGeralHtml;

export async function mount(): Promise<void> {
  // visaoGeralView.ts registra window.OlymposViews.visaoGeral
}
