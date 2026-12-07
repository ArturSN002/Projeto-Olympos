/**
 * Hub Olympos — Onda F11: Utilitários padronizados de Empty State, Skeleton Rows e Busy State de botões.
 */

export interface EmptyStateExtraAction {
  label: string;
  id?: string;
  variant?: 'primary' | 'secondary' | 'accent';
  onClick: () => void;
}

export interface TableEmptyStateOptions {
  colspan: number;
  icon?: string;
  title: string;
  description: string;
  actionLabel?: string;
  actionId?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  secondaryActionId?: string;
  onSecondaryAction?: () => void;
  extraActions?: EmptyStateExtraAction[];
}

export function renderTableEmptyState(tbody: HTMLElement | null, opts: TableEmptyStateOptions): void {
  if (!tbody) return;
  tbody.replaceChildren();

  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = Math.max(1, Number(opts.colspan) || 1);
  td.className = 'olympos-empty-state-cell';

  const card = document.createElement('div');
  card.className = 'empty-state-card olympos-empty-state';

  if (opts.icon && typeof window !== 'undefined' && window.OlymposIcons?.ui) {
    const iconWrap = document.createElement('div');
    iconWrap.className = 'empty-state-icon';
    iconWrap.innerHTML = String(window.OlymposIcons.ui(opts.icon) || '');
    card.appendChild(iconWrap);
  }

  const titleEl = document.createElement('div');
  titleEl.className = 'empty-state-title';
  titleEl.textContent = opts.title;
  card.appendChild(titleEl);

  const descEl = document.createElement('div');
  descEl.className = 'empty-state-desc';
  descEl.textContent = opts.description;
  card.appendChild(descEl);

  const hasPrimary = Boolean(opts.actionLabel && opts.onAction);
  const hasSecondary = Boolean(opts.secondaryActionLabel && opts.onSecondaryAction);
  const extras = Array.isArray(opts.extraActions) ? opts.extraActions : [];

  if (hasPrimary || hasSecondary || extras.length > 0) {
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'empty-state-actions';

    if (hasPrimary && opts.actionLabel && opts.onAction) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (opts.actionId) btn.id = opts.actionId;
      btn.className = 'btn btn-secondary btn-sm';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', opts.onAction);
      actionsWrap.appendChild(btn);
    }

    if (hasSecondary && opts.secondaryActionLabel && opts.onSecondaryAction) {
      const secBtn = document.createElement('button');
      secBtn.type = 'button';
      if (opts.secondaryActionId) secBtn.id = opts.secondaryActionId;
      secBtn.className = 'btn btn-primary btn-sm';
      secBtn.textContent = opts.secondaryActionLabel;
      secBtn.addEventListener('click', opts.onSecondaryAction);
      actionsWrap.appendChild(secBtn);
    }

    extras.forEach((extra) => {
      const exBtn = document.createElement('button');
      exBtn.type = 'button';
      if (extra.id) exBtn.id = extra.id;
      const variant = extra.variant || 'secondary';
      exBtn.className = `btn btn-${variant} btn-sm`;
      exBtn.textContent = extra.label;
      exBtn.addEventListener('click', extra.onClick);
      actionsWrap.appendChild(exBtn);
    });

    card.appendChild(actionsWrap);
  }

  td.appendChild(card);
  tr.appendChild(td);
  tbody.appendChild(tr);
}

export function renderTableSkeletonRows(tbody: HTMLElement | null, colspan: number, count = 4): void {
  if (!tbody) return;
  tbody.replaceChildren();
  const cols = Math.max(1, Number(colspan) || 1);
  const rowsCount = Math.max(1, Number(count) || 1);

  for (let r = 0; r < rowsCount; r++) {
    const tr = document.createElement('tr');
    tr.setAttribute('aria-hidden', 'true');
    for (let c = 0; c < cols; c++) {
      const td = document.createElement('td');
      const bar = document.createElement('span');
      bar.className = 'olympos-skeleton-line';
      td.appendChild(bar);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

export function setButtonBusy(btn: HTMLButtonElement | null, busy: boolean, busyLabel?: string): void {
  if (!btn) return;
  if (busy) {
    if (btn.dataset.origText === undefined) {
      btn.dataset.origText = btn.textContent || '';
    }
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.classList.add('is-busy');
    if (typeof busyLabel === 'string' && busyLabel.length > 0) {
      btn.textContent = busyLabel;
    }
    return;
  }

  if (btn.dataset.origText !== undefined) {
    btn.textContent = btn.dataset.origText;
    delete btn.dataset.origText;
  }
  btn.disabled = false;
  btn.removeAttribute('aria-busy');
  btn.classList.remove('is-busy');
}
