/**
 * Hub Olympos — Módulo Papiro de Cadmo: Auditoria Constitucional (CF/88 Art. 37, XVI),
 * Motor de Matching Hera, Consulta de Dossiês e Ingestão CSV
 */
import { DOCENTES_CEARA_MIRIM, DocenteSeedRecord, setDocentesCearaMirim } from './docentesCearaMirim';

export type CadmoAba = 'vigentes' | 'permutas' | 'vinculos' | 'docentes';

export interface PapiroState {
  isStatusLoaded: boolean;
  hasInitializedMapaCollapse: boolean;
  abaAtiva: CadmoAba;
  termoBuscaServidor: string;
  filtroEnteVigente: string;
  filtroFluxoVigente: string;
  filtroStatusVigente: string;
  paginaVigentes: number;
  paginaDocentes: number;
  paginaMatches: number;
  paginaVinculos: number;
}

export interface AuditoriaCF37Result {
  carga_horaria_total: number;
  acumulacao_legal: boolean;
  enquadramento: string;
  parecer_hera: string;
}

export interface VinculoTransparenciaRecord {
  servidor_referencia: {
    municipio: string;
    matricula: string;
    nome_completo: string;
    cpf_mascarado?: string;
    cpf_miolo?: string;
    cargo: string;
    escola_origem?: string;
    carga_horaria: number;
    status?: string;
  };
  vinculo_externo_detectado: {
    ente_origem: string;
    matricula: string;
    cargo: string;
    lotacao_orgao?: string;
    carga_horaria: number;
    situacao_vinculo?: string;
  };
  auditoria_constitucional: AuditoriaCF37Result;
  potencial_permuta: {
    polo_parceiro: string;
    otimizacao_logistica: string;
  };
}

export interface ServidorCadmoConsolidado {
  n: string;
  nome: string;
  m: string;
  matricula: string;
  g: string;
  cargo: string;
  h: string;
  cargaHorariaTexto: string;
  l: string;
  lotacao: string;
  ente: string;
  orgao?: string;
  municipio?: string;
  quadro: string;
}

export interface IntencaoPermuta {
  id: string;
  nome: string;
  matricula: string;
  cargo: string;
  disciplina: string;
  cargaHoraria: string;
  turno: string;
  origem: string;
  municipioOrigem: string;
  destino: string;
  dataCadastro: string;
}

export interface HeraCompatibilidade {
  score: number;
  nivel: 'Excelente' | 'Boa' | 'Regular';
  badgeClass: string;
  ptsCargo: number;
  ptsCH: number;
  ptsRota: number;
  parecerHera: string;
}

export interface PortalTransparenciaItem {
  nome: string;
  regiao: string;
  tecnologia: string;
  url: string;
  dataUltimoCsv: string;
}

export interface DossieVinculoItem {
  ente: string;
  matricula: string;
  cargo: string;
  cargaHoraria: number;
  cargaHorariaTexto: string;
  lotacao: string;
  situacao: string;
}

export interface DossieServidorCadmo {
  nome: string;
  cpfMascarado: string | null;
  matriculas: string[];
  cargaHorariaTotal: number;
  totalVinculos: number;
  vinculos: DossieVinculoItem[];
  auditoriaConstitucional: {
    regular: boolean;
    enquadramento: string;
    parecer: string;
    potencialPermuta: { polo_parceiro: string; otimizacao_logistica: string } | null;
  };
  intencoesPermuta: IntencaoPermuta[];
}

export const BANCO_STORAGE_KEY = 'olympos_permutas_banco';

export const VINCULOS_TRANSPARENCIA: VinculoTransparenciaRecord[] = [
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0010016',
      nome_completo: 'ODJAIME CAMARA DE ARAUJO',
      cpf_mascarado: '###.487.734-##',
      cpf_miolo: '487734',
      cargo: 'PROFESSOR NIVEL SUPERIOR',
      escola_origem: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      carga_horaria: 30,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Governo do Estado do RN (SEEC)',
      matricula: '184920-1',
      cargo: 'PROFESSOR EFETIVO',
      lotacao_orgao: 'E. E. Augusto Severo (Natal)',
      carga_horaria: 30,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 60,
      acumulacao_legal: true,
      enquadramento: "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)",
      parecer_hera:
        'Acumulação regular de 2 vínculos docentes (60h semanais). Recomendada compatibilização de turnos (Matutino / Vespertino).',
    },
    potencial_permuta: {
      polo_parceiro: 'Polo Natal (Zona Norte - SME)',
      otimizacao_logistica:
        'Redução estimada de 28 km de deslocamento diário com integração logística ao segundo vínculo.',
    },
  },
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0051683',
      nome_completo: 'LENIVALDO EDUARDO LOPES DE OLIVEIRA',
      cpf_mascarado: '###.241.304-##',
      cpf_miolo: '241304',
      cargo: 'PROFESSOR NIVEL SUPERIOR',
      escola_origem: 'E.M. PROFª MARIA ANTONIETA PEREIRA VARELA',
      carga_horaria: 30,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Prefeitura Municipal de Natal (SME Natal)',
      matricula: '084921-5',
      cargo: 'PROFESSOR DE ANOS FINAIS',
      lotacao_orgao: 'E. M. Professor Waldson Pinheiro (Zona Norte)',
      carga_horaria: 30,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 60,
      acumulacao_legal: true,
      enquadramento: "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)",
      parecer_hera:
        'Acumulação constitucionalmente lícita de 2 cargos de professor (30h + 30h = 60h semanais). Turnos compatíveis.',
    },
    potencial_permuta: {
      polo_parceiro: 'Polo Natal (Zona Norte - SME)',
      otimizacao_logistica: 'Oportunidade de alinhamento com a rede de Natal ZN, otimizando 30 km diários.',
    },
  },
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0051391',
      nome_completo: 'ELIANE XAVIER',
      cpf_mascarado: '###.132.534-##',
      cpf_miolo: '132534',
      cargo: 'PROFESSOR NIVEL SUPERIOR PÓS-GRADUADO',
      escola_origem: 'E.M. GONÇALO TEIXEIRA DA SILVA (LAGOA GRANDE)',
      carga_horaria: 30,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Prefeitura Municipal de Extremoz (SME)',
      matricula: '041280-9',
      cargo: 'PROFESSOR DE EDUCAÇÃO BÁSICA',
      lotacao_orgao: 'E. M. Almirante Tamandaré (Extremoz)',
      carga_horaria: 30,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 60,
      acumulacao_legal: true,
      enquadramento: "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)",
      parecer_hera:
        'Vínculos docentes harmônicos e regulares (60h semanais totais). Recomenda-se acompanhamento de assiduidade.',
    },
    potencial_permuta: {
      polo_parceiro: 'Polo Extremoz (SME Centro)',
      otimizacao_logistica:
        'Redução de 34 km no eixo rodoviário BR-101 / RN-160 com aproximação à residência e segundo polo.',
    },
  },
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0051994',
      nome_completo: 'MARIA JAQUELINE BARBOSA',
      cpf_mascarado: '###.732.784-##',
      cpf_miolo: '732784',
      cargo: 'PROFESSOR NIVEL SUPERIOR PÓS-GRADUADO',
      escola_origem: 'E.M. MARIO PINHEIRO DA SILVA',
      carga_horaria: 30,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Prefeitura Municipal de São Gonçalo do Amarante (SME SGA)',
      matricula: '058210-3',
      cargo: 'PROFESSOR ANOS INICIAIS',
      lotacao_orgao: 'E. M. Vicente de Paula (SGA)',
      carga_horaria: 30,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 60,
      acumulacao_legal: true,
      enquadramento: "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)",
      parecer_hera:
        "Conformidade estrita com o Art. 37, XVI, 'a' da CF/88. Carga horária total de 60h dentro do limite prudencial.",
    },
    potencial_permuta: {
      polo_parceiro: 'Polo São Gonçalo do Amarante (SME Centro)',
      otimizacao_logistica: 'Economia de até 40 km semanais via anel viário metropolitano.',
    },
  },
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0070671',
      nome_completo: 'JOSE FARIAS DA SILVA',
      cpf_mascarado: '###.312.454-##',
      cpf_miolo: '312454',
      cargo: 'PROFESSOR FUNDAMENTAL ANOS INICIAIS - SUPERIOR',
      escola_origem: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      carga_horaria: 30,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Prefeitura Municipal de Ceará-Mirim (Vínculo 2)',
      matricula: '0070671',
      cargo: 'PROFESSOR NIVEL SUPERIOR PÓS-GRADUADO',
      lotacao_orgao: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      carga_horaria: 30,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 60,
      acumulacao_legal: true,
      enquadramento: "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)",
      parecer_hera:
        'Duplo vínculo municipal interno ativo em Ceará-Mirim. Acumulação lícita de 2 matrículas de magistério (30h + 30h = 60h semanais).',
    },
    potencial_permuta: {
      polo_parceiro: 'Polo Ceará-Mirim (Rede SMEB)',
      otimizacao_logistica: 'Atuação concentrada na própria rede municipal com compatibilização horária regular.',
    },
  },
  {
    servidor_referencia: {
      municipio: 'Ceará-Mirim',
      matricula: '0067734',
      nome_completo: 'SUZANA MARIA GALDINO DA SILVA',
      cpf_mascarado: '###.945.894-##',
      cpf_miolo: '945894',
      cargo: 'C - PROFESSOR DE ANOS INICIAIS',
      escola_origem: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      carga_horaria: 25,
      status: 'ATIVO',
    },
    vinculo_externo_detectado: {
      ente_origem: 'Prefeitura Municipal de Ceará-Mirim (Vínculo 2)',
      matricula: '0067734',
      cargo: 'MERENDEIRO',
      lotacao_orgao: 'SECRETARIA MUNICIPAL DE EDUCAÇÃO BÁSICA',
      carga_horaria: 40,
      situacao_vinculo: 'ATIVO',
    },
    auditoria_constitucional: {
      carga_horaria_total: 65,
      acumulacao_legal: false,
      enquadramento: 'Não enquadrado nas exceções constitucionais de acumulação remunerada',
      parecer_hera:
        'Alerta de inconformidade: jornada total de 65h semanais (40h Merendeiro + 25h Professor) ultrapassa o limite de 60h e combina cargo não técnico com magistério, violando o Art. 37, XVI da CF/88.',
    },
    potencial_permuta: {
      polo_parceiro: 'Comissão de Acúmulo de Cargos (SMEB / SEAD)',
      otimizacao_logistica: 'Requer instauração de processo administrativo de opção de regime ou redução de jornada.',
    },
  },
];

export const SERVIDORES_ESTADO_RN: DocenteSeedRecord[] = [
  { n: 'ODJAIME CAMARA DE ARAUJO', m: '184920-1', g: 'PROFESSOR EFETIVO (HISTÓRIA)', h: '30h', l: 'E. E. Augusto Severo (Natal)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'FRANCISCO DE ASSIS MEDEIROS', m: '192341-2', g: 'PROFESSOR EFETIVO (MATEMÁTICA)', h: '30h', l: 'Colégio Estadual Monsenhor Urbano (Ceará-Mirim)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'MARIA APARECIDA DA SILVA COSTA', m: '178923-4', g: 'PROFESSOR EFETIVO (LÍNGUA PORTUGUESA)', h: '30h', l: 'E. E. Desembargador Silvino Bezerra (Ceará-Mirim)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'JOSE CARLOS DO NASCIMENTO', m: '204891-0', g: 'PROFESSOR EFETIVO (GEOGRAFIA)', h: '30h', l: 'E. E. Professor Edgar Barbosa (Natal)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'ANA CLAUDIA BEZERRA LIMA', m: '211904-8', g: 'PROFESSOR EFETIVO (CIÊNCIAS BIOLÓGICAS)', h: '30h', l: 'E. E. Walter Duarte Pereira (Natal)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'MARCOS ANTONIO ALVES PEREIRA', m: '198762-3', g: 'PROFESSOR EFETIVO (EDUCAÇÃO FÍSICA)', h: '30h', l: 'Colégio Estadual Monsenhor Urbano (Ceará-Mirim)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'LUCIA DE FATIMA RODRIGUES', m: '165432-9', g: 'ESPECIALISTA EM EDUCAÇÃO (PEDAGOGIA)', h: '30h', l: 'DIREC Natal / Sede SEEC RN', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'RAIMUNDO NONATO FERREIRA', m: '223401-5', g: 'PROFESSOR EFETIVO (LÍNGUA INGLESA)', h: '30h', l: 'E. E. Desembargador Silvino Bezerra (Ceará-Mirim)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'SANDRA REGINA DE SOUZA', m: '189045-7', g: 'PROFESSOR EFETIVO (ARTES)', h: '30h', l: 'E. E. Dinarte Mariz (Natal)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
  { n: 'PAULO ROBERTO TAVARES', m: '201984-6', g: 'PROFESSOR EFETIVO (FÍSICA/QUÍMICA)', h: '30h', l: 'Colégio Estadual Monsenhor Urbano (Ceará-Mirim)', ente: 'Governo do Estado (SEEC)', orgao: 'SEEC / Governo do Estado do RN' },
];

export const PORTAIS: PortalTransparenciaItem[] = [
  { nome: 'Ceará-Mirim (Base Local SMEB)', regiao: 'Grande Natal', tecnologia: 'TopSolutions RN • CSV', url: 'https://pmcearamirimrn.transparencia.topsolutionsrn.com.br/servidores', dataUltimoCsv: '12/10/2026' },
  { nome: 'Parnamirim', regiao: 'Grande Natal', tecnologia: 'Portal Transparência • CSV', url: 'https://transparencia.parnamirim.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'São Gonçalo do Amarante', regiao: 'Grande Natal', tecnologia: 'TopSolutions / Exportação CSV', url: 'https://saogoncalo.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Macaíba', regiao: 'Grande Natal', tecnologia: 'TopSolutions RN • CSV', url: 'https://macaiba.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Extremoz', regiao: 'Grande Natal', tecnologia: 'TopSolutions RN • CSV', url: 'https://extremoz.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Nísia Floresta', regiao: 'Agreste / Litoral', tecnologia: 'TopSolutions RN • CSV', url: 'https://nisiafloresta.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Monte Alegre', regiao: 'Agreste', tecnologia: 'TopSolutions RN • CSV', url: 'https://montealegre.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Ielmo Marinho', regiao: 'Potengi', tecnologia: 'TopSolutions RN • CSV', url: 'https://ielmomarinho.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'São Paulo do Potengi', regiao: 'Potengi', tecnologia: 'TopSolutions RN • CSV', url: 'https://saopaulodopotengi.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'João Câmara', regiao: 'Mato Grande', tecnologia: 'TopSolutions RN • CSV', url: 'https://joaocamara.rn.gov.br', dataUltimoCsv: '31/12/2024' },
  { nome: 'Poço Branco', regiao: 'Mato Grande', tecnologia: 'TopSolutions RN • CSV', url: 'https://pocobranco.rn.gov.br', dataUltimoCsv: '31/07/2026' },
  { nome: 'Taipú', regiao: 'Mato Grande', tecnologia: 'TopSolutions RN • CSV', url: 'https://taipu.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Touros', regiao: 'Litoral Norte', tecnologia: 'TopSolutions RN • CSV', url: 'https://touros.rn.gov.br', dataUltimoCsv: '12/10/2026' },
  { nome: 'Rio do Fogo', regiao: 'Litoral Norte', tecnologia: 'TopSolutions RN • CSV', url: 'https://riodofogo.rn.gov.br', dataUltimoCsv: '31/07/2026' },
  { nome: 'Natal', regiao: 'Grande Natal', tecnologia: 'Portal Transparência SME • CSV', url: 'https://www.natal.rn.gov.br/transparencia', dataUltimoCsv: '12/10/2026' },
  { nome: 'Governo do Estado do RN (SEEC)', regiao: 'Estadual', tecnologia: 'Playwright SPA (SEAD/COPES)', url: 'https://remuneracao.rn.gov.br/table-people', dataUltimoCsv: '12/10/2026' },
];

export function normalizarTexto(txt?: string | null): string {
  if (!txt) return '';
  return String(txt)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function normalizarBusca(txt?: string | null): string {
  return normalizarTexto(txt);
}

export function normalizarMatriculaComparacao(matRaw?: string | null): string {
  return String(matRaw || '').replace(/[^a-zA-Z0-9]/g, '').replace(/^0+/, '').toUpperCase();
}

export function extrairMioloCpf(cpf?: string | null): string {
  if (!cpf) return '';
  const digits = String(cpf).replace(/\D/g, '');
  if (digits.length === 6) return digits;
  if (digits.length === 11) return digits.slice(3, 9);
  return digits.length >= 6 ? digits.slice(0, 6) : digits;
}

export function parseCargaHoraria(ch?: string | number | null): number {
  if (!ch) return 30;
  const match = String(ch).match(/\d+/);
  if (match) {
    const val = parseInt(match[0], 10);
    return val > 0 ? val : 30;
  }
  return 30;
}

export function extrairMunicipioOrigem(nomeOrigem?: string): string {
  const str = String(nomeOrigem || '').toLowerCase();
  if (str.includes('governo do estado') || str.includes('seec') || str.includes('estadual')) return 'Governo do Estado (SEEC)';
  if (str.includes('ceará-mirim') || str.includes('ceara-mirim') || str.includes('smeb')) return 'Ceará-Mirim';
  if (str.includes('natal')) return 'Natal';
  if (str.includes('extremoz')) return 'Extremoz';
  if (str.includes('são gonçalo') || str.includes('sao goncalo') || str.includes('sga')) return 'São Gonçalo do Amarante';
  if (str.includes('macaíba') || str.includes('macaiba')) return 'Macaíba';
  if (str.includes('parnamirim')) return 'Parnamirim';
  if (str.includes('nísia') || str.includes('nisia')) return 'Nísia Floresta';
  if (str.includes('monte alegre')) return 'Monte Alegre';
  if (str.includes('ielmo marinho') || str.includes('ielmo')) return 'Ielmo Marinho';
  if (str.includes('potengi') || str.includes('são paulo') || str.includes('sao paulo')) return 'São Paulo do Potengi';
  if (str.includes('joão câmara') || str.includes('joao camara') || str.includes('câmara') || str.includes('camara')) return 'João Câmara';
  if (str.includes('poço branco') || str.includes('poco branco')) return 'Poço Branco';
  if (str.includes('taipú') || str.includes('taipu')) return 'Taipú';
  if (str.includes('touros')) return 'Touros';
  if (str.includes('rio do fogo')) return 'Rio do Fogo';
  return 'Ceará-Mirim';
}

export function auditarAcumulacaoCF37(
  cargoA: string,
  chA: string | number,
  cargoB: string,
  chB: string | number,
  enteA?: string,
  enteB?: string
): AuditoriaCF37Result {
  const chNumA = parseCargaHoraria(chA);
  const chNumB = parseCargaHoraria(chB);
  const chTotal = chNumA + chNumB;

  const normA = normalizarTexto(cargoA);
  const normB = normalizarTexto(cargoB);

  const isDocenteA =
    normA.includes('PROFESSOR') ||
    normA.includes('DOCENTE') ||
    normA.includes('PEDAGOGO') ||
    normA.includes('EDUCADOR') ||
    normA.includes('MAGISTERIO');
  const isDocenteB =
    normB.includes('PROFESSOR') ||
    normB.includes('DOCENTE') ||
    normB.includes('PEDAGOGO') ||
    normB.includes('EDUCADOR') ||
    normB.includes('MAGISTERIO');

  const isTecnicoA = (normA.includes('TECNICO') || normA.includes('ANALISTA') || normA.includes('ESPECIALISTA')) && !isDocenteA;
  const isTecnicoB = (normB.includes('TECNICO') || normB.includes('ANALISTA') || normB.includes('ESPECIALISTA')) && !isDocenteB;

  let enquadramento = 'Não enquadrado nas exceções constitucionais de acumulação remunerada';
  let legal = false;

  if (isDocenteA && isDocenteB) {
    legal = true;
    enquadramento = "Art. 37, XVI, 'a' da CF/88 (dois cargos de professor)";
  } else if ((isDocenteA && isTecnicoB) || (isTecnicoA && isDocenteB)) {
    legal = true;
    enquadramento = "Art. 37, XVI, 'b' da CF/88 (um cargo de professor com outro técnico ou científico)";
  }

  let parecer = '';
  if (!legal) {
    parecer =
      'Vínculos incompatíveis com o caput do Art. 37, XVI da CF/88. Acumulação remunerada não autorizada entre ' +
      (enteA || 'Ceará-Mirim') +
      ' e ' +
      (enteB || 'ente externo') +
      '.';
  } else if (chTotal > 60) {
    legal = false;
    parecer =
      'Alerta de incompatibilidade: a soma das cargas horárias (' +
      chNumA +
      'h + ' +
      chNumB +
      'h = ' +
      chTotal +
      'h semanais) ultrapassa o teto de 60h semanais do TCU/STJ.';
  } else {
    parecer =
      'Acumulação lícita e regular conforme ' +
      enquadramento +
      '. Carga horária total acumulada de ' +
      chTotal +
      'h semanais dentro do teto constitucional de 60 horas.';
  }

  return {
    carga_horaria_total: chTotal,
    acumulacao_legal: legal,
    enquadramento,
    parecer_hera: parecer,
  };
}

function getServidoresUnificadosRaw(): Array<Record<string, unknown>> {
  if (typeof window !== 'undefined' && window.OlymposServidores && typeof window.OlymposServidores.obterTodos === 'function') {
    return window.OlymposServidores.obterTodos() as unknown as Array<Record<string, unknown>>;
  }
  const g = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>) : null;
  const gServ = g?.OlymposServidores as { obterTodos?: () => Array<Record<string, unknown>> } | undefined;
  if (gServ && typeof gServ.obterTodos === 'function') {
    return gServ.obterTodos();
  }
  return [];
}

export function obterColecaoServidoresCadmo(): ServidorCadmoConsolidado[] {
  const servidoresMap = new Map<string, ServidorCadmoConsolidado>();

  function registrar(s: Record<string, unknown>, entePadrao: string): void {
    if (!s) return;
    const nome = s.nome || s.n;
    if (!nome) return;
    const mat = String(s.matricula || s.m || '');
    const cargo = String(s.cargo || s.g || 'Servidor Público');
    const ente = String(s.ente || s.orgao || entePadrao || 'Ceará-Mirim');
    const ch = String(s.h || (s.cargaHoraria ? String(s.cargaHoraria) + 'h' : '30h'));
    const lot = String(s.lotacao || s.l || '');
    const quadro = String(s.quadro || 'Docente');
    const key = normalizarTexto(String(nome)) + '|' + normalizarMatriculaComparacao(mat);

    if (!servidoresMap.has(key)) {
      servidoresMap.set(key, {
        n: String(nome).trim(),
        nome: String(nome).trim(),
        m: mat.trim(),
        matricula: mat.trim(),
        g: cargo.trim(),
        cargo: cargo.trim(),
        h: ch.trim(),
        cargaHorariaTexto: ch.trim(),
        l: lot.trim(),
        lotacao: lot.trim(),
        ente: ente.trim(),
        quadro,
      });
    }
  }

  (DOCENTES_CEARA_MIRIM || []).forEach((d) => {
    registrar(d as unknown as Record<string, unknown>, 'SMEB Ceará-Mirim');
  });

  (SERVIDORES_ESTADO_RN || []).forEach((d) => {
    registrar(d as unknown as Record<string, unknown>, 'Governo do Estado (SEEC)');
  });

  const unificados = getServidoresUnificadosRaw();
  (unificados || []).forEach((s) => {
    registrar(s, String(s.ente || 'Público'));
  });

  return Array.from(servidoresMap.values());
}

export function popularDatalistServidores(): void {
  const datalist = document.getElementById('listaServidoresCearaMirim');
  if (!datalist) return;
  datalist.replaceChildren();

  const fragment = document.createDocumentFragment();
  const servidores = obterColecaoServidoresCadmo();
  servidores.forEach((d) => {
    const opt = document.createElement('option');
    opt.value = d.n;
    opt.label = d.m + ' • ' + d.g + ' (' + (d.ente ? d.ente + ' - ' : '') + d.h + ')';
    opt.dataset.matricula = d.m;
    opt.dataset.cargo = d.g;
    opt.dataset.ch = d.h;
    opt.dataset.lotacao = d.l || '';
    opt.dataset.ente = d.ente || '';
    opt.dataset.quadro = d.quadro || '';
    fragment.appendChild(opt);
  });
  datalist.appendChild(fragment);
}

export function sincronizarServidoresUnificados(notificarUsuario?: boolean): ServidorCadmoConsolidado[] {
  popularDatalistServidores();
  const servidores = obterColecaoServidoresCadmo();

  const badgeRef = document.getElementById('cadmoBadgeBaseRef');
  if (badgeRef) {
    badgeRef.innerHTML =
      '<span class="status-dot"></span> ' + servidores.length + ' Servidores Sincronizados (5 Entes Monitorados)';
  }

  if (notificarUsuario && typeof window !== 'undefined' && window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
    window.OlymposApp.showToast('Papiro de Cadmo: ' + servidores.length + ' servidores sincronizados com sucesso!', false);
  }

  return servidores;
}

export function garantirBancoPermutasInicial(): void {
  try {
    const gravado = localStorage.getItem(BANCO_STORAGE_KEY);
    if (gravado && (gravado.includes('2026-1042') || gravado.includes('Mariana Medeiros') || gravado.includes('perm_real_'))) {
      localStorage.setItem(BANCO_STORAGE_KEY, JSON.stringify([]));
    }
  } catch (e) {
    console.warn('[PapiroCadmo] LocalStorage inacessível para banco de permutas:', e);
  }
}

export function obterBancoPermutas(): IntencaoPermuta[] {
  try {
    const raw = localStorage.getItem(BANCO_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) {
        return (arr as IntencaoPermuta[]).filter((item) => {
          const mat = String(item.matricula || '');
          const nome = String(item.nome || '');
          const id = String(item.id || '');
          return (
            !mat.startsWith('2026-') &&
            !id.startsWith('perm_real_') &&
            !nome.includes('Mariana Medeiros') &&
            !nome.includes('Carlos Eduardo Nogueira')
          );
        });
      }
    }
  } catch (e) {
    console.warn('[PapiroCadmo] Erro ao analisar banco de permutas:', e);
  }
  return [];
}

export function calcularCompatibilidadeHera(intA: IntencaoPermuta, intB: IntencaoPermuta): HeraCompatibilidade {
  let ptsCargo = 0;
  const mesmoCargo = intA.cargo === intB.cargo;
  const mesmaDisciplina = intA.disciplina === intB.disciplina;

  if (mesmoCargo && mesmaDisciplina) ptsCargo = 40;
  else if (mesmoCargo) ptsCargo = 28;
  else if (mesmaDisciplina) ptsCargo = 18;

  let ptsCH = 0;
  const chA = parseInt(intA.cargaHoraria, 10) || 30;
  const chB = parseInt(intB.cargaHoraria, 10) || 30;
  const diffCH = Math.abs(chA - chB);
  if (diffCH === 0) ptsCH = 30;
  else if (diffCH <= 10) ptsCH = 16;

  let ptsRota = 0;
  const munOrigA = intA.municipioOrigem || extrairMunicipioOrigem(intA.origem);
  const munDestA = intA.destino;
  const munOrigB = intB.municipioOrigem || extrairMunicipioOrigem(intB.origem);
  const munDestB = intB.destino;

  const sOrigA = String(munOrigA || '').toLowerCase();
  const sDestA = String(munDestA || '').toLowerCase();
  const sOrigB = String(munOrigB || '').toLowerCase();
  const sDestB = String(munDestB || '').toLowerCase();

  const rotaInversaExata = Boolean(sOrigA && sDestB && sOrigB && sDestA) && sOrigA === sDestB && sOrigB === sDestA;
  if (rotaInversaExata) {
    ptsRota = 30;
  } else if ((sOrigA && sDestB && sOrigA === sDestB) || (sOrigB && sDestA && sOrigB === sDestA)) {
    ptsRota = 18;
  } else {
    ptsRota = 5;
  }

  const scoreTotal = ptsCargo + ptsCH + ptsRota;

  let nivel: 'Excelente' | 'Boa' | 'Regular' = 'Regular';
  let badgeClass = 'badge-regular';
  let parecerHera = 'Parecer Hera: Requer análise curricular detalhada e adequação de carga horária pela Comissão de RH.';

  if (scoreTotal >= 80) {
    nivel = 'Excelente';
    badgeClass = 'badge-excelente';
    parecerHera = 'Parecer Hera: Compatibilidade pedagógica e rota geográfica recíproca perfeitas. Deferimento prioritário recomendado.';
  } else if (scoreTotal >= 60) {
    nivel = 'Boa';
    badgeClass = 'badge-boa';
    parecerHera = 'Parecer Hera: Viabilidade operacional confirmada. Necessário alinhamento de turno ou ajuste funcional leve.';
  }

  return {
    score: scoreTotal,
    nivel,
    badgeClass,
    ptsCargo,
    ptsCH,
    ptsRota,
    parecerHera,
  };
}

export function buscarInformacoesServidor(termoRaw: string): DossieServidorCadmo[] {
  const termoLimpo = String(termoRaw || '').trim();
  if (!termoLimpo) return [];

  const termoNorm = normalizarBusca(termoLimpo);
  const tokensNome = termoNorm.split(' ').filter(Boolean);
  const termoMatDigitos = normalizarMatriculaComparacao(termoLimpo);
  const isBuscaNumerica = /\d/.test(termoLimpo);

  function correspondeAoTermo(nomeSrv?: string, matSrv?: string): boolean {
    const nNorm = normalizarBusca(nomeSrv);
    const mRawNorm = normalizarBusca(matSrv);
    const mDig = normalizarMatriculaComparacao(matSrv);

    if (isBuscaNumerica && termoMatDigitos.length >= 2) {
      if (mRawNorm.includes(termoNorm) || mDig === termoMatDigitos || (termoMatDigitos.length >= 3 && mDig.includes(termoMatDigitos))) {
        return true;
      }
    }
    if (tokensNome.length > 0) {
      return tokensNome.every((tk) => nNorm.includes(tk) || mRawNorm.includes(tk));
    }
    return false;
  }

  interface InternalDossie {
    chave: string;
    nome: string;
    cpfMascarado: string | null;
    matriculas: string[];
    vinculos: DossieVinculoItem[];
    intencoesPermuta: IntencaoPermuta[];
    parecerExternoHera: {
      auditoria: AuditoriaCF37Result;
      potencialPermuta: { polo_parceiro: string; otimizacao_logistica: string } | null;
    } | null;
  }

  const dossiePorChave: Record<string, InternalDossie> = {};

  function obterOuCriarDossie(nomeOriginal: string): InternalDossie | null {
    const chave = normalizarBusca(nomeOriginal);
    if (!chave) return null;
    if (!dossiePorChave[chave]) {
      dossiePorChave[chave] = {
        chave,
        nome: String(nomeOriginal || '').trim(),
        cpfMascarado: null,
        matriculas: [],
        vinculos: [],
        intencoesPermuta: [],
        parecerExternoHera: null,
      };
    }
    return dossiePorChave[chave];
  }

  function adicionarVinculo(dossie: InternalDossie | null, vinculo: DossieVinculoItem): void {
    if (!dossie || !vinculo) return;
    const matStr = String(vinculo.matricula || '').trim();
    const matKey =
      normalizarBusca(vinculo.ente) + '|' + normalizarMatriculaComparacao(matStr) + '|' + normalizarBusca(vinculo.cargo);
    const jaExiste = dossie.vinculos.some(
      (v) =>
        normalizarBusca(v.ente) + '|' + normalizarMatriculaComparacao(v.matricula) + '|' + normalizarBusca(v.cargo) === matKey
    );
    if (!jaExiste) {
      dossie.vinculos.push(vinculo);
    }
    if (matStr && dossie.matriculas.indexOf(matStr) === -1) {
      dossie.matriculas.push(matStr);
    }
  }

  const chavesEncontradas: Record<string, boolean> = {};

  (DOCENTES_CEARA_MIRIM || []).forEach((d) => {
    if (correspondeAoTermo(d.n, d.m)) chavesEncontradas[normalizarBusca(d.n)] = true;
  });

  (SERVIDORES_ESTADO_RN || []).forEach((d) => {
    if (correspondeAoTermo(d.n, d.m)) chavesEncontradas[normalizarBusca(d.n)] = true;
  });

  const servidoresUnificados = getServidoresUnificadosRaw();
  (servidoresUnificados || []).forEach((s) => {
    const nomeS = String(s.nome || s.n || '');
    const matS = String(s.matricula || s.m || '');
    if (correspondeAoTermo(nomeS, matS)) chavesEncontradas[normalizarBusca(nomeS)] = true;
  });

  (VINCULOS_TRANSPARENCIA || []).forEach((v) => {
    const sr = v.servidor_referencia;
    const ve = v.vinculo_externo_detectado;
    if (correspondeAoTermo(sr.nome_completo, sr.matricula) || correspondeAoTermo(sr.nome_completo, ve.matricula)) {
      chavesEncontradas[normalizarBusca(sr.nome_completo)] = true;
    }
  });

  const bancoPermutas = obterBancoPermutas();
  bancoPermutas.forEach((p) => {
    if (correspondeAoTermo(p.nome, p.matricula)) chavesEncontradas[normalizarBusca(p.nome)] = true;
  });

  if (Object.keys(chavesEncontradas).length === 0) return [];

  (DOCENTES_CEARA_MIRIM || []).forEach((d) => {
    const k = normalizarBusca(d.n);
    if (!chavesEncontradas[k]) return;
    adicionarVinculo(obterOuCriarDossie(d.n), {
      ente: d.ente || 'SMEB Ceará-Mirim',
      matricula: d.m,
      cargo: d.g,
      cargaHoraria: parseCargaHoraria(d.h),
      cargaHorariaTexto: String(d.h || '30h'),
      lotacao: d.l || 'Rede Municipal SMEB Ceará-Mirim',
      situacao: 'Efetivo / Ativo',
    });
  });

  (SERVIDORES_ESTADO_RN || []).forEach((d) => {
    const k = normalizarBusca(d.n);
    if (!chavesEncontradas[k]) return;
    adicionarVinculo(obterOuCriarDossie(d.n), {
      ente: d.ente || 'Governo do Estado (SEEC/RN)',
      matricula: d.m,
      cargo: d.g,
      cargaHoraria: parseCargaHoraria(d.h),
      cargaHorariaTexto: String(d.h || '30h'),
      lotacao: d.l || 'Rede Estadual SEEC/RN',
      situacao: 'Efetivo / Ativo',
    });
  });

  (servidoresUnificados || []).forEach((s) => {
    const nomeS = String(s.nome || s.n || '');
    const k = normalizarBusca(nomeS);
    if (!chavesEncontradas[k]) return;
    const dossie = obterOuCriarDossie(nomeS);
    if (dossie && s.cpfMascarado && !dossie.cpfMascarado) {
      dossie.cpfMascarado = String(s.cpfMascarado);
    }
    adicionarVinculo(dossie, {
      ente: String(s.ente || s.orgao || 'Ente Federativo'),
      matricula: String(s.matricula || s.m || ''),
      cargo: String(s.cargo || s.g || ''),
      cargaHoraria: parseCargaHoraria((s.cargaHoraria || s.h) as string | number),
      cargaHorariaTexto: String(s.cargaHorariaTexto || s.h || '30h'),
      lotacao: String(s.lotacao || s.l || 'Lotação não informada'),
      situacao: String(s.situacao || s.status || 'Efetivo / Ativo'),
    });
  });

  (VINCULOS_TRANSPARENCIA || []).forEach((v) => {
    const sr = v.servidor_referencia;
    const ve = v.vinculo_externo_detectado;
    const k = normalizarBusca(sr.nome_completo);
    if (!chavesEncontradas[k]) return;
    const dossie = obterOuCriarDossie(sr.nome_completo);
    if (dossie && sr.cpf_mascarado && !dossie.cpfMascarado) {
      dossie.cpfMascarado = sr.cpf_mascarado;
    }
    if (sr.matricula) {
      adicionarVinculo(dossie, {
        ente: 'SMEB Ceará-Mirim',
        matricula: sr.matricula,
        cargo: sr.cargo || 'Professor',
        cargaHoraria: parseCargaHoraria(sr.carga_horaria),
        cargaHorariaTexto: sr.carga_horaria + 'h',
        lotacao: sr.escola_origem || 'Rede Municipal SMEB Ceará-Mirim',
        situacao: 'Efetivo / Ativo',
      });
    }
    if (ve.matricula) {
      adicionarVinculo(dossie, {
        ente: ve.ente_origem || 'Ente Externo',
        matricula: ve.matricula,
        cargo: ve.cargo || 'Cargo Público',
        cargaHoraria: parseCargaHoraria(ve.carga_horaria),
        cargaHorariaTexto: ve.carga_horaria + 'h',
        lotacao: ve.lotacao_orgao || ve.ente_origem || 'Órgão Externo',
        situacao: ve.situacao_vinculo || 'Ativo',
      });
    }
    if (dossie && v.auditoria_constitucional) {
      dossie.parecerExternoHera = {
        auditoria: v.auditoria_constitucional,
        potencialPermuta: v.potencial_permuta || null,
      };
    }
  });

  bancoPermutas.forEach((p) => {
    const k = normalizarBusca(p.nome);
    if (!chavesEncontradas[k]) return;
    const dossie = obterOuCriarDossie(p.nome);
    if (!dossie) return;
    dossie.intencoesPermuta.push(p);
    if (dossie.vinculos.length === 0) {
      adicionarVinculo(dossie, {
        ente: p.municipioOrigem || 'SMEB Ceará-Mirim',
        matricula: p.matricula,
        cargo: p.cargo + (p.disciplina ? ' (' + p.disciplina + ')' : ''),
        cargaHoraria: parseCargaHoraria(p.cargaHoraria),
        cargaHorariaTexto: p.cargaHoraria || '30h',
        lotacao: p.origem || 'Unidade Escolar',
        situacao: 'Com Intenção de Permuta',
      });
    }
  });

  const resultados: DossieServidorCadmo[] = Object.keys(dossiePorChave).map((k) => {
    const d = dossiePorChave[k];
    const chTotal = d.vinculos.reduce((acc, item) => acc + (Number(item.cargaHoraria) || 0), 0);

    let auditoria: DossieServidorCadmo['auditoriaConstitucional'];
    if (d.parecerExternoHera && d.parecerExternoHera.auditoria) {
      auditoria = {
        regular: Boolean(d.parecerExternoHera.auditoria.acumulacao_legal) && chTotal <= 60,
        enquadramento: d.parecerExternoHera.auditoria.enquadramento,
        parecer: d.parecerExternoHera.auditoria.parecer_hera,
        potencialPermuta: d.parecerExternoHera.potencialPermuta,
      };
    } else if (d.vinculos.length === 1) {
      auditoria = {
        regular: chTotal <= 60,
        enquadramento: 'Vínculo Funcional Único',
        parecer:
          'Servidor possui 1 vínculo ativo identificado (' + chTotal + 'h semanais), apto para análise de permuta intermunicipal.',
        potencialPermuta: null,
      };
    } else if (d.vinculos.length === 2) {
      const vA = d.vinculos[0];
      const vB = d.vinculos[1];
      const auditCalc = auditarAcumulacaoCF37(vA.cargo, vA.cargaHoraria, vB.cargo, vB.cargaHoraria, vA.ente, vB.ente);
      auditoria = {
        regular: auditCalc.acumulacao_legal,
        enquadramento: auditCalc.enquadramento,
        parecer: auditCalc.parecer_hera,
        potencialPermuta: null,
      };
    } else {
      auditoria = {
        regular: false,
        enquadramento: 'Alerta CF/88 Art. 37, XVI (Múltiplos Vínculos)',
        parecer:
          'Foram identificados ' +
          d.vinculos.length +
          ' vínculos ativos somando ' +
          chTotal +
          'h semanais. A Constituição Federal autoriza no máximo 2 vínculos cumuláveis (teto de 60h).',
        potencialPermuta: null,
      };
    }

    return {
      nome: d.nome,
      cpfMascarado: d.cpfMascarado,
      matriculas: d.matriculas,
      cargaHorariaTotal: chTotal,
      totalVinculos: d.vinculos.length,
      vinculos: d.vinculos,
      auditoriaConstitucional: auditoria,
      intencoesPermuta: d.intencoesPermuta,
    };
  });

  resultados.sort((a, b) => {
    if (b.totalVinculos !== a.totalVinculos) return b.totalVinculos - a.totalVinculos;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return resultados;
}

export function processarArquivoCsv(
  textoCsv: string,
  nomeArquivo: string,
  onCrossMatchesFound: () => void
): void {
  try {
    const linhas = textoCsv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (linhas.length < 2) {
      window.OlymposApp?.showToast?.('Arquivo CSV vazio ou sem linhas suficientes.', true);
      return;
    }

    let sep = ';';
    if (linhas[0].includes(';') || (linhas[2] && linhas[2].includes(';'))) sep = ';';
    else if (linhas[0].includes(',') || (linhas[2] && linhas[2].includes(','))) sep = ',';
    else if (linhas[0].includes('\t')) sep = '\t';

    let headerIdx = 0;
    for (let i = 0; i < Math.min(10, linhas.length); i++) {
      const lNorm = normalizarTexto(linhas[i]);
      if (lNorm.includes('MATRICULA') || lNorm.includes('NOME') || lNorm.includes('CPF') || lNorm.includes('CARGO')) {
        headerIdx = i;
        break;
      }
    }

    const headers = linhas[headerIdx].split(sep).map((h) => normalizarTexto(h.replace(/["']/g, '')));
    const idxMat = headers.findIndex((h) => h.includes('MATRICULA'));
    const idxNome = headers.findIndex((h) => h.includes('NOME') || h.includes('SERVIDOR'));
    const idxCpf = headers.findIndex((h) => h.includes('CPF'));
    const idxCargo = headers.findIndex((h) => h.includes('CARGO'));
    const idxCH = headers.findIndex((h) => h.includes('CARGA') || h.includes('CH') || h.includes('JORNADA'));
    const idxLot = headers.findIndex((h) => h.includes('LOTACAO') || h.includes('ORGAO') || h.includes('SECRETARIA'));
    const idxStatus = headers.findIndex(
      (h) => h.includes('SITUACAO') || h.includes('VINCULO') || h.includes('STATUS') || h.includes('INATIVACAO')
    );

    if (idxNome === -1) {
      window.OlymposApp?.showToast?.('Coluna de Nome não identificada no CSV.', true);
      return;
    }

    const novosServidores: DocenteSeedRecord[] = [];
    for (let i = headerIdx + 1; i < linhas.length; i++) {
      const cols = linhas[i].split(sep).map((c) => c.replace(/^["']|["']$/g, '').trim());
      if (cols.length <= idxNome) continue;
      const nome = cols[idxNome];
      if (!nome) continue;

      const mat = idxMat !== -1 ? cols[idxMat] : '00' + i * 13;
      const cpf = idxCpf !== -1 ? cols[idxCpf] : '';
      const cargo = idxCargo !== -1 ? cols[idxCargo] : 'PROFESSOR';
      const ch = idxCH !== -1 ? cols[idxCH] : '30h';
      const lot = idxLot !== -1 ? cols[idxLot] : '';
      const status = idxStatus !== -1 ? cols[idxStatus] : 'Ativo';

      novosServidores.push({
        m: mat,
        n: nome.toUpperCase(),
        c: cpf,
        g: cargo.toUpperCase(),
        h: ch || '30h',
        l: lot,
        status,
      });
    }

    const isCearaMirim = normalizarTexto(nomeArquivo).includes('CEARA') || normalizarTexto(linhas[0]).includes('CEARA MIRIM');

    if (isCearaMirim) {
      const servidoresValidos = novosServidores.filter(
        (s) => !normalizarTexto(s.status).includes('INATIVO') && !normalizarTexto(s.status).includes('EXONERADO')
      );
      if (servidoresValidos.length > 0) {
        setDocentesCearaMirim(servidoresValidos);
        popularDatalistServidores();
      }
      const badgeRef = document.getElementById('cadmoBadgeBaseRef');
      if (badgeRef) {
        badgeRef.textContent = 'Ceará-Mirim (' + novosServidores.length + ' servidores carregados via ' + nomeArquivo + ')';
      }
      window.OlymposApp?.showToast?.('Base de Ceará-Mirim atualizada com sucesso (' + novosServidores.length + ' servidores)!');
    } else {
      const nomeEnte = nomeArquivo.replace(/\.csv$/i, '').replace(/[-_]/g, ' ').toUpperCase();
      let novosCruzamentos = 0;

      novosServidores.forEach((ext) => {
        const normExt = normalizarTexto(ext.n);
        const mioloExt = extrairMioloCpf(ext.c);

        const matchCeara = DOCENTES_CEARA_MIRIM.find((c) => {
          if (normalizarTexto(c.n) !== normExt) return false;
          const mioloC = extrairMioloCpf(c.c);
          if (mioloC && mioloExt && mioloC !== mioloExt) return false;
          return true;
        });

        if (matchCeara) {
          const audit = auditarAcumulacaoCF37(matchCeara.g, matchCeara.h, ext.g, ext.h, 'Ceará-Mirim', nomeEnte);
          VINCULOS_TRANSPARENCIA.unshift({
            servidor_referencia: {
              municipio: 'Ceará-Mirim',
              matricula: matchCeara.m,
              nome_completo: matchCeara.n,
              cpf_mascarado: matchCeara.c,
              cpf_miolo: extrairMioloCpf(matchCeara.c),
              cargo: matchCeara.g,
              escola_origem: matchCeara.l || 'SMEB Ceará-Mirim',
              carga_horaria: parseCargaHoraria(matchCeara.h),
              status: 'ATIVO',
            },
            vinculo_externo_detectado: {
              ente_origem: nomeEnte,
              matricula: ext.m,
              cargo: ext.g,
              lotacao_orgao: ext.l || nomeEnte,
              carga_horaria: parseCargaHoraria(ext.h),
              situacao_vinculo: ext.status || 'ATIVO',
            },
            auditoria_constitucional: audit,
            potencial_permuta: {
              polo_parceiro: 'Polo ' + nomeEnte,
              otimizacao_logistica: 'Oportunidade de permuta com redução de trajeto vinculada a ' + nomeEnte + '.',
            },
          });
          novosCruzamentos++;
        }
      });

      if (novosCruzamentos > 0) {
        onCrossMatchesFound();
        window.OlymposApp?.showToast?.(
          'Cruzamento de vínculos: ' + novosCruzamentos + ' correspondência(s) encontrada(s) em ' + nomeEnte + '!'
        );
      } else {
        window.OlymposApp?.showToast?.('Nenhum servidor com acúmulo correspondente localizado nesta planilha.');
      }
    }
  } catch (err) {
    console.error('[PapiroCadmo] Erro ao processar CSV:', err);
    window.OlymposApp?.showToast?.('Erro ao processar estrutura do CSV: ' + (err as Error).message, true);
  }
}

export function limparConsultaServidorCard(): void {
  const input = document.getElementById('consultaServidorInput') as HTMLInputElement | null;
  const btnLimpar = document.getElementById('btnLimparConsultaServidor');
  const badge = document.getElementById('badgeStatusConsultaServidor');
  const box = document.getElementById('resultadoConsultaServidorCadmo');

  if (input) input.value = '';
  if (btnLimpar) btnLimpar.classList.add('hidden');
  if (badge) {
    badge.className = 'pill-badge pill-gold';
    badge.textContent = 'Pronto para consulta';
  }
  if (box) {
    box.innerHTML =
      '<div class="servidor-lookup-empty">' +
      '<span>' +
      (window.OlymposIcons ? window.OlymposIcons.ui('lightbulb', 14) : '') +
      ' Informe o <strong>nome</strong> (completo ou parcial) ou a <strong>matrícula funcional</strong> acima para exibir a ficha consolidada de vínculos, carga horária acumulada, lotação escolar e compatibilidade de permuta.</span>' +
      '</div>';
  }
}

export function executarConsultaServidorCard(termoOpcional?: string): DossieServidorCadmo[] {
  const input = document.getElementById('consultaServidorInput') as HTMLInputElement | null;
  const btnLimpar = document.getElementById('btnLimparConsultaServidor');
  const badge = document.getElementById('badgeStatusConsultaServidor');
  const box = document.getElementById('resultadoConsultaServidorCadmo');

  const termo = String(termoOpcional !== undefined ? termoOpcional : input ? input.value : '').trim();
  if (input && input.value.trim() !== termo) {
    input.value = termo;
  }

  if (!termo) {
    limparConsultaServidorCard();
    return [];
  }

  if (btnLimpar) btnLimpar.classList.remove('hidden');

  const encontrados = buscarInformacoesServidor(termo);
  if (!box) return encontrados;

  const esc = (v?: string | null) => window.OlymposApp?.escapeHtml?.(v || '') || String(v || '');

  if (encontrados.length === 0) {
    if (badge) {
      badge.className = 'pill-badge pill-red';
      badge.textContent = '0 encontrados';
    }
    box.innerHTML =
      '<div class="servidor-lookup-empty">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('search', 14) : '') +
      ' Nenhum servidor encontrado para <strong>"' +
      esc(termo) +
      '"</strong>. Verifique a grafia do nome ou o número da matrícula.' +
      '</div>';
    return [];
  }

  if (badge) {
    badge.className = 'pill-badge pill-green';
    badge.textContent = encontrados.length + (encontrados.length === 1 ? ' servidor localizado' : ' servidores localizados');
  }

  const exibidos = encontrados.slice(0, 15);
  let html = '';
  if (encontrados.length > exibidos.length) {
    html +=
      '<div style="margin-bottom: 10px; font-size: 12px; color: var(--text-muted);">Exibindo os primeiros <strong>' +
      exibidos.length +
      '</strong> de <strong>' +
      encontrados.length +
      '</strong> servidores correspondentes. Refine o nome ou informe a matrícula exata.</div>';
  }

  html += '<div class="servidor-dossie-list">';
  exibidos.forEach((srv) => {
    const aud = srv.auditoriaConstitucional || { regular: true, enquadramento: '', parecer: '' };
    const badgeLegal = aud.regular
      ? '<span class="pill-badge pill-green" style="font-size:11px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('shieldOfThemis', 12) : '') +
        ' Regular (' +
        srv.cargaHorariaTotal +
        'h semanais)</span>'
      : '<span class="pill-badge pill-red" style="font-size:11px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle', 12) : '') +
        ' Alerta CF/88 (' +
        srv.cargaHorariaTotal +
        'h semanais)</span>';

    const primeiroVinculo = srv.vinculos[0] || ({} as DossieVinculoItem);
    const cpfTag = srv.cpfMascarado ? '<span>CPF: <strong>' + esc(srv.cpfMascarado) + '</strong></span>' : '';

    html +=
      '<div class="servidor-dossie-card">' +
      '<div class="servidor-dossie-top">' +
      '<div>' +
      '<h5 class="servidor-dossie-nome">' +
      esc(srv.nome) +
      '</h5>' +
      '<div class="servidor-dossie-sub">' +
      '<span>Matrícula(s): <strong>' +
      esc(srv.matriculas.join(', ')) +
      '</strong></span>' +
      cpfTag +
      '<span>Vínculos ativos: <strong>' +
      srv.totalVinculos +
      '</strong></span>' +
      '</div>' +
      '</div>' +
      '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
      badgeLegal +
      '<button type="button" class="btn btn-primary btn-sm" style="font-size:11.5px; padding:4px 10px;" ' +
      'onclick="window.OlymposViews.papiroCadmo.preencherFormComDocente(\'' +
      esc(srv.nome) +
      "', '" +
      esc(primeiroVinculo.matricula || '') +
      "', '" +
      esc(primeiroVinculo.cargo || '') +
      "', '" +
      esc(primeiroVinculo.cargaHorariaTexto || '30h') +
      "', '" +
      esc(primeiroVinculo.lotacao || '') +
      '\')">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('boltZeus', 12) : '') +
      ' Iniciar Permuta' +
      '</button>' +
      '</div>' +
      '</div>' +
      '<div class="servidor-vinculos-grid">';

    srv.vinculos.forEach((v) => {
      const isEstadual = String(v.ente || '').includes('Estado') || String(v.ente || '').includes('SEEC');
      const isSMEB = String(v.ente || '').includes('Ceará-Mirim') || String(v.ente || '').includes('SMEB');
      const pillClass = isSMEB ? 'pill-gold' : isEstadual ? 'pill-blue' : 'pill-green';

      html +=
        '<div class="servidor-vinculo-item">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">' +
        '<span class="pill-badge ' +
        pillClass +
        '" style="font-size:10.5px;">' +
        (window.OlymposIcons ? window.OlymposIcons.ui(isEstadual ? 'globe' : 'olymposLogo', 12) : '') +
        ' ' +
        esc(v.ente) +
        '</span>' +
        '<span style="font-family:var(--font-mono); font-size:11.5px; font-weight:700; color:var(--text-main);">Mat. ' +
        esc(v.matricula) +
        '</span>' +
        '</div>' +
        '<strong style="font-size:12.5px; color:var(--text-main);">' +
        esc(v.cargo) +
        '</strong>' +
        '<div class="servidor-vinculo-meta">Carga Horária: <strong>' +
        esc(v.cargaHorariaTexto) +
        '</strong> • ' +
        esc(v.situacao) +
        '</div>' +
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:2px;">' +
        '<span class="servidor-vinculo-meta">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('mapPin', 12) : '') +
        ' ' +
        esc(v.lotacao) +
        '</span>' +
        '<button type="button" class="btn-mini" onclick="window.OlymposViews.papiroCadmo.focarLotacaoServidorNoMapa(\'' +
        esc(v.lotacao) +
        '\')">Mapa</button>' +
        '</div>' +
        '</div>';
    });

    html += '</div>';

    if (aud.parecer) {
      html +=
        '<div class="parecer-hera-box" style="margin-top:10px; border-left-color:' +
        (aud.regular ? '#10B981' : '#EF4444') +
        ';">' +
        '<span class="parecer-hera-icon">' +
        (window.OlymposIcons ? window.OlymposIcons.ui(aud.regular ? 'shieldOfThemis' : 'alertTriangle', 13) : '') +
        '</span>' +
        '<div>' +
        '<strong style="display:block; font-size:11.5px; color:var(--text-main);">' +
        esc(aud.enquadramento) +
        '</strong>' +
        '<p class="parecer-hera-text" style="margin:2px 0 0 0; font-size:12px;">' +
        esc(aud.parecer) +
        '</p>' +
        '</div>' +
        '</div>';
    }

    if (srv.intencoesPermuta && srv.intencoesPermuta.length > 0) {
      const ip = srv.intencoesPermuta[0];
      html +=
        '<div style="margin-top:8px; padding:8px 12px; border-radius:8px; background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.25); font-size:12px; color:var(--text-main);">' +
        (window.OlymposIcons ? window.OlymposIcons.ui('users', 14) : '') +
        ' <strong>Intenção de Permuta Ativa:</strong> Origem em <em>' +
        esc(ip.origem) +
        '</em> → Destino desejado: <strong>' +
        esc(ip.destino) +
        '</strong> (' +
        esc(ip.turno || 'Turno flexível') +
        ').' +
        '</div>';
    }

    html += '</div>';
  });

  html += '</div>';
  box.innerHTML = html;
  return encontrados;
}

export function salvarNovaIntencaoPermuta(e: Event | undefined, onSaved: () => void): void {
  if (e && e.preventDefault) e.preventDefault();

  const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value || '').trim();
  const nome = val('permutaNome');
  const matricula = val('permutaMatricula');
  const cargo = val('permutaCargo');
  const disciplina = val('permutaDisciplina');
  const cargaHoraria = val('permutaCargaHoraria');
  const turno = val('permutaTurno');
  const origem = val('permutaEscolaOrigem');
  const destino = val('permutaPoloDestino');

  if (!nome || !matricula || !cargo || !disciplina || !origem || !destino) {
    window.OlymposApp?.showToast?.('Por favor, preencha todos os campos obrigatórios da permuta.', true);
    return;
  }

  const novaIntencao: IntencaoPermuta = {
    id: 'perm_' + Date.now(),
    nome,
    matricula,
    cargo,
    disciplina,
    cargaHoraria,
    turno,
    origem,
    municipioOrigem: extrairMunicipioOrigem(origem),
    destino,
    dataCadastro: new Date().toISOString().slice(0, 10),
  };

  try {
    const banco = obterBancoPermutas();
    banco.unshift(novaIntencao);
    localStorage.setItem(BANCO_STORAGE_KEY, JSON.stringify(banco));

    const form = document.getElementById('formPermutaCadmo') as HTMLFormElement | null;
    if (form) form.reset();

    onSaved();
    window.OlymposApp?.showToast?.(
      'Intenção de permuta gravada com sucesso! Persona Hera recalculou as compatibilidades.'
    );
  } catch (err) {
    console.error('[PapiroCadmo] Erro ao gravar intenção no localStorage:', err);
    window.OlymposApp?.showToast?.('Erro ao salvar intenção de permuta.', true);
  }
}
