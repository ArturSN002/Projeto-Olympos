// Executado antes do primeiro desenho, sem depender de módulos, rede externa ou sessão.
(() => {
  const root = document.documentElement;
  const portal = document.currentScript?.hasAttribute('data-portal');
  try {
    const temaSalvo = localStorage.getItem(portal ? 'olympos_transporte_theme' : 'olympos_theme');
    const temaFallbackHub = portal ? localStorage.getItem('olympos_theme') : null;
    const tema =
      temaSalvo === 'dark' || temaSalvo === 'light'
        ? temaSalvo
        : temaFallbackHub === 'dark' || temaFallbackHub === 'light'
          ? temaFallbackHub
          : window.matchMedia?.('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
    root.dataset.theme = tema;

    const contrasteSalvo = localStorage.getItem(portal ? 'olympos_transporte_contrast' : 'olympos_high_contrast');
    const contrasteFallbackHub = portal ? localStorage.getItem('olympos_high_contrast') : null;
    const high = contrasteSalvo === '1' || (contrasteSalvo === null && contrasteFallbackHub === '1');
    if (high) root.dataset.contrast = 'high';

    if (!portal && localStorage.getItem('olympos_density') === 'compact') {
      root.dataset.density = 'compact';
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', high ? '#000000' : tema === 'dark' ? '#0B0D12' : '#F8F9FA');
    }
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', high || tema === 'dark' ? 'dark' : 'light');
    }
  } catch {
    /* Armazenamento indisponível. Mantém o tema padrão. */
  }
  if (!portal) {
    root.classList.add('preparando-sessao');
    setTimeout(() => root.classList.remove('preparando-sessao'), 2200);
  }
})();
