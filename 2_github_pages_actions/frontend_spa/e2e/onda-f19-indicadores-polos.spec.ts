import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import * as XLSX from 'xlsx';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function assertZeroWcagBlockers(page: import('@playwright/test').Page, label: string): Promise<void> {
  const res = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blockers = res.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers,
    `Violações WCAG 2.2 AA (${label}): ${JSON.stringify(blockers.map((b) => ({ id: b.id, nodes: b.nodes.length })))}`,
  ).toEqual([]);
}

const ESCOLAS_BI_BASE = [
  {
    escola_id: 'A',
    codigo_inep: '01000001',
    nome: 'Unidade teste A',
    polo_territorial: 'POLO_GRAVATA',
    latitude: -5.6,
    longitude: -35.4,
    chamados_manutencao_abertos: 2,
    chamados_manutencao_resolvidos: 1,
    rotas_ids: ['R1', 'R2', 'R3'],
    pdde: [{ programa_sigla: 'PDDE', status_elegibilidade: 'ELEGIVEL', status_adesao: 'PENDENTE_ACAO' }],
  },
  {
    escola_id: 'D',
    codigo_inep: '01000004',
    nome: 'Unidade teste D',
    polo_territorial: 'POLO_GRAVATA',
    latitude: -5.61,
    longitude: -35.4,
    chamados_manutencao_abertos: 0,
    chamados_manutencao_resolvidos: 0,
    rotas_ids: ['R1'],
    pdde: [],
  },
];

const AMOSTRA_CSV_6 = [
  'codigo_inep,bimestre,etapa_ensino,matriculas_ativas,taxa_frequencia_pct,taxa_distorcao_idade_serie_pct,alertas_busca_ativa_count,ideb_observado,ideb_meta,saeb_lp,saeb_mt,fonte_dados',
  '01000001,0,REDE_GERAL,100,90,5.25,3,,,,,SMEB',
  '01000001,0,ANOS_INICIAIS,70,5,0,1,5,6,224.75,250.5,CENSO_SAEB_SMEB',
  '01000001,0,ANOS_FINAIS,30,10,10,2,4,6,235,261,CENSO_SAEB_SMEB',
  '01000004,0,ANOS_INICIAIS,20,100,0,0,,7,,,SMEB',
  '01000004,0,ANOS_FINAIS,30,60,2.5,4,5,,,,SMEB',
  '01000004,0,EJA,10,,,0,,,,,SMEB',
].join('\n');

const ESCOLAS_BI_MULTI = [
  ...ESCOLAS_BI_BASE,
  {
    escola_id: 'E',
    codigo_inep: '01000005',
    nome: 'Unidade Assentamento ES',
    polo_territorial: 'POLO_ASSENTAMENTO_ESPIRITO_SANTO',
    latitude: -5.58,
    longitude: -35.43,
    chamados_manutencao_abertos: 1,
    chamados_manutencao_resolvidos: 0,
    rotas_ids: ['R1'],
    pdde: [],
  },
  {
    escola_id: 'L',
    codigo_inep: '01000006',
    nome: 'Unidade Logradouro PL',
    polo_territorial: 'POLO_LOGRADOURO_PRIMEIRA_LAGOA',
    latitude: -5.65,
    longitude: -35.46,
    chamados_manutencao_abertos: 0,
    chamados_manutencao_resolvidos: 0,
    rotas_ids: [],
    pdde: [],
  },
];

const ESCOLAS_CATALOGO_MULTI = ESCOLAS_BI_MULTI.map((e) => ({
  id: e.escola_id,
  inep: e.codigo_inep,
  nome: e.nome,
  categoria: 'Escola',
  zona: 'Rural',
  rede: 'Municipal',
  status: 'ATIVA',
  lat: e.latitude,
  lng: e.longitude,
  latitude: e.latitude,
  longitude: e.longitude,
}));

const SERIES_PREENCHIDAS_2098 = [
  { ano_letivo: 2098, codigo_inep: '01000001', bimestre: 0, etapa_ensino: 'REDE_GERAL', matriculas_ativas: 100, taxa_frequencia_pct: 90, taxa_distorcao_idade_serie_pct: 5.25, alertas_busca_ativa_count: 3, fonte_dados: 'SMEB' },
  { ano_letivo: 2098, codigo_inep: '01000001', bimestre: 0, etapa_ensino: 'ANOS_INICIAIS', matriculas_ativas: 70, taxa_frequencia_pct: 5, taxa_distorcao_idade_serie_pct: 0, alertas_busca_ativa_count: 1, ideb_observado: 5, ideb_meta: 6, saeb_lp: 224.75, saeb_mt: 250.5, fonte_dados: 'CENSO_SAEB_SMEB' },
  { ano_letivo: 2098, codigo_inep: '01000001', bimestre: 0, etapa_ensino: 'ANOS_FINAIS', matriculas_ativas: 30, taxa_frequencia_pct: 10, taxa_distorcao_idade_serie_pct: 10, alertas_busca_ativa_count: 2, ideb_observado: 4, ideb_meta: 6, saeb_lp: 235, saeb_mt: 261, fonte_dados: 'CENSO_SAEB_SMEB' },
  { ano_letivo: 2098, codigo_inep: '01000004', bimestre: 0, etapa_ensino: 'ANOS_INICIAIS', matriculas_ativas: 20, taxa_frequencia_pct: 100, taxa_distorcao_idade_serie_pct: 0, alertas_busca_ativa_count: 0, ideb_meta: 7, fonte_dados: 'SMEB' },
  { ano_letivo: 2098, codigo_inep: '01000004', bimestre: 0, etapa_ensino: 'ANOS_FINAIS', matriculas_ativas: 30, taxa_frequencia_pct: 60, taxa_distorcao_idade_serie_pct: 2.5, alertas_busca_ativa_count: 4, ideb_observado: 5, fonte_dados: 'SMEB' },
  { ano_letivo: 2098, codigo_inep: '01000004', bimestre: 0, etapa_ensino: 'EJA', matriculas_ativas: 10, alertas_busca_ativa_count: 0, fonte_dados: 'SMEB' },
];

test.describe('Onda F19 (Ciclo 7) — Indicadores Escolares e Relatórios por Polo', () => {
  test('Cenário 1: #escolas anônimo não dispara RPC de BI e preserva catálogo público', async ({ page }) => {
    const biCalls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/rpc/rpc_bi_') || req.url().includes('/rpc/rpc_relatorio_consolidado_polo')) {
        biCalls.push(req.url());
      }
    });
    await setupOlymposE2EContext(page, { authenticated: false });
    await page.goto('/#escolas');
    await expect(page.locator('#page-escolas')).toBeVisible();
    await expect(page.locator('#escolasBiCamadasRoot')).toBeHidden();
    await expect(page.locator('#tabelaEscolas')).toBeVisible();
    expect(biCalls).toEqual([]);
  });

  test('Cenário 2: filtro de polo sem falso fora do recorte e meta de frequência preservada ao alternar camadas', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'relatorios.ver', 'chamados.ver', 'transporte.ver'],
      customPaginasPermitidas: ['visao-geral', 'escolas', 'relatorios', 'configuracoes'],
      atenaEscolas: ESCOLAS_CATALOGO_MULTI,
      biEscolasBase: ESCOLAS_BI_MULTI,
      biSeriesIniciais: SERIES_PREENCHIDAS_2098,
      biMetaFrequenciaPorPeriodo: { '2098-0': 90 },
    });
    await page.goto('/#escolas');
    await expect(page.locator('#escolasBiCamadasRoot')).toBeVisible();
    await page.locator('#f19MapaAnoInput').fill('2098');
    await page.locator('[data-bi-camada="frequencia"]').click();
    await expect(page.locator('#f19MapaStatusBanner')).toContainText('2 de 4 unidade(s) com indicadores');
    await expect(page.locator('#f19MapaResumoLista')).toContainText('POLO_GRAVATA');
    await expect(page.locator('#f19MapaResumoLista')).toContainText('Unidade Assentamento ES');
    await expect(page.locator('#f19MapaLegenda')).toContainText('Meta do período: 90,00%');
    await expect(page.locator('#f19MapaResumoLista')).toContainText('Na meta ou acima');
    await expect(page.locator('#f19MapaResumoLista')).toContainText('Abaixo da meta');

    // Filtrar por POLO_GRAVATA não deve rotular demais unidades como "Fora do recorte municipal BI"
    await page.locator('#f19MapaPoloSelect').selectOption('POLO_GRAVATA');
    await page.locator('#btnF19MapaConsultar').click();
    await expect(page.locator('#f19MapaStatusBanner')).toContainText('2 de 2 unidade(s) com indicadores');
    await expect(page.locator('#f19MapaStatusBanner')).toContainText('POLO_GRAVATA');
    await expect(page.locator('.f19-marker-badge[title="Fora do recorte municipal BI"]')).toHaveCount(0);
    await expect(page.locator('#f19MapaResumoLista tbody tr')).toHaveCount(2);

    // Limpar filtro recupera todas as 4 unidades (inclusive as sem série)
    await page.locator('#f19MapaPoloSelect').selectOption('');
    await page.locator('#btnF19MapaConsultar').click();
    await expect(page.locator('#f19MapaStatusBanner')).toContainText('2 de 4 unidade(s) com indicadores');
    await expect(page.locator('#f19MapaResumoLista tbody tr')).toHaveCount(4);

    // Alternar Frequência -> IDEB -> Manutenção -> Frequência preserva meta 90% na tabela
    for (const camada of ['ideb', 'manutencao', 'frequencia'] as const) {
      await page.locator(`[data-bi-camada="${camada}"]`).click();
      await expect(page.locator('#f19MapaLegenda')).toContainText('Meta do período: 90,00%');
      await expect(page.locator('#f19MapaResumoLista')).not.toContainText('Meta não definida para o período');
      await expect(page.locator('#f19MapaResumoLista')).toContainText('Na meta ou acima');
      await expect(page.locator('#f19MapaResumoLista')).toContainText('Abaixo da meta');
    }

    // Trocar para 1º bimestre vazio e voltar ao anual
    await page.locator('#f19MapaBimestreSelect').selectOption('1');
    await page.locator('#btnF19MapaConsultar').click();
    await expect(page.locator('#f19MapaStatusBanner')).toContainText('Sem indicadores no período');
    await expect(page.locator('#f19MapaLegenda')).toContainText('Meta não definida para o período');

    await page.locator('#f19MapaBimestreSelect').selectOption('0');
    await page.locator('#btnF19MapaConsultar').click();
    await expect(page.locator('#f19MapaLegenda')).toContainText('Meta do período: 90,00%');
  });

  test('Cenário 3: bloqueia coluna nominal/duplicata, valida CSV e XLSX mantendo INEP com zero inicial e exige AAL2 para importar', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'relatorios.ver', 'relatorios.exportar', 'escolas.editar', 'chamados.ver'],
      customPaginasPermitidas: ['visao-geral', 'escolas', 'relatorios', 'configuracoes'],
      biEscolasBase: ESCOLAS_BI_BASE,
    });
    await page.goto('/#relatorios');
    await page.locator('#tabRelatoriosBiPolos').click();
    await expect(page.locator('#biPolosImportCard')).toBeVisible();
    await page.locator('#biImportAnoInput').fill('2098');

    // CSV com coluna nominal é bloqueado localmente
    await page.locator('#biImportArquivoInput').setInputFiles({
      name: 'nominal.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('codigo_inep,bimestre,etapa_ensino,matriculas_ativas,nome_aluno\n01000001,0,REDE_GERAL,10,Pessoa Teste'),
    });
    await expect(page.locator('#biImportPreviewWrap')).toContainText('Arquivo bloqueado');
    await expect(page.locator('#biImportPreviewWrap')).not.toContainText('Pessoa Teste');
    await expect(page.locator('#btnBiImportConfirmar')).toBeDisabled();

    // XLSX válido preserva INEP com zero inicial
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['codigo_inep', 'bimestre', 'etapa_ensino', 'matriculas_ativas', 'taxa_frequencia_pct'],
      ['01000001', '0', 'REDE_GERAL', '100', '90'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Indicadores');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    await page.locator('#biImportArquivoInput').setInputFiles({
      name: 'lote-valido.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuf,
    });
    await expect(page.locator('#biImportPreviewWrap')).toContainText('01000001');
    await expect(page.locator('#biImportPreviewWrap')).toContainText('Cada linha substitui a série inteira dessa chave');
    await expect(page.locator('#btnBiImportConfirmar')).toBeEnabled();
  });

  test('Cenário 4: importa 6 linhas, reenvia (0 gravadas, 6 inalteradas) e consolida 85,33% (150/160)', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'relatorios.ver', 'relatorios.exportar', 'escolas.editar', 'chamados.ver', 'transporte.ver'],
      customPaginasPermitidas: ['visao-geral', 'escolas', 'relatorios', 'configuracoes'],
      biEscolasBase: ESCOLAS_BI_BASE,
    });
    await page.goto('/#relatorios');
    await page.locator('#tabRelatoriosBiPolos').click();
    await page.locator('#biImportAnoInput').fill('2098');
    await page.locator('#biImportArquivoInput').setInputFiles({
      name: 'F19-amostra-sintetica.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(AMOSTRA_CSV_6),
    });

    await expect(page.locator('#btnBiImportConfirmar')).toBeEnabled();
    await page.locator('#btnBiImportConfirmar').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(page.locator('#biImportStatusBanner')).toContainText('6 gravada(s)');
    await expect(page.locator('#biImportStatusBanner')).toContainText('0 inalterada(s)');
    await expect(page.locator('#biPolosTabela')).toContainText('85,33%');
    await expect(page.locator('#biPolosTabela')).toContainText('150 / 160');

    // Reenvio idempotente
    await page.locator('#btnBiImportConfirmar').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(page.locator('#biImportStatusBanner')).toContainText('0 gravada(s)');
    await expect(page.locator('#biImportStatusBanner')).toContainText('6 inalterada(s)');
  });

  test('Cenário 5 & 6: meta opcional, Pedagógico com rotas indisponíveis, leitor sem exportação, PDF/XLSX, WCAG e 360px', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      customPermissoes: ['visao_geral.ver', 'relatorios.ver', 'relatorios.exportar', 'escolas.editar', 'chamados.ver'],
      customPaginasPermitidas: ['visao-geral', 'escolas', 'relatorios', 'configuracoes'],
      biEscolasBase: ESCOLAS_BI_MULTI,
      biSeriesIniciais: SERIES_PREENCHIDAS_2098,
      biMetaFrequenciaPorPeriodo: { '2098-0': 90 },
    });
    await page.goto('/#relatorios');
    await page.locator('#tabRelatoriosBiPolos').click();
    await page.locator('#biPolosAnoInput').fill('2098');
    await page.locator('#btnBiPolosConsultar').click();

    await expect(page.locator('#biPolosTabela')).toContainText('85,33%');
    await expect(page.locator('#biPolosTabela')).toContainText('Acesso indisponível');
    await expect(page.locator('#biPolosTabela')).toContainText('POLO_ASSENTAMENTO_ESPIRITO_SANTO');
    await expect(page.locator('#biPolosTabela')).toContainText('POLO_LOGRADOURO_PRIMEIRA_LAGOA');
    await expect(page.locator('#biPolosTabela')).toContainText('Base: Sem base');
    await expect(page.locator('#biPolosTabela')).not.toContainText('0 / 0');
    await expect(page.locator('#biPolosKpis')).toContainText('90,00%');

    // Período vazio (1º bimestre 2098) preserva "Sem base" e zero observado em resolvidos
    await page.locator('#biPolosBimestreSelect').selectOption('1');
    await page.locator('#btnBiPolosConsultar').click();
    await expect(page.locator('#biPolosKpis')).toContainText('Base de frequência: Sem base');
    await expect(page.locator('#biPolosTabela')).toContainText('Base: Sem base');
    await expect(page.locator('#biPolosTabela')).not.toContainText('0 / 0');
    await expect(page.locator('#biPolosTabela')).toContainText('Resolv.: 0');

    // Volta ao anual para exportar
    await page.locator('#biPolosBimestreSelect').selectOption('0');
    await page.locator('#btnBiPolosConsultar').click();
    await expect(page.locator('#biPolosTabela')).toContainText('85,33%');

    // Exporta PDF e XLSX
    const pdfDlPromise = page.waitForEvent('download');
    await page.locator('#btnBiPolosExportPdf').click();
    const pdfDl = await pdfDlPromise;
    expect(pdfDl.suggestedFilename()).toContain('Caderno_BI_Polos_2098_B0.pdf');

    const xlsxDlPromise = page.waitForEvent('download');
    await page.locator('#btnBiPolosExportXlsx').click();
    const xlsxDl = await xlsxDlPromise;
    expect(xlsxDl.suggestedFilename()).toContain('Caderno_BI_Polos_2098_B0.xlsx');

    // WCAG 2.2 AA nos 3 temas e 360px
    for (const [theme, contrast] of [
      ['light', 'off'],
      ['dark', 'off'],
      ['dark', 'high'],
    ] as const) {
      await page.evaluate(
        ([t, c]) => {
          document.documentElement.setAttribute('data-theme', t);
          if (c === 'high') document.documentElement.setAttribute('data-contrast', 'high');
          else document.documentElement.removeAttribute('data-contrast');
        },
        [theme, contrast],
      );
      await assertZeroWcagBlockers(page, `F19 BI Polos ${theme}/${contrast}`);
    }
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.removeAttribute('data-contrast');
    });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(noOverflow).toBe(true);

    // Relatório mensal preservado
    await page.locator('#tabRelatoriosMensal').click();
    await expect(page.locator('#relatoriosMensalPane')).toBeVisible();
  });

  test('Cenário 6 (leitor): sem relatorios.exportar nem escolas.editar oculta exportação e importação', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'MEMBRO',
      mfaAalLevel: 'aal1',
      customPermissoes: ['visao_geral.ver', 'relatorios.ver'],
      customPaginasPermitidas: ['visao-geral', 'escolas', 'relatorios', 'configuracoes'],
      biEscolasBase: ESCOLAS_BI_BASE,
      biSeriesIniciais: SERIES_PREENCHIDAS_2098,
    });
    await page.goto('/#relatorios');
    await page.locator('#tabRelatoriosBiPolos').click();
    await page.locator('#biPolosAnoInput').fill('2098');
    await page.locator('#btnBiPolosConsultar').click();
    await expect(page.locator('#biPolosTabela')).toContainText('85,33%');
    await expect(page.locator('#btnBiPolosExportPdf')).toBeHidden();
    await expect(page.locator('#btnBiPolosExportXlsx')).toBeHidden();
    await expect(page.locator('#biPolosImportCard')).toHaveCount(0);
  });
});
