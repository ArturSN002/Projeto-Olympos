/**
 * Widget público guiado do Atendimento Oficial da SMEB em `#comunidade`.
 *
 * Garantias:
 *   - Carregado somente quando `isAtendimentoPublicoAtivo()` é true (inativo no Hub publicado).
 *   - Envia POST anônimo com `{"mensagem":"..."}` sem sessão, query, chave ou dados do perfil.
 *   - Renderiza `resposta` exclusivamente como texto (`textContent`, `pre-wrap`).
 *   - Nunca grava consultas em localStorage, sessionStorage, IndexedDB, histórico ou SW.
 *   - Em 429, respeita `Retry-After` desabilitando envio e atalhos até zerar.
 */

import {
  ATENDIMENTO_MAX_CHARS,
  consultarAtendimentoPublico,
  INTENCAO_LABELS,
  montarComandoGuiado,
  type ModoComandoGuiado,
} from '../f20AtendimentoContratos';

let activeContainerId = '';
let consultaSeq = 0;
let consultaAbort: AbortController | null = null;
let retryTimer: number | null = null;
let emEsperaCota = false;

function pararRetryTimer(): void {
  if (retryTimer !== null) {
    window.clearInterval(retryTimer);
    retryTimer = null;
  }
  emEsperaCota = false;
}

function getWidgetRoot(): HTMLElement | null {
  return activeContainerId ? document.getElementById(activeContainerId) : null;
}

function setControlesDesabilitados(desabilitado: boolean): void {
  const root = getWidgetRoot();
  if (!root) return;
  root.querySelectorAll<HTMLButtonElement>('button[data-atend-action], #btnAtendimentoEnviar').forEach((btn) => {
    btn.disabled = desabilitado;
  });
}

function setBanner(
  texto: string,
  tom: 'info' | 'ok' | 'warn' | 'error' = 'info',
  alerta = false,
): void {
  const banner = document.getElementById('atendimentoStatusBanner');
  if (!banner) return;
  if (!texto) {
    banner.className = 'f20-status-banner hidden';
    banner.textContent = '';
    banner.setAttribute('role', 'status');
    return;
  }
  banner.className = `f20-status-banner${tom !== 'info' ? ` is-${tom}` : ''}`;
  banner.setAttribute('role', alerta ? 'alert' : 'status');
  banner.setAttribute('aria-live', alerta ? 'assertive' : 'polite');
  banner.textContent = texto;
}

function exibirResposta(rotulo: string, texto: string, focar = true): void {
  const wrap = document.getElementById('atendimentoRespostaWrap');
  const meta = document.getElementById('atendimentoRespostaMeta');
  const pre = document.getElementById('atendimentoRespostaTexto');
  if (!wrap || !meta || !pre) return;

  meta.textContent = rotulo;
  pre.textContent = texto;
  wrap.classList.remove('hidden');
  if (focar) {
    pre.focus();
  }
}

function limparResposta(): void {
  const wrap = document.getElementById('atendimentoRespostaWrap');
  const meta = document.getElementById('atendimentoRespostaMeta');
  const pre = document.getElementById('atendimentoRespostaTexto');
  if (meta) meta.textContent = '';
  if (pre) pre.textContent = '';
  wrap?.classList.add('hidden');
}

export function limparEstadoWidgetAtendimentoPublico(): void {
  consultaSeq++;
  pararRetryTimer();
  if (consultaAbort) {
    consultaAbort.abort();
    consultaAbort = null;
  }
  setControlesDesabilitados(false);
  limparResposta();
  setBanner('', 'info', false);
  const input = document.getElementById('atendimentoComandoInput') as HTMLInputElement | null;
  if (input) input.value = '';
  const codeInput = document.getElementById('atendimentoCodigoInput') as HTMLInputElement | null;
  if (codeInput) codeInput.value = '';
}

function iniciarContagemRetry(segundos: number): void {
  pararRetryTimer();
  emEsperaCota = true;
  setControlesDesabilitados(true);
  let restante = Math.max(1, segundos);

  const tick = () => {
    if (restante <= 0) {
      pararRetryTimer();
      setControlesDesabilitados(false);
      setBanner('Limite temporário encerrado. Você já pode consultar novamente.', 'warn', false);
      return;
    }
    setBanner(
      `Muitas consultas em sequência. Aguarde ${restante}s para enviar uma nova consulta.`,
      'warn',
      true,
    );
    restante--;
  };

  tick();
  retryTimer = window.setInterval(tick, 1000);
}

async function enviarMensagem(mensagem: string): Promise<void> {
  if (emEsperaCota) return;
  if (consultaAbort) {
    consultaAbort.abort();
    consultaAbort = null;
  }
  const seq = ++consultaSeq;
  const ctrl = new AbortController();
  consultaAbort = ctrl;

  setControlesDesabilitados(true);
  setBanner('Consultando atendimento oficial...', 'info', false);

  const res = await consultarAtendimentoPublico({ mensagem, signal: ctrl.signal });
  if (seq !== consultaSeq) return;
  consultaAbort = null;

  if (!res.ok) {
    if (res.abortado) return;
    if (res.status === 429) {
      limparResposta();
      iniciarContagemRetry(res.retryAfterSeconds || 60);
      return;
    }
    setControlesDesabilitados(false);
    if (res.status === 503) {
      limparResposta();
    }
    setBanner(res.mensagem, res.codigo === 'ENTRADA_INVALIDA' ? 'warn' : 'error', true);
    return;
  }

  setControlesDesabilitados(false);
  const rotulo = `Resultado · ${INTENCAO_LABELS[res.intencao]}`;
  exibirResposta(rotulo, res.resposta, true);
  if (res.intencao === 'NAO_RECONHECIDA') {
    setBanner('Comando não reconhecido. Veja o menu de opções oficiais abaixo.', 'warn', false);
  } else {
    setBanner('Resposta recebida do atendimento oficial.', 'ok', false);
  }
}

function atualizarCampoGuiado(modo: ModoComandoGuiado): void {
  const wrap = document.getElementById('atendimentoGuiaCodigoWrap');
  const label = document.getElementById('atendimentoCodigoLabel');
  const input = document.getElementById('atendimentoCodigoInput') as HTMLInputElement | null;
  const hint = document.getElementById('atendimentoCodigoHint');
  const btn = document.getElementById('btnAtendimentoEnviarCodigo') as HTMLButtonElement | null;
  if (!wrap || !label || !input || !hint || !btn) return;

  input.value = '';
  btn.dataset.atendMode = modo;

  if (modo === 'MENU' || modo === 'TRANSPORTE') {
    wrap.classList.add('hidden');
    return;
  }

  wrap.classList.remove('hidden');
  switch (modo) {
    case 'ESCOLAS':
      label.textContent = 'Código INEP da escola (8 dígitos, opcional)';
      input.setAttribute('inputmode', 'numeric');
      input.maxLength = 8;
      input.placeholder = 'Ex.: 01000001 (deixe vazio para matrículas)';
      hint.textContent = 'O zero à esquerda é preservado. Deixe vazio para consultar os períodos de matrícula.';
      break;
    case 'AUTENTICIDADE_ATO':
      label.textContent = 'Código de verificação do ato (UUID)';
      input.setAttribute('inputmode', 'text');
      input.maxLength = 36;
      input.placeholder = 'Ex.: 11111111-2222-4333-8444-555555555555';
      hint.textContent = 'Assinatura de ato conferida indica validação do registro; para conferir o arquivo, valide o PDF no Hub.';
      break;
    case 'AUTENTICIDADE_CERTIFICADO':
      label.textContent = 'Identificador do certificado (SMEB-FORM)';
      input.setAttribute('inputmode', 'text');
      input.maxLength = 42;
      input.placeholder = 'Ex.: SMEB-FORM- seguido de 32 caracteres hexadecimais';
      hint.textContent = 'Cadastro de certificado localizado confirma o registro, mas não substitui a conferência do QR no documento.';
      break;
    case 'DIARIO':
      label.textContent = 'Código FEMURN (8 caracteres hexadecimais, opcional)';
      input.setAttribute('inputmode', 'text');
      input.maxLength = 8;
      input.placeholder = 'Ex.: ABCDEF12 (deixe vazio para últimas)';
      hint.textContent = 'Deixe vazio para consultar as publicações mais recentes da SMEB.';
      break;
    case 'PROTOCOLO':
      label.textContent = 'Número do protocolo de pendência';
      input.setAttribute('inputmode', 'text');
      input.maxLength = 25;
      input.placeholder = 'Ex.: PEND-2026-100001-123';
      hint.textContent = 'Retorna apenas a situação do protocolo, sem expor anexos ou dados pessoais.';
      break;
  }
}

export function mountWidgetAtendimentoPublico(containerId: string): void {
  const root = document.getElementById(containerId);
  if (!root) return;
  activeContainerId = containerId;
  root.classList.remove('hidden');

  if (root.dataset.atendMounted === '1') {
    limparEstadoWidgetAtendimentoPublico();
    return;
  }
  root.dataset.atendMounted = '1';

  root.innerHTML =
    '<section class="f20-atendimento-card" aria-labelledby="atendimentoPublicoTitulo">' +
      '<div class="f20-atendimento-head">' +
        '<div>' +
          '<span class="f20-badge f20-badge--info">Simulação controlada · Atendimento público</span>' +
          '<h3 id="atendimentoPublicoTitulo" class="f20-atendimento-title">Atendimento oficial da SMEB</h3>' +
          '<p class="f20-note">Consultas guiadas sem login e sem uso de IA. Não envie dados pessoais, CPF, telefone ou arquivos. As consultas não ficam salvas no navegador.</p>' +
        '</div>' +
      '</div>' +

      '<div class="f20-atendimento-shortcuts" role="group" aria-label="Atalhos do atendimento oficial">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="MENU">Menu</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="ESCOLAS">1 · Escolas e matrículas</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="AUTENTICIDADE_ATO">2 · Ato (UUID)</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="AUTENTICIDADE_CERTIFICADO">2 · Certificado (SMEB-FORM)</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="TRANSPORTE">3 · Transporte</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="DIARIO">4 · Diário Oficial</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-atend-action="PROTOCOLO">/status · Protocolo</button>' +
      '</div>' +

      '<div id="atendimentoGuiaCodigoWrap" class="f20-atendimento-guide hidden">' +
        '<div class="f20-field">' +
          '<label id="atendimentoCodigoLabel" for="atendimentoCodigoInput">Código de consulta</label>' +
          '<div class="f20-atendimento-input-row">' +
            '<input type="text" id="atendimentoCodigoInput" class="input-clean f20-mono" autocomplete="off" spellcheck="false" />' +
            '<button type="button" id="btnAtendimentoEnviarCodigo" class="btn btn-primary btn-sm" data-atend-action="ENVIAR_CODIGO" data-atend-mode="ESCOLAS">Consultar código</button>' +
          '</div>' +
          '<p id="atendimentoCodigoHint" class="f20-note"></p>' +
        '</div>' +
      '</div>' +

      `<form id="atendimentoComandoForm" class="f20-field" novalidate>` +
        '<label for="atendimentoComandoInput">Comando direto (até 128 caracteres)</label>' +
        '<div class="f20-atendimento-input-row">' +
          `<input type="text" id="atendimentoComandoInput" class="input-clean f20-mono" maxlength="${ATENDIMENTO_MAX_CHARS}" placeholder="Ex.: menu, 1 01000001 ou /status PEND-2026-100001-123" autocomplete="off" spellcheck="false" />` +
          '<button type="submit" id="btnAtendimentoEnviar" class="btn btn-primary btn-sm">Enviar</button>' +
        '</div>' +
      '</form>' +

      '<div id="atendimentoStatusBanner" class="f20-status-banner hidden" role="status" aria-live="polite"></div>' +

      '<div id="atendimentoRespostaWrap" class="f20-atendimento-response hidden">' +
        '<div id="atendimentoRespostaMeta" class="f20-atendimento-response-meta"></div>' +
        '<pre id="atendimentoRespostaTexto" class="f20-atendimento-response-text" tabindex="-1"></pre>' +
      '</div>' +
    '</section>';

  root.querySelectorAll<HTMLButtonElement>('button[data-atend-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.atendAction || '';
      if (action === 'ENVIAR_CODIGO') {
        const modo = (btn.dataset.atendMode || 'ESCOLAS') as ModoComandoGuiado;
        const codeVal = (document.getElementById('atendimentoCodigoInput') as HTMLInputElement | null)?.value || '';
        const built = montarComandoGuiado(modo, codeVal);
        if (!built.ok) {
          setBanner(built.erro, 'warn', true);
          return;
        }
        const cmdInput = document.getElementById('atendimentoComandoInput') as HTMLInputElement | null;
        if (cmdInput) cmdInput.value = built.mensagem;
        void enviarMensagem(built.mensagem);
        return;
      }

      const modo = action as ModoComandoGuiado;
      atualizarCampoGuiado(modo);
      if (modo === 'MENU' || modo === 'TRANSPORTE') {
        const built = montarComandoGuiado(modo);
        if (built.ok) {
          const cmdInput = document.getElementById('atendimentoComandoInput') as HTMLInputElement | null;
          if (cmdInput) cmdInput.value = built.mensagem;
          void enviarMensagem(built.mensagem);
        }
      } else if (modo === 'ESCOLAS' || modo === 'DIARIO') {
        document.getElementById('atendimentoCodigoInput')?.focus();
        setBanner(
          modo === 'ESCOLAS'
            ? 'Informe o INEP de 8 dígitos ou clique em Consultar código com o campo vazio para ver matrículas.'
            : 'Informe o código FEMURN de 8 dígitos ou clique em Consultar código com o campo vazio para ver publicações.',
          'info',
          false,
        );
      } else {
        document.getElementById('atendimentoCodigoInput')?.focus();
        setBanner('Preencha o código solicitado acima e clique em Consultar código.', 'info', false);
      }
    });
  });

  document.getElementById('atendimentoComandoForm')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = (document.getElementById('atendimentoComandoInput') as HTMLInputElement | null)?.value || '';
    void enviarMensagem(val);
  });
}
