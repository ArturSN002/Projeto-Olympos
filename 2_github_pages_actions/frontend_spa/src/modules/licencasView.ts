/**
 * Hub Olympos V5.9 — Página Modular 4: Cadastro Direto de Licenças no Hub
 */
import { applyInputMasks } from '../core/inputMasks';

function configurarDataInicial(): void {
  const dt = document.getElementById('licDataInicioInput') as HTMLInputElement | null;
  if (dt && !dt.value) {
    dt.value = new Date().toISOString().split('T')[0];
    autoCalcularTermino();
  }
}

function autoCalcularTermino(): void {
  const modEl = document.getElementById('licModalidadeSelect') as HTMLSelectElement | null;
  const dtInicioEl = document.getElementById('licDataInicioInput') as HTMLInputElement | null;
  const dtTerminoInput = document.getElementById('licDataTerminoInput') as HTMLInputElement | null;
  if (!modEl || !dtInicioEl || !dtTerminoInput) return;

  const mod = modEl.value;
  const dtInicioVal = dtInicioEl.value;
  const duracao = document.getElementById('licDuracao');
  const automatico = mod === 'PREMIO' || mod === 'NAO_REMUNERADA';
  dtTerminoInput.readOnly = automatico;
  if (duracao) duracao.textContent = automatico ? 'Preencha o início e a duração.' : 'Informe a data de término.';
  if (automatico) dtTerminoInput.value = '';
  if (!dtInicioVal) return;

  if (mod === 'PREMIO') {
    const d = new Date(dtInicioVal + 'T12:00:00');
    d.setDate(d.getDate() + 89);
    if (duracao) duracao.textContent = '90 dias, incluindo a data inicial.';
    dtTerminoInput.value = d.toISOString().split('T')[0];
  } else if (mod === 'NAO_REMUNERADA') {
    const anosEl = document.getElementById('licAnosInput') as HTMLInputElement | null;
    const anos = parseInt(anosEl ? anosEl.value : '', 10);
    if (!isNaN(anos) && anos > 0) {
      const d = new Date(dtInicioVal + 'T12:00:00');
      d.setFullYear(d.getFullYear() + anos);
      if (duracao) duracao.textContent = anos === 1 ? '1 ano' : `${anos} anos`;
      d.setDate(d.getDate() - 1);
      dtTerminoInput.value = d.toISOString().split('T')[0];
    }
  }
}

function alternarCamposPorModalidade(): void {
  const modEl = document.getElementById('licModalidadeSelect') as HTMLSelectElement | null;
  if (!modEl) return;
  const mod = modEl.value;
  const toggle = (id: string, show: boolean) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !show);
  };

  const isAnulacao = mod === 'ANULACAO';
  toggle('grpLicNome', !isAnulacao);
  toggle('grpLicMatricula', !isAnulacao);
  toggle('grpLicCargo', !isAnulacao);
  toggle('grpLicDataInicio', !isAnulacao);
  toggle('grpLicDataTermino', !isAnulacao);

  toggle('grpLicPeriodoAquisitivo', mod === 'PREMIO');
  toggle('grpLicAnosAfastados', mod === 'NAO_REMUNERADA');
  toggle('grpLicPortariaAnular', isAnulacao);
  toggle('grpLicParecer', isAnulacao);

  autoCalcularTermino();
}

function handleSalvarLicenca(): void {
  const mod = (document.getElementById('licModalidadeSelect') as HTMLSelectElement | null)?.value || '';
  const nome = (document.getElementById('licNomeInput') as HTMLInputElement | null)?.value.trim() || '';
  const matricula = (document.getElementById('licMatriculaInput') as HTMLInputElement | null)?.value.trim() || '';
  const cargo = (document.getElementById('licCargoInput') as HTMLInputElement | null)?.value.trim() || '';
  const portariaAnular = (document.getElementById('licPortariaAnularInput') as HTMLInputElement | null)?.value.trim() || '';
  const parecer = (document.getElementById('licParecerInput') as HTMLInputElement | null)?.value.trim() || '';
  const btn = document.getElementById('btnSalvarLicenca') as HTMLButtonElement | null;
  const outBox = document.getElementById('licencaOutputFeedback');

  if (mod === 'ANULACAO') {
    if (!portariaAnular || !parecer) {
      window.OlymposApp.showToast('Informe a Portaria a Anular e o Parecer Jurídico.', true);
      return;
    }
  } else if (!nome || !matricula || !cargo) {
    window.OlymposApp.showToast('Preencha Nome Completo, Matrícula e Cargo Funcional.', true);
    return;
  }

  const payload = {
    tipoLicenca: mod,
    nome,
    matricula,
    cargo,
    periodoAquisitivo: (document.getElementById('licPeriodoInput') as HTMLInputElement | null)?.value.trim() || '',
    anosAfastados: (document.getElementById('licAnosInput') as HTMLInputElement | null)?.value.trim() || '',
    portariaAnular,
    parecer,
    dataInicio: (document.getElementById('licDataInicioInput') as HTMLInputElement | null)?.value || '',
    dataTermino: (document.getElementById('licDataTerminoInput') as HTMLInputElement | null)?.value || '',
    numPortaria: (document.getElementById('licNumPortariaInput') as HTMLInputElement | null)?.value.trim() || 'AUTO',
    republicacao: (document.getElementById('licRepublicadoCheck') as HTMLInputElement | null)?.checked ? 'SIM' : 'NÃO',
    retroativo: (document.getElementById('licRetroativoCheck') as HTMLInputElement | null)?.checked ? 'SIM' : 'NÃO',
    gerarDocumentoAgora: Boolean((document.getElementById('licGerarAgoraCheck') as HTMLInputElement | null)?.checked)
  };

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Gravando na planilha e gerando ato...';
  }
  outBox?.classList.add('hidden');

  window.OlymposApi.chamar(
    'licenca_cadastrar',
    payload,
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Registrar Licença e Gerar Ato';
      }

      if (res && res.ok) {
        window.OlymposApp.showToast(res.mensagem || 'Licença registrada com sucesso!');
        const checkSvg = window.OlymposIcons ? window.OlymposIcons.ui('check') : '✓';
        const urlDoc = res.urlArquivo || res.urlDocumento || '';
        const urlPlan =
          res.planilhaUrl || 'https://docs.google.com/spreadsheets/d/1agqeKFfubxvmdq2oND3ndykU2037NIuOXBOHVSLS9oc/edit';

        if (outBox) {
          outBox.innerHTML =
            '<div class="job-result-header">' +
            `<div class="job-result-title"><span class="job-done-badge">${checkSvg}</span>` +
            `<span>Finalização Confirmada — ${window.OlymposApp.escapeHtml(res.servidor || nome || 'Anulação ' + portariaAnular)}</span></div>` +
            `<a href="${window.OlymposApp.escapeHtml(urlPlan)}" target="_blank" rel="noopener" class="folder-chip">Abrir Planilha de Licenças ↗</a>` +
            '</div>' +
            `<div style="font-size: 13.5px; color: var(--text-secondary);">${window.OlymposApp.escapeHtml(res.mensagem || 'Registro gravado na planilha oficial.')}</div>` +
            '<div class="job-links-list" id="licencaGeneratedLinks"></div>';
          outBox.classList.remove('hidden');
        }

        const listaArquivos = urlDoc
          ? [
              {
                titulo: `Portaria de Licença Nº ${res.numeroPortaria || '--'}/2026`,
                identificador: res.servidor || nome,
                detalhe: res.dataTermino ? 'Término calculado: ' + res.dataTermino : 'Aba ' + (res.aba || ''),
                url: urlDoc
              }
            ]
          : [
              {
                titulo: `Linha Cadastrada na Planilha Oficial (${res.aba || mod})`,
                identificador: res.servidor || nome,
                detalhe: 'Pronta para geração futura em lote',
                url: urlPlan
              }
            ];

        window.OlymposApp.renderizarItensLinksGerados(document.getElementById('licencaGeneratedLinks'), listaArquivos);

        const licNome = document.getElementById('licNomeInput') as HTMLInputElement | null;
        const licMat = document.getElementById('licMatriculaInput') as HTMLInputElement | null;
        if (licNome) licNome.value = '';
        if (licMat) licMat.value = '';
        window.OlymposDraftGuard?.clearDraft?.('licenca_nova');
        if (urlDoc && window.OlymposDocumentosAcervo && typeof window.OlymposDocumentosAcervo.recarregar === 'function') {
          window.OlymposDocumentosAcervo.recarregar('PORTARIA');
        }
        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao cadastrar licença.', true);
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Registrar Licença e Gerar Ato';
      }
      window.OlymposApp.showToast('Erro ao registrar licença: ' + (err?.message || ''), true);
    }
  );
}

function bindEvents(): void {
  const selMod = document.getElementById('licModalidadeSelect') as (HTMLSelectElement & { _bound?: boolean }) | null;
  if (selMod && !selMod._bound) {
    selMod._bound = true;
    selMod.addEventListener('change', alternarCamposPorModalidade);
  }

  const dtInicio = document.getElementById('licDataInicioInput') as (HTMLInputElement & { _bound?: boolean }) | null;
  if (dtInicio && !dtInicio._bound) {
    dtInicio._bound = true;
    dtInicio.addEventListener('change', autoCalcularTermino);
  }

  const inAnos = document.getElementById('licAnosInput') as (HTMLInputElement & { _bound?: boolean }) | null;
  if (inAnos && !inAnos._bound) {
    inAnos._bound = true;
    inAnos.addEventListener('input', autoCalcularTermino);
  }

  const form = document.getElementById('formCadastroLicenca') as (HTMLFormElement & { _bound?: boolean }) | null;
  if (form && !form._bound) {
    form._bound = true;
    form.addEventListener('submit', (e: Event) => {
      e.preventDefault();
      handleSalvarLicenca();
    });
  }
}

export function init(): void {
  bindEvents();
  configurarDataInicial();
  alternarCamposPorModalidade();
  void applyInputMasks(document.getElementById('page-portarias') || document);
  window.OlymposDraftGuard?.bindFormDraft?.({
    key: 'licenca_nova',
    title: 'Cadastro de licença em rascunho',
    route: 'portarias',
    fields: [{ id: 'licNomeInput' }, { id: 'licMatriculaInput' }],
    bannerHostId: 'formCadastroLicenca',
    label: 'Rascunho de licença restaurado automaticamente nesta sessão.',
  });
}

export const licencasView = { init };

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.licencas = licencasView;
}

export default licencasView;
