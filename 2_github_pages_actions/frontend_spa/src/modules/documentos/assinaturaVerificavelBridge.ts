/**
 * Onda F18.2 (Ciclo 6) — Bridge lazy de Assinatura Institucional Verificável
 * Contrato: Migração 100 + Edge `atos-assinatura-verificavel` v1.
 *
 * Garantias de segurança e privacidade:
 *   - Par ECDSA P-256 dedicado em IndexedDB (`olympos_atos_assinatura_keys_v1`),
 *     separado de `deviceTrust.ts` (`olympos_security_store`).
 *   - Chave privada NÃO exportável (`extractable: false`), nunca serializada ou enviada.
 *   - Separação por `${projectRef}::${userId}::${keyId}`.
 *   - Apenas a JWK pública estrita `{ kty, crv, x, y }` vai para a Edge.
 *   - SHA-256 calculado localmente; o PDF nunca é enviado nem regravado.
 *   - QR code gerado em separado (lazy `qrcode`).
 *   - `CERTIFICADOS_LIRA` e `GOVBR_ICP_EXTERNA` permanecem desabilitados neste piloto.
 */

import '../../styles/f18Integracao.css';
import { confirmarAcao } from '../../core/dialogService';
import { closeModal, openModal } from '../../core/modalManager';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { getContextoAtual } from '../../core/rbacEngine';
import {
  avaliarAcessoAssinaturaAtos,
  bytesParaBase64Url,
  bytesParaHexMinusculo,
  documentoElegivelAssinaturaPiloto,
  type DocumentoParaAssinatura,
  type EscopoChaveAssinaturaAtos,
  ESCOPOS_CHAVE_ASSINATURA_ATOS,
  extrairPublicJwkPermitida,
  MODALIDADE_ASSINATURA_PILOTO,
  montarMensagemAtoV1,
  montarUrlVerificacaoPublicaAto,
  type PublicJwkP256,
  type RespostaConsultaManifestoPublico,
  traduzirErroAssinaturaAtos,
} from '../f18Contratos';

const IDB_NAME = 'olympos_atos_assinatura_keys_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'signing_keys';
const DEFAULT_SUPABASE_URL = 'https://rbwizevjvbvjwtbwwyif.supabase.co';

const DIALOG_CHAVES_ID = 'modalChavesAssinaturaAtos';
const DIALOG_ASSINAR_ID = 'modalAssinarAtoF18';

export interface ChaveAssinaturaLocal {
  storageKey: string;
  projectRef: string;
  userId: string;
  keyId: string;
  usoEscopo: EscopoChaveAssinaturaAtos;
  publicJwk: PublicJwkP256;
  privateKey: CryptoKey;
  criadaEm: string;
  ativaLocal: boolean;
}

export interface ResultadoEdge<T = Record<string, any>> {
  ok: boolean;
  status: number;
  code?: string;
  dados?: T;
  erroMensagem?: string;
}

let authListenerBound = false;
let docAtivoParaAssinatura: (DocumentoParaAssinatura & { nomeArquivo?: string }) | null = null;
let pdfSha256Ativo = '';
let pdfNomeAtivo = '';
let operacaoEmAndamento = false;
let assinarDialogSeq = 0;
let assinarCarregandoChaves = false;

function obterConfigSupabase(): { url: string; projectRef: string } {
  const cfg = (window as any).OlymposSupabase?.getConfig?.();
  const url = String(cfg?.url || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  let projectRef = 'default';
  try {
    const host = new URL(url).hostname;
    projectRef = host.split('.')[0] || 'default';
  } catch {
    projectRef = 'default';
  }
  return { url, projectRef };
}

function obterUsuarioAtualId(): string {
  const appSess = (window as any).OlymposApp?.getSession?.();
  return String(appSess?.user?.id || appSess?.profile?.id || '').trim();
}

async function obterCurrentAal(): Promise<string> {
  try {
    const supa = (window as any).OlymposSupabase;
    if (supa && typeof supa.checkMfaStatus === 'function') {
      const st = await supa.checkMfaStatus();
      return String(st?.currentLevel || st?.currentAal || 'aal1').toLowerCase();
    }
  } catch {
    // fallback seguro
  }
  return 'aal1';
}

function abrirIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir cofre local de chaves.'));
  });
}

async function salvarChaveLocal(rec: ChaveAssinaturaLocal): Promise<void> {
  const db = await abrirIndexedDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Falha ao salvar chave local.'));
  });
  db.close();
}

async function listarChavesLocaisDoUsuario(): Promise<ChaveAssinaturaLocal[]> {
  const { projectRef } = obterConfigSupabase();
  const userId = obterUsuarioAtualId();
  if (!userId || typeof indexedDB === 'undefined') return [];
  try {
    const db = await abrirIndexedDb();
    const todas = await new Promise<ChaveAssinaturaLocal[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result || []) as ChaveAssinaturaLocal[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return todas
      .filter((k) => k.projectRef === projectRef && k.userId === userId)
      .sort((a, b) => String(b.criadaEm).localeCompare(String(a.criadaEm)));
  } catch {
    return [];
  }
}

async function marcarChaveInativaLocal(keyId: string): Promise<void> {
  const { projectRef } = obterConfigSupabase();
  const userId = obterUsuarioAtualId();
  if (!userId || typeof indexedDB === 'undefined') return;
  const storageKey = `${projectRef}::${userId}::${keyId}`;
  try {
    const db = await abrirIndexedDb();
    const atual = await new Promise<ChaveAssinaturaLocal | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(storageKey);
      req.onsuccess = () => resolve(req.result as ChaveAssinaturaLocal | undefined);
      req.onerror = () => reject(req.error);
    });
    if (atual) {
      atual.ativaLocal = false;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(atual);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
  } catch {
    // noop
  }
}

export async function calcularSha256ArquivoLocal(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return bytesParaHexMinusculo(digest);
}

async function invocarEdgePrivada<T = Record<string, any>>(body: Record<string, unknown>): Promise<ResultadoEdge<T>> {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb?.functions?.invoke) {
    return { ok: false, status: 503, code: 'SERVICO_INDISPONIVEL', erroMensagem: 'Cliente Supabase indisponível.' };
  }

  try {
    const { data, error } = await sb.functions.invoke('atos-assinatura-verificavel', { body });
    if (error) {
      let status = Number((error as any)?.context?.status || (error as any)?.status || 0);
      let code = String((error as any)?.code || '');
      try {
        const resp = (error as any)?.context;
        if (resp && typeof resp.json === 'function') {
          status = status || Number(resp.status || 0);
          const parsed = await resp.clone().json();
          if (parsed?.code) code = String(parsed.code);
        }
      } catch {
        // segue com código genérico
      }
      return {
        ok: false,
        status,
        code,
        erroMensagem: traduzirErroAssinaturaAtos({ code, status, message: error.message }, status),
      };
    }

    if (!data || data.ok !== true) {
      const code = String(data?.code || '');
      return {
        ok: false,
        status: 422,
        code,
        erroMensagem: traduzirErroAssinaturaAtos({ code }, 422),
      };
    }

    return { ok: true, status: 200, dados: data.dados as T };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      code: 'REDE_INDISPONIVEL',
      erroMensagem: `Sem conexão ou falha ao contatar o serviço: ${err?.message || 'erro de rede'}.`,
    };
  }
}

export async function consultarManifestoPublicoAtos(params: {
  codigoVerificacao?: string;
  pdfSha256?: string;
}): Promise<ResultadoEdge<RespostaConsultaManifestoPublico> & { offline?: boolean }> {
  const { url } = obterConfigSupabase();
  const endpoint = `${url}/functions/v1/atos-assinatura-verificavel`;
  const codigo = String(params.codigoVerificacao || '').trim().toLowerCase();
  const hash = String(params.pdfSha256 || '').trim().toLowerCase();

  let resp: Response;
  try {
    if (codigo) {
      resp = await fetch(`${endpoint}?codigo_verificacao=${encodeURIComponent(codigo)}`, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
    } else {
      resp = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ acao: 'consultar', pdf_sha256: hash }),
      });
    }
  } catch {
    return {
      ok: false,
      status: 0,
      offline: true,
      code: 'OFFLINE',
      erroMensagem: 'Sem conexão com o serviço de verificação. Não foi possível confirmar o estado atual deste ato.',
    };
  }

  let json: any = null;
  try {
    json = await resp.json();
  } catch {
    json = null;
  }

  if (!resp.ok || !json || json.ok !== true) {
    const code = String(json?.code || '');
    return {
      ok: false,
      status: resp.status,
      code,
      erroMensagem: traduzirErroAssinaturaAtos({ code, status: resp.status }, resp.status),
    };
  }

  return { ok: true, status: 200, dados: json.dados as RespostaConsultaManifestoPublico };
}

function vincularListenerAuth(): void {
  if (authListenerBound) return;
  authListenerBound = true;
  window.addEventListener('olympos:auth-changed', () => {
    docAtivoParaAssinatura = null;
    pdfSha256Ativo = '';
    pdfNomeAtivo = '';
    operacaoEmAndamento = false;
    assinarDialogSeq++;
    assinarCarregandoChaves = false;
    const dlgChaves = document.getElementById(DIALOG_CHAVES_ID) as HTMLDialogElement | null;
    if (dlgChaves?.open) void atualizarEstadoModalChaves();
    const dlgAssinar = document.getElementById(DIALOG_ASSINAR_ID) as HTMLDialogElement | null;
    if (dlgAssinar?.open) closeModal(dlgAssinar);
  });
}

function setBanner(id: string, texto: string, tipo: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'f18-status-banner';
  if (tipo !== 'info') el.classList.add(`is-${tipo}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

// ============================================================================
// Modal 1 — Gestão de Chaves ECDSA P-256 (Configurações)
// ============================================================================

function garantirDialogoChaves(): HTMLDialogElement {
  const existing = document.getElementById(DIALOG_CHAVES_ID) as HTMLDialogElement | null;
  if (existing) return existing;

  const dialog = document.createElement('dialog');
  dialog.id = DIALOG_CHAVES_ID;
  dialog.className = 'olympos-native-dialog olympos-modal-dialog';
  dialog.setAttribute('aria-labelledby', 'f18ChavesTitle');
  dialog.innerHTML = `
    <div class="modal-card f18-dialog-card">
      <div class="modal-header">
        <div>
          <h3 id="f18ChavesTitle" class="modal-title">Chaves institucionais ECDSA P-256</h3>
          <p class="f18-muted" style="margin:2px 0 0;">Gestão local (WebCrypto não exportável) para assinatura verificável de Ofícios e Portarias SMEB/Gabinete.</p>
        </div>
        <button type="button" id="f18ChavesFecharBtn" class="modal-close-btn" aria-label="Fechar gestão de chaves">×</button>
      </div>
      <div class="modal-body f18-dialog-body">
        <div class="f18-guardrail-banner" role="note">
          <span><strong>Piloto restrito:</strong> a chave privada fica apenas no IndexedDB deste navegador (não exportável e nunca enviada ao servidor). Os escopos <code>CERTIFICADOS_LIRA</code> e <code>GOVBR_ICP_EXTERNA</code> permanecem desabilitados nesta etapa.</span>
        </div>

        <div id="f18ChavesPerfilInfo" class="f18-actions-row"></div>
        <div id="f18ChavesAcessoNegado" class="f18-status-banner is-error hidden" role="alert"></div>
        <div id="f18ChavesStatus" class="f18-status-banner hidden" role="status" aria-live="polite"></div>

        <div id="f18ChavesConteudo" class="f18-stack">
          <section class="f18-section-card" aria-labelledby="f18ChavesSec1">
            <h4 id="f18ChavesSec1">1. Gerar e cadastrar nova chave pública</h4>
            <form id="formF18NovaChave" class="f18-form-grid">
              <div class="f18-field">
                <label for="f18ChaveEscopoSelect">Escopo de uso *</label>
                <select id="f18ChaveEscopoSelect" required>
                  ${ESCOPOS_CHAVE_ASSINATURA_ATOS.map((e) => `<option value="${e}">${e}</option>`).join('')}
                  <option value="CERTIFICADOS_LIRA" disabled>CERTIFICADOS_LIRA (desabilitado neste piloto)</option>
                </select>
              </div>
              <div class="f18-actions-row">
                <button type="submit" id="btnF18GerarCadastrarChave" class="btn btn-primary btn-sm">Gerar e cadastrar chave</button>
              </div>
            </form>
          </section>

          <section class="f18-section-card" aria-labelledby="f18ChavesSec2">
            <div class="f18-section-head">
              <h4 id="f18ChavesSec2">2. Chaves deste usuário neste navegador</h4>
              <span class="f18-muted">A v1 não lista chaves remotas nem recupera chaves perdidas.</span>
            </div>
            <div id="f18ChavesLocaisWrap"></div>
          </section>

          <section class="f18-section-card" aria-labelledby="f18ChavesSec3">
            <h4 id="f18ChavesSec3">3. Revogar chave por UUID conhecido</h4>
            <form id="formF18RevogarPorId" class="f18-form-grid">
              <div class="f18-field">
                <label for="f18RevogarKeyIdInput">Identificador da chave (key_id UUID) *</label>
                <input id="f18RevogarKeyIdInput" type="text" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required />
              </div>
              <div class="f18-actions-row">
                <button type="submit" id="btnF18RevogarPorId" class="btn btn-danger btn-sm">Revogar chave</button>
              </div>
            </form>
          </section>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" id="f18ChavesFecharFooterBtn" class="btn btn-secondary btn-sm">Fechar</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const fechar = () => closeModal(dialog);
  dialog.querySelector('#f18ChavesFecharBtn')?.addEventListener('click', fechar);
  dialog.querySelector('#f18ChavesFecharFooterBtn')?.addEventListener('click', fechar);
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) fechar();
  });

  dialog.querySelector('#formF18NovaChave')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void gerarECadastrarChave();
  });

  dialog.querySelector('#formF18RevogarPorId')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const kid = (document.getElementById('f18RevogarKeyIdInput') as HTMLInputElement | null)?.value.trim() || '';
    void revogarChaveComConfirmacao(kid);
  });

  dialog.querySelector('#f18ChavesLocaisWrap')?.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const revBtn = target?.closest<HTMLButtonElement>('.f18-btn-revogar-local');
    if (revBtn?.dataset.keyId) {
      void revogarChaveComConfirmacao(revBtn.dataset.keyId);
      return;
    }
    const copyBtn = target?.closest<HTMLButtonElement>('.f18-btn-copiar-keyid');
    if (copyBtn?.dataset.keyId) {
      navigator.clipboard?.writeText(copyBtn.dataset.keyId).catch(() => {});
      showToast('key_id copiado.');
    }
  });

  vincularListenerAuth();
  return dialog;
}

async function renderizarChavesLocais(): Promise<void> {
  const wrap = document.getElementById('f18ChavesLocaisWrap');
  if (!wrap) return;
  const chaves = await listarChavesLocaisDoUsuario();
  if (chaves.length === 0) {
    wrap.innerHTML =
      '<p class="f18-muted" style="margin:0;">Nenhuma chave local cadastrada para este usuário neste navegador.</p>';
    return;
  }
  wrap.innerHTML = `
    <div class="f18-table-wrap" tabindex="0" role="region" aria-label="Chaves ECDSA P-256 armazenadas localmente">
      <table class="f18-table">
        <thead>
          <tr>
            <th>key_id</th>
            <th>Escopo</th>
            <th>Situação local</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${chaves
            .map(
              (k) => `
            <tr>
              <td class="f18-mono">${escapeHtml(k.keyId)}</td>
              <td>${escapeHtml(k.usoEscopo)}</td>
              <td><span class="f18-badge ${k.ativaLocal ? 'f18-badge--ok' : 'f18-badge--danger'}">${k.ativaLocal ? 'Ativa' : 'Revogada'}</span></td>
              <td>
                <div class="f18-actions-row">
                  <button type="button" class="btn btn-ghost btn-sm f18-btn-copiar-keyid" data-key-id="${escapeHtml(k.keyId)}">Copiar ID</button>
                  ${
                    k.ativaLocal
                      ? `<button type="button" class="btn btn-danger btn-sm f18-btn-revogar-local" data-key-id="${escapeHtml(k.keyId)}">Revogar</button>`
                      : ''
                  }
                </div>
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function atualizarEstadoModalChaves(): Promise<boolean> {
  const aal = await obterCurrentAal();
  const ctx = getContextoAtual();
  const aval = avaliarAcessoAssinaturaAtos(ctx, aal);

  const infoBox = document.getElementById('f18ChavesPerfilInfo');
  const bloqueio = document.getElementById('f18ChavesAcessoNegado');
  const conteudo = document.getElementById('f18ChavesConteudo');

  if (infoBox) {
    infoBox.innerHTML = [
      ctx?.setorNome
        ? `<span class="f18-badge f18-badge--info">${escapeHtml(ctx.setorNome)} (${escapeHtml(ctx.cargoSetor || ctx.roleLegado)})</span>`
        : '',
      aal === 'aal2'
        ? '<span class="f18-badge f18-badge--ok">Sessão MFA: AAL2</span>'
        : `<span class="f18-badge f18-badge--warn">Sessão MFA: ${escapeHtml(aal.toUpperCase())}</span>`,
    ]
      .filter(Boolean)
      .join(' ');
  }
  conteudo?.classList.toggle('hidden', !aval.podeGerirChaves);
  if (bloqueio) {
    bloqueio.classList.toggle('hidden', aval.podeGerirChaves);
    if (!aval.podeGerirChaves) bloqueio.textContent = aval.motivo || 'Acesso restrito.';
  }
  if (aval.podeGerirChaves) {
    await renderizarChavesLocais();
  }
  return aval.podeGerirChaves;
}

async function gerarECadastrarChave(): Promise<void> {
  if (operacaoEmAndamento) return;
  const escopo = (document.getElementById('f18ChaveEscopoSelect') as HTMLSelectElement | null)?.value as EscopoChaveAssinaturaAtos;
  if (!(ESCOPOS_CHAVE_ASSINATURA_ATOS as readonly string[]).includes(escopo)) {
    setBanner('f18ChavesStatus', 'Selecione um escopo habilitado neste piloto.', 'warn');
    return;
  }
  const userId = obterUsuarioAtualId();
  if (!userId) {
    setBanner('f18ChavesStatus', 'Usuário autenticado não identificado.', 'error');
    return;
  }

  operacaoEmAndamento = true;
  const btn = document.getElementById('btnF18GerarCadastrarChave') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;

  try {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false, // chave privada NÃO exportável
      ['sign', 'verify'],
    );
    const exportedPublic = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const publicJwk = extrairPublicJwkPermitida(exportedPublic);

    const res = await invocarEdgePrivada<{ key_id: string; uso_escopo: EscopoChaveAssinaturaAtos; ativa: boolean }>({
      acao: 'cadastrar_chave',
      uso_escopo: escopo,
      public_jwk: publicJwk,
    });
    if (!res.ok || !res.dados?.key_id) {
      setBanner('f18ChavesStatus', res.erroMensagem || 'Falha ao cadastrar chave pública.', 'error');
      return;
    }

    const { projectRef } = obterConfigSupabase();
    await salvarChaveLocal({
      storageKey: `${projectRef}::${userId}::${res.dados.key_id}`,
      projectRef,
      userId,
      keyId: res.dados.key_id,
      usoEscopo: escopo,
      publicJwk,
      privateKey: pair.privateKey,
      criadaEm: new Date().toISOString(),
      ativaLocal: true,
    });

    await renderizarChavesLocais();
    setBanner('f18ChavesStatus', `Chave cadastrada com sucesso: ${res.dados.key_id}.`, 'ok');
    showToast('Chave pública ECDSA P-256 cadastrada.');
  } catch (err: any) {
    setBanner('f18ChavesStatus', err?.message || 'Não foi possível gerar a chave no navegador.', 'error');
  } finally {
    operacaoEmAndamento = false;
    if (btn) btn.disabled = false;
  }
}

async function revogarChaveComConfirmacao(keyId: string): Promise<void> {
  if (operacaoEmAndamento) return;
  const kid = String(keyId || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(kid)) {
    setBanner('f18ChavesStatus', 'Informe um key_id UUID válido para revogar.', 'warn');
    return;
  }

  const confirmed = await confirmarAcao({
    title: 'Revogar chave institucional',
    message: `Ao revogar a chave ${kid}, TODOS os atos assinados com ela passarão a exibir "Chave inativa — assinatura não confirmada" na verificação pública. Deseja prosseguir?`,
    confirmLabel: 'Confirmar revogação',
    cancelLabel: 'Cancelar',
    danger: true,
  });
  if (!confirmed) return;

  operacaoEmAndamento = true;
  try {
    const res = await invocarEdgePrivada<{ key_id: string; ativa: boolean }>({
      acao: 'revogar_chave',
      key_id: kid,
    });
    if (!res.ok) {
      setBanner('f18ChavesStatus', res.erroMensagem || 'Falha ao revogar chave.', 'error');
      return;
    }
    await marcarChaveInativaLocal(kid);
    await renderizarChavesLocais();
    const inp = document.getElementById('f18RevogarKeyIdInput') as HTMLInputElement | null;
    if (inp) inp.value = '';
    setBanner('f18ChavesStatus', `Chave ${kid} revogada. Atos vinculados agora retornam CHAVE_INATIVA.`, 'ok');
    showToast('Chave revogada com sucesso.');
  } finally {
    operacaoEmAndamento = false;
  }
}

export function abrirDialogoChavesAssinatura(): void {
  const dialog = garantirDialogoChaves();
  setBanner('f18ChavesStatus', '', 'info');
  openModal(dialog);
  void atualizarEstadoModalChaves();
}

// ============================================================================
// Modal 2 — Assinar PDF de Ofício ou Portaria (Acervo)
// ============================================================================

function garantirDialogoAssinar(): HTMLDialogElement {
  const existing = document.getElementById(DIALOG_ASSINAR_ID) as HTMLDialogElement | null;
  if (existing) return existing;

  const dialog = document.createElement('dialog');
  dialog.id = DIALOG_ASSINAR_ID;
  dialog.className = 'olympos-native-dialog olympos-modal-dialog';
  dialog.setAttribute('aria-labelledby', 'f18AssinarTitle');
  dialog.innerHTML = `
    <div class="modal-card f18-dialog-card">
      <div class="modal-header">
        <div>
          <h3 id="f18AssinarTitle" class="modal-title">Assinar PDF institucional (ECDSA P-256)</h3>
          <p class="f18-muted" style="margin:2px 0 0;">O resumo SHA-256 é calculado no seu navegador. O PDF não é enviado nem alterado.</p>
        </div>
        <button type="button" id="f18AssinarFecharBtn" class="modal-close-btn" aria-label="Fechar assinatura de ato">×</button>
      </div>
      <div class="modal-body f18-dialog-body">
        <div id="f18AssinarResumoDoc" class="f18-guardrail-banner" role="note"></div>
        <div id="f18AssinarAcessoNegado" class="f18-status-banner is-error hidden" role="alert"></div>
        <div id="f18AssinarStatus" class="f18-status-banner hidden" role="status" aria-live="polite"></div>

        <div id="f18AssinarConteudo" class="f18-stack">
          <div class="f18-form-grid">
            <div class="f18-field">
              <label for="f18AssinarChaveSelect">Chave local ativa *</label>
              <select id="f18AssinarChaveSelect" required></select>
            </div>
            <div class="f18-actions-row">
              <button type="button" id="btnF18AbrirChavesDeAssinar" class="btn btn-secondary btn-sm">Gerenciar chaves</button>
            </div>
          </div>

          <div class="f18-field">
            <label for="f18AssinarPdfInput">Arquivo PDF final original (SHA-256 local) *</label>
            <input id="f18AssinarPdfInput" type="file" accept="application/pdf,.pdf" />
            <div id="f18AssinarHashReadout" class="f18-mono f18-muted">Nenhum arquivo selecionado.</div>
          </div>

          <div class="f18-actions-row">
            <button type="button" id="btnF18ConfirmarAssinatura" class="btn btn-primary btn-sm" disabled>Assinar e registrar manifesto</button>
          </div>
        </div>

        <section id="f18AssinarReciboSection" class="f18-section-card hidden" aria-labelledby="f18ReciboTitle">
          <div class="f18-section-head">
            <h4 id="f18ReciboTitle">Comprovante de registro</h4>
            <span class="f18-badge f18-badge--ok">ECDSA P-256 registrado</span>
          </div>
          <p class="f18-muted" style="margin:0;">O QR Code é gerado <strong>em separado</strong>. Não insira o QR dentro do PDF já assinado, pois isso altera o SHA-256.</p>
          <div class="f18-qr-box">
            <div id="f18AssinarQrCanvasWrap" class="f18-qr-canvas-wrap"></div>
            <div class="f18-stack" style="gap:0.45rem; flex:1 1 16rem;">
              <div><strong>Código:</strong> <span id="f18ReciboCodigo" class="f18-mono"></span></div>
              <div><strong>SHA-256:</strong> <span id="f18ReciboHash" class="f18-mono"></span></div>
              <div><strong>Registrado em:</strong> <span id="f18ReciboData" class="f18-mono"></span></div>
              <div class="f18-actions-row">
                <a id="f18ReciboAbrirLink" href="#verificar-ato" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Abrir verificador público</a>
                <button type="button" id="btnF18CopiarLinkVerif" class="btn btn-ghost btn-sm">Copiar link</button>
                <button type="button" id="btnF18BaixarQrPng" class="btn btn-ghost btn-sm">Baixar QR (PNG)</button>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div class="modal-footer">
        <button type="button" id="f18AssinarFecharFooterBtn" class="btn btn-secondary btn-sm">Fechar</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const fechar = () => {
    assinarDialogSeq++;
    assinarCarregandoChaves = false;
    closeModal(dialog);
  };
  dialog.querySelector('#f18AssinarFecharBtn')?.addEventListener('click', fechar);
  dialog.querySelector('#f18AssinarFecharFooterBtn')?.addEventListener('click', fechar);
  dialog.addEventListener('close', () => {
    assinarDialogSeq++;
    assinarCarregandoChaves = false;
  });
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) fechar();
  });

  dialog.querySelector('#btnF18AbrirChavesDeAssinar')?.addEventListener('click', () => {
    abrirDialogoChavesAssinatura();
  });

  dialog.querySelector('#f18AssinarPdfInput')?.addEventListener('change', (ev) => {
    const file = (ev.target as HTMLInputElement).files?.[0] || null;
    void processarPdfSelecionado(file);
  });

  dialog.querySelector('#f18AssinarChaveSelect')?.addEventListener('change', atualizarBotaoAssinar);
  dialog.querySelector('#btnF18ConfirmarAssinatura')?.addEventListener('click', () => void executarAssinatura());

  vincularListenerAuth();
  return dialog;
}

function atualizarBotaoAssinar(): void {
  const btn = document.getElementById('btnF18ConfirmarAssinatura') as HTMLButtonElement | null;
  const sel = document.getElementById('f18AssinarChaveSelect') as HTMLSelectElement | null;
  const kid = sel?.value || '';
  if (btn) {
    btn.disabled =
      assinarCarregandoChaves ||
      operacaoEmAndamento ||
      !docAtivoParaAssinatura ||
      !kid ||
      !pdfSha256Ativo;
  }
}

async function processarPdfSelecionado(file: File | null): Promise<void> {
  pdfSha256Ativo = '';
  pdfNomeAtivo = '';
  const readout = document.getElementById('f18AssinarHashReadout');
  if (!file) {
    if (readout) readout.textContent = 'Nenhum arquivo selecionado.';
    atualizarBotaoAssinar();
    return;
  }
  try {
    pdfSha256Ativo = await calcularSha256ArquivoLocal(file);
    pdfNomeAtivo = file.name;
    if (readout) readout.textContent = `${file.name} · SHA-256: ${pdfSha256Ativo}`;
  } catch {
    if (readout) readout.textContent = 'Falha ao ler os bytes do arquivo PDF.';
  }
  atualizarBotaoAssinar();
}

async function executarAssinatura(): Promise<void> {
  if (assinarCarregandoChaves || operacaoEmAndamento || !docAtivoParaAssinatura || !pdfSha256Ativo) return;
  const eleg = documentoElegivelAssinaturaPiloto(docAtivoParaAssinatura);
  if (!eleg.elegivel) {
    setBanner('f18AssinarStatus', eleg.motivo || 'Ato inelegível.', 'error');
    return;
  }
  const sel = document.getElementById('f18AssinarChaveSelect') as HTMLSelectElement | null;
  const selectedKeyId = sel?.value || '';
  const chaves = await listarChavesLocaisDoUsuario();
  const chave = chaves.find((k) => k.keyId === selectedKeyId && k.ativaLocal);
  if (!chave) {
    setBanner('f18AssinarStatus', 'Chave selecionada indisponível localmente neste navegador.', 'error');
    return;
  }

  operacaoEmAndamento = true;
  const btn = document.getElementById('btnF18ConfirmarAssinatura') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  if (sel) sel.disabled = true;

  const confirmed = await confirmarAcao({
    title: 'Confirmar assinatura institucional',
    message: `Assinar ${docAtivoParaAssinatura.tipo} #${eleg.documentoId} (${pdfNomeAtivo}) com a chave ${chave.keyId.slice(0, 8)}?\nSHA-256: ${pdfSha256Ativo}`,
    confirmLabel: 'Assinar e registrar',
    cancelLabel: 'Cancelar',
  });
  if (!confirmed) {
    operacaoEmAndamento = false;
    if (sel) sel.disabled = !Array.from(sel.options).some((o) => Boolean(o.value));
    atualizarBotaoAssinar();
    return;
  }

  try {
    const mensagem = montarMensagemAtoV1(eleg.documentoId, chave.keyId, pdfSha256Ativo);
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      chave.privateKey,
      mensagem as unknown as BufferSource,
    );
    const sigBytes = new Uint8Array(sigBuf);
    if (sigBytes.length !== 64) {
      throw new Error('Formato de assinatura ECDSA inesperado (esperado 64 bytes raw P1363).');
    }
    const tokenEcdsa = bytesParaBase64Url(sigBytes);

    const res = await invocarEdgePrivada<{ codigo_verificacao: string; pdf_sha256: string; assinado_em: string }>({
      acao: 'registrar',
      modalidade_assinatura: MODALIDADE_ASSINATURA_PILOTO,
      documento_id: eleg.documentoId,
      key_id: chave.keyId,
      pdf_sha256: pdfSha256Ativo,
      token_ecdsa: tokenEcdsa,
    });

    if (!res.ok || !res.dados?.codigo_verificacao) {
      setBanner('f18AssinarStatus', res.erroMensagem || 'Falha ao registrar manifesto.', 'error');
      return;
    }

    await exibirRecibo(res.dados);
    setBanner('f18AssinarStatus', 'Manifesto registrado com sucesso.', 'ok');
    showToast('Ato assinado e manifesto registrado.');
  } catch (err: any) {
    setBanner('f18AssinarStatus', err?.message || 'Erro ao assinar PDF localmente.', 'error');
  } finally {
    operacaoEmAndamento = false;
    if (sel && !assinarCarregandoChaves) {
      sel.disabled = !Array.from(sel.options).some((o) => Boolean(o.value));
    }
    atualizarBotaoAssinar();
  }
}

async function exibirRecibo(dados: { codigo_verificacao: string; pdf_sha256: string; assinado_em: string }): Promise<void> {
  const sec = document.getElementById('f18AssinarReciboSection');
  const codEl = document.getElementById('f18ReciboCodigo');
  const hashEl = document.getElementById('f18ReciboHash');
  const dataEl = document.getElementById('f18ReciboData');
  const linkEl = document.getElementById('f18ReciboAbrirLink') as HTMLAnchorElement | null;
  const copyBtn = document.getElementById('btnF18CopiarLinkVerif');
  const dlBtn = document.getElementById('btnF18BaixarQrPng');
  const qrWrap = document.getElementById('f18AssinarQrCanvasWrap');

  const urlPublica = montarUrlVerificacaoPublicaAto(window.location.href, dados.codigo_verificacao);

  if (codEl) codEl.textContent = dados.codigo_verificacao;
  if (hashEl) hashEl.textContent = dados.pdf_sha256;
  if (dataEl) dataEl.textContent = dados.assinado_em || '—';
  if (linkEl) linkEl.href = urlPublica;
  if (copyBtn) {
    copyBtn.onclick = () => {
      navigator.clipboard?.writeText(urlPublica).catch(() => {});
      showToast('Link público copiado.');
    };
  }

  let dataUrl = '';
  if (qrWrap) {
    qrWrap.replaceChildren();
    try {
      const QRCode = (await import('qrcode')).default;
      const canvas = document.createElement('canvas');
      await QRCode.toCanvas(canvas, urlPublica, { width: 168, margin: 1 });
      qrWrap.appendChild(canvas);
      dataUrl = canvas.toDataURL('image/png');
    } catch {
      qrWrap.textContent = 'QR indisponível';
    }
  }

  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `qr_ato_${dados.codigo_verificacao.slice(0, 8)}.png`;
      a.click();
    };
  }

  sec?.classList.remove('hidden');
}

export async function abrirDialogoAssinarAto(
  doc: DocumentoParaAssinatura & { nomeArquivo?: string },
): Promise<void> {
  const dialog = garantirDialogoAssinar();
  const seq = ++assinarDialogSeq;
  assinarCarregandoChaves = true;
  docAtivoParaAssinatura = doc;
  pdfSha256Ativo = '';
  pdfNomeAtivo = '';

  const pdfInput = document.getElementById('f18AssinarPdfInput') as HTMLInputElement | null;
  if (pdfInput) pdfInput.value = '';
  const readout = document.getElementById('f18AssinarHashReadout');
  if (readout) readout.textContent = 'Nenhum arquivo selecionado.';
  document.getElementById('f18AssinarReciboSection')?.classList.add('hidden');
  setBanner('f18AssinarStatus', '', 'info');

  const sel = document.getElementById('f18AssinarChaveSelect') as HTMLSelectElement | null;
  if (sel) {
    sel.innerHTML = '<option value="">Carregando chaves locais...</option>';
    sel.disabled = true;
  }

  const bloqueio = document.getElementById('f18AssinarAcessoNegado');
  const conteudo = document.getElementById('f18AssinarConteudo');
  bloqueio?.classList.add('hidden');
  conteudo?.classList.remove('hidden');

  const resumoEl = document.getElementById('f18AssinarResumoDoc');
  const eleg = documentoElegivelAssinaturaPiloto(doc);
  if (resumoEl) {
    resumoEl.textContent = `Ato: ${doc.tipo || '—'} · ID ${eleg.documentoId || '—'}${doc.nomeArquivo ? ` · ${doc.nomeArquivo}` : ''} · Órgão: ${doc.orgao_emissor || 'não informado'} · Setor: ${doc.setor_codigo || 'não informado'}`;
  }

  atualizarBotaoAssinar();
  openModal(dialog);

  const aal = await obterCurrentAal();
  if (seq !== assinarDialogSeq || !dialog.open) return;

  const aval = avaliarAcessoAssinaturaAtos(getContextoAtual(), aal);
  const tipoUpper = String(doc.tipo || '').toUpperCase();
  const permOk = tipoUpper === 'PORTARIA' ? aval.podeAssinarPortaria : aval.podeAssinarOficio;

  let motivo = '';
  if (!aval.podeGerirChaves) motivo = aval.motivo || 'Acesso restrito.';
  else if (!permOk) motivo = `Sem permissão para assinar ${tipoUpper}.`;
  else if (!eleg.elegivel) motivo = eleg.motivo || 'Documento fora do escopo do piloto.';

  if (motivo) {
    conteudo?.classList.add('hidden');
    if (bloqueio) {
      bloqueio.classList.remove('hidden');
      bloqueio.textContent = motivo;
    }
    if (sel) sel.disabled = true;
    assinarCarregandoChaves = false;
    atualizarBotaoAssinar();
    return;
  }

  const chaves = (await listarChavesLocaisDoUsuario()).filter((k) => k.ativaLocal);
  if (seq !== assinarDialogSeq || !dialog.open) return;

  if (sel) {
    if (chaves.length === 0) {
      sel.innerHTML = '<option value="">Nenhuma chave ativa neste navegador — cadastre uma chave</option>';
      sel.disabled = true;
    } else {
      sel.innerHTML = chaves
        .map((k) => `<option value="${escapeHtml(k.keyId)}">${escapeHtml(k.usoEscopo)} · ${escapeHtml(k.keyId.slice(0, 8))}</option>`)
        .join('');
      sel.disabled = false;
    }
  }
  assinarCarregandoChaves = false;
  atualizarBotaoAssinar();
}
