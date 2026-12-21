/** Nomes de apresentação. As chaves de integração e os arquivos originais são preservados. */
export const categoriasDocumentais: Record<string, string> = {
  OFICIO_INTERNO: 'Ofício interno', ANULACAO: 'Anulação', DECRETO_PUBLICADO: 'Decreto publicado',
  ATO_EXTERNO_PUBLICADO: 'Ato externo publicado', COPIA_INDEXADA: 'Cópia indexada',
  ORIGEM_A_CONFIRMAR: 'Origem a confirmar', OUTRAS_SECRETARIAS: 'Outras secretarias',
  PORTARIA: 'Portaria', LEI: 'Lei', DECRETO: 'Decreto', PARECER: 'Parecer',
  EXTRATO_CONTRATO: 'Extrato de contrato', TERMO_JUSTIFICATIVA: 'Termo de justificativa',
  LICENCA_PUBLICADA: 'Licença publicada', REPUBLICACAO: 'Republicação', ATO_OFICIAL: 'Ato oficial'
};

export function rotuloAto(chave: string | null | undefined): string {
  const valor = String(chave || '').trim();
  return categoriasDocumentais[valor] || valor.replace(/_/g, ' ').toLocaleLowerCase('pt-BR')
    .replace(/^./, letra => letra.toLocaleUpperCase('pt-BR')) || 'Ato';
}
