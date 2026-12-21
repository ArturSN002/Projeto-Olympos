// Executado antes do primeiro desenho, sem depender de módulos, rede externa ou sessão.
(() => {
  const root = document.documentElement;
  const portal = document.currentScript?.hasAttribute('data-portal');
  try {
    const tema = localStorage.getItem(portal ? 'olympos_transporte_theme' : 'olympos_theme');
    if (tema === 'dark' || tema === 'light') root.dataset.theme = tema;
    if (localStorage.getItem(portal ? 'olympos_transporte_contrast' : 'olympos_high_contrast') === '1') root.dataset.contrast = 'high';
    if (!portal && localStorage.getItem('olympos_density') === 'compact') root.dataset.density = 'compact';
  } catch { /* Armazenamento indisponível. Mantém o tema padrão. */ }
  if (!portal) {
    root.classList.add('preparando-sessao');
    setTimeout(() => root.classList.remove('preparando-sessao'), 2200);
  }
})();
