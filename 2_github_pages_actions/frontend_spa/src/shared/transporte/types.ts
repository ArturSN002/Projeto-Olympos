/**
 * Hub Olympos — Contratos & Helpers Puros do Módulo Transporte Escolar e Universitário
 * Compartilhado entre o Backoffice SMEB e futuras ondas do Portal de Campo (/transporte/).
 */

export type SemestreStatus = 'ATUAL' | 'PASSADO' | 'ARQUIVADO';
export type VeiculoStatus = 'ATIVO' | 'MANUTENCAO' | 'RESERVA' | 'INATIVO';
export type TransporteTipoDocumento =
  | 'FOTO_3X4'
  | 'IDENTIDADE'
  | 'COMPROVANTE_RESIDENCIA'
  | 'DECLARACAO_VINCULO'
  | 'AUTORIZACAO_MENOR'
  | 'DECLARACAO_ESTAGIO'
  | 'CARTEIRA_PDF'
  | 'DECLARACAO_PDF'
  | 'OUTRO';

export interface TransporteSemestre {
  id: string;
  instituicao_codigo: string;
  codigo: string;
  label: string;
  ano: number;
  periodo: 1 | 2;
  status: SemestreStatus;
  data_inicio: string | null;
  data_fim: string | null;
  observacoes: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface TransporteRota {
  id: string;
  instituicao_codigo: string;
  codigo: string;
  nome: string;
  turnos: string[];
  dias_semana: string[];
  origem: string | null;
  destino: string | null;
  instituicoes_atendidas: string[];
  capacidade_estimada: number;
  ativa: boolean;
  observacoes: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface TransporteVeiculo {
  id: string;
  instituicao_codigo: string;
  placa: string;
  apelido: string | null;
  modelo: string | null;
  capacidade: number;
  rota_id: string | null;
  turnos: string[];
  status_veiculo: VeiculoStatus;
  observacoes: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface TransporteParada {
  id: string;
  instituicao_codigo: string;
  nome: string;
  referencia: string | null;
  bairro: string | null;
  latitude: number;
  longitude: number;
  rota_id: string | null;
  ordem_rota: number;
  turnos: string[];
  ativa: boolean;
  criado_em?: string;
  atualizado_em?: string;
}

export interface TransporteAnexoDrive {
  id: string;
  estudante_id: string | null;
  inscricao_id: string | null;
  tipo_documento: TransporteTipoDocumento;
  tentativa_id: string | null;
  idempotency_key: string | null;
  versao: number;
  substituido_por_id: string | null;
  nome_arquivo: string;
  mime_type: string;
  tamanho_bytes: number | null;
  drive_file_id: string;
  drive_folder_id: string | null;
  drive_url: string;
  sha256_hex: string | null;
  status_upload: 'PENDENTE_DRIVE' | 'CONFIRMADO' | 'SUBSTITUIDO' | 'ORFAO' | 'ANONIMIZADO';
  criado_em?: string;
}

export interface TransporteDashboardStats {
  ok: boolean;
  semestre_atual: TransporteSemestre | null;
  rotas_ativas: number;
  rotas_total: number;
  veiculos_ativos: number;
  veiculos_total: number;
  paradas_ativas: number;
  inscricoes_total: number;
  inscricoes_ativas: number;
  anexos_confirmados: number;
}

export const TURNOS_TRANSPORTE = ['MATUTINO', 'VESPERTINO', 'NOTURNO'] as const;

export function normalizarCodigoSemestre(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[.-]+/g, '_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function ordenarSemestres(lista: TransporteSemestre[]): TransporteSemestre[] {
  return [...(lista || [])].sort((a, b) => {
    if (a.status === 'ATUAL' && b.status !== 'ATUAL') return -1;
    if (b.status === 'ATUAL' && a.status !== 'ATUAL') return 1;
    if (a.status === 'ARQUIVADO' && b.status !== 'ARQUIVADO') return 1;
    if (b.status === 'ARQUIVADO' && a.status !== 'ARQUIVADO') return -1;
    const keyA = `${String(a.ano || 0).padStart(4, '0')}-${String(a.periodo || 0)}`;
    const keyB = `${String(b.ano || 0).padStart(4, '0')}-${String(b.periodo || 0)}`;
    return keyB.localeCompare(keyA);
  });
}

export function normalizarPlacaVeiculo(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 7);
}

export function validarPlacaVeiculo(raw: string): boolean {
  const clean = normalizarPlacaVeiculo(raw);
  return /^[A-Z]{3}[0-9]{4}$/.test(clean) || /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(clean);
}

export function validarCoordenadasParada(
  latRaw: unknown,
  lngRaw: unknown
): { ok: boolean; latitude?: number; longitude?: number; erro?: string } {
  const latStr = String(latRaw ?? '').trim().replace(',', '.');
  const lngStr = String(lngRaw ?? '').trim().replace(',', '.');
  if (!latStr || !lngStr) {
    return { ok: false, erro: 'Informe latitude e longitude válidas.' };
  }
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, erro: 'Coordenadas devem ser numéricas.' };
  }
  if (lat < -90 || lat > 90) {
    return { ok: false, erro: 'Latitude deve estar entre -90 e 90.' };
  }
  if (lng < -180 || lng > 180) {
    return { ok: false, erro: 'Longitude deve estar entre -180 e 180.' };
  }
  return { ok: true, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
}

export function mascararCpfTransporte(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 11) {
    return '***.***.***-**';
  }
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export function formatarTurnosLabel(turnos: string[] | null | undefined): string {
  const arr = Array.isArray(turnos) ? turnos.map((t) => String(t).trim().toUpperCase()).filter(Boolean) : [];
  if (arr.length === 0) return 'Não definido';
  const labels: Record<string, string> = {
    MATUTINO: 'Matutino',
    VESPERTINO: 'Vespertino',
    NOTURNO: 'Noturno',
    INTEGRAL: 'Integral'
  };
  return arr.map((t) => labels[t] || t).join(' • ');
}
