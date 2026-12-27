import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { ContextoAcessoAtual } from '../core/rbacEngine';
import {
  avaliarAcessoBiEscolar,
  type BiRelatorioPoloResponse,
  classificarFrequencia,
  classificarFrequenciaComEstadoMeta,
  classificarIdebSerie,
  formatarBaseFrequenciaBi,
  parseCsvIndicadores,
  selecionarSerieEtapa,
  validarFiltroBi,
  validarLoteIndicadores,
} from './f19Contratos';
import {
  construirWorkbookBiPolosXlsx,
  gerarCadernoBiPolosPdfBytes,
} from './relatorios/painelBiPolosPdf';

const AMOSTRA_CSV_B8 = `codigo_inep,bimestre,etapa_ensino,matriculas_ativas,taxa_frequencia_pct,taxa_distorcao_idade_serie_pct,alertas_busca_ativa_count,ideb_observado,ideb_meta,saeb_lp,saeb_mt,fonte_dados
01000001,0,REDE_GERAL,100,90,5.25,3,,,,,SMEB
01000001,0,ANOS_INICIAIS,70,5,0,1,5,6,224.75,250.5,CENSO_SAEB_SMEB
01000001,0,ANOS_FINAIS,30,10,10,2,4,6,235,261,CENSO_SAEB_SMEB
01000004,0,ANOS_INICIAIS,20,100,0,0,,7,,,SMEB
01000004,0,ANOS_FINAIS,30,60,2.5,4,5,,,,SMEB
01000004,0,EJA,10,,,0,,,,,SMEB`;

function makeCtx(overrides: Partial<ContextoAcessoAtual>): ContextoAcessoAtual {
  return {
    autenticado: true,
    ativo: true,
    setorCodigo: 'PEDAGOGICO',
    setorNome: 'Setor Pedagógico',
    siglaOficio: 'PED',
    cargoSetor: 'MEMBRO',
    roleLegado: 'PEDAGOGICO_EVENTOS',
    requerMfa: false,
    isModerador: false,
    isGabinete: false,
    isEncarregado: false,
    permissoes: ['relatorios.ver'],
    paginasPermitidas: ['visao-geral', 'escolas', 'relatorios'],
    origem: 'rpc',
    ...overrides,
  };
}

describe('Onda F19 (Ciclo 7) — Contratos BI Escolar e Caderno por Polo', () => {
  it('valida a amostra sintética B8 preservando zeros à esquerda no INEP e omitindo células vazias', () => {
    const { headers, rows } = parseCsvIndicadores(AMOSTRA_CSV_B8);
    const res = validarLoteIndicadores(headers, rows, 2098);

    expect(res.ok).toBe(true);
    expect(res.anoLetivo).toBe(2098);
    expect(res.erros).toEqual([]);
    expect(res.unidadesDistintas).toBe(2);
    expect(res.linhas).toHaveLength(6);

    expect(res.linhas[0]).toEqual({
      codigo_inep: '01000001',
      bimestre: 0,
      etapa_ensino: 'REDE_GERAL',
      matriculas_ativas: 100,
      taxa_frequencia_pct: 90,
      taxa_distorcao_idade_serie_pct: 5.25,
      alertas_busca_ativa_count: 3,
      fonte_dados: 'SMEB',
    });

    // Linha EJA sem taxa de frequência/distorção não deve transformar vazio em zero
    expect(res.linhas[5]).toEqual({
      codigo_inep: '01000004',
      bimestre: 0,
      etapa_ensino: 'EJA',
      matriculas_ativas: 10,
      alertas_busca_ativa_count: 0,
      fonte_dados: 'SMEB',
    });
    expect('taxa_frequencia_pct' in res.linhas[5]).toBe(false);
  });

  it('rejeita coluna nominal, INEP inválido, duplicata, taxa > 100, > 2 casas decimais e linha sem medida', () => {
    const comNominal = validarLoteIndicadores(
      ['codigo_inep', 'bimestre', 'etapa_ensino', 'matriculas_ativas', 'nome_aluno'],
      [['01000001', '0', 'REDE_GERAL', '10', 'Maria Silva']],
      2098,
    );
    expect(comNominal.ok).toBe(false);
    expect(JSON.stringify(comNominal.erros)).not.toContain('Maria Silva');

    const comErros = validarLoteIndicadores(
      ['codigo_inep', 'bimestre', 'etapa_ensino', 'matriculas_ativas', 'taxa_frequencia_pct'],
      [
        ['1000001', '0', 'REDE_GERAL', '10', '101'],
        ['01000001', '0', 'EJA', '5', '90.123'],
        ['01000001', '0', 'EJA', '', ''],
      ],
      2098,
    );
    expect(comErros.ok).toBe(false);
    expect(comErros.erros.length).toBeGreaterThanOrEqual(4);
  });

  it('aplica a matriz de permissões das migrações 101 e 102 (incluindo bloqueio de moderador global fora dos setores)', () => {
    // Visitante
    expect(avaliarAcessoBiEscolar(makeCtx({ autenticado: false }), 'aal1').podeLerBi).toBe(false);

    // Membro pedagógico leitor (sem edição nem exportação)
    const membro = avaliarAcessoBiEscolar(
      makeCtx({ permissoes: ['relatorios.ver'] }),
      'aal2',
    );
    expect(membro.podeLerBi).toBe(true);
    expect(membro.podeExportarBi).toBe(false);
    expect(membro.perfilAutorizadoImportar).toBe(false);

    // Encarregado pedagógico em AAL1 vs AAL2
    const pedAal1 = avaliarAcessoBiEscolar(
      makeCtx({
        setorCodigo: 'PEDAGOGICO',
        cargoSetor: 'ENCARREGADO',
        isEncarregado: true,
        permissoes: ['relatorios.ver', 'relatorios.exportar', 'escolas.editar', 'chamados.ver'],
      }),
      'aal1',
    );
    expect(pedAal1.perfilAutorizadoImportar).toBe(true);
    expect(pedAal1.podeImportarAgora).toBe(false);
    expect(pedAal1.podeVerRotas).toBe(false);

    const pedAal2 = avaliarAcessoBiEscolar(
      makeCtx({
        setorCodigo: 'PEDAGOGICO',
        cargoSetor: 'ENCARREGADO',
        isEncarregado: true,
        permissoes: ['relatorios.ver', 'relatorios.exportar', 'escolas.editar', 'chamados.ver'],
      }),
      'aal2',
    );
    expect(pedAal2.podeImportarAgora).toBe(true);
    expect(pedAal2.podeExportarBi).toBe(true);

    // Moderador global fora de GABINETE não satisfaz regra de importação da 101
    const modGlobal = avaliarAcessoBiEscolar(
      makeCtx({
        setorCodigo: 'MODERADOR',
        cargoSetor: 'MODERADOR',
        isModerador: true,
        permissoes: ['relatorios.ver', 'relatorios.exportar', 'escolas.editar'],
      }),
      'aal2',
    );
    expect(modGlobal.podeLerBi).toBe(true);
    expect(modGlobal.perfilAutorizadoImportar).toBe(false);
    expect(modGlobal.podeImportarAgora).toBe(false);
  });

  it('classifica frequência (0% válido, meta nula neutra) e IDEB na mesma série sem somar REDE_GERAL', () => {
    expect(classificarFrequencia(null, 90).estado).toBe('sem_base');
    expect(classificarFrequencia(0, null).estado).toBe('sem_meta');
    expect(classificarFrequencia(0, null).tom).toBe('neutral');
    expect(classificarFrequencia(0, 90).estado).toBe('abaixo_meta');
    expect(classificarFrequencia(90, 90).estado).toBe('na_meta');

    expect(classificarIdebSerie(5, null).estado).toBe('indisponivel');
    expect(classificarIdebSerie(null, 7).estado).toBe('indisponivel');
    expect(classificarIdebSerie(5, 6).estado).toBe('abaixo_meta');
    expect(classificarIdebSerie(6, 6).estado).toBe('na_meta');

    expect(validarFiltroBi(2098, 0, 'POLO_GRAVATA').ok).toBe(true);
    expect(validarFiltroBi(1999, 0, null).ok).toBe(false);

    const serieAuto = selecionarSerieEtapa(
      [
        {
          etapa_ensino: 'ANOS_INICIAIS',
          matriculas_ativas: 70,
          taxa_frequencia_pct: 5,
          taxa_distorcao_idade_serie_pct: 0,
          alertas_busca_ativa_count: 1,
          ideb_observado: 5,
          ideb_meta: 6,
          saeb_lp: 224.75,
          saeb_mt: 250.5,
          fonte_dados: 'CENSO_SAEB_SMEB',
        },
        {
          etapa_ensino: 'REDE_GERAL',
          matriculas_ativas: 100,
          taxa_frequencia_pct: 90,
          taxa_distorcao_idade_serie_pct: 5.25,
          alertas_busca_ativa_count: 3,
          ideb_observado: null,
          ideb_meta: null,
          saeb_lp: null,
          saeb_mt: null,
          fonte_dados: 'SMEB',
        },
      ],
      'AUTO',
    );
    expect(serieAuto?.etapa_ensino).toBe('REDE_GERAL');
  });

  it('gera caderno PDF e planilha XLSX consolidados por polo sem linhas individuais de escola', async () => {
    const rel: BiRelatorioPoloResponse = {
      ano_letivo: 2098,
      bimestre: 0,
      polo_territorial: 'POLO_GRAVATA',
      meta_frequencia_pct: null,
      total_polos: 1,
      total_escolas: 2,
      polos: [
        {
          polo_territorial: 'POLO_GRAVATA',
          total_escolas: 2,
          com_indicadores: 2,
          matriculas_ativas: 160,
          matriculas_com_frequencia: 150,
          frequencia_ponderada_pct: 85.33,
          escolas_com_frequencia: 2,
          escolas_abaixo_meta_frequencia: null,
          escolas_com_ideb_comparavel: 1,
          escolas_abaixo_meta_ideb: 1,
          chamados_manutencao_abertos: 0,
          chamados_manutencao_resolvidos: 1,
          rotas_ativas: null,
        },
      ],
    };

    const pdfBytes = await gerarCadernoBiPolosPdfBytes(rel, { dataConsultaIso: '2026-12-27T14:00:00Z' });
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');

    const wb = construirWorkbookBiPolosXlsx(XLSX, rel, { dataConsultaIso: '2026-12-27T14:00:00Z' });
    expect(wb.SheetNames).toEqual(['Resumo_Periodo', 'Consolidado_Polos']);
    const poloSheet = XLSX.utils.sheet_to_json(wb.Sheets.Consolidado_Polos) as Array<Record<string, unknown>>;
    expect(poloSheet).toHaveLength(1);
    expect(poloSheet[0].Carater_Territorial).toBe('Agrupamento provisório');
    expect(poloSheet[0].Chamados_Manutencao_Abertos).toBe(0);
    expect(poloSheet[0].Rotas_Ativas_No_Polo).toBe('Acesso indisponível');
    expect(poloSheet[0].Unidades_Abaixo_Meta_Frequencia).toBe('Meta não definida para o período');
  });

  it('formata base de frequência sem converter denominador nulo em zero e diferencia estados da meta', () => {
    expect(formatarBaseFrequenciaBi(0, null)).toBe('Sem base');
    expect(formatarBaseFrequenciaBi(null, null)).toBe('Sem base');
    expect(formatarBaseFrequenciaBi(0, 160)).toBe('0 / 160');
    expect(formatarBaseFrequenciaBi(0, 0)).toBe('0 / 0');
    expect(formatarBaseFrequenciaBi(150, 160)).toBe('150 / 160');

    expect(classificarFrequenciaComEstadoMeta(90, 90, 'definida')).toEqual({
      estado: 'na_meta',
      rotulo: 'Na meta ou acima',
      tom: 'ok',
    });
    expect(classificarFrequenciaComEstadoMeta(60, 90, 'definida')).toEqual({
      estado: 'abaixo_meta',
      rotulo: 'Abaixo da meta',
      tom: 'danger',
    });
    expect(classificarFrequenciaComEstadoMeta(0, 90, 'definida').estado).toBe('abaixo_meta');
    expect(classificarFrequenciaComEstadoMeta(null, 90, 'definida').estado).toBe('sem_base');
    expect(classificarFrequenciaComEstadoMeta(85, null, 'ausente')).toEqual({
      estado: 'sem_meta',
      rotulo: 'Meta não definida para o período',
      tom: 'neutral',
    });
    expect(classificarFrequenciaComEstadoMeta(85, null, 'erro')).toEqual({
      estado: 'erro_meta',
      rotulo: 'Meta indisponível (falha ao consultar)',
      tom: 'warn',
    });
    expect(classificarFrequenciaComEstadoMeta(85, null, 'nao_consultada')).toEqual({
      estado: 'meta_nao_consultada',
      rotulo: 'Meta não consultada',
      tom: 'neutral',
    });
  });

  it('exporta 36 polos integrais (incluindo códigos longos), repete cabeçalho na página 2 e usa Sem base em período vazio', async () => {
    const extrairTextoPorPagina = async (bytes: Uint8Array): Promise<string[]> => {
      const pdf = await PDFDocument.load(bytes);
      const paginas: string[] = [];
      for (const page of pdf.getPages()) {
        const contentsRef = page.node.get(PDFName.of('Contents'));
        const lookup = pdf.context.lookup(contentsRef);
        const streams: PDFRawStream[] = [];
        if (lookup instanceof PDFRawStream) {
          streams.push(lookup);
        } else if (lookup && 'asArray' in lookup && typeof (lookup as any).asArray === 'function') {
          for (const item of (lookup as any).asArray()) {
            const st = pdf.context.lookup(item);
            if (st instanceof PDFRawStream) streams.push(st);
          }
        }
        let raw = '';
        for (const st of streams) {
          const buf = Buffer.from(st.getContents());
          try {
            raw += inflateSync(buf).toString('latin1');
          } catch {
            raw += buf.toString('latin1');
          }
        }
        // Decodifica strings hexadecimais <...> geradas pelo pdf-lib com StandardFonts
        const decodedParts: string[] = [];
        for (const m of raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
          decodedParts.push(Buffer.from(m[1], 'hex').toString('latin1'));
        }
        for (const m of raw.matchAll(/\(([^)]*)\)\s*Tj/g)) {
          decodedParts.push(m[1]);
        }
        paginas.push(decodedParts.join('\n'));
      }
      return paginas;
    };

    const codigoMuitoLongo = 'POLO_SINTETICO_CODIGO_MUITO_LONGO_PARA_QUEBRA'; // 45 chars
    const codigos36 = [
      'CMEI_URBANO',
      'POLO_ANINGAS',
      'POLO_ASSENTAMENTO_ESPIRITO_SANTO',
      'POLO_BOA_VISTA',
      'POLO_CAIANA',
      'POLO_CAPELA',
      'POLO_CONJUNTO_NOVOS_TEMPOS',
      'POLO_COQUEIROS',
      'POLO_GRAVATA',
      'POLO_JACOCA',
      'POLO_LAGOA_GRANDE',
      'POLO_LOGRADOURO_PRIMEIRA_LAGOA',
      'POLO_MANIBU',
      'POLO_MASSANGANA',
      'POLO_MASSARANDUBA',
      'POLO_MATAS',
      'POLO_MINAMORA',
      'POLO_MINEIROS',
      'POLO_MURIU',
      'POLO_PONTA_DO_MATO',
      'POLO_PRAIA_DE_JACUMA',
      'POLO_PRIMEIRA_LAGOA',
      'POLO_PROJETO_SANTA_AGUEDA_I',
      'POLO_PROJETO_SANTA_AGUEDA_II',
      'POLO_RAPOSA',
      'POLO_RIACHAO',
      'POLO_RIO_DOS_INDIOS_DE_CIMA',
      'POLO_SAO_JOSE_PEDREGULHO',
      'POLO_SAO_MIGUEL',
      'POLO_SITIO',
      'POLO_SITIO_PRIMAVERA',
      'POLO_SITIO_TAMANDUA',
      'POLO_TABUAO',
      'POLO_TERRA_DA_SANTA',
      codigoMuitoLongo,
      'SEDE_URBANO',
    ];
    expect(codigos36).toHaveLength(36);
    expect(codigoMuitoLongo).toHaveLength(45);

    const rel36: BiRelatorioPoloResponse = {
      ano_letivo: 2098,
      bimestre: 0,
      polo_territorial: null,
      meta_frequencia_pct: 90,
      total_polos: 36,
      total_escolas: 51,
      polos: codigos36.map((cod) => {
        if (cod === 'POLO_GRAVATA') {
          return {
            polo_territorial: cod,
            total_escolas: 2,
            com_indicadores: 2,
            matriculas_ativas: 160,
            matriculas_com_frequencia: 150,
            frequencia_ponderada_pct: 85.33,
            escolas_com_frequencia: 2,
            escolas_abaixo_meta_frequencia: 1,
            escolas_com_ideb_comparavel: 1,
            escolas_abaixo_meta_ideb: 1,
            chamados_manutencao_abertos: 2,
            chamados_manutencao_resolvidos: 1,
            rotas_ativas: 3,
          };
        }
        return {
          polo_territorial: cod,
          total_escolas: cod === 'SEDE_URBANO' ? 9 : 1,
          com_indicadores: 0,
          matriculas_ativas: null,
          matriculas_com_frequencia: 0,
          frequencia_ponderada_pct: null,
          escolas_com_frequencia: 0,
          escolas_abaixo_meta_frequencia: null,
          escolas_com_ideb_comparavel: 0,
          escolas_abaixo_meta_ideb: null,
          chamados_manutencao_abertos: 0,
          chamados_manutencao_resolvidos: 0,
          rotas_ativas: 0,
        };
      }),
    };

    const pdfBytes = await gerarCadernoBiPolosPdfBytes(rel36, { dataConsultaIso: '2026-12-27T14:00:00Z' });
    const paginas = await extrairTextoPorPagina(pdfBytes);
    expect(paginas.length).toBeGreaterThanOrEqual(2);

    const textoCompletoSemQuebras = paginas.join('\n').replace(/\s+/g, '');
    for (const cod of codigos36) {
      expect(textoCompletoSemQuebras, `Código ausente ou truncado no PDF: ${cod}`).toContain(cod);
    }
    expect(paginas.join('\n')).toContain('Sem base');
    expect(paginas.join('\n')).not.toContain('0/0');
    expect(paginas.join('\n')).not.toContain('0 / 0');

    // Página 2 deve repetir período, filtro e cabeçalho da tabela
    expect(paginas[1]).toContain('2098');
    expect(paginas[1]).toContain('Todos os agrupamentos');
    expect(paginas[1]).toContain('Polo (provisório)');
    expect(paginas[1]).toContain('Base Freq.');
    expect(paginas[1]).toContain('Freq. Pond.');
    expect(paginas[1]).toContain('Ab. Meta F.');

    // XLSX preserva códigos integrais, 'Sem base' para denominador nulo e zero numérico observado
    const wb = construirWorkbookBiPolosXlsx(XLSX, rel36, { dataConsultaIso: '2026-12-27T14:00:00Z' });
    const poloSheet = XLSX.utils.sheet_to_json(wb.Sheets.Consolidado_Polos) as Array<Record<string, unknown>>;
    expect(poloSheet).toHaveLength(36);
    for (const cod of codigos36) {
      expect(poloSheet.some((r) => r.Polo_Territorial_Provisorio === cod)).toBe(true);
    }
    const rowVazio = poloSheet.find((r) => r.Polo_Territorial_Provisorio === 'POLO_ASSENTAMENTO_ESPIRITO_SANTO')!;
    expect(rowVazio.Matriculas_Com_Frequencia).toBe('Sem base');
    expect(rowVazio.Base_Frequencia).toBe('Sem base');
    expect(rowVazio.Chamados_Manutencao_Resolvidos).toBe(0);
  });
});
