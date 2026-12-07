/**
 * Implantação Setorial & Prontidão das 9 Áreas SMEB (V6.1)
 * Painel de cobertura de contas, encarregados e checklist operacional em Ajustes > Usuários.
 */
import '../styles/onda21.css';
import { SETORES_ORGANIZACIONAIS, getContextoAtual, isGabinete, isModerador } from '../core/rbacEngine';

const CHECKLIST_STORAGE_KEY = 'olympos_onboarding_checklist_v1';

export const ONBOARDING_CHECKLIST_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'encarregado', label: 'Encarregado nomeado' },
  { id: 'membros', label: 'Membros provisionados' },
  { id: 'mfa_device', label: '2FA / Dispositivo confiável' },
  { id: 'teste_modulo', label: 'Teste no módulo concluído' },
  { id: 'fluxo_aprovado', label: 'Fluxo oficial aprovado' },
];

type ChecklistStateMap = Record<string, Record<string, boolean>>;

interface PerfilResumoRow {
  setor_codigo?: string | null;
  cargo_setor?: string | null;
  role?: string | null;
  ativo?: boolean | null;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadChecklistState(): ChecklistStateMap {
  try {
    const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ChecklistStateMap) : {};
  } catch {
    return {};
  }
}

function saveChecklistState(map: ChecklistStateMap): void {
  try {
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function usuarioPodeGerirOnboarding(): boolean {
  const ctx = getContextoAtual();
  if (!ctx?.autenticado) return false;
  return isModerador() || isGabinete() || ctx.roleLegado === 'ADMIN_GABINETE';
}

function getSetoresOperacionais() {
  return SETORES_ORGANIZACIONAIS.filter((s) => s.codigo !== 'MODERADOR');
}

function renderOnboarding(root: HTMLElement, perfis: PerfilResumoRow[]): void {
  const setores = getSetoresOperacionais();
  const checklist = loadChecklistState();

  let setoresProntos = 0;
  const cardsHtml = setores
    .map((setor) => {
      const usuariosSetor = perfis.filter(
        (p) => p.ativo !== false && String(p.setor_codigo || '').toUpperCase() === setor.codigo
      );
      const totalUsuarios = usuariosSetor.length;
      const encarregados = usuariosSetor.filter(
        (p) => String(p.cargo_setor || '').toUpperCase() === 'ENCARREGADO' || String(p.role || '') === 'ADMIN_GABINETE'
      ).length;

      let statusLabel = 'Pendente';
      let statusClass = 'exec-pill-alert';
      if (totalUsuarios > 0 && encarregados > 0) {
        statusLabel = 'Ativo';
        statusClass = 'exec-pill-ok';
        setoresProntos += 1;
      } else if (totalUsuarios > 0) {
        statusLabel = 'Sem Encarregado';
        statusClass = 'exec-pill-warn';
      }

      const setorChecks = checklist[setor.codigo] || {};
      const checksHtml = ONBOARDING_CHECKLIST_ITEMS.map((item) => {
        const checked = Boolean(setorChecks[item.id]);
        return `
          <li>
            <label>
              <input
                type="checkbox"
                class="onboarding-check-input"
                data-setor="${escapeHtml(setor.codigo)}"
                data-item="${escapeHtml(item.id)}"
                ${checked ? 'checked' : ''}
              />
              <span>${escapeHtml(item.label)}</span>
            </label>
          </li>
        `;
      }).join('');

      return `
        <article class="onboarding-setor-item" data-setor-card="${escapeHtml(setor.codigo)}">
          <div class="onboarding-setor-top">
            <div>
              <div class="onboarding-setor-name">${escapeHtml(setor.nome)}</div>
              <div class="onboarding-setor-meta">
                Sigla: <strong>${escapeHtml(setor.siglaOficio)}</strong> • ${totalUsuarios} conta(s) • ${encarregados} encarregado(s)
              </div>
            </div>
            <span class="exec-status-pill ${statusClass}">${statusLabel}</span>
          </div>
          <div class="onboarding-setor-actions">
            <button
              type="button"
              class="btn btn-secondary btn-sm onboarding-btn-convidar"
              data-setor="${escapeHtml(setor.codigo)}"
              data-cargo="ENCARREGADO"
            >
              Convidar Encarregado
            </button>
            <button
              type="button"
              class="btn btn-ghost btn-sm onboarding-btn-convidar"
              data-setor="${escapeHtml(setor.codigo)}"
              data-cargo="MEMBRO"
            >
              Convidar Membro
            </button>
          </div>
          <ul class="onboarding-checklist" aria-label="Checklist de implantação ${escapeHtml(setor.nome)}">
            ${checksHtml}
          </ul>
        </article>
      `;
    })
    .join('');

  root.innerHTML = `
    <section class="onboarding-card" aria-label="Implantação dos 9 Setores Organizacionais">
      <div class="onboarding-header">
        <div>
          <h4>Implantação Multi-Setorial (${setores.length} Setores SMEB)</h4>
          <p style="margin:4px 0 0; font-size:0.83rem; color:var(--text-muted, #475569);">
            Provisionamento coordenado de Encarregados e Membros com validação por setor.
          </p>
        </div>
        <span class="onboarding-progress-badge">${setoresProntos}/${setores.length} setores com encarregado</span>
      </div>
      <div class="onboarding-setor-grid">
        ${cardsHtml}
      </div>
    </section>
  `;

  root.querySelectorAll<HTMLButtonElement>('.onboarding-btn-convidar').forEach((btn) => {
    btn.addEventListener('click', () => {
      const setor = btn.getAttribute('data-setor') || '';
      const cargo = btn.getAttribute('data-cargo') || 'MEMBRO';
      if (typeof window.OlymposApp?.abrirModalNovoUsuario === 'function') {
        void window.OlymposApp.abrirModalNovoUsuario({ setor, cargo });
      }
    });
  });

  root.querySelectorAll<HTMLInputElement>('.onboarding-check-input').forEach((chk) => {
    chk.addEventListener('change', () => {
      const setor = chk.getAttribute('data-setor') || '';
      const item = chk.getAttribute('data-item') || '';
      if (!setor || !item) return;
      const current = loadChecklistState();
      if (!current[setor]) current[setor] = {};
      current[setor][item] = chk.checked;
      saveChecklistState(current);
    });
  });
}

export async function mountOnboardingSetorial(rootId = 'onboardingSetorialRoot'): Promise<void> {
  const root = document.getElementById(rootId);
  if (!root) return;

  if (!usuarioPodeGerirOnboarding()) {
    root.replaceChildren();
    return;
  }

  let perfis: PerfilResumoRow[] = [];
  const client = window.OlymposSupabase?.getClient?.();
  if (client) {
    try {
      const { data, error } = await client
        .from('profiles')
        .select('setor_codigo,cargo_setor,role,ativo')
        .limit(300);
      if (!error && Array.isArray(data)) {
        perfis = data as PerfilResumoRow[];
      }
    } catch (err) {
      console.warn('[OnboardingSetorial] Erro ao consultar perfis:', err);
    }
  }

  renderOnboarding(root, perfis);

  if (!root.dataset.usersListenerBound && typeof window !== 'undefined') {
    root.dataset.usersListenerBound = '1';
    window.addEventListener('olympos:usuarios-atualizados', () => {
      if (document.body.contains(root)) {
        void mountOnboardingSetorial(rootId);
      }
    });
  }
}

export default mountOnboardingSetorial;
