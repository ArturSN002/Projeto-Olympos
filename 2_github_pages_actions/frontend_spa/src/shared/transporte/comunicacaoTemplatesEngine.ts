/**
 * Motor puro de Respostas Pré-Prontas (Humanas) e Validação Web Push VAPID (Onda 31 — V7.0.0).
 * Estritamente sem modelos generativos / OCR e sem SDK proprietário externo de push.
 */

export type CategoriaTemplateTransporte =
  | 'ANEXO_PENDENTE'
  | 'FOTO_INVALIDA'
  | 'VINCULO_ACADEMICO'
  | 'ESTAGIO'
  | 'MENOR_IDADE'
  | 'APROVACAO'
  | 'SUSPENSAO'
  | 'ROTA_OPERACAO'
  | 'GERAL';

export interface TemplateMensagemTransporte {
  id?: string;
  codigo: string;
  titulo: string;
  categoria_ocorrencia: CategoriaTemplateTransporte | string;
  corpo_template: string;
  ativo: boolean;
  ordem?: number;
}

export interface ContextoInterpolacaoTemplate {
  nome?: string | null;
  protocolo?: string | null;
  semestre?: string | null;
  rota?: string | null;
}

export const RESPOSTAS_PRE_PRONTAS_PADRAO: readonly TemplateMensagemTransporte[] = [
  {
    codigo: 'FOTO_ILEGIVEL',
    titulo: 'Foto 3x4 fora do padrão ou ilegível',
    categoria_ocorrencia: 'FOTO_INVALIDA',
    corpo_template:
      'Olá, {{nome}}. Sua foto 3x4 enviada para o semestre {{semestre}} está desfocada ou com enquadramento inadequado. Acesse a aba Substituir Anexos no Portal para reenviar apenas a foto nitidamente.',
    ativo: true,
    ordem: 10,
  },
  {
    codigo: 'COMPROVANTE_RESIDENCIA_INVALIDO',
    titulo: 'Comprovante de residência desatualizado',
    categoria_ocorrencia: 'ANEXO_PENDENTE',
    corpo_template:
      'Olá, {{nome}}. O comprovante de residência anexado na inscrição {{protocolo}} está vencido (acima de 90 dias) ou ilegível. Envie um comprovante recente pela aba Substituir Anexos.',
    ativo: true,
    ordem: 20,
  },
  {
    codigo: 'DECLARACAO_VINCULO_PENDENTE',
    titulo: 'Declaração de vínculo acadêmico ausente/sem carimbo',
    categoria_ocorrencia: 'VINCULO_ACADEMICO',
    corpo_template:
      'Olá, {{nome}}. A declaração de matrícula/vínculo acadêmico do semestre {{semestre}} não apresenta assinatura ou código verificador da instituição. Reenvie o documento atualizado no Portal.',
    ativo: true,
    ordem: 30,
  },
  {
    codigo: 'AUTORIZACAO_MENOR_AUSENTE',
    titulo: 'Autorização de responsável legal pendente',
    categoria_ocorrencia: 'MENOR_IDADE',
    corpo_template:
      'Olá, {{nome}}. Como o cadastro indica menoridade no semestre {{semestre}}, anexe a autorização assinada pelo responsável legal juntamente com documento de identificação.',
    ativo: true,
    ordem: 40,
  },
  {
    codigo: 'ESTAGIO_PERIODO_VENCIDO',
    titulo: 'Termo de estágio incompatível com o semestre',
    categoria_ocorrencia: 'ESTAGIO',
    corpo_template:
      'Olá, {{nome}}. O termo ou declaração de estágio vinculado ao protocolo {{protocolo}} possui vigência divergente do período letivo {{semestre}}. Atualize o anexo no Portal.',
    ativo: true,
    ordem: 50,
  },
  {
    codigo: 'DOC_IDENTIDADE_CORTADO',
    titulo: 'Documento de identidade cortado ou ilegível',
    categoria_ocorrencia: 'ANEXO_PENDENTE',
    corpo_template:
      'Olá, {{nome}}. Seu documento de identificação (RG/CNH) enviado para a rota {{rota}} está cortado ou sem nitidez na foto/número. Envie frente e verso nítidos na aba Substituir Anexos.',
    ativo: true,
    ordem: 60,
  },
  {
    codigo: 'APROVACAO_CARTEIRA_LIBERADA',
    titulo: 'Cadastro aprovado e carteirinha liberada',
    categoria_ocorrencia: 'APROVACAO',
    corpo_template:
      'Parabéns, {{nome}}! Sua inscrição {{protocolo}} no semestre {{semestre}} (rota {{rota}}) foi aprovada pela auditoria SMEB. Baixe sua Carteirinha Digital na aba Minha Carteirinha para uso offline.',
    ativo: true,
    ordem: 70,
  },
  {
    codigo: 'SUSPENSAO_IRREGULARIDADE',
    titulo: 'Suspensão preventiva no transporte universitário',
    categoria_ocorrencia: 'SUSPENSAO',
    corpo_template:
      'Prezado(a) {{nome}}, sua credencial {{protocolo}} na rota {{rota}} foi suspensa preventivamente pela coordenação SMEB. Procure o atendimento presencial ou verifique o parecer detalhado no Portal.',
    ativo: true,
    ordem: 80,
  },
];

/**
 * Substitui placeholders {{nome}}, {{protocolo}}, {{semestre}}, {{rota}} de forma determinística e segura.
 */
export function interpolarTemplateResposta(
  corpoTemplate: string,
  ctx: ContextoInterpolacaoTemplate = {},
): string {
  const nome = String(ctx.nome || 'Estudante').trim();
  const protocolo = String(ctx.protocolo || 'Pendente').trim();
  const semestre = String(ctx.semestre || 'Vigente').trim();
  const rota = String(ctx.rota || 'Rota SMEB').trim();

  return String(corpoTemplate || '')
    .replace(/\{\{\s*nome\s*\}\}/gi, nome)
    .replace(/\{\{\s*protocolo\s*\}\}/gi, protocolo)
    .replace(/\{\{\s*semestre\s*\}\}/gi, semestre)
    .replace(/\{\{\s*rota\s*\}\}/gi, rota)
    .trim();
}

export function filtrarTemplatesPorCategoria(
  templates: readonly TemplateMensagemTransporte[],
  categoria = '',
): TemplateMensagemTransporte[] {
  const cat = String(categoria || '').trim().toUpperCase();
  return templates.filter((t) => t.ativo && (!cat || String(t.categoria_ocorrencia).toUpperCase() === cat));
}

export function validarSubscriptionWebPushVapid(sub: {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown } | null;
} | null | undefined): { ok: boolean; erro?: string } {
  const endpoint = String(sub?.endpoint ?? '').trim();
  const p256dh = String(sub?.keys?.p256dh ?? '').trim();
  const auth = String(sub?.keys?.auth ?? '').trim();

  if (!endpoint.startsWith('https://')) {
    return { ok: false, erro: 'Endpoint Web Push VAPID deve utilizar HTTPS.' };
  }
  if (p256dh.length < 16 || auth.length < 8) {
    return { ok: false, erro: 'Chaves criptográficas P-256/auth da inscrição VAPID ausentes.' };
  }
  return { ok: true };
}
