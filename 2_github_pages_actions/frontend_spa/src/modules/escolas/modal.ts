/**
 * Hub Olympos V5.9 — Submódulo Escolas: Modal CRUD, Importação/Exportação JSON e Restauração
 */
import type { EscolaSeedRecord } from '../../data/escolasCearaMirim';
import {
  CATEGORIAS_INSTITUCIONAIS,
  estaEmCearaMirim,
  normalizarCategoriaInstitucional,
  normalizarSegmentosDeCategoria,
  obterCorPorRedeECategoria,
  obterEscolas,
  obterIconePorRedeECategoria,
  podeEditar,
  salvarEscolas,
  sanitizarRegistroEscola
} from './list';
import { centralizarEscola, recentralizarMapa } from './map';
import { applyInputMasks } from '../../core/inputMasks';
import { closeModal, openModal } from '../../core/modalManager';

export function validarCoordenadasForm(): void {
  const inLat = document.getElementById('escolaLatitude') as HTMLInputElement | null;
  const inLng = document.getElementById('escolaLongitude') as HTMLInputElement | null;
  const badge = document.getElementById('escolaCoordValidacaoBadge');
  if (!badge || !inLat || !inLng) return;

  const lat = parseFloat(inLat.value);
  const lng = parseFloat(inLng.value);

  if (isNaN(lat) || isNaN(lng)) {
    badge.className = 'pill-badge pill-muted';
    badge.textContent = 'Informe latitude e longitude decimais válidas.';
    return;
  }

  if (estaEmCearaMirim(lat, lng)) {
    badge.className = 'pill-badge pill-green';
    badge.innerHTML = `${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Coordenadas dentro da delimitação territorial de Ceará-Mirim/RN`;
  } else {
    badge.className = 'pill-badge pill-amber';
    badge.innerHTML = `${window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle') : ''} Atenção: Ponto fora dos limites territoriais típicos de Ceará-Mirim`;
  }
}

export function abrirModalCadastro(lat?: number, lng?: number): void {
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const modal = document.getElementById('modalCadastroEscola') || document.getElementById('modalEscola');
  const titulo = document.getElementById('modalCadastroEscolaTitulo') || document.getElementById('modalEscolaTitulo');
  const form = (document.getElementById('formCadastroEscola') || document.getElementById('formEscola')) as HTMLFormElement | null;
  if (!modal || !form) return;

  form.reset();
  const inId = document.getElementById('escolaId') as HTMLInputElement | null;
  if (inId) inId.value = '';
  const inRede = document.getElementById('escolaRede') as HTMLSelectElement | null;
  if (inRede) inRede.value = 'Municipal';
  const inCat = document.getElementById('escolaCategoria') as HTMLSelectElement | null;
  if (inCat) inCat.value = 'Escola';

  document.querySelectorAll<HTMLInputElement>('input[name="escolaSegmentos"]').forEach((ck) => {
    ck.checked = ck.value === 'Ens. Fundamental I';
  });

  if (titulo) titulo.textContent = 'Cadastrar Nova Unidade Escolar';

  const inLat = document.getElementById('escolaLatitude') as HTMLInputElement | null;
  const inLng = document.getElementById('escolaLongitude') as HTMLInputElement | null;
  if (inLat && inLng) {
    if (typeof lat === 'number' && typeof lng === 'number') {
      inLat.value = lat.toFixed(6);
      inLng.value = lng.toFixed(6);
    } else {
      inLat.value = '-5.634000';
      inLng.value = '-35.428000';
    }
    validarCoordenadasForm();
  }

  if (!(document.getElementById('escolaId') as HTMLInputElement | null)?.value) {
    window.OlymposDraftGuard?.bindFormDraft?.({
      key: 'escola_cadastro',
      title: 'Cadastro de escola em rascunho',
      route: 'escolas',
      fields: [{ id: 'escolaNome' }, { id: 'escolaInep' }],
      bannerHostId: 'formCadastroEscola',
      label: 'Rascunho de unidade escolar restaurado automaticamente nesta sessão.',
    });
  }

  openModal(modal);
  void applyInputMasks(modal);
  (document.getElementById('escolaNome') as HTMLInputElement | null)?.focus();
}

export function abrirModalEdicao(id: string): void {
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const modal = document.getElementById('modalCadastroEscola') || document.getElementById('modalEscola');
  const titulo = document.getElementById('modalCadastroEscolaTitulo') || document.getElementById('modalEscolaTitulo');
  const form = (document.getElementById('formCadastroEscola') || document.getElementById('formEscola')) as HTMLFormElement | null;
  if (!modal || !form) return;

  const escola = obterEscolas().find((e) => e.id === id);
  if (!escola) {
    window.OlymposApp?.showToast?.('Unidade escolar não localizada para edição.', true);
    return;
  }

  form.reset();
  const catInst = normalizarCategoriaInstitucional(escola.categoria, escola.nome);
  const setVal = (elId: string, v: string) => {
    const el = document.getElementById(elId) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = v;
  };
  setVal('escolaId', String(escola.id || ''));
  setVal('escolaNome', String(escola.nome || ''));
  setVal('escolaInep', String(escola.inep || ''));
  setVal('escolaRede', String(escola.rede || 'Municipal'));
  setVal('escolaCategoria', (CATEGORIAS_INSTITUCIONAIS as readonly string[]).includes(catInst) ? catInst : 'Escola');
  setVal('escolaZona', String(escola.zona || 'Urbana'));
  setVal('escolaBairroDistrito', String(escola.bairroDistrito || ''));
  setVal('escolaEndereco', String(escola.endereco || ''));
  setVal('escolaTelefone', String(escola.telefone || ''));
  setVal('escolaDiretor', String(escola.diretor || ''));
  setVal('escolaLatitude', parseFloat(String(escola.lat)).toFixed(6));
  setVal('escolaLongitude', parseFloat(String(escola.lng)).toFixed(6));

  const segs =
    Array.isArray(escola.segmentos) && escola.segmentos.length > 0
      ? escola.segmentos.map(String)
      : normalizarSegmentosDeCategoria(catInst, escola.nome);

  document.querySelectorAll<HTMLInputElement>('input[name="escolaSegmentos"]').forEach((ck) => {
    ck.checked = segs.includes(ck.value);
  });

  validarCoordenadasForm();
  if (titulo) titulo.textContent = `Editar Unidade: ${escola.nome}`;
  openModal(modal);
  void applyInputMasks(modal);
}

export function fecharModal(): void {
  const modal = document.getElementById('modalCadastroEscola') || document.getElementById('modalEscola');
  if (modal) {
    closeModal(modal);
  }
}

export function salvarEscolaSubmit(e: Event | undefined, onRender: () => void): void {
  e?.preventDefault?.();
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }

  const valOf = (id: string) => ((document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value || '').trim();
  const nome = valOf('escolaNome');
  const inep = valOf('escolaInep');
  const rede = valOf('escolaRede') || 'Municipal';
  const categoria = normalizarCategoriaInstitucional(valOf('escolaCategoria') || 'Escola', nome);
  const zona = valOf('escolaZona') || 'Urbana';
  const bairro = valOf('escolaBairroDistrito');
  const endereco = valOf('escolaEndereco');
  const telefone = valOf('escolaTelefone');
  const diretor = valOf('escolaDiretor');
  const lat = parseFloat(valOf('escolaLatitude'));
  const lng = parseFloat(valOf('escolaLongitude'));

  if (!nome) {
    window.OlymposApp?.showToast?.('O nome da unidade escolar é obrigatório.', true);
    return;
  }
  if (isNaN(lat) || isNaN(lng)) {
    window.OlymposApp?.showToast?.('Latitude e longitude devem ser números válidos.', true);
    return;
  }

  let segmentos: string[] = [];
  document.querySelectorAll<HTMLInputElement>('input[name="escolaSegmentos"]:checked').forEach((ck) => {
    if (ck.value) segmentos.push(ck.value);
  });
  if (segmentos.length === 0) segmentos = normalizarSegmentosDeCategoria(categoria, nome);

  let id = valOf('escolaId');
  const escolas = obterEscolas();
  const cor = obterCorPorRedeECategoria(rede, categoria, zona, nome);
  const icone = obterIconePorRedeECategoria(rede, categoria, zona, nome, segmentos);
  let escolaObjeto: EscolaSeedRecord | null = null;

  if (id) {
    const idx = escolas.findIndex((item) => item.id === id);
    if (idx !== -1) {
      Object.assign(escolas[idx], {
        nome, inep, rede, segmentos, categoria, zona, bairroDistrito: bairro, endereco, telefone, diretor, lat, lng, cor, icone
      });
      escolaObjeto = escolas[idx];
    }
  } else {
    const novoId = `esc_${Date.now()}`;
    escolaObjeto = {
      id: novoId,
      nome,
      inep,
      rede,
      segmentos,
      categoria,
      zona,
      bairroDistrito: bairro,
      endereco,
      telefone,
      diretor,
      lat,
      lng,
      cor,
      icone,
      turnos: ['Matutino', 'Vespertino']
    };
    escolas.unshift(escolaObjeto);
    id = novoId;
  }

  salvarEscolas(escolas);
  window.OlymposDraftGuard?.clearDraft?.('escola_cadastro');
  fecharModal();
  onRender();

  if (escolaObjeto && window.OlymposSupabase) {
    window.OlymposSupabase.sincronizarEscola?.(escolaObjeto);
    window.OlymposSupabase.sincronizarCatalogoEscolasJson?.(escolas);
  }

  window.OlymposApp?.showToast?.('Unidade escolar salva com sucesso!');
  centralizarEscola(lat, lng, id);
}

export async function excluirEscola(id: string, onRender: () => void): Promise<void> {
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Edição do mapa restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const escolas = obterEscolas();
  const escola = escolas.find((e) => e.id === id);
  const nome = escola ? String(escola.nome) : 'esta unidade';

  const okDelEsc =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Remover Unidade Escolar',
          message: `Deseja realmente remover "${nome}" do mapa municipal?`,
          confirmLabel: 'Remover unidade',
          danger: true
        })
      : false;
  if (!okDelEsc) return;

  const filtradas = escolas.filter((e) => e.id !== id);
  salvarEscolas(filtradas);
  onRender();

  window.OlymposSupabase?.excluirEscola?.(id);
  window.OlymposSupabase?.sincronizarCatalogoEscolasJson?.(filtradas);
  window.OlymposApp?.showToast?.('Unidade escolar removida do mapa.');
}

export function exportarJson(): void {
  const escolas = obterEscolas();
  const blob = new Blob([JSON.stringify(escolas, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `escolas_cearamirim_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  window.OlymposApp?.showToast?.('Arquivo JSON de escolas exportado com sucesso!');
}

export function importarJson(file: File, onRender: () => void): void {
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Importação restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (evt: ProgressEvent<FileReader>) => {
    try {
      const dados = JSON.parse(String(evt.target?.result || ''));
      if (!Array.isArray(dados)) {
        window.OlymposApp?.showToast?.('O arquivo deve conter uma lista JSON de unidades escolares.', true);
        return;
      }

      const validas = dados
        .filter((item) => item && item.nome && !isNaN(parseFloat(item.lat)) && !isNaN(parseFloat(item.lng)))
        .map(sanitizarRegistroEscola);

      if (validas.length === 0) {
        window.OlymposApp?.showToast?.('Nenhuma unidade escolar válida localizada no arquivo JSON.', true);
        return;
      }

      const okImport =
        window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
          ? await window.OlymposDialog.confirmarAcao({
              title: 'Importar Catálogo de Escolas',
              message: `Foram identificadas ${validas.length} escolas válidas. Deseja substituir a base atual?`,
              confirmLabel: 'Substituir base',
              danger: true
            })
          : false;
      if (okImport) {
        salvarEscolas(validas);
        onRender();
        if (window.OlymposSupabase) {
          window.OlymposSupabase.sincronizarCatalogoEscolasJson?.(validas);
          validas.forEach((item) => window.OlymposSupabase.sincronizarEscola?.(item));
        }
        window.OlymposApp?.showToast?.(`Importação concluída: ${validas.length} unidades carregadas!`);
      }
    } catch (err: any) {
      console.error('[EscolasView] Erro ao ler JSON:', err);
      window.OlymposApp?.showToast?.(`Erro ao interpretar o arquivo JSON: ${err?.message || 'erro'}`, true);
    }
  };
  reader.readAsText(file, 'utf-8');
}

export async function restaurarPadroes(onRender: () => void): Promise<void> {
  if (!podeEditar()) {
    window.OlymposApp?.showToast?.('Restauração restrita ao Gabinete Executivo e Moderador.', true);
    return;
  }
  const okRestore =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Restaurar Catálogo Oficial',
          message: 'Deseja restaurar o catálogo oficial de unidades de Ceará-Mirim? Modificações manuais serão redefinidas.',
          confirmLabel: 'Restaurar catálogo',
          danger: true
        })
      : false;
  if (okRestore && typeof window.BANCO_SEMENTE_ESCOLAS !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)) {
    const padrao = window.BANCO_SEMENTE_ESCOLAS.map(sanitizarRegistroEscola);
    salvarEscolas(padrao);
    onRender();
    recentralizarMapa();
    window.OlymposSupabase?.sincronizarCatalogoEscolasJson?.(padrao);
    window.OlymposApp?.showToast?.('Catálogo oficial de escolas restaurado com sucesso!');
  }
}
