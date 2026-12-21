/**
 * Hub Olympos — Motor Puro da Carteirinha Digital Offline (Zero Google Slides)
 * Compartilhado entre Backoffice SMEB (prévia/auditoria) e Portal Dual-PWA (/transporte/).
 */

export type TurnoVarianteId =
  | 'MATUTINO'
  | 'VESPERTINO'
  | 'NOTURNO'
  | 'MAT_VESP'
  | 'MAT_NOT'
  | 'VESP_NOT'
  | 'INTEGRAL_3'
  | 'INDEFINIDO';

export interface VarianteTurnoVisual {
  id: TurnoVarianteId;
  sigla: string;
  tituloCartao: string;
  subtituloFaixa: string;
  corBannerHex: string;
  corTextoBannerHex: string;
}

export interface CarteiraDigitalDTO {
  idAluno: string;
  inscricaoId?: string;
  nomeCompleto: string;
  cpfMascarado: string;
  semestreCodigo: string;
  semestreLabel: string;
  rotaCodigo?: string;
  rotaNome: string;
  instituicaoEnsino: string;
  matriculaAcademica?: string;
  turnos: string[];
  diasSemana: string[];
  transporte23h: boolean;
  pcd: boolean;
  estagioAtivo: boolean;
  statusAtividade: string;
  statusValidacao: string;
  statusDocs?: string;
  carteiraVarianteTurno?: string;
  carteiraVersao: number;
  carteiraEmitidaEm?: string | null;
  carteiraValidaAte?: string | null;
  hashValidacaoDeclaracao?: string;
  assinaturaCarteira?: string;
  fotoDataUrl?: string | null;
}

export interface CarteiraOfflineSnapshot {
  versaoSchema: 1;
  salvaEmIso: string;
  carteira: CarteiraDigitalDTO;
  qrDataUrl: string;
}

export const OFFLINE_CARTEIRA_STORAGE_KEY = 'olympos_transporte_carteira_offline_v1';

const VARIANTES_TURNO: Record<TurnoVarianteId, VarianteTurnoVisual> = {
  MATUTINO: {
    id: 'MATUTINO',
    sigla: 'M',
    tituloCartao: 'Carteira Matutino',
    subtituloFaixa: 'Turno Matutino • SMEB Ceará-Mirim/RN',
    corBannerHex: '#92400e',
    corTextoBannerHex: '#ffffff',
  },
  VESPERTINO: {
    id: 'VESPERTINO',
    sigla: 'V',
    tituloCartao: 'Carteira Vespertino',
    subtituloFaixa: 'Turno Vespertino • SMEB Ceará-Mirim/RN',
    corBannerHex: '#9a3412',
    corTextoBannerHex: '#ffffff',
  },
  NOTURNO: {
    id: 'NOTURNO',
    sigla: 'N',
    tituloCartao: 'Carteira Noturno',
    subtituloFaixa: 'Turno Noturno • SMEB Ceará-Mirim/RN',
    corBannerHex: '#1e3a8a',
    corTextoBannerHex: '#ffffff',
  },
  MAT_VESP: {
    id: 'MAT_VESP',
    sigla: 'M+V',
    tituloCartao: 'Carteira Integral Diurno',
    subtituloFaixa: 'Combinação Matutino + Vespertino',
    corBannerHex: '#065f46',
    corTextoBannerHex: '#ffffff',
  },
  MAT_NOT: {
    id: 'MAT_NOT',
    sigla: 'M+N',
    tituloCartao: 'Carteira Misto M+N',
    subtituloFaixa: 'Combinação Matutino + Noturno',
    corBannerHex: '#115e59',
    corTextoBannerHex: '#ffffff',
  },
  VESP_NOT: {
    id: 'VESP_NOT',
    sigla: 'V+N',
    tituloCartao: 'Carteira Misto V+N',
    subtituloFaixa: 'Combinação Vespertino + Noturno',
    corBannerHex: '#5b21b6',
    corTextoBannerHex: '#ffffff',
  },
  INTEGRAL_3: {
    id: 'INTEGRAL_3',
    sigla: 'M+V+N',
    tituloCartao: 'Carteira Integral 3 Turnos',
    subtituloFaixa: 'Combinação Matutino + Vespertino + Noturno',
    corBannerHex: '#1d4ed8',
    corTextoBannerHex: '#ffffff',
  },
  INDEFINIDO: {
    id: 'INDEFINIDO',
    sigla: '—',
    tituloCartao: 'Carteira Estudantil',
    subtituloFaixa: 'Turno em Definição • SMEB Ceará-Mirim/RN',
    corBannerHex: '#334155',
    corTextoBannerHex: '#ffffff',
  },
};

export function resolverVarianteTurnoCarteira(turnos: string[] | null | undefined): VarianteTurnoVisual {
  const arr = Array.isArray(turnos)
    ? turnos.map((t) => String(t || '').trim().toUpperCase()).filter(Boolean)
    : [];

  let mat = false;
  let vesp = false;
  let not = false;

  for (const t of arr) {
    if (t === 'MATUTINO') mat = true;
    else if (t === 'VESPERTINO') vesp = true;
    else if (t === 'NOTURNO') not = true;
    else if (t === 'INTEGRAL') {
      mat = true;
      vesp = true;
    }
  }

  if (mat && vesp && not) return VARIANTES_TURNO.INTEGRAL_3;
  if (mat && vesp) return VARIANTES_TURNO.MAT_VESP;
  if (mat && not) return VARIANTES_TURNO.MAT_NOT;
  if (vesp && not) return VARIANTES_TURNO.VESP_NOT;
  if (mat) return VARIANTES_TURNO.MATUTINO;
  if (vesp) return VARIANTES_TURNO.VESPERTINO;
  if (not) return VARIANTES_TURNO.NOTURNO;
  return VARIANTES_TURNO.INDEFINIDO;
}

export function obterVariantePorCodigo(codigo: string | null | undefined, turnosFallback?: string[]): VarianteTurnoVisual {
  const upper = String(codigo || '').trim().toUpperCase() as TurnoVarianteId;
  if (upper && upper in VARIANTES_TURNO && upper !== 'INDEFINIDO') {
    return VARIANTES_TURNO[upper];
  }
  return resolverVarianteTurnoCarteira(turnosFallback);
}

export function construirPayloadQrCarteira(dto: CarteiraDigitalDTO): string {
  const variante = obterVariantePorCodigo(dto.carteiraVarianteTurno, dto.turnos);
  const idAluno = String(dto.idAluno || 'PENDENTE').trim();
  const sem = String(dto.semestreCodigo || 'ATUAL').trim();
  const val = String(dto.carteiraValidaAte || '').slice(0, 10) || 'SEM_DATA';
  const hash = String(dto.hashValidacaoDeclaracao || dto.assinaturaCarteira || '').slice(0, 16) || 'SEM_HASH';
  return `OLYMPOS-CM|v1|${idAluno}|${sem}|${variante.sigla}|${val}|${hash}`;
}

export function avaliarVigenciaCarteira(
  dto: CarteiraDigitalDTO,
  refDate?: Date
): { valida: boolean; statusBadge: 'VALIDA' | 'SUSPENSA' | 'VENCIDA' | 'PENDENTE'; motivo: string } {
  const atv = String(dto.statusAtividade || '').toUpperCase();
  const val = String(dto.statusValidacao || '').toUpperCase();

  if (atv === 'SUSPENSO' || atv === 'CANCELADO' || atv === 'INATIVO') {
    return { valida: false, statusBadge: 'SUSPENSA', motivo: `Cadastro com status ${atv}.` };
  }
  if (!['APROVADO', 'APROVADO_MANUAL'].includes(val) || atv !== 'ATIVO') {
    return { valida: false, statusBadge: 'PENDENTE', motivo: `Aguardando liberação final (${val}).` };
  }

  if (dto.carteiraValidaAte) {
    const exp = new Date(`${String(dto.carteiraValidaAte).slice(0, 10)}T23:59:59.999-03:00`);
    const ref = refDate || new Date();
    if (!Number.isNaN(exp.getTime()) && exp.getTime() < ref.getTime()) {
      return { valida: false, statusBadge: 'VENCIDA', motivo: 'Validade semestral expirada.' };
    }
  }

  return { valida: true, statusBadge: 'VALIDA', motivo: 'Carteirinha regular para embarque.' };
}

function iniciaisNome(nome: string): string {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'CM';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function formatarDataBrCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

export function renderizarHtmlCarteiraDigital(
  dto: CarteiraDigitalDTO,
  qrDataUrl: string,
  escapeFn: (v: unknown) => string,
  opts?: { offlineMode?: boolean; salvaEmIso?: string }
): string {
  const variante = obterVariantePorCodigo(dto.carteiraVarianteTurno, dto.turnos);
  const vigencia = avaliarVigenciaCarteira(dto);
  const fotoSafe =
    dto.fotoDataUrl && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dto.fotoDataUrl)
      ? dto.fotoDataUrl
      : '';

  const selos: string[] = [];
  if (dto.transporte23h) selos.push('<span class="carteira-chip">Retorno 23h</span>');
  if (dto.pcd) selos.push('<span class="carteira-chip">PCD</span>');
  if (dto.estagioAtivo) selos.push('<span class="carteira-chip">Estágio</span>');

  const statusCss =
    vigencia.statusBadge === 'VALIDA'
      ? 'badge-ok'
      : vigencia.statusBadge === 'PENDENTE'
        ? 'badge-warn'
        : 'badge-err';

  const fotoHtml = fotoSafe
    ? `<img src="${fotoSafe}" alt="Foto 3x4 do estudante ${escapeFn(dto.nomeCompleto)}" class="carteira-photo" />`
    : `<div class="carteira-photo carteira-avatar" aria-label="Iniciais do estudante">${escapeFn(iniciaisNome(dto.nomeCompleto))}</div>`;

  const qrHtml =
    qrDataUrl && /^data:image\/png;base64,/i.test(qrDataUrl)
      ? `<img src="${qrDataUrl}" alt="QR Code de validação da carteirinha ${escapeFn(dto.idAluno)}" class="carteira-qr-img" />`
      : '<p class="carteira-meta">QR Code indisponível. Atualize a carteirinha quando estiver online.</p>';

  return `
    <article class="carteira-card" data-variante="${escapeFn(variante.id)}" aria-label="Carteirinha Digital Estudantil">
      <div class="carteira-banner" style="background:${escapeFn(variante.corBannerHex)}; color:${escapeFn(variante.corTextoBannerHex)};">
        <div>
          <span class="carteira-banner-eyebrow">${escapeFn(variante.subtituloFaixa)}</span>
          <h3 class="carteira-banner-title">${escapeFn(variante.tituloCartao)}</h3>
        </div>
        <span class="carteira-sigla-pill" title="Combinação de turnos">${escapeFn(variante.sigla)}</span>
      </div>

      <div class="carteira-body">
        <div class="carteira-top-row">
          ${fotoHtml}
          <div class="carteira-ident">
            <div class="carteira-badges-row">
              <span class="portal-badge ${statusCss}">${escapeFn(vigencia.statusBadge)}</span>
              <span class="carteira-chip">Protocolo: <strong>${escapeFn(dto.idAluno)}</strong></span>
              <span class="carteira-chip">Semestre ${escapeFn(dto.semestreLabel || dto.semestreCodigo)}</span>
            </div>
            <h4 class="carteira-nome">${escapeFn(dto.nomeCompleto)}</h4>
            <p class="carteira-meta">CPF: ${escapeFn(dto.cpfMascarado)} • ${escapeFn(dto.instituicaoEnsino || 'Instituição não informada')}</p>
            ${selos.length > 0 ? `<div class="carteira-chips-row">${selos.join('')}</div>` : ''}
          </div>
        </div>

        <dl class="carteira-grid-details">
          <div><dt class="carteira-lbl">Rota autorizada</dt><dd><strong>${escapeFn(dto.rotaNome || 'A definir')}</strong></dd></div>
          <div><dt class="carteira-lbl">Turnos</dt><dd><strong>${escapeFn((dto.turnos || []).join(' • ') || 'A definir')}</strong></dd></div>
          <div><dt class="carteira-lbl">Dias da semana</dt><dd><strong>${escapeFn((dto.diasSemana || []).join(', ') || '—')}</strong></dd></div>
          <div><dt class="carteira-lbl">Validade</dt><dd><strong>${escapeFn(formatarDataBrCurta(dto.carteiraValidaAte))}</strong> <span class="carteira-meta">Versão ${escapeFn(dto.carteiraVersao)}</span></dd></div>
        </dl>

        <div class="carteira-footer-qr">
          <div class="carteira-qr-wrap">${qrHtml}</div>
          <div class="carteira-verify-info">
            <span class="carteira-lbl">Código de Verificação SMEB</span>
            <code class="carteira-hash">${escapeFn((dto.hashValidacaoDeclaracao || 'PENDENTE').slice(0, 16))}</code>
            <p class="carteira-meta">${escapeFn(vigencia.motivo)}</p>
            ${
              opts?.offlineMode
                ? `<p class="carteira-offline-tag">Modo Offline${opts.salvaEmIso ? ` • Salva em ${escapeFn(opts.salvaEmIso.slice(0, 16).replace('T', ' '))}` : ''}</p>`
                : ''
            }
          </div>
        </div>
      </div>
    </article>
  `;
}
