/**
 * Hub Olympos V6.4.0 — Adaptador Lazy GLightbox (v3.3.1)
 * Visualização inline com zoom e navegação por teclado para fotos e PDFs.
 */
import { sanitizeHref } from './safeUrl';

export interface LightboxMediaItem {
  href: string;
  type?: 'image' | 'external' | 'inline';
  title?: string;
  description?: string;
}

let activeLightbox: { destroy?: () => void; close?: () => void } | null = null;

export async function openMediaLightbox(
  items: LightboxMediaItem[],
  startAt = 0,
): Promise<boolean> {
  const safeItems = (items || [])
    .map((item) => ({
      ...item,
      href: sanitizeHref(item.href, ''),
    }))
    .filter((item) => Boolean(item.href));

  if (!safeItems.length || typeof document === 'undefined') return false;

  try {
    const [gMod] = await Promise.all([
      import('glightbox'),
      import('glightbox/dist/css/glightbox.min.css'),
    ]);

    if (activeLightbox && typeof activeLightbox.destroy === 'function') {
      try {
        activeLightbox.destroy();
      } catch {
        // ignora
      }
      activeLightbox = null;
    }

    const GLightboxFn = (gMod.default || gMod) as unknown as (opts: Record<string, unknown>) => {
      openAt: (index?: number) => void;
      destroy: () => void;
    };

    const instance = GLightboxFn({
      elements: safeItems.map((item) => ({
        href: item.href,
        type: item.type || 'image',
        title: item.title || '',
        description: item.description || '',
      })),
      touchNavigation: true,
      loop: safeItems.length > 1,
      closeOnOutsideClick: true,
      keyboardNavigation: true,
    });

    activeLightbox = instance;
    instance.openAt(Math.max(0, Math.min(safeItems.length - 1, startAt)));
    return true;
  } catch {
    const target = safeItems[startAt] || safeItems[0];
    if (target?.href && typeof window !== 'undefined') {
      window.open(target.href, '_blank', 'noopener,noreferrer');
    }
    return false;
  }
}
