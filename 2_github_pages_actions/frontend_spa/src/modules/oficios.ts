import oficiosHtml from '../templates/pages/oficios.html?raw';
import { mountOficioRichEditor } from './oficiosRichEditor';
import { mountDocumentosAcervo } from './documentosAcervo';
import { openSnippetsDrawer, type SnippetInsertResult } from '../core/snippetsDrawer';
import {
  clearPendingDispatchContext,
  getPendingDispatchContext,
  registrarVinculoDocumentoNaPendencia,
  type PendingDispatchContext
} from './chamadosTimelineDrawer';
import './oficiosView';

export const routeId = 'oficios';
export const htmlTemplate = oficiosHtml;

let activeOficioDispatchCtx: PendingDispatchContext | null = null;
let activeProtocoloMinutaInfo: { escolasCount: number; abertasCount: number; subtitulo: string } | null = null;

function aplicarTextoNoEditorOficio(texto: string, conteudoJson?: Record<string, any> | null, modo: 'replace' | 'append' = 'replace'): void {
  const textarea = document.getElementById('oficioCorpoInput') as HTMLTextAreaElement | null;
  const host = document.getElementById('oficioRichEditorHost');
  const pmEl = document.querySelector('#oficioRichEditorSurface .ProseMirror') as any;
  const editorInst = pmEl?.editor || pmEl?.pmViewDesc?.editor || null;

  if (modo === 'append' && editorInst?.commands?.insertContent) {
    const payload = conteudoJson && Array.isArray(conteudoJson.content) ? conteudoJson.content : texto;
    editorInst.chain().focus().insertContent(payload).run();
    return;
  }

  const textoAtual = window.OlymposOficioEditor?.getCorpoTextoPlano?.() || textarea?.value || '';
  const novoTexto = modo === 'append' && textoAtual.trim()
    ? `${textoAtual.trim()}\n\n${texto.trim()}`
    : texto;

  if (textarea) {
    textarea.value = novoTexto;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (host) {
    host.dataset.tiptapMounted = '';
  }
  mountOficioRichEditor();
}

function atualizarBannerDispatchOficio(ctx: PendingDispatchContext | null): void {
  const banner = document.getElementById('oficioDispatchContextBanner');
  const titleEl = document.getElementById('oficioDispatchBannerTitle');
  const metaEl = document.getElementById('oficioDispatchBannerMeta');
  if (!banner) return;

  if (!ctx && !activeProtocoloMinutaInfo) {
    banner.classList.add('hidden');
    banner.style.display = 'none';
    return;
  }

  if (ctx) {
    if (titleEl) {
      titleEl.textContent = `Despacho vinculado ao Protocolo #${ctx.numeroProtocolo}`;
    }
    if (metaEl) {
      metaEl.textContent = `${ctx.destinatario} • ${ctx.assunto}`;
    }
  } else if (activeProtocoloMinutaInfo) {
    const abertasSuffix =
      activeProtocoloMinutaInfo.abertasCount > 0
        ? ` • ${activeProtocoloMinutaInfo.abertasCount} pendência(s) ainda em aberto`
        : '';
    if (titleEl) {
      titleEl.textContent = `Rascunho gerado a partir do andamento de ${activeProtocoloMinutaInfo.escolasCount} escola(s) — revise antes de emitir`;
    }
    if (metaEl) {
      metaEl.textContent = `${activeProtocoloMinutaInfo.subtitulo}${abertasSuffix}`;
    }
  }

  banner.classList.remove('hidden');
  banner.style.display = 'flex';
}

export function aplicarMinutaProtocoloEntrada(
  minuta: {
    destinatario_sugerido?: string | null;
    assunto_sugerido?: string | null;
    paragrafos_andamento_por_escola?: Array<any> | null;
    pendencias_abertas_count?: number | null;
  },
  protocolo?: {
    numero_protocolo_entrada?: string | null;
    numero_oficio_origem?: string | null;
    orgao_remetente?: string | null;
    assunto?: string | null;
  } | null,
  textoPr2018?: string
): void {
  activeOficioDispatchCtx = null;
  const escolasCount = Array.isArray(minuta?.paragrafos_andamento_por_escola)
    ? minuta.paragrafos_andamento_por_escola.length
    : 0;
  const abertasCount = Number(minuta?.pendencias_abertas_count || 0);

  activeProtocoloMinutaInfo = {
    escolasCount,
    abertasCount,
    subtitulo: [
      protocolo?.numero_protocolo_entrada ? `Protocolo ${protocolo.numero_protocolo_entrada}` : '',
      protocolo?.numero_oficio_origem || ''
    ]
      .filter(Boolean)
      .join(' • ') || 'Minuta em rascunho (PR/2018)'
  };

  const destInput = document.getElementById('oficioDestinatarioInput') as HTMLInputElement | null;
  const assuntoInput = document.getElementById('oficioAssuntoInput') as HTMLInputElement | null;

  if (destInput) {
    destInput.value = minuta?.destinatario_sugerido || protocolo?.orgao_remetente || '';
    destInput.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (assuntoInput) {
    assuntoInput.value =
      minuta?.assunto_sugerido ||
      (protocolo?.assunto ? `Resposta: ${protocolo.assunto}` : 'Resposta a protocolo recebido');
    assuntoInput.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (textoPr2018) {
    aplicarTextoNoEditorOficio(textoPr2018, null, 'replace');
  }

  atualizarBannerDispatchOficio(null);

  if (abertasCount > 0) {
    window.OlymposApp?.showToast?.(
      `Rascunho montado com andamento de ${escolasCount} escola(s). Atenção: ${abertasCount} pendência(s) ainda está(ão) em aberto.`,
      'warning'
    );
  } else {
    window.OlymposApp?.showToast?.(
      `Rascunho PR/2018 montado com o andamento de ${escolasCount} escola(s). Revise antes de emitir.`,
      'success'
    );
  }

  assuntoInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

export function aplicarPendingDispatchContextOficio(): void {
  const ctx = getPendingDispatchContext();
  if (!ctx || ctx.tipo !== 'OFICIO') {
    if (!activeOficioDispatchCtx) {
      atualizarBannerDispatchOficio(null);
    }
    return;
  }

  activeOficioDispatchCtx = ctx;
  const destInput = document.getElementById('oficioDestinatarioInput') as HTMLInputElement | null;
  const assuntoInput = document.getElementById('oficioAssuntoInput') as HTMLInputElement | null;

  if (destInput) destInput.value = ctx.destinatario || '';
  if (assuntoInput) assuntoInput.value = ctx.assunto || '';
  if (ctx.corpoBase) {
    aplicarTextoNoEditorOficio(ctx.corpoBase, null, 'replace');
  }
  atualizarBannerDispatchOficio(ctx);
}

export async function vincularOficioEmitidoAPendencia(opts: {
  fileId?: string;
  numero?: string | number;
  url?: string;
  documentoId?: number | null;
}): Promise<boolean> {
  const ctx = activeOficioDispatchCtx || getPendingDispatchContext();
  if (!ctx || ctx.tipo !== 'OFICIO' || !ctx.pendenciaId) return false;

  let documentoId = opts.documentoId ?? null;
  const client = window.OlymposSupabase?.getClient?.();
  if (client && documentoId === null && opts.fileId) {
    try {
      const { data } = await client
        .from('documentos_emitidos')
        .select('id')
        .eq('drive_file_id', opts.fileId)
        .limit(1)
        .maybeSingle();
      if (data?.id !== undefined && data?.id !== null) {
        documentoId = Number(data.id);
      }
    } catch {
      // fallback segue via URL/numero no helper
    }
  }

  const numeroFormatado = opts.numero ? `Ofício Nº ${opts.numero}/2026 - GS/SMEB` : null;
  const ok = await registrarVinculoDocumentoNaPendencia(ctx.pendenciaId, {
    documentoId,
    numero: numeroFormatado,
    url: opts.url || null
  });

  if (ok) {
    activeOficioDispatchCtx = null;
    clearPendingDispatchContext();
    atualizarBannerDispatchOficio(null);
    window.OlymposApp?.showToast?.(`Ofício vinculado automaticamente ao Protocolo #${ctx.numeroProtocolo}!`);
  }
  return ok;
}

function bindOficioOnda2Controls(): void {
  const btnSnippet = document.getElementById('btnOficioInserirSnippet') as any;
  if (btnSnippet && !btnSnippet._boundSnippet) {
    btnSnippet._boundSnippet = true;
    btnSnippet.addEventListener('click', () => {
      void openSnippetsDrawer({
        categoriaInicial: 'OFICIO',
        onInsert: (result: SnippetInsertResult) => {
          aplicarTextoNoEditorOficio(result.textoInterpolado, result.conteudoJsonInterpolado, 'append');
          window.OlymposApp?.showToast?.(`Modelo "${result.snippet.titulo}" inserido no expediente!`);
        }
      });
    });
  }

  const btnClearCtx = document.getElementById('btnLimparOficioDispatchCtx') as any;
  if (btnClearCtx && !btnClearCtx._boundClearCtx) {
    btnClearCtx._boundClearCtx = true;
    btnClearCtx.addEventListener('click', () => {
      activeOficioDispatchCtx = null;
      activeProtocoloMinutaInfo = null;
      clearPendingDispatchContext();
      atualizarBannerDispatchOficio(null);
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>('#page-oficios .doc-jumps [aria-controls]')) {
    if (btn.dataset.boundJump) continue;
    btn.dataset.boundJump = '1';
    btn.addEventListener('click', () => {
      const destino = document.getElementById(btn.getAttribute('aria-controls') || '');
      destino?.focus({ preventScroll: true });
      destino?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  }
}

if (typeof window !== 'undefined') {
  (window as any).OlymposOficiosBridge = {
    aplicarPendingDispatchContext: aplicarPendingDispatchContextOficio,
    vincularOficioEmitidoAPendencia,
    aplicarMinutaProtocoloEntrada
  };
}

function aplicarRascunhoMinutaF18Pendente(): void {
  const key = 'olympos_f18_minuta_draft_v1';
  let raw = '';
  try {
    raw = sessionStorage.getItem(key) || '';
    if (raw) sessionStorage.removeItem(key);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const minuta = JSON.parse(raw) as { destinatario?: string; assunto?: string; corpo?: string };
    const destInput = document.getElementById('oficioDestinatarioInput') as HTMLInputElement | null;
    const assuntoInput = document.getElementById('oficioAssuntoInput') as HTMLInputElement | null;
    if (destInput && minuta.destinatario) destInput.value = minuta.destinatario;
    if (assuntoInput && minuta.assunto) assuntoInput.value = minuta.assunto;
    if (minuta.corpo) aplicarTextoNoEditorOficio(minuta.corpo, null, 'replace');
    assuntoInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  } catch {
    // ignora rascunho malformado
  }
}

export async function mount(): Promise<void> {
  mountOficioRichEditor();
  bindOficioOnda2Controls();
  aplicarPendingDispatchContextOficio();
  aplicarRascunhoMinutaF18Pendente();
  window.OlymposDraftGuard?.bindFormDraft?.({
    key: 'oficio_novo',
    title: 'Ofício em rascunho',
    route: 'oficios',
    fields: [
      { id: 'oficioDestinatarioInput' },
      { id: 'oficioAssuntoInput' },
      { id: 'oficioCorpoInput' }
    ],
    bannerHostId: 'oficioFormDraftHost',
    label: 'Rascunho de ofício restaurado automaticamente nesta sessão.'
  });
  mountDocumentosAcervo({
    containerId: 'oficiosAcervoRoot',
    tipo: 'OFICIO',
    showSubcategoriaFilter: false
  });
  void import('./oficiosProtocoloBridge').then((mod) => mod.mountOficiosProtocolosBridge());
}
