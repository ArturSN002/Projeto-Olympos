/**
 * Hub Olympos — Módulo Calendário: Bases Canônicas (2026/2027), Armazenamento e Grade Mensal/Bimestral
 * Secretaria Municipal de Educação Básica (SMEB de Ceará-Mirim/RN)
 */
import {
  CalendarioAnoData,
  CalendarioEvento,
  MESES_NOMES,
  ehCategoriaAgendaCustom,
  escapeAttr,
  escapeHtml,
  formatarCategoriaLabel,
  formatarDataCurta,
  formatarDataExtensa,
  formatarPeriodoEvento,
  obterCorCategoriaEvento,
  obterMesDeData,
  padZero,
} from './icsExport';

export const STORAGE_AGENDA_KEY = 'olympos_calendario_agenda_custom';
export const STORAGE_CUSTOM_KEY = 'olympos_calendario_eventos_custom';

export interface CalendarioState {
  selectedYear: number;
  selectedMonth: number;
  activeTab: 'mes' | 'bimestre';
  activeCategory: string;
  activeSector: string;
  selectedDate: string | null;
  eventsBound: boolean;
  agendaCloudLoaded: boolean;
  agendaCloudLoading: boolean;
}

export const DADOS_2026: CalendarioAnoData = {
  ano: 2026,
  status: 'OFICIAL_HOMOLOGADO',
  statusDescricao: 'Calendário Oficial Homologado • Resolução CME nº 004/2025',
  totalDiasLetivos: 203,
  metaLdb: 200,
  diasPorMes: {
    0: 0,
    1: 7,
    2: 23,
    3: 21,
    4: 21,
    5: 19,
    6: 15,
    7: 21,
    8: 22,
    9: 19,
    10: 19,
    11: 16,
  },
  bimestres: [
    {
      id: 1,
      numeroRomano: 'I',
      titulo: '1º Bimestre Letivo',
      dataInicio: '2026-02-19',
      dataFim: '2026-04-23',
      diasLetivos: 45,
      distribuicaoMeses: 'Fev: 7d | Mar: 23d | Abr: 15d',
      sabadosLetivos: [
        { data: '2026-03-07', tema: 'Acolhimento, Família na Escola e Gestão Democrática' },
        { data: '2026-03-28', tema: 'Letramento, Poesia e Identidade Literária de Ceará-Mirim' },
      ],
      marcos: [
        '19/02: Início oficial do 1º Bimestre Letivo',
        '07/03: 1º Sábado Letivo Temático (Família na Escola)',
        '28/03: 2º Sábado Letivo Temático (Letramento e Poesia)',
        '13 a 17/04: Semana Municipal do Livro Infantil',
        '20 a 23/04: Avaliações Bimestrais e Fechamento de Médias',
      ],
    },
    {
      id: 2,
      numeroRomano: 'II',
      titulo: '2º Bimestre Letivo',
      dataInicio: '2026-04-24',
      dataFim: '2026-06-25',
      diasLetivos: 46,
      distribuicaoMeses: 'Abr: 6d | Mai: 21d | Jun: 19d',
      sabadosLetivos: [
        { data: '2026-05-09', tema: 'Diálogos Comunitários, Saúde Emocional e Valorização da Vida' },
        { data: '2026-06-06', tema: 'Meio Ambiente, Sustentabilidade e Ecossistema do Rio Ceará-Mirim' },
      ],
      marcos: [
        '24/04: Início do 2º Bimestre Letivo',
        '09/05: 3º Sábado Letivo Temático (Saúde Emocional)',
        '01 a 05/06: Semana do Meio Ambiente e Recursos Hídricos',
        '06/06: 4º Sábado Letivo Temático (Sustentabilidade)',
        '22 a 25/06: Avaliações Bimestrais e Conselho de Classe',
        '26/06: Plantão Pedagógico e Devolutiva às Famílias',
      ],
    },
    {
      id: 3,
      numeroRomano: 'III',
      titulo: '3º Bimestre Letivo',
      dataInicio: '2026-07-13',
      dataFim: '2026-09-28',
      diasLetivos: 56,
      distribuicaoMeses: 'Jul: 15d | Ago: 21d | Set: 20d',
      sabadosLetivos: [
        { data: '2026-08-15', tema: 'Folclore, Tradições Populares e Memória Cultural Potiguar' },
        { data: '2026-09-19', tema: 'Cultura de Paz, Diversidade e Práticas Restaurativas na Escola' },
      ],
      marcos: [
        '13/07: Retorno do Recesso e Início do 3º Bimestre',
        '30/07: Feriado Municipal (Emancipação de Ceará-Mirim)',
        '15/08: 5º Sábado Letivo Temático (Folclore e Cultura)',
        '01 a 07/09: Semana da Pátria, Cidadania e Desfile Cívico',
        '19/09: 6º Sábado Letivo Temático (Cultura de Paz)',
        '22 a 28/09: Avaliações Bimestrais e Recuperação Paralela',
      ],
    },
    {
      id: 4,
      numeroRomano: 'IV',
      titulo: '4º Bimestre Letivo',
      dataInicio: '2026-09-29',
      dataFim: '2026-12-23',
      diasLetivos: 56,
      distribuicaoMeses: 'Set: 2d | Out: 19d | Nov: 19d | Dez: 16d',
      sabadosLetivos: [
        { data: '2026-10-24', tema: 'Feira de Ciências, Inovação Tecnológica e Saberes SMEB' },
        { data: '2026-11-21', tema: 'Consciência Negra, Educação Antirracista e Patrimônio Cultural' },
      ],
      marcos: [
        '29/09: Início do 4º Bimestre Letivo',
        '13 a 16/10: Semana da Criança, Ludicidade e Direitos da Infância',
        '24/10: 7º Sábado Letivo Temático (Feira de Ciências)',
        '21/11: 8º Sábado Letivo Temático (Consciência Negra)',
        '08/12: Feriado Municipal (Padroeira de Ceará-Mirim)',
        '14 a 18/12: Exames Finais e Recuperação Final',
        '21 a 23/12: Conselho de Classe Final e Encerramento do Ano Letivo',
      ],
    },
  ],
  recesso: {
    dataInicio: '2026-06-29',
    dataFim: '2026-07-13',
    dias: 15,
    descricao: 'Recesso Escolar Discente do Meio de Ano (Parada estratégica da frota e planejamento)',
  },
  eventos: [
    {
      id: 'mat-2026-01',
      dataInicio: '2026-01-05',
      dataFim: '2026-01-16',
      titulo: 'Renovação de Matrícula (Alunos Veteranos)',
      descricao: 'Período obrigatório para renovação de matrícula dos estudantes já matriculados na Rede Municipal de Ensino de Ceará-Mirim.',
      categoria: 'matricula',
      letivo: false,
      setor: 'Gabinete SMEB & Gestão Escolar',
      cor: '#3B82F6',
      icone: '📝',
    },
    {
      id: 'mat-2026-02',
      dataInicio: '2026-01-19',
      dataFim: '2026-01-23',
      titulo: 'Transferência Interna entre Escolas da Rede',
      descricao: 'Requerimento de transferência entre escolas municipais (polo urbano, polos rurais e litoral).',
      categoria: 'matricula',
      letivo: false,
      setor: 'Secretarias Escolares',
      cor: '#3B82F6',
      icone: '🔄',
    },
    {
      id: 'mat-2026-03',
      dataInicio: '2026-01-26',
      dataFim: '2026-02-06',
      titulo: 'Matrícula de Alunos Novos (Rede SMEB)',
      descricao: 'Abertura de vagas para novos estudantes na Educação Infantil (CEI/Creches) e Ensino Fundamental (Anos Iniciais e Finais).',
      categoria: 'matricula',
      letivo: false,
      setor: 'SMEB / Central de Matrículas',
      cor: '#2563EB',
      icone: '🎒',
    },
    {
      id: 'mat-2026-04',
      dataInicio: '2026-02-02',
      dataFim: '2026-02-13',
      titulo: 'Atendimento e Encaminhamento de Alunos com NEE',
      descricao: 'Acolhimento especializado, triagem pedagógica e alocação de profissionais de apoio e salas de recursos multifuncionais (AEE).',
      categoria: 'matricula',
      letivo: false,
      setor: 'Coordenação de Educação Especial / Atena',
      cor: '#8B5CF6',
      icone: '♿',
    },
    {
      id: 'jor-2026-01',
      dataInicio: '2026-02-09',
      dataFim: '2026-02-11',
      titulo: 'Jornada Pedagógica SMEB — Rede Municipal',
      descricao: 'Encontro formativo e de planejamento estratégico com toda a rede de professores, gestores e coordenadores da SMEB.',
      categoria: 'jornada',
      letivo: false,
      setor: 'Atena Pedagógico & Gabinete SMEB',
      cor: '#A855F7',
      icone: '🎓',
    },
    {
      id: 'jor-2026-02',
      dataInicio: '2026-02-12',
      dataFim: '2026-02-13',
      titulo: 'Jornada Pedagógica Escolar (Unidades de Ensino)',
      descricao: 'Planejamento local nas unidades escolares, organização dos espaços pedagógicos, acolhimento e plano de curso anual.',
      categoria: 'jornada',
      letivo: false,
      setor: 'Equipes Gestoras e Docentes',
      cor: '#9333EA',
      icone: '🏫',
    },
    {
      id: 'fer-2026-01',
      dataInicio: '2026-01-01',
      dataFim: '2026-01-01',
      titulo: 'Confraternização Universal (Ano Novo)',
      descricao: 'Feriado Nacional (Lei Federal nº 10.607/2002).',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🎉',
    },
    {
      id: 'fer-2026-02',
      dataInicio: '2026-01-20',
      dataFim: '2026-01-20',
      titulo: 'Dia de São Sebastião (Feriado Religioso)',
      descricao: 'Feriado religioso e tradição comunitária em diversos distritos e polos de Ceará-Mirim.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Religioso / Municipal',
      cor: '#EF4444',
      icone: '⛪',
    },
    {
      id: 'fer-2026-03',
      dataInicio: '2026-02-16',
      dataFim: '2026-02-18',
      titulo: 'Carnaval e Quarta-feira de Cinzas',
      descricao: 'Ponto Facultativo nas repartições públicas municipais e recesso de Carnaval.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Ponto Facultativo',
      cor: '#F97316',
      icone: '🎭',
    },
    {
      id: 'fer-2026-04',
      dataInicio: '2026-04-03',
      dataFim: '2026-04-03',
      titulo: 'Sexta-feira da Paixão de Cristo',
      descricao: 'Feriado Nacional / Religioso (Lei Federal nº 9.093/1995).',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional Religioso',
      cor: '#EF4444',
      icone: '✝️',
    },
    {
      id: 'fer-2026-05',
      dataInicio: '2026-04-21',
      dataFim: '2026-04-21',
      titulo: 'Tiradentes',
      descricao: 'Feriado Nacional em memória de Joaquim José da Silva Xavier.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🏛️',
    },
    {
      id: 'fer-2026-06',
      dataInicio: '2026-05-01',
      dataFim: '2026-05-01',
      titulo: 'Dia Mundial do Trabalho',
      descricao: 'Feriado Nacional consagrado aos trabalhadores.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🔨',
    },
    {
      id: 'fer-2026-07',
      dataInicio: '2026-06-04',
      dataFim: '2026-06-04',
      titulo: 'Corpus Christi',
      descricao: 'Ponto Facultativo / Celebração religiosa católica tradicional.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Ponto Facultativo',
      cor: '#F97316',
      icone: '🕊️',
    },
    {
      id: 'fer-2026-08',
      dataInicio: '2026-07-30',
      dataFim: '2026-07-30',
      titulo: 'Emancipação Política de Ceará-Mirim (168 Anos)',
      descricao: 'Feriado Municipal de Ceará-Mirim/RN (Lei Orgânica Municipal). Celebração cívica da autonomia do município.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Municipal Ceará-Mirim',
      cor: '#DC2626',
      icone: '🌴',
    },
    {
      id: 'fer-2026-09',
      dataInicio: '2026-09-07',
      dataFim: '2026-09-07',
      titulo: 'Independência do Brasil',
      descricao: 'Feriado Nacional da Independência e Desfile Cívico Municipal de Ceará-Mirim.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🇧🇷',
    },
    {
      id: 'fer-2026-10',
      dataInicio: '2026-10-12',
      dataFim: '2026-10-12',
      titulo: 'Nossa Senhora Aparecida (Padroeira do Brasil)',
      descricao: 'Feriado Nacional e Dia das Crianças (Lei Federal nº 6.802/1980).',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '👑',
    },
    {
      id: 'fer-2026-11',
      dataInicio: '2026-11-02',
      dataFim: '2026-11-02',
      titulo: 'Finados',
      descricao: 'Feriado Nacional (Lei Federal nº 10.607/2002).',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🕯️',
    },
    {
      id: 'fer-2026-12',
      dataInicio: '2026-11-15',
      dataFim: '2026-11-15',
      titulo: 'Proclamação da República',
      descricao: 'Feriado Nacional da Proclamação da República Federativa do Brasil.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '⚖️',
    },
    {
      id: 'fer-2026-13',
      dataInicio: '2026-11-20',
      dataFim: '2026-11-20',
      titulo: 'Dia Nacional de Zumbi e da Consciência Negra',
      descricao: 'Feriado Nacional (Lei Federal nº 14.759/2023). Celebração e reflexão sobre a história e luta afro-brasileira.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '✊🏿',
    },
    {
      id: 'fer-2026-14',
      dataInicio: '2026-12-08',
      dataFim: '2026-12-08',
      titulo: 'Nossa Senhora da Conceição (Padroeira de Ceará-Mirim)',
      descricao: 'Feriado Municipal de Ceará-Mirim/RN consagrado à padroeira da cidade.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Municipal Ceará-Mirim',
      cor: '#DC2626',
      icone: '✨',
    },
    {
      id: 'fer-2026-15',
      dataInicio: '2026-12-25',
      dataFim: '2026-12-25',
      titulo: 'Natal',
      descricao: 'Feriado Nacional de celebração natalina.',
      categoria: 'feriado',
      letivo: false,
      tipoFeriado: 'Nacional',
      cor: '#EF4444',
      icone: '🎄',
    },
    {
      id: 'rec-2026-01',
      dataInicio: '2026-06-29',
      dataFim: '2026-07-13',
      titulo: 'Recesso Escolar Discente do Meio de Ano',
      descricao: 'Período oficial de recesso das atividades escolares discentes. Manutenção predial das escolas e revisão da frota do transporte escolar.',
      categoria: 'feriado',
      letivo: false,
      setor: 'Rede Municipal SMEB',
      cor: '#64748B',
      icone: '🏖️',
    },
    {
      id: 'sab-2026-01',
      dataInicio: '2026-03-07',
      dataFim: '2026-03-07',
      titulo: '1º Sábado Letivo: Acolhimento, Família na Escola e Gestão Democrática',
      descricao: 'Integração família-escola, apresentação dos projetos pedagógicos da unidade e fortalecimento dos conselhos escolares.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 1,
      setor: 'Atena Pedagógico & Escolas',
      cor: '#F59E0B',
      icone: '👨‍👩‍👧‍👦',
    },
    {
      id: 'sab-2026-02',
      dataInicio: '2026-03-28',
      dataFim: '2026-03-28',
      titulo: '2º Sábado Letivo: Letramento, Poesia e Identidade Literária de Ceará-Mirim',
      descricao: 'Oficinas literárias, cordel, homenagem a escritores cearamirinenses e estímulo ao gosto pela leitura.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 1,
      setor: 'Coordenação de Linguagens / Atena',
      cor: '#F59E0B',
      icone: '📖',
    },
    {
      id: 'sab-2026-03',
      dataInicio: '2026-05-09',
      dataFim: '2026-05-09',
      titulo: '3º Sábado Letivo: Diálogos Comunitários, Saúde Emocional e Valorização da Vida',
      descricao: 'Ações socioemocionais, rodas de conversa sobre convivência fraterna e parceria com as Unidades Básicas de Saúde (PSE).',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 2,
      setor: 'Atena & Saúde Escolar (PSE)',
      cor: '#F59E0B',
      icone: '🌱',
    },
    {
      id: 'sab-2026-04',
      dataInicio: '2026-06-06',
      dataFim: '2026-06-06',
      titulo: '4º Sábado Letivo: Meio Ambiente, Sustentabilidade e o Rio Ceará-Mirim',
      descricao: 'Projetos de sustentabilidade, preservação do bioma local, mutirão ecológico e conscientização ambiental.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 2,
      setor: 'Ciências da Natureza / Meio Ambiente',
      cor: '#F59E0B',
      icone: '🌊',
    },
    {
      id: 'sab-2026-05',
      dataInicio: '2026-08-15',
      dataFim: '2026-08-15',
      titulo: '5º Sábado Letivo: Folclore, Tradições Populares e Memória Potiguar',
      descricao: 'Mostra cultural com pastoril, boi de reis, lendas locais, culinária e manifestações do folclore do Vale.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 3,
      setor: 'Dionísio Cultura & Humanidades',
      cor: '#F59E0B',
      icone: '🎭',
    },
    {
      id: 'sab-2026-06',
      dataInicio: '2026-09-19',
      dataFim: '2026-09-19',
      titulo: '6º Sábado Letivo: Cultura de Paz, Diversidade e Práticas Restaurativas',
      descricao: 'Comemoração ao Dia Internacional da Paz, mediação de conflitos e valorização do respeito mútuo nas salas de aula.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 3,
      setor: 'Comissão de Paz & Direitos Humanos',
      cor: '#F59E0B',
      icone: '🕊️',
    },
    {
      id: 'sab-2026-07',
      dataInicio: '2026-10-24',
      dataFim: '2026-10-24',
      titulo: '7º Sábado Letivo: Feira de Ciências, Inovação Tecnológica e Saberes SMEB',
      descricao: 'Exposição de experimentos científicos, robótica pedagógica, tecnologias digitais e pesquisa escolar.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 4,
      setor: 'Dédalo Inovação & Tecnologias',
      cor: '#F59E0B',
      icone: '🔬',
    },
    {
      id: 'sab-2026-08',
      dataInicio: '2026-11-21',
      dataFim: '2026-11-21',
      titulo: '8º Sábado Letivo: Consciência Negra, Educação Antirracista e Patrimônio',
      descricao: 'Culminância das atividades da Semana da Consciência Negra, capoeira, arte afro e literatura quilombola.',
      categoria: 'sabado_letivo',
      letivo: true,
      bimestre: 4,
      setor: 'Diversidade Étnico-Racial / Atena',
      cor: '#F59E0B',
      icone: '🪘',
    },
    {
      id: 'sem-2026-01',
      dataInicio: '2026-04-13',
      dataFim: '2026-04-17',
      titulo: 'Semana Municipal do Livro Infantil e Monteiro Lobato',
      descricao: 'Cirandas de leitura, contação de histórias e feira de livros nas salas de leitura e bibliotecas escolares.',
      categoria: 'letivo',
      letivo: true,
      bimestre: 1,
      setor: 'Atena & Bibliotecas Escolares',
      cor: '#10B981',
      icone: '📚',
    },
    {
      id: 'sem-2026-02',
      dataInicio: '2026-06-01',
      dataFim: '2026-06-05',
      titulo: 'Semana do Meio Ambiente e Preservação dos Recursos Hídricos',
      descricao: 'Projetos interdisciplinares de conservação dos mananciais do Vale do Ceará-Mirim.',
      categoria: 'letivo',
      letivo: true,
      bimestre: 2,
      setor: 'Educação Ambiental',
      cor: '#10B981',
      icone: '🌿',
    },
    {
      id: 'sem-2026-03',
      dataInicio: '2026-09-01',
      dataFim: '2026-09-07',
      titulo: 'Semana da Pátria e Cidadania',
      descricao: 'Atividades cívicas nas escolas municipais e preparação para o tradicional Desfile de 7 de Setembro.',
      categoria: 'letivo',
      letivo: true,
      bimestre: 3,
      setor: 'SMEB / Gabinete',
      cor: '#10B981',
      icone: '🇧🇷',
    },
    {
      id: 'sem-2026-04',
      dataInicio: '2026-10-13',
      dataFim: '2026-10-16',
      titulo: 'Semana da Criança, Ludicidade e Direitos da Infância',
      descricao: 'Gincanas, brinquedotecas, espetáculos teatrais e alimentação escolar festiva.',
      categoria: 'letivo',
      letivo: true,
      bimestre: 4,
      setor: 'Educação Infantil & Fundamental',
      cor: '#10B981',
      icone: '🎈',
    },
    {
      id: 'exa-2026-01',
      dataInicio: '2026-12-14',
      dataFim: '2026-12-18',
      titulo: 'Exames Finais e Recuperação da Aprendizagem',
      descricao: 'Período reservado para aplicação dos exames finais para estudantes com pendência pedagógica.',
      categoria: 'exame',
      letivo: true,
      bimestre: 4,
      setor: 'Coordenação Pedagógica / Escolas',
      cor: '#E11D48',
      icone: '📋',
    },
    {
      id: 'exa-2026-02',
      dataInicio: '2026-12-21',
      dataFim: '2026-12-23',
      titulo: 'Conselho de Classe Final e Encerramento do Ano Letivo',
      descricao: 'Conselho final dos professores, deliberação de aprovações/reprovações e publicação dos resultados no Censo Escolar.',
      categoria: 'exame',
      letivo: true,
      bimestre: 4,
      setor: 'Conselho Escolar & SMEB',
      cor: '#E11D48',
      icone: '🏆',
    },
  ],
};

export const DADOS_2027: CalendarioAnoData = {
  ano: 2027,
  status: 'PLANEJAMENTO_PRELIMINAR',
  statusDescricao: 'Planejamento Preliminar • Proposta Técnica SMEB 2027 (Previsão de 202 Dias Letivos)',
  totalDiasLetivos: 202,
  metaLdb: 200,
  diasPorMes: {
    0: 0,
    1: 10,
    2: 21,
    3: 21,
    4: 21,
    5: 20,
    6: 15,
    7: 21,
    8: 21,
    9: 20,
    10: 19,
    11: 13,
  },
  bimestres: [
    {
      id: 1,
      numeroRomano: 'I',
      titulo: '1º Bimestre Letivo (2027 Estimado)',
      dataInicio: '2027-02-15',
      dataFim: '2027-04-23',
      diasLetivos: 48,
      distribuicaoMeses: 'Fev: 10d | Mar: 21d | Abr: 17d',
      sabadosLetivos: [
        { data: '2027-03-13', tema: 'Acolhimento Comunitário e Parceria Família-Escola' },
      ],
      marcos: [
        '15/02/2027: Previsão de início das aulas (1º Bimestre)',
        '13/03/2027: Sábado Letivo Temático de Acolhimento',
        '20 a 23/04/2027: Avaliações do 1º Bimestre',
      ],
    },
    {
      id: 2,
      numeroRomano: 'II',
      titulo: '2º Bimestre Letivo (2027 Estimado)',
      dataInicio: '2027-04-26',
      dataFim: '2027-06-25',
      diasLetivos: 45,
      distribuicaoMeses: 'Abr: 4d | Mai: 21d | Jun: 20d',
      sabadosLetivos: [
        { data: '2027-05-15', tema: 'Saúde, Convivência e Bem-Estar Escolar' },
        { data: '2027-06-05', tema: 'Semana do Meio Ambiente e Rio Ceará-Mirim' },
      ],
      marcos: [
        '26/04/2027: Início do 2º Bimestre Letivo',
        '15/05/2027: Sábado Letivo Temático',
        '21 a 25/06/2027: Avaliações Bimestrais e Conselho de Classe',
      ],
    },
    {
      id: 3,
      numeroRomano: 'III',
      titulo: '3º Bimestre Letivo (2027 Estimado)',
      dataInicio: '2027-07-12',
      dataFim: '2027-09-24',
      diasLetivos: 54,
      distribuicaoMeses: 'Jul: 15d | Ago: 21d | Set: 18d',
      sabadosLetivos: [
        { data: '2027-08-14', tema: 'Patrimônio Histórico e Identidade Cearamirinense' },
      ],
      marcos: [
        '12/07/2027: Retorno do Recesso e Início do 3º Bimestre',
        '30/07/2027: Feriado Municipal (Emancipação Política)',
        '01 a 07/09/2027: Semana da Pátria e Desfile Cívico',
        '20 a 24/09/2027: Avaliações do 3º Bimestre',
      ],
    },
    {
      id: 4,
      numeroRomano: 'IV',
      titulo: '4º Bimestre Letivo (2027 Estimado)',
      dataInicio: '2027-09-27',
      dataFim: '2027-12-22',
      diasLetivos: 55,
      distribuicaoMeses: 'Set: 3d | Out: 20d | Nov: 19d | Dez: 13d',
      sabadosLetivos: [
        { data: '2027-10-23', tema: 'Mostra Científica e Tecnológica SMEB' },
        { data: '2027-11-20', tema: 'Dia da Consciência Negra e Igualdade Racial' },
      ],
      marcos: [
        '27/09/2027: Início do 4º Bimestre Letivo',
        '23/10/2027: Mostra Científica Municipal',
        '08/12/2027: Feriado Municipal (Padroeira)',
        '13 a 17/12/2027: Exames Finais',
        '20 a 22/12/2027: Conselho de Classe e Encerramento',
      ],
    },
  ],
  recesso: {
    dataInicio: '2027-06-28',
    dataFim: '2027-07-11',
    dias: 14,
    descricao: 'Recesso Escolar Discente do Meio de Ano (Previsão de 14 dias corridos)',
  },
  eventos: [
    {
      id: 'mat-2027-01',
      dataInicio: '2027-01-04',
      dataFim: '2027-01-15',
      titulo: 'Renovação de Matrícula (Previsão 2027)',
      descricao: 'Renovação dos alunos veteranos da Rede Municipal de Ensino.',
      categoria: 'matricula',
      letivo: false,
      setor: 'SMEB & Escolas',
      cor: '#3B82F6',
      icone: '📝',
    },
    {
      id: 'mat-2027-02',
      dataInicio: '2027-01-18',
      dataFim: '2027-01-22',
      titulo: 'Transferências Internas (Previsão 2027)',
      descricao: 'Remanejamento de alunos entre escolas da rede.',
      categoria: 'matricula',
      letivo: false,
      setor: 'SMEB',
      cor: '#3B82F6',
      icone: '🔄',
    },
    {
      id: 'mat-2027-03',
      dataInicio: '2027-01-25',
      dataFim: '2027-02-05',
      titulo: 'Matrícula de Alunos Novos (Previsão 2027)',
      descricao: 'Vagas para novos alunos na Educação Infantil e Ensino Fundamental.',
      categoria: 'matricula',
      letivo: false,
      setor: 'Central de Matrículas',
      cor: '#2563EB',
      icone: '🎒',
    },
    {
      id: 'mat-2027-04',
      dataInicio: '2027-02-01',
      dataFim: '2027-02-12',
      titulo: 'Acolhimento Alunos com NEE (Previsão 2027)',
      descricao: 'Triagem e alocação pedagógica de alunos da Educação Especial.',
      categoria: 'matricula',
      letivo: false,
      setor: 'Educação Especial / Atena',
      cor: '#8B5CF6',
      icone: '♿',
    },
    {
      id: 'jor-2027-01',
      dataInicio: '2027-02-01',
      dataFim: '2027-02-05',
      titulo: 'Jornada Pedagógica SMEB 2027 (Previsão)',
      descricao: 'Abertura do ano letivo com diretores, coordenadores e professores da rede.',
      categoria: 'jornada',
      letivo: false,
      setor: 'Atena & Gabinete',
      cor: '#A855F7',
      icone: '🎓',
    },
    {
      id: 'jor-2027-02',
      dataInicio: '2027-02-08',
      dataFim: '2027-02-10',
      titulo: 'Jornada Pedagógica nas Escolas 2027',
      descricao: 'Planejamento das equipes escolares e acolhimento docente.',
      categoria: 'jornada',
      letivo: false,
      setor: 'Escolas Municipais',
      cor: '#9333EA',
      icone: '🏫',
    },
    {
      id: 'fer-2027-01',
      dataInicio: '2027-01-01',
      dataFim: '2027-01-01',
      titulo: 'Confraternização Universal (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🎉',
    },
    {
      id: 'fer-2027-02',
      dataInicio: '2027-01-20',
      dataFim: '2027-01-20',
      titulo: 'Dia de São Sebastião (Feriado Religioso)',
      descricao: 'Feriado religioso e tradição cultural local.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '⛪',
    },
    {
      id: 'fer-2027-03',
      dataInicio: '2027-02-08',
      dataFim: '2027-02-10',
      titulo: 'Carnaval e Quarta-feira de Cinzas (2027)',
      descricao: 'Ponto facultativo municipal.',
      categoria: 'feriado',
      letivo: false,
      cor: '#F97316',
      icone: '🎭',
    },
    {
      id: 'fer-2027-04',
      dataInicio: '2027-03-26',
      dataFim: '2027-03-26',
      titulo: 'Sexta-feira da Paixão de Cristo (2027)',
      descricao: 'Feriado Nacional / Religioso.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '✝️',
    },
    {
      id: 'fer-2027-05',
      dataInicio: '2027-04-21',
      dataFim: '2027-04-21',
      titulo: 'Tiradentes (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🏛️',
    },
    {
      id: 'fer-2027-06',
      dataInicio: '2027-05-01',
      dataFim: '2027-05-01',
      titulo: 'Dia do Trabalho (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🔨',
    },
    {
      id: 'fer-2027-07',
      dataInicio: '2027-05-27',
      dataFim: '2027-05-27',
      titulo: 'Corpus Christi (2027)',
      descricao: 'Ponto Facultativo.',
      categoria: 'feriado',
      letivo: false,
      cor: '#F97316',
      icone: '🕊️',
    },
    {
      id: 'fer-2027-08',
      dataInicio: '2027-07-30',
      dataFim: '2027-07-30',
      titulo: 'Emancipação Política de Ceará-Mirim (169 Anos)',
      descricao: 'Feriado Municipal de Ceará-Mirim/RN.',
      categoria: 'feriado',
      letivo: false,
      cor: '#DC2626',
      icone: '🌴',
    },
    {
      id: 'fer-2027-09',
      dataInicio: '2027-09-07',
      dataFim: '2027-09-07',
      titulo: 'Independência do Brasil (2027)',
      descricao: 'Feriado Nacional e Desfile Cívico.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🇧🇷',
    },
    {
      id: 'fer-2027-10',
      dataInicio: '2027-10-12',
      dataFim: '2027-10-12',
      titulo: 'N. Sra. Aparecida (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '👑',
    },
    {
      id: 'fer-2027-11',
      dataInicio: '2027-11-02',
      dataFim: '2027-11-02',
      titulo: 'Finados (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🕯️',
    },
    {
      id: 'fer-2027-12',
      dataInicio: '2027-11-15',
      dataFim: '2027-11-15',
      titulo: 'Proclamação da República (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '⚖️',
    },
    {
      id: 'fer-2027-13',
      dataInicio: '2027-11-20',
      dataFim: '2027-11-20',
      titulo: 'Dia Nacional de Zumbi e da Consciência Negra (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '✊🏿',
    },
    {
      id: 'fer-2027-14',
      dataInicio: '2027-12-08',
      dataFim: '2027-12-08',
      titulo: 'Nossa Senhora da Conceição (Padroeira 2027)',
      descricao: 'Feriado Municipal de Ceará-Mirim/RN.',
      categoria: 'feriado',
      letivo: false,
      cor: '#DC2626',
      icone: '✨',
    },
    {
      id: 'fer-2027-15',
      dataInicio: '2027-12-25',
      dataFim: '2027-12-25',
      titulo: 'Natal (2027)',
      descricao: 'Feriado Nacional.',
      categoria: 'feriado',
      letivo: false,
      cor: '#EF4444',
      icone: '🎄',
    },
    {
      id: 'rec-2027-01',
      dataInicio: '2027-06-28',
      dataFim: '2027-07-11',
      titulo: 'Recesso Escolar Discente (Previsão 2027)',
      descricao: 'Recesso escolar de meio de ano estimado em 14 dias corridos.',
      categoria: 'feriado',
      letivo: false,
      cor: '#64748B',
      icone: '🏖️',
    },
    {
      id: 'exa-2027-01',
      dataInicio: '2027-12-13',
      dataFim: '2027-12-17',
      titulo: 'Exames Finais e Recuperação (Previsão 2027)',
      descricao: 'Aplicação de exames finais.',
      categoria: 'exame',
      letivo: true,
      bimestre: 4,
      cor: '#E11D48',
      icone: '📋',
    },
    {
      id: 'exa-2027-02',
      dataInicio: '2027-12-20',
      dataFim: '2027-12-22',
      titulo: 'Conselho de Classe Final (Previsão 2027)',
      descricao: 'Conselho de classe e encerramento do ano letivo de 2027.',
      categoria: 'exame',
      letivo: true,
      bimestre: 4,
      cor: '#E11D48',
      icone: '🏆',
    },
  ],
};

export function getDadosAtivos(selectedYear: number): CalendarioAnoData {
  return selectedYear === 2027 ? DADOS_2027 : DADOS_2026;
}

export function obterEventosAgendaCustom(anoFiltro?: number): CalendarioEvento[] {
  try {
    const raw = localStorage.getItem(STORAGE_AGENDA_KEY) || localStorage.getItem(STORAGE_CUSTOM_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        if (anoFiltro) {
          return (parsed as CalendarioEvento[]).filter(
            (e) => !e.ano || Number(e.ano) === Number(anoFiltro)
          );
        }
        return parsed as CalendarioEvento[];
      }
    }
  } catch (e) {
    console.warn('[Calendario] Erro ao carregar eventos da agenda do localStorage:', e);
  }
  return [];
}

export function salvarListaAgendaCustom(lista: CalendarioEvento[]): void {
  try {
    localStorage.setItem(STORAGE_AGENDA_KEY, JSON.stringify(lista));
    localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(lista));
  } catch (e) {
    console.warn('[Calendario] Erro ao salvar eventos da agenda no localStorage:', e);
  }
}

export function obterTodosEventos(dados: CalendarioAnoData, fallbackYear: number): CalendarioEvento[] {
  const oficiais = dados && Array.isArray(dados.eventos) ? dados.eventos : [];
  const custom = obterEventosAgendaCustom(dados && dados.ano ? dados.ano : fallbackYear);
  return oficiais.concat(custom);
}

export function obterEventosNaData(
  dados: CalendarioAnoData,
  dataStr: string,
  fallbackYear: number
): CalendarioEvento[] {
  const todos = obterTodosEventos(dados, fallbackYear);
  return todos.filter((ev) => ev.dataInicio <= dataStr && ev.dataFim >= dataStr);
}

export function isDataNoRecesso(dados: CalendarioAnoData, dataStr: string): boolean {
  if (!dados.recesso) return false;
  return dados.recesso.dataInicio <= dataStr && dados.recesso.dataFim >= dataStr;
}

export function isDiaLetivo(
  dados: CalendarioAnoData,
  ano: number,
  mes: number,
  dia: number,
  diaSemana: number,
  eventosDoDia: CalendarioEvento[]
): boolean {
  const dataStr = ano + '-' + padZero(mes + 1) + '-' + padZero(dia);

  if (isDataNoRecesso(dados, dataStr)) return false;

  const ehFeriado = eventosDoDia.some((ev) => !ev.custom && ev.categoria === 'feriado');
  if (ehFeriado) return false;

  const ehJornada = eventosDoDia.some((ev) => !ev.custom && ev.categoria === 'jornada');
  if (ehJornada) return false;

  const ehSabadoLetivo = eventosDoDia.some((ev) => !ev.custom && ev.categoria === 'sabado_letivo');
  if (ehSabadoLetivo) return true;

  if (diaSemana === 0 || diaSemana === 6) return false;

  if (ano === 2026) {
    if (dataStr < '2026-02-19') return false;
    if (dataStr > '2026-12-23') return false;
    return true;
  }

  if (ano === 2027) {
    if (dataStr < '2027-02-15') return false;
    if (dataStr > '2027-12-22') return false;
    return true;
  }

  return false;
}

function contarSabadosLetivosNoMes(dados: CalendarioAnoData, ano: number, mes: number): number {
  const mesPrefix = ano + '-' + padZero(mes + 1);
  let count = 0;
  dados.eventos.forEach((ev) => {
    if (ev.categoria === 'sabado_letivo' && ev.dataInicio.indexOf(mesPrefix) === 0) {
      count++;
    }
  });
  return count;
}

function contarFeriadosNoMes(dados: CalendarioAnoData, ano: number, mes: number): number {
  const mesPrefix = ano + '-' + padZero(mes + 1);
  let count = 0;
  dados.eventos.forEach((ev) => {
    if (
      ev.categoria === 'feriado' &&
      (ev.dataInicio.indexOf(mesPrefix) === 0 || ev.dataFim.indexOf(mesPrefix) === 0)
    ) {
      count++;
    }
  });
  return count;
}

function obterDestaqueMes(selectedYear: number, mes: number): string {
  if (selectedYear === 2026) {
    const destaques2026: Record<number, string> = {
      0: 'Período de férias e matrículas (Renovação, Rede, Novos e NEE).',
      1: 'Jornada Pedagógica SMEB e Início das Aulas em 19/02 (7 dias letivos).',
      2: '23 dias letivos com 2 Sábados Letivos Temáticos (Família na Escola e Poesia).',
      3: 'Encerramento do 1º Bimestre (23/04) e Início do 2º Bimestre (24/04).',
      4: '21 dias letivos com Sábado Letivo Temático de Saúde Emocional (09/05).',
      5: 'Semana do Meio Ambiente e Fechamento do 2º Bimestre (25/06). Recesso inicia 29/06.',
      6: 'Recesso Escolar até 13/07. Aulas retornam 13/07 (Início do 3º Bimestre).',
      7: '21 dias letivos com Sábado Letivo Temático do Folclore Potiguar (15/08).',
      8: 'Semana da Pátria e Encerramento do 3º Bimestre (28/09). Início 4º Bim (29/09).',
      9: 'Semana da Criança e Sábado Letivo Temático de Feira de Ciências (24/10).',
      10: 'Sábado Letivo Temático da Consciência Negra e Educação Antirracista (21/11).',
      11: 'Encerramento das Aulas (23/12), Exames Finais e Conselho de Classe Final.',
    };
    return destaques2026[mes] || 'Atividades regulares do calendário escolar.';
  }
  return 'Planejamento preliminar para o exercício de 2027.';
}

export function renderizarKpis(dados: CalendarioAnoData, selectedYear: number): void {
  const kpiDias = document.getElementById('calKpiDiasLetivos');
  const kpiDiasMeta = document.getElementById('calKpiDiasLetivosMeta');
  const kpiBimestres = document.getElementById('calKpiBimestres');
  const kpiBimestresMeta = document.getElementById('calKpiBimestresMeta');
  const kpiRecesso = document.getElementById('calKpiRecesso');
  const kpiRecessoMeta = document.getElementById('calKpiRecessoMeta');
  const kpiSabados = document.getElementById('calKpiSabados');
  const kpiSabadosMeta = document.getElementById('calKpiSabadosMeta');
  const kpiMatriculas = document.getElementById('calKpiMatriculas');
  const kpiMatriculasMeta = document.getElementById('calKpiMatriculasMeta');

  if (kpiDias) kpiDias.textContent = String(dados.totalDiasLetivos);
  if (kpiDiasMeta) {
    kpiDiasMeta.textContent =
      selectedYear === 2026 ? 'Calendário oficial' : 'Previsão de planejamento';
  }

  if (kpiBimestres) kpiBimestres.textContent = String(dados.bimestres.length);
  if (kpiBimestresMeta) {
    const b1 = dados.bimestres[0];
    const b4 = dados.bimestres[dados.bimestres.length - 1];
    kpiBimestresMeta.textContent = formatarDataCurta(b1.dataInicio) + ' a ' + formatarDataCurta(b4.dataFim);
  }

  if (kpiRecesso) kpiRecesso.textContent = String(dados.recesso.dias) + ' dias';
  if (kpiRecessoMeta) {
    kpiRecessoMeta.textContent =
      formatarDataCurta(dados.recesso.dataInicio) + ' a ' + formatarDataCurta(dados.recesso.dataFim);
  }

  let totalSabados = 0;
  dados.bimestres.forEach((b) => {
    totalSabados += (b.sabadosLetivos || []).length;
  });
  if (kpiSabados) kpiSabados.textContent = String(totalSabados);
  if (kpiSabadosMeta) {
    kpiSabadosMeta.textContent = selectedYear === 2026 ? 'Sábados temáticos' : 'Estimativa para o ano';
  }

  const matriculasCount = dados.eventos.filter((e) => e.categoria === 'matricula').length;
  if (kpiMatriculas) kpiMatriculas.textContent = String(matriculasCount || 4);
  if (kpiMatriculasMeta) {
    kpiMatriculasMeta.textContent = 'Renovação, Rede, Novos & NEE';
  }
}

export function renderizarContadoresFiltros(dados: CalendarioAnoData, selectedYear: number): void {
  const counts: Record<string, number> = {
    todos: 0,
    letivo: 0,
    feriado: 0,
    matricula: 0,
    jornada: 0,
    sabado_letivo: 0,
    exame: 0,
    agenda: 0,
    pendentes: 0,
    concluidos: 0,
  };

  const todos = obterTodosEventos(dados, selectedYear);
  todos.forEach((ev) => {
    counts.todos++;
    if (counts[ev.categoria] !== undefined) {
      counts[ev.categoria]++;
    }
    if (ev.custom || ehCategoriaAgendaCustom(ev.categoria)) {
      counts.agenda++;
    }
    const st = (ev.status || 'PENDENTE').toUpperCase();
    if (st === 'CONCLUIDO') {
      counts.concluidos++;
    } else {
      counts.pendentes++;
    }
  });

  const map: Record<string, number> = {
    countFiltroTodos: counts.todos,
    countFiltroLetivos: counts.letivo,
    countFiltroFeriados: counts.feriado,
    countFiltroMatriculas: counts.matricula,
    countFiltroJornadas: counts.jornada,
    countFiltroSabados: counts.sabado_letivo,
    countFiltroExames: counts.exame,
    countFiltroAgenda: counts.agenda,
    countFiltroPendentes: counts.pendentes,
    countFiltroConcluidos: counts.concluidos,
  };

  Object.keys(map).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(map[id]);
  });
}

function montarGradeDiasHtml(
  dados: CalendarioAnoData,
  ano: number,
  mes: number,
  activeCategory: string,
  activeSector: string
): string {
  const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();
  const diasMesAnterior = new Date(ano, mes, 0).getDate();

  let html = '';

  for (let i = primeiroDiaSemana - 1; i >= 0; i--) {
    const diaAnt = diasMesAnterior - i;
    html += '<div class="cal-day-cell fora-mes" data-day="' + diaAnt + '" data-fora="prev">';
    html += '  <div class="cal-day-header"><span class="cal-day-number">' + diaAnt + '</span></div>';
    html += '</div>';
  }

  const hoje = new Date();
  const ehMesAtualReal = hoje.getFullYear() === ano && hoje.getMonth() === mes;
  const diaHojeReal = hoje.getDate();

  for (let dia = 1; dia <= diasNoMes; dia++) {
    const dataStr = ano + '-' + padZero(mes + 1) + '-' + padZero(dia);
    const diaSemana = new Date(ano, mes, dia).getDay();
    const ehFimDeSemana = diaSemana === 0 || diaSemana === 6;

    const eventosDoDia = obterEventosNaData(dados, dataStr, ano);

    let atendeFiltro = true;
    if (activeCategory !== 'todos') {
      atendeFiltro = eventosDoDia.some((ev) => {
        if (activeCategory === 'agenda_intersetorial') {
          return ev.custom || ehCategoriaAgendaCustom(ev.categoria);
        }
        if (activeCategory === 'pendentes') {
          return (ev.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO';
        }
        if (activeCategory === 'concluidos') {
          return (ev.status || '').toUpperCase() === 'CONCLUIDO';
        }
        return ev.categoria === activeCategory;
      });
    }
    if (atendeFiltro && activeSector !== 'todos') {
      atendeFiltro = eventosDoDia.some(
        (ev) => Boolean(ev.setor && (ev.setor === activeSector || ev.setor.includes(activeSector)))
      );
    }

    const ehLetivo = isDiaLetivo(dados, ano, mes, dia, diaSemana, eventosDoDia);
    const ehSabadoLetivo = diaSemana === 6 && ehLetivo;
    const ehFeriado = eventosDoDia.some((ev) => ev.categoria === 'feriado');
    const ehRecesso = isDataNoRecesso(dados, dataStr);
    const ehJornada = eventosDoDia.some((ev) => ev.categoria === 'jornada');
    const ehMatricula = eventosDoDia.some((ev) => ev.categoria === 'matricula');
    const ehExame = eventosDoDia.some((ev) => ev.categoria === 'exame');
    const ehAgenda = eventosDoDia.some((ev) => ev.custom || ehCategoriaAgendaCustom(ev.categoria));

    const classes: string[] = ['cal-day-cell'];
    if (!atendeFiltro) classes.push('cal-day-dimmed');
    if (ehMesAtualReal && dia === diaHojeReal) classes.push('hoje');
    if (ehFeriado) classes.push('feriado');
    if (ehRecesso) classes.push('recesso');
    if (ehSabadoLetivo) classes.push('sabado-letivo');
    if (ehJornada) classes.push('jornada');
    if (ehMatricula) classes.push('matricula');
    if (ehExame) classes.push('exame');
    if (ehLetivo && !ehSabadoLetivo) classes.push('letivo');
    if (ehAgenda) classes.push('tem-agenda');
    if (ehFimDeSemana && !ehSabadoLetivo && !ehFeriado && !ehRecesso) classes.push('fim-de-semana');

    html +=
      '<div class="' +
      classes.join(' ') +
      '" data-date="' +
      dataStr +
      '" tabindex="0" role="button" aria-label="Dia ' +
      dia +
      ' de ' +
      MESES_NOMES[mes] +
      '">';
    html += '  <div class="cal-day-header">';
    html += '    <span class="cal-day-number">' + dia + '</span>';

    if (ehFeriado) {
      html += '    <span class="cal-day-tag feriado" title="Feriado">Feriado</span>';
    } else if (ehRecesso) {
      html += '    <span class="cal-day-tag recesso" title="Recesso Escolar">Recesso</span>';
    } else if (ehSabadoLetivo) {
      html += '    <span class="cal-day-tag sabado" title="Sábado Letivo Temático">Sáb Letivo</span>';
    } else if (ehJornada) {
      html += '    <span class="cal-day-tag jornada" title="Jornada Pedagógica">Jornada</span>';
    } else if (ehMatricula) {
      html += '    <span class="cal-day-tag matricula" title="Matrículas">Matrícula</span>';
    } else if (ehExame) {
      html += '    <span class="cal-day-tag exame" title="Exames Finais">Exame</span>';
    } else if (ehAgenda) {
      html += '    <span class="cal-day-tag agenda" title="Possui compromisso da Agenda Intersetorial">Agenda</span>';
    } else if (ehLetivo) {
      html += '    <span class="cal-day-tag letivo" title="Dia Letivo Regular">Letivo</span>';
    }
    html += '  </div>';

    eventosDoDia.sort((a, b) => {
      const aPri = a.custom || ehCategoriaAgendaCustom(a.categoria) ? 1 : 0;
      const bPri = b.custom || ehCategoriaAgendaCustom(b.categoria) ? 1 : 0;
      return bPri - aPri;
    });

    html += '  <div class="cal-day-events">';
    for (let evIdx = 0; evIdx < Math.min(2, eventosDoDia.length); evIdx++) {
      const ev = eventosDoDia[evIdx];
      const chipCategoria = ev.categoria || 'agenda_intersetorial';
      const iconeSvg =
        window.OlymposIcons && typeof window.OlymposIcons.fromEmojiOrKey === 'function'
          ? window.OlymposIcons.fromEmojiOrKey(ev.icone || chipCategoria, chipCategoria)
          : ev.icone || '•';
      const tituloCurto = ev.titulo.length > 28 ? ev.titulo.substring(0, 26) + '...' : ev.titulo;
      html +=
        '    <div class="cal-event-chip ' +
        chipCategoria +
        '" title="' +
        escapeAttr(ev.titulo + (ev.setor ? ' (' + ev.setor + ')' : '')) +
        '">';
      html += '      <span class="cal-chip-icon">' + iconeSvg + '</span>';
      html += '      <span class="cal-chip-text">' + escapeHtml(tituloCurto) + '</span>';
      html += '    </div>';
    }
    if (eventosDoDia.length > 2) {
      html += '    <div class="cal-event-more">+' + (eventosDoDia.length - 2) + ' mais</div>';
    }
    html += '  </div>';
    html += '</div>';
  }

  const totalCelulas = primeiroDiaSemana + diasNoMes;
  const celulasRestantes = (7 - (totalCelulas % 7)) % 7;
  for (let j = 1; j <= celulasRestantes; j++) {
    html += '<div class="cal-day-cell fora-mes" data-day="' + j + '" data-fora="next">';
    html += '  <div class="cal-day-header"><span class="cal-day-number">' + j + '</span></div>';
    html += '</div>';
  }

  return html;
}

function vincularCliquesGradeDias(onSelectDay: (dataStr: string) => void): void {
  const cells = document.querySelectorAll('#calGridDias .cal-day-cell:not(.fora-mes)');
  cells.forEach((cell) => {
    cell.addEventListener('click', () => {
      const dataStr = cell.getAttribute('data-date');
      if (dataStr) onSelectDay(dataStr);
    });
    cell.addEventListener('keydown', (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Enter' || ke.key === ' ') {
        ke.preventDefault();
        const dataStr = cell.getAttribute('data-date');
        if (dataStr) onSelectDay(dataStr);
      }
    });
  });
}

function montarListaEventosMesHtml(
  dados: CalendarioAnoData,
  ano: number,
  mes: number,
  activeCategory: string,
  activeSector: string
): string {
  const inicioMesStr = ano + '-' + padZero(mes + 1) + '-01';
  const fimMesStr = ano + '-' + padZero(mes + 1) + '-' + padZero(new Date(ano, mes + 1, 0).getDate());

  const todos = obterTodosEventos(dados, ano);
  let eventosMes = todos.filter((ev) => ev.dataInicio <= fimMesStr && ev.dataFim >= inicioMesStr);

  if (activeSector !== 'todos') {
    eventosMes = eventosMes.filter(
      (ev) => !ev.setor || ev.setor === activeSector || ev.setor.includes(activeSector)
    );
  }

  if (activeCategory !== 'todos') {
    eventosMes = eventosMes.filter((ev) => {
      if (activeCategory === 'agenda_intersetorial') {
        return ev.custom || ev.categoria === 'agenda_intersetorial' || ev.categoria === 'reuniao' || ev.categoria === 'capacitacao';
      }
      if (activeCategory === 'pendentes') {
        return (ev.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO';
      }
      if (activeCategory === 'concluidos') {
        return (ev.status || '').toUpperCase() === 'CONCLUIDO';
      }
      return ev.categoria === activeCategory;
    });
  }

  if (eventosMes.length === 0) {
    return '<div class="cal-empty-state"><p>Nenhum evento registrado com os filtros ativos para este mês.</p></div>';
  }

  eventosMes.sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));

  let html = '<div class="cal-timeline-list">';
  eventosMes.forEach((ev) => {
    const isCustomEvt = ev.custom || (typeof ev.id === 'string' && ev.id.indexOf('age_') === 0);
    const iconeSvg =
      window.OlymposIcons && typeof window.OlymposIcons.fromEmojiOrKey === 'function'
        ? window.OlymposIcons.fromEmojiOrKey(ev.icone || ev.categoria || 'agenda_intersetorial', ev.categoria || 'agenda_intersetorial')
        : ev.icone || '';
    const editSvg =
      window.OlymposIcons && typeof window.OlymposIcons.fromEmojiOrKey === 'function'
        ? window.OlymposIcons.fromEmojiOrKey('edit')
        : '';
    const periodoFormatado = formatarPeriodoEvento(ev.dataInicio, ev.dataFim);

    html +=
      '<div class="cal-timeline-item ' +
      ev.categoria +
      '" style="border-left: 4px solid ' +
      escapeAttr(obterCorCategoriaEvento(ev.categoria)) +
      ';">';
    html += '  <div class="cal-timeline-marker">' + iconeSvg + '</div>';
    html += '  <div class="cal-timeline-content">';
    html += '    <div class="cal-timeline-header" style="display:flex; justify-content:space-between; align-items:center;">';
    html += '      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">';
    html += '        <span class="cal-timeline-date">' + periodoFormatado + '</span>';
    html += '        <span class="cal-pill-badge ' + ev.categoria + '">' + formatarCategoriaLabel(ev.categoria) + '</span>';
    if (ev.bimestre) {
      html += '        <span class="cal-pill-badge bimestre">' + ev.bimestre + 'º Bimestre</span>';
    }
    html += '      </div>';
    if (isCustomEvt) {
      html +=
        '      <button type="button" class="btn btn-ghost btn-sm" style="font-size:11px; padding:2px 8px; color:var(--brand-gold); display:inline-flex; align-items:center; gap:4px;" onclick="window.OlymposViews.calendario.abrirModalFormAgenda(\'' +
        escapeAttr(ev.id) +
        '\')">' +
        editSvg +
        ' Editar</button>';
    }
    html += '    </div>';
    html += '    <h5 class="cal-timeline-title">' + escapeHtml(ev.titulo) + '</h5>';
    html += '    <p class="cal-timeline-desc">' + escapeHtml(ev.descricao) + '</p>';
    if (ev.setor || ev.horario || ev.local) {
      html += '    <div class="cal-timeline-meta" style="display:flex; gap:12px; flex-wrap:wrap; font-size:11.5px; color:var(--text-muted);">';
      if (ev.setor) html += '    <div><strong>Setor:</strong> ' + escapeHtml(ev.setor) + '</div>';
      if (ev.horario) html += '    <div><strong>Horário:</strong> ' + escapeHtml(ev.horario) + '</div>';
      if (ev.local) html += '    <div><strong>Local:</strong> ' + escapeHtml(ev.local) + '</div>';
      html += '    </div>';
    }
    html += '  </div>';
    html += '</div>';
  });
  html += '</div>';

  return html;
}

export function renderizarMesView(
  state: CalendarioState,
  onSelectDay: (dataStr: string) => void
): void {
  const dados = getDadosAtivos(state.selectedYear);
  const tituloMes = document.getElementById('calTituloMes');
  const subtituloMes = document.getElementById('calSubtituloMes');
  const bannerResumo = document.getElementById('calResumoMes');
  const gridDias = document.getElementById('calGridDias');
  const listaEventos = document.getElementById('calListaEventosMes');

  const nomeMes = MESES_NOMES[state.selectedMonth];
  const diasLetivosDoMes = dados.diasPorMes[state.selectedMonth] || 0;
  const eventosTitulo = document.getElementById('calEventosTitulo');
  if (eventosTitulo) eventosTitulo.textContent = 'Eventos de ' + nomeMes.toLowerCase();

  if (tituloMes) {
    tituloMes.textContent = nomeMes + ' de ' + state.selectedYear;
  }
  if (subtituloMes) {
    subtituloMes.textContent = diasLetivosDoMes + ' dias letivos no mês • ' + dados.statusDescricao;
  }

  if (bannerResumo) {
    const sabadosNoMes = contarSabadosLetivosNoMes(dados, state.selectedYear, state.selectedMonth);
    const feriadosNoMes = contarFeriadosNoMes(dados, state.selectedYear, state.selectedMonth);
    let infoHtml = '<div class="cal-summary-card">';
    infoHtml += '  <div class="cal-summary-col"><span class="cal-summary-num">' + diasLetivosDoMes + '</span><span class="cal-summary-lbl">Dias Letivos</span></div>';
    infoHtml += '  <div class="cal-summary-divider"></div>';
    infoHtml += '  <div class="cal-summary-col"><span class="cal-summary-num">' + sabadosNoMes + '</span><span class="cal-summary-lbl">Sábados Letivos</span></div>';
    infoHtml += '  <div class="cal-summary-divider"></div>';
    infoHtml += '  <div class="cal-summary-col"><span class="cal-summary-num">' + feriadosNoMes + '</span><span class="cal-summary-lbl">Feriados / Recessos</span></div>';
    infoHtml += '  <div class="cal-summary-divider"></div>';
    infoHtml += '  <div class="cal-summary-text"><strong>' + nomeMes + '/' + state.selectedYear + ':</strong> ' + obterDestaqueMes(state.selectedYear, state.selectedMonth) + '</div>';
    infoHtml += '</div>';
    bannerResumo.innerHTML = infoHtml;
  }

  if (gridDias) {
    gridDias.innerHTML = montarGradeDiasHtml(
      dados,
      state.selectedYear,
      state.selectedMonth,
      state.activeCategory,
      state.activeSector
    );
    vincularCliquesGradeDias(onSelectDay);
  }

  if (listaEventos) {
    listaEventos.innerHTML = montarListaEventosMesHtml(
      dados,
      state.selectedYear,
      state.selectedMonth,
      state.activeCategory,
      state.activeSector
    );
  }
}

export function renderizarBimestresView(
  selectedYear: number,
  onExplorarMes: (mesIdx: number) => void
): void {
  const dados = getDadosAtivos(selectedYear);
  const gridBimestres = document.getElementById('calBimestresGrid');
  if (!gridBimestres) return;

  let html = '';
  dados.bimestres.forEach((bim) => {
    html += '<div class="cal-bimestre-card surface-card">';
    html += '  <div class="cal-bim-header">';
    html += '    <div class="cal-bim-title-wrap">';
    html += '      <span class="cal-bim-badge">Bimestre ' + bim.numeroRomano + '</span>';
    html += '      <h3 class="cal-bim-title">' + escapeHtml(bim.titulo) + '</h3>';
    html += '    </div>';
    html += '    <div class="cal-bim-kpi-badge">';
    html += '      <span class="cal-bim-kpi-num">' + bim.diasLetivos + '</span>';
    html += '      <span class="cal-bim-kpi-lbl">dias letivos</span>';
    html += '    </div>';
    html += '  </div>';

    html += '  <div class="cal-bim-periodo">';
    html += '    <span>' + (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('calendar') : '') + ' <strong>Período:</strong> ' + formatarDataExtensa(bim.dataInicio) + ' até ' + formatarDataExtensa(bim.dataFim) + '</span>';
    html += '  </div>';

    html += '  <div class="cal-bim-progress-section">';
    html += '    <div class="cal-bim-progress-meta">';
    html += '      <span>Meta de Dias: ' + bim.diasLetivos + ' dias</span>';
    html += '      <span>' + bim.distribuicaoMeses + '</span>';
    html += '    </div>';
    html += '    <div class="cal-progress-bar">';
    html += '      <div class="cal-progress-fill" style="width: 100%;"></div>';
    html += '    </div>';
    html += '  </div>';

    if (bim.sabadosLetivos && bim.sabadosLetivos.length > 0) {
      html += '  <div class="cal-bim-sabados">';
      html += '    <div class="cal-bim-section-subtitle">' + (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('star') : '') + ' Sábados Letivos Temáticos</div>';
      html += '    <ul class="cal-bim-list">';
      bim.sabadosLetivos.forEach((sab) => {
        html += '      <li><strong>' + formatarDataCurta(sab.data) + ':</strong> ' + escapeHtml(sab.tema) + '</li>';
      });
      html += '    </ul>';
      html += '  </div>';
    }

    if (bim.marcos && bim.marcos.length > 0) {
      html += '  <div class="cal-bim-marcos">';
      html += '    <div class="cal-bim-section-subtitle">' + (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('mapPin') : '') + ' Principais Marcos &amp; Prazos</div>';
      html += '    <ul class="cal-bim-list">';
      bim.marcos.forEach((marco) => {
        html += '      <li>' + escapeHtml(marco) + '</li>';
      });
      html += '    </ul>';
      html += '  </div>';
    }

    html += '  <div class="cal-bim-footer">';
    html += '    <button type="button" class="btn btn-secondary btn-sm btn-ver-bim-mes" data-mes-inicio="' + obterMesDeData(bim.dataInicio) + '">';
    html += '      <span>' + (window.OlymposIcons ? window.OlymposIcons.fromEmojiOrKey('searchLens') : '') + ' Explorar no Calendário Mensal</span>';
    html += '    </button>';
    html += '  </div>';
    html += '</div>';
  });

  gridBimestres.innerHTML = html;

  const btnsVerMes = gridBimestres.querySelectorAll('.btn-ver-bim-mes');
  btnsVerMes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mesIdx = parseInt(btn.getAttribute('data-mes-inicio') || '', 10);
      if (!isNaN(mesIdx)) onExplorarMes(mesIdx);
    });
  });
}
