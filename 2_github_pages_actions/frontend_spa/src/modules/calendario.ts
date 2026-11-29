import calendarioHtml from '../templates/pages/calendario.html?raw';
import './calendario/index';

export const routeId = 'calendario';
export const htmlTemplate = calendarioHtml;

export async function mount(): Promise<void> {
  // calendario/index.ts registra window.OlymposViews.calendario
}
