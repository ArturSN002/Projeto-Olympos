import type { Database } from './database.types';

export type TablesRow<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
export type TablesInsert<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update'];

export type AppRole = Database['public']['Enums']['app_role'];

export type OlymposProfile = TablesRow<'profiles'>;
export type PermutaVigente = TablesRow<'permutas_vigentes'>;
export type PublicacaoDiario = TablesRow<'publicacoes_diario'>;
export type DocumentoEmitido = TablesRow<'documentos_emitidos'>;
export type OficioItem = DocumentoEmitido;
export type PortariaItem = DocumentoEmitido;
export type ChamadoItem = TablesRow<'pendencias_chamados'>;
export type SolicitacaoPendenciaItem = TablesRow<'pendencias_solicitacoes'>;
export type LicencaItem = TablesRow<'licencas'>;
export type EscolaItem = TablesRow<'escolas'>;
export type EventoCalendario = TablesRow<'calendario_agenda'>;
export type SetorOrganizacional = TablesRow<'setores_organizacionais'>;

export interface CertificadoItem {
  id: string;
  codigoVerificacao?: string;
  hash?: string;
  titularNome: string;
  eventoTitulo: string;
  cargaHoraria?: number | string;
  dataEmissao?: string;
  status?: string;
  driveUrl?: string;
  [key: string]: unknown;
}

export interface OlymposSession {
  userId: string;
  email: string;
  nome: string;
  roleId: string;
  cargo?: string;
  setor?: string;
  setorCodigo?: string;
  autenticado: boolean;
  aal?: string | null;
  expiresAt?: number;
  [key: string]: unknown;
}

export interface ServidorSSOT {
  id: string;
  matricula: string;
  m?: string;
  nome: string;
  n?: string;
  cpfMascarado?: string;
  c?: string;
  ente: string;
  enteId: string;
  orgao?: string;
  quadro: string;
  cargo: string;
  g?: string;
  funcao?: string;
  cargaHoraria: number;
  cargaHorariaTexto?: string;
  h?: string;
  lotacao: string;
  l?: string;
  lotacaoId?: string;
  turno?: string;
  regime?: string;
  situacao?: string;
  status?: string;
  dataAdmissao?: string;
  mesReferencia?: string;
  r?: string;
  competencia?: string;
}

export interface MemoriaCatalogo {
  id?: string;
  slug?: string;
  titulo: string;
  categoria?: string;
  persona?: string;
  resumo?: string;
  conteudo?: string;
  arquivo?: string;
  [key: string]: unknown;
}

export interface OlymposApiResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  source?: string;
  [key: string]: unknown;
}
