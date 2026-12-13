import buscaHtml from '../templates/pages/busca.html?raw';

export const routeId = 'busca';
export const htmlTemplate = buscaHtml;

export async function mount(): Promise<void> {
  // A pesquisa do acervo usa a API do Hub, sem o índice local de servidores.
  await import('./buscaView');
}
