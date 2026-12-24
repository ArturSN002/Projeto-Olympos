import '../styles/10-calendario.css';
import '../styles/ds/calendario-v2.css';
import calendarioHtml from '../templates/pages/calendario.html?raw';
import './calendario/index';

export const routeId = 'calendario';
export const htmlTemplate = calendarioHtml;

export async function mount(): Promise<void> {
  // calendario/index.ts registra window.OlymposViews.calendario
}
