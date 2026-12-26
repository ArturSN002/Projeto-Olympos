/**
 * Hub Olympos V5.9 — Modais de Perfil Próprio, Diretório de Usuários, Contadores, Memórias e Boletim
 */
import { escapeHtml, showToast } from './navigationShell';
import { redactSensitiveText } from './consoleSecurity';
import { closeModal, openModal } from './modalManager';
import { getJwtToken } from '../services/gasApi';
import {
  authState,
  aplicarSessaoNaInterface,
  decodificarAalJwt_,
  isModerador,
  obterLabelPerfilOrganico,
  obterRoleIdSessao,
  podeEditarMemorias,
  solicitarLogin
} from './authBootstrap';

let activeMemoriaEditando: Record<string, any> | null = null;

export function carregarConfiguracaoBoletimEmails(): void {
  let salvo = '';
  try {
    salvo = localStorage.getItem('olympos_boletim_emails') || '';
  } catch {
    salvo = '';
  }
  const inCfg = document.getElementById('configBoletimEmailInput') as HTMLTextAreaElement | null;
  const inDiario = document.getElementById('diarioBoletimEmailInput') as HTMLInputElement | null;
  if (inCfg && !inCfg.value) inCfg.value = salvo;
  if (inDiario && !inDiario.value) inDiario.value = salvo;

  if ((!inCfg && !inDiario) || authState.mfaFlowActive) return;

  const token = getJwtToken();
  const roleId = authState.currentUserSession ? obterRoleIdSessao(authState.currentUserSession) : 'VISITANTE';
  if (!authState.currentUserSession || roleId === 'VISITANTE' || !token) return;
  if ((roleId === 'MODERADOR' || roleId === 'ADMIN_GABINETE') && decodificarAalJwt_(token) !== 'aal2') return;

  if (window.OlymposApi && typeof window.OlymposApi.chamar === 'function') {
    window.OlymposApi.chamar('prometheus_get_config', {}, (res: any) => {
      if (res && res.destinatarios) {
        try {
          localStorage.setItem('olympos_boletim_emails', res.destinatarios);
        } catch {
          /* armazenamento indisponível */
        }
        if (inCfg) inCfg.value = res.destinatarios;
        if (inDiario) inDiario.value = res.destinatarios;
      }
    });
  }
}

export function salvarBoletimEmails(emails: string): void {
  const clean = String(emails || '').trim();
  try {
    localStorage.setItem('olympos_boletim_emails', clean);
  } catch {
    /* armazenamento indisponível */
  }
  const inCfg = document.getElementById('configBoletimEmailInput') as HTMLTextAreaElement | null;
  const inDiario = document.getElementById('diarioBoletimEmailInput') as HTMLInputElement | null;
  if (inCfg) inCfg.value = clean;
  if (inDiario) inDiario.value = clean;

  const fbCfg = document.getElementById('configBoletimEmailFeedback');
  const fbDiario = document.getElementById('diarioBoletimEmailFeedback');
  if (fbCfg) {
    fbCfg.textContent = 'Gravando destinatários...';
    fbCfg.style.display = 'block';
  }
  if (fbDiario) {
    fbDiario.textContent = 'Gravando destinatários...';
    fbDiario.style.display = 'block';
  }

  if (window.OlymposApi && typeof window.OlymposApi.chamar === 'function') {
    window.OlymposApi.chamar(
      'prometheus_config_emails',
      { destinatarios: clean },
      (res: any) => {
        const msg = (res && res.mensagem) || 'Destinatários do boletim gravados com sucesso!';
        const okIcon = window.OlymposIcons
          ? window.OlymposIcons.inline
            ? window.OlymposIcons.inline('check')
            : `<span class="svg-icon-inline">${window.OlymposIcons.ui('check')}</span>`
          : '';
        if (fbCfg) fbCfg.innerHTML = okIcon + ' ' + escapeHtml(msg);
        if (fbDiario) fbDiario.innerHTML = okIcon + ' ' + escapeHtml(msg);
        showToast(msg);
      },
      () => {
        const warnIcon = window.OlymposIcons
          ? window.OlymposIcons.inline
            ? window.OlymposIcons.inline('alertTriangle')
            : `<span class="svg-icon-inline">${window.OlymposIcons.ui('alertTriangle')}</span>`
          : '';
        if (fbCfg) fbCfg.innerHTML = warnIcon + ' Salvo localmente no navegador (pendente sync com servidor).';
        if (fbDiario) fbDiario.innerHTML = warnIcon + ' Salvo localmente no navegador.';
        showToast('Destinatários salvos localmente.');
      }
    );
  } else {
    showToast('Destinatários gravados no armazenamento local.');
  }
}

export async function testarEnvioBoletim(): Promise<void> {
  const inCfg = document.getElementById('configBoletimEmailInput') as HTMLTextAreaElement | null;
  const enderecos = [...new Set((inCfg?.value || '').split(/[,;\n]+/).map(v => v.trim()).filter(Boolean))];
  if (!enderecos.length || enderecos.some(v => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v))) {
    showToast('Confira os endereços de e-mail antes de enviar o teste.', true);
    inCfg?.focus();
    return;
  }
  const emails = enderecos.join(', ');
  if (!await window.OlymposDialog?.confirmarAcao?.({
    title: 'Conferir destinatários',
    message: 'Enviar o boletim de teste para ' + emails + '?',
    confirmLabel: 'Enviar teste'
  })) return;
  showToast('Enviando boletim de teste…');
  if (window.OlymposApi && typeof window.OlymposApi.chamar === 'function') {
    window.OlymposApi.chamar(
      'prometheus_test_email',
      { destinatarios: emails },
      (res: any) => {
        const confirmado = res?.ok === true;
        showToast(res?.mensagem || (confirmado ? 'Envio de teste confirmado.' : 'Não foi possível confirmar o envio.'), !confirmado);
      },
      (err: any) => {
        showToast('Falha no teste: ' + (err?.message || ''), true);
      }
    );
  }
}

export async function abrirModalContadores(): Promise<void> {
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('contadores');
  }
  const modal = document.getElementById('contadoresModal');
  if (modal) openModal(modal);
}

export function salvarContadoresMd(): void {
  const ofVal = (document.getElementById('inputProximoOficioMd') as HTMLInputElement | null)?.value.trim() || '';
  const ptVal = (document.getElementById('inputProximaPortariaMd') as HTMLInputElement | null)?.value.trim() || '';
  const sigVal = (document.getElementById('inputSignatarioMd') as HTMLInputElement | null)?.value.trim() || '';
  const motVal =
    (document.getElementById('inputMotivoAjusteMd') as HTMLInputElement | null)?.value.trim() || 'Ajuste manual pelo Hub Olympos';
  const btn = document.getElementById('saveContadoresMdBtn') as HTMLButtonElement | null;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Gravando...';
  }

  window.OlymposApi.chamar(
    'atualizar_contador_md',
    {
      tipo: 'GERAL',
      novo_valor: {
        proximoOficio2026: parseInt(ofVal, 10),
        proximaPortaria2026: parseInt(ptVal, 10),
        signatarioTitular: sigVal
      },
      motivo: motVal
    },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Gravar Numeração';
      }
      if (res && res.ok) {
        showToast('Numeração oficial atualizada em _memoria_apolo.md!');
        closeModal(document.getElementById('contadoresModal'));
        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      } else {
        showToast((res && res.mensagem) || 'Falha ao atualizar numeração.', true);
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Gravar Numeração';
      }
      showToast('Erro ao salvar: ' + (err?.message || ''), true);
    }
  );
}

function atualizarContadorLinhasModal(ta: HTMLTextAreaElement | null): void {
  const counter = document.getElementById('modalLineCounter');
  if (!counter || !ta) return;
  const l = ta.value.split('\n').length;
  counter.textContent = l + ' / 60 linhas';
  counter.className = 'pill-badge ' + (l > 55 ? 'pill-red' : 'pill-gold');
}

export function recarregarMemoriaModalAoVivo(silencioso?: boolean): void {
  if (!activeMemoriaEditando || !window.OlymposApi || typeof window.OlymposApi.lerMemoria !== 'function') return;
  const alvoArq = activeMemoriaEditando.arquivo;
  const alvoIdentificador = activeMemoriaEditando.id || alvoArq;
  const reloadBtn = document.getElementById('reloadMemoriaBtn') as HTMLButtonElement | null;
  if (!silencioso && reloadBtn) {
    reloadBtn.disabled = true;
    reloadBtn.textContent = 'Sincronizando...';
  }

  window.OlymposApi.lerMemoria(
    alvoIdentificador,
    (res: any) => {
      if (!silencioso && reloadBtn) {
        reloadBtn.disabled = false;
        reloadBtn.textContent = 'Recarregar do Docs';
      }
      const mem = (res && res.memoria) || (res && res.data && res.data.memoria);
      if (!mem || !mem.conteudoCompleto) {
        if (!silencioso) {
          showToast((res && res.mensagem) || 'Não foi possível obter conteúdo atualizado do Google Docs.', true);
        }
        return;
      }
      if (!activeMemoriaEditando || activeMemoriaEditando.arquivo !== alvoArq) return;
      if (!silencioso && window.OLYMPOS_MEMORIAS_CATALOGO) {
        window.OLYMPOS_MEMORIAS_CATALOGO.removerEdicaoLocal(alvoArq);
      }
      activeMemoriaEditando.conteudoCompleto = mem.conteudoCompleto;
      if (mem.id) activeMemoriaEditando.id = mem.id;
      if (mem.url) activeMemoriaEditando.url = mem.url;

      const ta = document.getElementById('modalMemoriaTextarea') as HTMLTextAreaElement | null;
      if (ta) {
        ta.value = mem.conteudoCompleto;
        atualizarContadorLinhasModal(ta);
      }
      if (!silencioso) showToast('Memória sincronizada diretamente do Google Docs!');
    },
    (err: any) => {
      if (!silencioso && reloadBtn) {
        reloadBtn.disabled = false;
        reloadBtn.textContent = 'Recarregar do Docs';
        showToast('Falha ao ler Google Docs: ' + ((err && err.message) || 'gateway indisponível'), true);
      }
    }
  );
}

export async function limparPendenciasMemoriaModal(): Promise<void> {
  if (!activeMemoriaEditando) return;
  if (!podeEditarMemorias()) {
    showToast('Seu perfil possui acesso somente leitura às memórias institucionais.', true);
    return;
  }
  const nome = activeMemoriaEditando.deus || activeMemoriaEditando.nome || activeMemoriaEditando.arquivo;
  const confirma =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Higienizar Caixa de Entrada',
          message: `Deseja limpar a Caixa de Entrada e Pendências Concluídas de ${nome} no Google Docs?`,
          confirmLabel: 'Limpar pendências',
          danger: true
        })
      : false;
  if (!confirma) return;

  if (!window.OlymposApi || typeof window.OlymposApi.limparMemoria !== 'function') {
    showToast('Serviço de limpeza de memória indisponível.', true);
    return;
  }

  const arq = activeMemoriaEditando.arquivo;
  const clearBtn = document.getElementById('clearMemoriaBtn') as HTMLButtonElement | null;
  if (clearBtn) {
    clearBtn.disabled = true;
    clearBtn.textContent = 'Higienizando...';
  }

  window.OlymposApi.limparMemoria(
    activeMemoriaEditando.id || arq,
    (res: any) => {
      if (clearBtn) {
        clearBtn.disabled = false;
        clearBtn.textContent = 'Limpar Caixa/Pendências';
      }
      if (res && res.ok !== false) {
        if (window.OLYMPOS_MEMORIAS_CATALOGO) {
          window.OLYMPOS_MEMORIAS_CATALOGO.removerEdicaoLocal(arq);
        }
        showToast(`Caixa de Entrada e pendências higienizadas no Google Docs de ${nome}!`);
        recarregarMemoriaModalAoVivo(true);
        if (window.OlymposViews && window.OlymposViews.personas) {
          window.OlymposViews.personas.recarregar(true);
        }
      } else {
        showToast((res && res.mensagem) || 'Falha ao higienizar memória.', true);
      }
    },
    (err: any) => {
      if (clearBtn) {
        clearBtn.disabled = false;
        clearBtn.textContent = 'Limpar Caixa/Pendências';
      }
      showToast('Erro ao higienizar memória: ' + ((err && err.message) || 'falha de comunicação'), true);
    }
  );
}

export async function abrirModalMemoria(memoriaObj: Record<string, any>): Promise<void> {
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('memoria');
  }
  let enriched: Record<string, any> = memoriaObj || {};
  if (window.OLYMPOS_MEMORIAS_CATALOGO) {
    const catMeta =
      (enriched.id && window.OLYMPOS_MEMORIAS_CATALOGO.obterPorId(enriched.id)) ||
      window.OLYMPOS_MEMORIAS_CATALOGO.obterPorArquivo(enriched.arquivo || enriched.nome || enriched.deus);
    if (catMeta) {
      enriched = Object.assign({}, catMeta, enriched, {
        id: enriched.id || catMeta.id,
        url: enriched.url || catMeta.url,
        arquivo: enriched.arquivo || catMeta.arquivo,
        dominio: enriched.dominio || catMeta.dominio,
        formato: enriched.formato || catMeta.formato || 'GOOGLE_DOCS'
      });
    }
  }

  activeMemoriaEditando = enriched;
  const nome = enriched.deus || enriched.nome || enriched.arquivo;
  const arq = enriched.arquivo || nome;
  const docId = enriched.id || enriched.driveId || '';
  const docUrl = enriched.url || (docId ? `https://docs.google.com/document/d/${docId}/edit` : '');
  const podeEditar = podeEditarMemorias();

  const titleEl = document.getElementById('modalMemoriaTitle');
  if (titleEl) titleEl.textContent = `${nome} — Google Docs`;

  const subtitleEl = document.getElementById('modalMemoriaSubtitle');
  if (subtitleEl) {
    subtitleEl.textContent = arq + (docId ? ` • ID ${docId}` : '') + (podeEditar ? '' : ' • Somente leitura');
  }

  const openLinkEl = document.getElementById('modalMemoriaOpenDocLink') as HTMLAnchorElement | null;
  if (openLinkEl) {
    if (docUrl) {
      openLinkEl.href = docUrl;
      openLinkEl.classList.remove('hidden');
    } else {
      openLinkEl.removeAttribute('href');
      openLinkEl.classList.add('hidden');
    }
  }

  const btnSave = document.getElementById('saveMemoriaBtn');
  if (btnSave) {
    btnSave.textContent = 'Salvar no Google Docs';
    btnSave.classList.toggle('hidden', !podeEditar);
  }
  const btnClear = document.getElementById('clearMemoriaBtn');
  if (btnClear) btnClear.classList.toggle('hidden', !podeEditar);

  const ta = document.getElementById('modalMemoriaTextarea') as HTMLTextAreaElement | null;
  if (ta) {
    ta.readOnly = !podeEditar;
    let conteudo = enriched.conteudoCompleto || '';
    let temPendenteLocal = false;
    if (window.OLYMPOS_MEMORIAS_CATALOGO && arq) {
      temPendenteLocal = Boolean(window.OLYMPOS_MEMORIAS_CATALOGO.temEdicaoLocalPendente(arq));
      const local = window.OLYMPOS_MEMORIAS_CATALOGO.obterConteudoLocal(arq);
      if (local !== null && local !== undefined) {
        conteudo = local;
      }
    }
    ta.value = conteudo;
    atualizarContadorLinhasModal(ta);
    ta.oninput = () => atualizarContadorLinhasModal(ta);
    const memModal = document.getElementById('memoriaModal');
    if (memModal) openModal(memModal);

    if (!temPendenteLocal && window.OlymposApi && typeof window.OlymposApi.lerMemoria === 'function') {
      recarregarMemoriaModalAoVivo(true);
    }
  }
}

export function salvarMemoriaMd(): void {
  if (!activeMemoriaEditando) return;
  if (!podeEditarMemorias()) {
    showToast('Seu perfil possui acesso somente leitura às memórias institucionais.', true);
    return;
  }
  const ta = document.getElementById('modalMemoriaTextarea') as HTMLTextAreaElement | null;
  const novoConteudo = ta ? ta.value : '';
  const arq = activeMemoriaEditando.arquivo;
  const docId = activeMemoriaEditando.id || activeMemoriaEditando.driveId || '';
  const btn = document.getElementById('saveMemoriaBtn') as HTMLButtonElement | null;

  if (window.OLYMPOS_MEMORIAS_CATALOGO) {
    window.OLYMPOS_MEMORIAS_CATALOGO.salvarLocal(arq, novoConteudo);
  }
  activeMemoriaEditando.conteudoCompleto = novoConteudo;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Sincronizando no Google Docs...';
  }

  window.OlymposApi.salvarMemoria(
    arq,
    novoConteudo,
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Salvar no Google Docs';
      }
      if (res && res.ok) {
        if (window.OLYMPOS_MEMORIAS_CATALOGO) {
          window.OLYMPOS_MEMORIAS_CATALOGO.removerEdicaoLocal(arq);
        }
        showToast(`Memória ${arq} sincronizada com sucesso no Google Docs!`);
        closeModal(document.getElementById('memoriaModal'));
        if (window.OlymposViews && window.OlymposViews.personas) {
          window.OlymposViews.personas.recarregar(true);
        }
        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      } else {
        showToast(
          `Salvo localmente no navegador! Sincronização com o Google Docs pendente (${(res && res.mensagem) || 'offline'}).`,
          false
        );
        closeModal(document.getElementById('memoriaModal'));
        if (window.OlymposViews && window.OlymposViews.personas) {
          window.OlymposViews.personas.recarregar(true);
        }
      }
    },
    () => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Salvar no Google Docs';
      }
      showToast(
        'Salvo localmente no navegador! Sincronização com o Google Docs ocorrerá quando o Gateway estiver online.',
        false
      );
      closeModal(document.getElementById('memoriaModal'));
      if (window.OlymposViews && window.OlymposViews.personas) {
        window.OlymposViews.personas.recarregar(true);
      }
    },
    docId
  );
}

export async function atualizarPerfilProprio(dados?: { full_name?: string; nome?: string; department?: string; departamento?: string }) {
  if (!authState.currentUserSession || !authState.currentUserSession.perfil) {
    throw new Error('Sessão de usuário não autenticada.');
  }

  const opts = dados || {};
  const cleanName = String(opts.full_name !== undefined ? opts.full_name : opts.nome || '').trim();
  const cleanDept = String(opts.department !== undefined ? opts.department : opts.departamento || '').trim();

  if (!cleanName) throw new Error('O nome completo é obrigatório.');

  if (window.OlymposSupabase && typeof window.OlymposSupabase.getSession === 'function') {
    const sbSess = await window.OlymposSupabase.getSession();
    if (sbSess && sbSess.user && typeof window.OlymposSupabase.atualizarPerfilProprio === 'function') {
      const resRemote = await window.OlymposSupabase.atualizarPerfilProprio({
        full_name: cleanName,
        department: cleanDept
      });
      if (resRemote && resRemote.profile) {
        authState.currentUserSession.profile = Object.assign({}, authState.currentUserSession.profile || {}, resRemote.profile);
      }
    }
  }

  authState.currentUserSession.nome = cleanName;
  authState.currentUserSession.department = cleanDept;
  if (authState.currentUserSession.profile) {
    authState.currentUserSession.profile.full_name = cleanName;
    authState.currentUserSession.profile.department = cleanDept;
  }

  try {
    localStorage.removeItem('olympos_session');
    sessionStorage.setItem('olympos_session_rbac', JSON.stringify(authState.currentUserSession));
    if (authState.currentUserSession.profile) {
      sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(authState.currentUserSession.profile));
    }
  } catch {
    // ignore
  }

  aplicarSessaoNaInterface(authState.currentUserSession);

  const cfgUserLabel = document.getElementById('configUserLabel');
  if (cfgUserLabel) cfgUserLabel.textContent = cleanName;

  return {
    ok: true,
    nome: cleanName,
    department: cleanDept,
    session: authState.currentUserSession
  };
}

export async function abrirModalPerfilUsuario(): Promise<void> {
  if (!authState.currentUserSession || !authState.currentUserSession.perfil) {
    solicitarLogin();
    return;
  }

  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('userProfile');
  }

  const modal = document.getElementById('userProfileModal');
  if (!modal) return;

  const roleId = obterRoleIdSessao(authState.currentUserSession);
  const roleLabel = obterLabelPerfilOrganico(roleId, authState.currentUserSession.profile);
  const nomeAtual =
    authState.currentUserSession.nome ||
    (authState.currentUserSession.profile && authState.currentUserSession.profile.full_name) ||
    authState.currentUserSession.usuario ||
    'Operador';
  const emailAtual =
    authState.currentUserSession.usuario ||
    (authState.currentUserSession.user && authState.currentUserSession.user.email) ||
    (authState.currentUserSession.profile && authState.currentUserSession.profile.email) ||
    '--';
  const deptAtual =
    authState.currentUserSession.department ||
    (authState.currentUserSession.profile && authState.currentUserSession.profile.department) ||
    '';

  const partes = String(nomeAtual).split(/\s+/).filter(Boolean);
  const iniciais =
    partes.length >= 2 ? (partes[0][0] + partes[1][0]).toUpperCase() : String(nomeAtual).substring(0, 2).toUpperCase();

  const elAvatar = document.getElementById('profileModalAvatarInitials');
  const elDisplay = document.getElementById('profileModalDisplayName');
  const elEmail = document.getElementById('profileModalEmail');
  const elBadge = document.getElementById('profileModalRoleBadge');
  const inName = document.getElementById('profileInputFullName') as HTMLInputElement | null;
  const inDept = document.getElementById('profileInputDepartment') as HTMLInputElement | null;
  const feedback = document.getElementById('profileModalFeedback');

  if (elAvatar) elAvatar.textContent = iniciais;
  if (elDisplay) elDisplay.textContent = nomeAtual;
  if (elEmail) elEmail.textContent = emailAtual;
  if (elBadge) elBadge.textContent = roleLabel;
  if (inName) inName.value = nomeAtual;
  if (inDept) inDept.value = deptAtual;
  if (feedback) {
    feedback.classList.add('hidden');
    feedback.textContent = '';
  }

  openModal(modal);
  if (inName) inName.focus();
}

export function fecharModalPerfilUsuario(): void {
  const modal = document.getElementById('userProfileModal');
  if (modal) closeModal(modal);
}

export async function handleSalvarPerfilProprio(e?: Event): Promise<void> {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const inName = document.getElementById('profileInputFullName') as HTMLInputElement | null;
  const inDept = document.getElementById('profileInputDepartment') as HTMLInputElement | null;
  const btnSave = document.getElementById('btnSaveUserProfile') as HTMLButtonElement | null;
  const feedback = document.getElementById('profileModalFeedback');

  const fullName = inName ? inName.value.trim() : '';
  const department = inDept ? inDept.value.trim() : '';

  if (!fullName) {
    if (feedback) {
      feedback.textContent = 'O nome completo é obrigatório.';
      feedback.className = 'output-panel output-error';
      feedback.classList.remove('hidden');
    }
    return;
  }

  if (btnSave) {
    btnSave.disabled = true;
    btnSave.textContent = 'Salvando...';
  }

  try {
    await atualizarPerfilProprio({ full_name: fullName, department });

    const elDisplay = document.getElementById('profileModalDisplayName');
    const elAvatar = document.getElementById('profileModalAvatarInitials');
    if (elDisplay) elDisplay.textContent = fullName;
    if (elAvatar) {
      const partes = fullName.split(/\s+/).filter(Boolean);
      elAvatar.textContent = partes.length >= 2 ? (partes[0][0] + partes[1][0]).toUpperCase() : fullName.substring(0, 2).toUpperCase();
    }
    if (feedback) {
      feedback.textContent = 'Dados do perfil atualizados com sucesso!';
      feedback.className = 'output-panel output-success';
      feedback.classList.remove('hidden');
    }
    showToast('Perfil atualizado com sucesso!');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (feedback) {
      feedback.textContent = msg || 'Não foi possível salvar as alterações.';
      feedback.className = 'output-panel output-error';
      feedback.classList.remove('hidden');
    }
    showToast(msg || 'Erro ao atualizar perfil.', true);
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.textContent = 'Salvar Alterações';
    }
  }
}

export async function abrirModalNovoUsuario(prefill?: { setor?: string; cargo?: string }): Promise<void> {
  if (!isModerador(authState.currentUserSession)) {
    showToast('Acesso restrito ao perfil Moderador.', true);
    return;
  }
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('usuarios');
  }
  const modal = document.getElementById('modalNovoUsuario');
  if (modal) {
    if (prefill && typeof prefill === 'object' && prefill.setor) {
      const setorCod = String(prefill.setor).trim().toUpperCase();
      const cargoCod = String(prefill.cargo || 'ENCARREGADO').trim().toUpperCase();
      const selSetor = document.getElementById('novoUsuarioSetor') as HTMLSelectElement | null;
      const selCargo = document.getElementById('novoUsuarioCargoSetor') as HTMLSelectElement | null;
      const selRole = document.getElementById('novoUsuarioRole') as HTMLSelectElement | null;
      const inDepto = document.getElementById('novoUsuarioDepartamento') as HTMLInputElement | null;
      const setorInfo = window.OlymposRbac && window.OlymposRbac.SETORES_MAP ? window.OlymposRbac.SETORES_MAP[setorCod] : null;
      if (selSetor) selSetor.value = setorCod;
      if (selCargo) selCargo.value = cargoCod;
      if (selRole && setorInfo && setorInfo.legacyRole) selRole.value = setorInfo.legacyRole;
      if (inDepto && setorInfo && setorInfo.nome) inDepto.value = setorInfo.nome;
    }
    openModal(modal);
    const inNome = document.getElementById('novoUsuarioNome');
    if (inNome) inNome.focus();
  }
}

export function fecharModalNovoUsuario(): void {
  const modal = document.getElementById('modalNovoUsuario');
  if (modal) closeModal(modal);
  const feedback = document.getElementById('novoUsuarioFeedback');
  if (feedback) {
    feedback.classList.add('hidden');
    feedback.replaceChildren();
  }
}

function csprngIndiceSeguro(maxExclusivo: number): number {
  if (!maxExclusivo || maxExclusivo <= 1) return 0;
  const cryptoObj = window.crypto || window.msCrypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const limiteSemVies = Math.floor(0x100000000 / maxExclusivo) * maxExclusivo;
    const buf = new Uint32Array(1);
    do {
      cryptoObj.getRandomValues(buf);
    } while (buf[0] >= limiteSemVies);
    return buf[0] % maxExclusivo;
  }
  throw new Error('CSPRNG (window.crypto.getRandomValues) indisponível neste navegador.');
}

function gerarSenhaSeguraAleatoria(): string {
  const maiusculas = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const minusculas = 'abcdefghijkmnopqrstuvwxyz';
  const numeros = '23456789';
  const simbolos = '!@#$%&*';
  const todos = maiusculas + minusculas + numeros + simbolos;

  const chars = [
    maiusculas.charAt(csprngIndiceSeguro(maiusculas.length)),
    minusculas.charAt(csprngIndiceSeguro(minusculas.length)),
    numeros.charAt(csprngIndiceSeguro(numeros.length)),
    simbolos.charAt(csprngIndiceSeguro(simbolos.length))
  ];

  for (let i = 4; i < 16; i++) {
    chars.push(todos.charAt(csprngIndiceSeguro(todos.length)));
  }

  for (let j = chars.length - 1; j > 0; j--) {
    const k = csprngIndiceSeguro(j + 1);
    const tmp = chars[j];
    chars[j] = chars[k];
    chars[k] = tmp;
  }
  return chars.join('');
}

export function gerarSenhaParaFormularioNovoUsuario(): void {
  const inSenha = document.getElementById('novoUsuarioSenha') as HTMLInputElement | null;
  if (inSenha) {
    inSenha.value = gerarSenhaSeguraAleatoria();
    inSenha.type = 'text';
    const btnToggle = document.getElementById('btnToggleVisibilidadeSenha');
    if (btnToggle) btnToggle.innerHTML = window.OlymposIcons ? window.OlymposIcons.ui('lock') : '';
    showToast('Senha segura gerada com sucesso!');
  }
}

export function toggleVisibilidadeSenhaNovoUsuario(): void {
  const inSenha = document.getElementById('novoUsuarioSenha') as HTMLInputElement | null;
  const btnToggle = document.getElementById('btnToggleVisibilidadeSenha');
  if (!inSenha) return;
  if (inSenha.type === 'password') {
    inSenha.type = 'text';
    if (btnToggle) btnToggle.innerHTML = window.OlymposIcons ? window.OlymposIcons.ui('lock') : '';
  } else {
    inSenha.type = 'password';
    if (btnToggle) btnToggle.innerHTML = window.OlymposIcons ? window.OlymposIcons.ui('eye') : '';
  }
}

function exibirFeedbackNovoUsuario(msg: string, tipo: 'erro' | 'sucesso' | 'info'): void {
  const fb = document.getElementById('novoUsuarioFeedback');
  if (!fb) return;
  fb.classList.remove('hidden');
  let cor = 'var(--text-primary)';
  if (tipo === 'erro') cor = 'var(--danger, #e53935)';
  else if (tipo === 'sucesso') cor = 'var(--success, #43a047)';
  else if (tipo === 'info') cor = 'var(--accent-gold, #c99738)';
  fb.innerHTML = `<span style="color:${cor}; font-weight:600;">${escapeHtml(msg)}</span>`;
}

export async function handleNovoUsuarioSubmit(e?: Event): Promise<void> {
  if (e && e.preventDefault) e.preventDefault();
  if (!isModerador(authState.currentUserSession)) {
    showToast('Ação restrita ao perfil Moderador.', true);
    return;
  }

  const inNome = document.getElementById('novoUsuarioNome') as HTMLInputElement | null;
  const inEmail = document.getElementById('novoUsuarioEmail') as HTMLInputElement | null;
  const inRole = document.getElementById('novoUsuarioRole') as HTMLSelectElement | null;
  const inSetor = document.getElementById('novoUsuarioSetor') as HTMLSelectElement | null;
  const inCargoSetor = document.getElementById('novoUsuarioCargoSetor') as HTMLSelectElement | null;
  const inDepto = document.getElementById('novoUsuarioDepartamento') as HTMLInputElement | null;
  const inSenha = document.getElementById('novoUsuarioSenha') as HTMLInputElement | null;
  const btnSubmit = document.getElementById('btnSalvarNovoUsuario') as HTMLButtonElement | null;

  const nome = inNome ? inNome.value.trim() : '';
  const email = inEmail ? inEmail.value.trim() : '';
  let setorCodigo = inSetor ? inSetor.value.trim().toUpperCase() : '';
  let cargoSetor = inCargoSetor ? inCargoSetor.value.trim().toUpperCase() : '';
  let papel = inRole ? inRole.value.trim().toUpperCase() : '';

  if (setorCodigo && window.OlymposRbac && window.OlymposRbac.SETORES_MAP && window.OlymposRbac.SETORES_MAP[setorCodigo]) {
    papel = window.OlymposRbac.SETORES_MAP[setorCodigo].legacyRole || papel;
  } else if (!setorCodigo && papel && window.OlymposRbac) {
    setorCodigo = window.OlymposRbac.inferirSetorPorRoleLegado(papel);
    cargoSetor = cargoSetor || window.OlymposRbac.inferirCargoPorRoleLegado(papel);
  }
  cargoSetor = cargoSetor || 'MEMBRO';
  if (papel === 'MODERADOR' || setorCodigo === 'MODERADOR' || cargoSetor === 'MODERADOR') {
    exibirFeedbackNovoUsuario('Governança: existe apenas um usuário Moderador único no sistema.', 'erro');
    return;
  }
  const setorInfo = window.OlymposRbac && window.OlymposRbac.SETORES_MAP ? window.OlymposRbac.SETORES_MAP[setorCodigo] : null;
  const departamento = (inDepto ? inDepto.value.trim() : '') || (setorInfo ? setorInfo.nome : 'Secretaria Municipal de Educacao');
  const senha = inSenha ? inSenha.value.trim() : '';

  if (!nome || !email || !papel || !senha) {
    exibirFeedbackNovoUsuario('Preencha todos os campos obrigatórios (*).', 'erro');
    return;
  }

  if (senha.length < 12) {
    exibirFeedbackNovoUsuario('A senha temporária deve conter no mínimo 12 caracteres.', 'erro');
    return;
  }

  if (window.OlymposPasswordSecurity) {
    const comp = window.OlymposPasswordSecurity.validateComplexity(senha);
    if (!comp.valid) {
      exibirFeedbackNovoUsuario(comp.errors[0] || 'A senha não atende aos critérios mínimos de complexidade.', 'erro');
      return;
    }
    exibirFeedbackNovoUsuario('Verificando credencial contra base de vazamentos (k-Anonymity HIBP)...', 'info');
    const hibp = await window.OlymposPasswordSecurity.checkHaveIBeenPwned(senha);
    if (hibp && (hibp.leaked || hibp.pwned)) {
      const totalOcorrencias = hibp.breachCount || hibp.count || 1;
      exibirFeedbackNovoUsuario(`Esta senha consta em vazamentos públicos (${totalOcorrencias} ocorrências). Gere outra senha segura.`, 'erro');
      return;
    }
  }

  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.textContent = 'Cadastrando...';
  }
  exibirFeedbackNovoUsuario('Provisionando operador no Supabase Auth...', 'info');

  const payload = {
    nome,
    email,
    role: papel,
    setorCodigo,
    cargoSetor,
    departamento,
    senhaTemporaria: senha
  };

  try {
    const res = await window.OlymposApi.criarUsuario(payload);
    if (res && res.ok) {
      exibirFeedbackNovoUsuario(res.mensagem || 'Usuário cadastrado com sucesso!', 'sucesso');
      showToast(`Usuário ${email} cadastrado com sucesso!`);
      const form = document.getElementById('formNovoUsuario') as HTMLFormElement | null;
      if (form) form.reset();
      if (window.OlymposViews && window.OlymposViews.configuracoes && typeof window.OlymposViews.configuracoes.carregarUsuarios === 'function') {
        window.OlymposViews.configuracoes.carregarUsuarios();
      }
      window.dispatchEvent(new CustomEvent('olympos:usuarios-atualizados', { detail: { email, setorCodigo, cargoSetor } }));
      setTimeout(() => {
        fecharModalNovoUsuario();
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = 'Criar Usuário';
        }
      }, 1500);
    } else {
      exibirFeedbackNovoUsuario((res && res.mensagem) || 'Falha ao cadastrar usuário.', 'erro');
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = 'Criar Usuário';
      }
    }
  } catch (err) {
    console.error('[handleNovoUsuarioSubmit] Erro:', redactSensitiveText(err instanceof Error ? err.message : String(err)));
    const msg = err instanceof Error ? err.message : 'Falha de rede.';
    exibirFeedbackNovoUsuario('Erro de comunicação: ' + msg, 'erro');
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.textContent = 'Criar Usuário';
    }
  }
}

export const OlymposUserDirectory = {
  carregarConfiguracaoBoletimEmails,
  salvarBoletimEmails,
  testarEnvioBoletim,
  abrirModalContadores,
  salvarContadoresMd,
  abrirModalMemoria,
  recarregarMemoriaModalAoVivo,
  limparPendenciasMemoriaModal,
  salvarMemoriaMd,
  atualizarPerfilProprio,
  abrirModalPerfilUsuario,
  fecharModalPerfilUsuario,
  handleSalvarPerfilProprio,
  abrirModalNovoUsuario,
  fecharModalNovoUsuario,
  gerarSenhaParaFormularioNovoUsuario,
  toggleVisibilidadeSenhaNovoUsuario,
  handleNovoUsuarioSubmit
};

if (typeof window !== 'undefined') {
  window.OlymposUserDirectory = OlymposUserDirectory;
}
