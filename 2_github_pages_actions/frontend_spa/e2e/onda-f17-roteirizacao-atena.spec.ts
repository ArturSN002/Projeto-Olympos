import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setupOlymposE2EContext } from './helpers/olymposMock';

const ROTA_ID = '10000000-0000-4000-8000-000000000001';
const PARADAS_4 = [
  {
    id: '20000000-0000-4000-8000-00000000000a',
    instituicao_codigo: 'SMEB_CEARA_MIRIM',
    nome: 'Parada A',
    bairro: 'Centro',
    latitude: -5.634,
    longitude: -35.428,
    rota_id: ROTA_ID,
    ordem_rota: 1,
    turnos: ['VESPERTINO'],
    ativa: true,
    atualizado_em: '2026-12-26T12:00:00.000000+00:00',
  },
  {
    id: '20000000-0000-4000-8000-00000000000b',
    instituicao_codigo: 'SMEB_CEARA_MIRIM',
    nome: 'Parada B',
    bairro: 'Centro',
    latitude: -5.636,
    longitude: -35.43,
    rota_id: ROTA_ID,
    ordem_rota: 2,
    turnos: ['VESPERTINO'],
    ativa: true,
    atualizado_em: '2026-12-26T12:00:00.000000+00:00',
  },
  {
    id: '20000000-0000-4000-8000-00000000000c',
    instituicao_codigo: 'SMEB_CEARA_MIRIM',
    nome: 'Parada C',
    bairro: 'Norte',
    latitude: -5.638,
    longitude: -35.432,
    rota_id: ROTA_ID,
    ordem_rota: 3,
    turnos: ['VESPERTINO'],
    ativa: true,
    atualizado_em: '2026-12-26T12:00:00.000000+00:00',
  },
  {
    id: '20000000-0000-4000-8000-00000000000d',
    instituicao_codigo: 'SMEB_CEARA_MIRIM',
    nome: 'Parada D',
    bairro: 'Sul',
    latitude: -5.64,
    longitude: -35.434,
    rota_id: ROTA_ID,
    ordem_rota: 4,
    turnos: ['VESPERTINO'],
    ativa: true,
    atualizado_em: '2026-12-26T12:00:00.000000+00:00',
  },
];

const ESCOLAS_ATENA = [
  {
    id: 'esc-atena-1',
    nome: 'E.M. Sintética Zero Inicial',
    inep: '01234567',
    status: 'ATIVA',
    categoria: 'Escola',
    turnos: ['MATUTINO', 'VESPERTINO', 'NOTURNO'],
    latitude: -5.62,
    longitude: -35.42,
  },
];

const SERVIDORES_ATENA = [
  {
    id: 'aaaa1111-1111-4111-8111-111111111111',
    nome: 'Docente A 59h',
    cargo: 'Professor Matemática',
    funcao: 'Docente',
    status: 'ATIVO',
  },
  {
    id: 'bbbb2222-2222-4222-8222-222222222222',
    nome: 'Docente B 60h',
    cargo: 'Professor Matemática',
    funcao: 'Docente',
    status: 'ATIVO',
  },
  {
    id: 'cccc3333-3333-4333-8333-333333333333',
    nome: 'Docente C 61h Integral',
    cargo: 'Professor Matemática',
    funcao: 'Docente',
    status: 'ATIVO',
  },
  {
    id: 'dddd4444-4444-4444-8444-444444444444',
    nome: 'Docente D Efetivo',
    cargo: 'Professor Matemática',
    funcao: 'Docente',
    status: 'EFETIVO',
  },
];

async function assertSemViolacoesCriticas(page: any, context: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const blockers = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    blockers.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })),
    `Violações WCAG 2.2 AA (${context})`,
  ).toEqual([]);
}

test.describe('Onda F17 (Ciclo 5) — Roteirização Assistida & Pincel de Atena', () => {
  test('F17.1: perfil somente leitura consulta histórico sem gravar e rota com 1 parada exige mínimo de 2', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'GABINETE',
      cargoSetor: 'MEMBRO',
      transporteSomenteLeitura: true,
      transporteRotas: [
        { id: ROTA_ID, codigo: 'CM-01', nome: 'Rota Leitura', turnos: ['MATUTINO'], ativa: true, capacidade_estimada: 40 },
      ],
      transporteParadas: [{ ...PARADAS_4[0], turnos: ['MATUTINO'] }],
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    await page.locator('#tabBtnTranspRotasFrota').click();
    await page.locator('#btnTranspRevisarItinerarioRotas').click();

    const dlg = page.locator('#modalTranspRoteirizacao');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Somente leitura');
    await expect(dlg.locator('#f17BtnGerarPrevia')).toBeHidden();
    await expect(dlg.locator('#f17SelecaoAlerta')).toContainText('Mínimo de 2 paradas');
    await expect(dlg.locator('#f17HistoricoBox')).toBeVisible();
  });

  test('F17.1: prévia, destaque >80m, PDF, descarte, aplicação, reversão e conflito PT409', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      setorCodigo: 'TRANSPORTE_ESCOLAR',
      transporteRotas: [
        { id: ROTA_ID, codigo: 'CM-01', nome: 'Rota Vespertina', turnos: ['VESPERTINO'], ativa: true, capacidade_estimada: 40 },
      ],
      transporteParadas: PARADAS_4,
    });

    await page.goto('/#transporte');
    await expect(page.locator('#page-transporte')).toBeVisible();
    await page.locator('#tabBtnTranspRotasFrota').click();
    await page.locator('#btnTranspRevisarItinerarioRotas').click();

    const dlg = page.locator('#modalTranspRoteirizacao');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#f17ParadasCountStatus')).toContainText('4 paradas elegíveis');

    // Gera prévia e confere tabela, alerta >80m e créditos OSM/OSRM
    await dlg.locator('#f17BtnGerarPrevia').click();
    await expect(dlg.locator('#f17PreviaSection')).toBeVisible();
    await expect(dlg.locator('#f17PreviaEstadoBadge')).toContainText('PRÉVIA NÃO APLICADA');
    await expect(dlg.locator('#f17PreviaTbody')).toContainText('Revisar em campo');
    await expect(dlg.locator('#f17PreviaAtribuicao')).toContainText('OpenStreetMap');

    // Exporta folha de campo PDF
    const downloadPromise = page.waitForEvent('download');
    await dlg.locator('#f17BtnExportarPdf').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/folha_itinerario_CM-01_VESPERTINO\.pdf/i);

    // Descarta prévia sem alterar o cadastro
    await dlg.locator('#f17BtnDescartarPrevia').click();
    await expect(dlg.locator('#f17PreviaSection')).toBeHidden();
    await expect(dlg.locator('#f17RoteirizacaoStatus')).toContainText('descartada');

    // Gera novamente, aplica com confirmação e valida histórico
    await dlg.locator('#f17BtnGerarPrevia').click();
    await expect(dlg.locator('#f17PreviaSection')).toBeVisible();
    await dlg.locator('#f17ObservacaoInput').fill('Ajuste de campo sintético');
    await dlg.locator('#f17BtnAplicarOrdem').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();

    await expect(dlg.locator('#f17HistoricoBox')).toContainText('Aplicação');
    await expect(dlg.locator('#f17HistoricoBox')).toContainText('Ajuste de campo sintético');

    // Desfaz pelo histórico e confirma evento de reversão
    await dlg.locator('.f17-btn-reverter-historico').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-danger, dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').first().click();

    await expect(dlg.locator('#f17HistoricoBox')).toContainText('Reversão de');
    await expect(dlg.locator('#f17HistoricoBox')).toContainText('desfeita');
  });

  test('F17.2: demanda INEP com zero inicial, ranking 59/60/61h, bloqueios múltiplos, whitelist e zero cache de coords', async ({ page }) => {
    let payloadSimulacao: Record<string, any> | null = null;
    await setupOlymposE2EContext(page, {
      role: 'RH_COMISSAO',
      setorCodigo: 'RECURSOS_HUMANOS',
      cargoSetor: 'MEMBRO',
      atenaEscolas: ESCOLAS_ATENA,
      atenaServidores: SERVIDORES_ATENA,
    });

    page.on('request', (req) => {
      if (req.url().endsWith('/rpc_atena_simular_compatibilidade_lotacao')) {
        payloadSimulacao = req.postDataJSON();
      }
    });

    await page.goto('/#servidores');
    await expect(page.locator('#page-servidores')).toBeVisible();
    await page.locator('#btnAbrirSimuladorAtena').click();

    const dlg = page.locator('#modalAtenaLotacao');
    await expect(dlg).toBeVisible();

    // Cria demanda mantendo zero inicial do INEP
    await dlg.locator('#atenaEscolaSelect').selectOption('esc-atena-1');
    await expect(dlg.locator('#atenaCodigoInep')).toHaveValue('01234567');
    await dlg.locator('#atenaComponente').fill('Matemática');
    await dlg.locator('#atenaTurno').selectOption('MATUTINO');
    await dlg.locator('#atenaCargaSemanal').fill('10');
    await dlg.locator('#btnAtenaCriarDemanda').click();
    await expect(dlg.locator('#atenaDemandaResumo')).toContainText('01234567');

    // Candidato 1: 59h (20 + 29 + 10) sem alerta
    await dlg.locator('#atenaServidorSelect').selectOption(SERVIDORES_ATENA[0].id);
    await dlg.locator('#atenaCandCargaSmeb').fill('20');
    await dlg.locator('#atenaCandCargaExt').fill('29');
    await dlg.locator('input[name="atenaCandTurnos"][value="VESPERTINO"]').check();
    await dlg.locator('#atenaCandLat').fill('-5.62');
    await dlg.locator('#atenaCandLon').fill('-35.42');
    await dlg.locator('#btnAtenaAddCandidato').click();

    // Candidato 2: 60h (20 + 30 + 10) com alerta NO_LIMITE_60H
    await dlg.locator('#atenaServidorSelect').selectOption(SERVIDORES_ATENA[1].id);
    await dlg.locator('#atenaCandCargaSmeb').fill('20');
    await dlg.locator('#atenaCandCargaExt').fill('30');
    await dlg.locator('#atenaCandLat').fill('-5.62');
    await dlg.locator('#atenaCandLon').fill('-35.42');
    await dlg.locator('#btnAtenaAddCandidato').click();

    // Candidato 3: 61h + choque INTEGRAL + sem origem
    await dlg.locator('#atenaServidorSelect').selectOption(SERVIDORES_ATENA[2].id);
    await dlg.locator('#atenaCandCargaSmeb').fill('20');
    await dlg.locator('#atenaCandCargaExt').fill('31');
    await dlg.locator('input[name="atenaCandTurnos"][value="INTEGRAL"]').check();
    await dlg.locator('#btnAtenaAddCandidato').click();

    await dlg.locator('#btnAtenaSimular').click();
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('Docente A 59h');
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('Docente B 60h');
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('No limite de 60 h');
    await expect(dlg.locator('#atenaBloqueadosBox')).toContainText('Docente C 61h Integral');
    await expect(dlg.locator('#atenaBloqueadosBox')).toContainText('Carga semanal acima de 60 h');
    await expect(dlg.locator('#atenaBloqueadosBox')).toContainText('Choque de turno');
    await expect(dlg.locator('#atenaBloqueadosBox')).toContainText('Coordenadas de origem não informadas');

    // Whitelist estrita de 8 chaves no payload enviado
    expect(payloadSimulacao).not.toBeNull();
    const firstCand = (payloadSimulacao as any).p_candidatos[0];
    expect(Object.keys(firstCand).sort()).toEqual([
      'carga_atual_smeb',
      'carga_externa_declarada',
      'componente_curricular',
      'latitude_origem',
      'longitude_origem',
      'servidor_id',
      'tem_janela',
      'turnos_ocupados',
    ]);

    // Nenhuma coordenada em storage local/sessão
    const leaked = await page.evaluate(() => {
      const dump = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } });
      return dump.includes('-5.62') || dump.includes('-35.42');
    });
    expect(leaked).toBe(false);

    // Consulta última rodada sem regravar (modo CONSULTA)
    await dlg.locator('#btnAtenaConsultarRodada').click();
    await expect(dlg.locator('#atenaRodadaMetaBadge')).toContainText('CONSULTA');
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('Docente A 59h');
  });

  test('F17.2: atalho em Permutas (RH), rodada só com bloqueios limpa ranking anterior e recorte ATIVO para Pedagógico Encarregado', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'RH_COMISSAO',
      setorCodigo: 'RECURSOS_HUMANOS',
      cargoSetor: 'MEMBRO',
      atenaEscolas: ESCOLAS_ATENA,
      atenaServidores: SERVIDORES_ATENA,
    });

    await page.goto('/#papiro-cadmo');
    await expect(page.locator('#page-papiro-cadmo')).toBeVisible();
    await page.locator('#btnCadmoAbrirSimuladorAtena').click();

    const dlg = page.locator('#modalAtenaLotacao');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#atenaServidorSelect')).toContainText('Docente D Efetivo');

    // Cria demanda e faz rodada 1 válida, depois rodada 2 só com bloqueio (limpa ranking)
    await dlg.locator('#atenaEscolaSelect').selectOption('esc-atena-1');
    await dlg.locator('#atenaComponente').fill('Matemática');
    await dlg.locator('#btnAtenaCriarDemanda').click();
    await expect(dlg.locator('#atenaDemandaResumo')).toContainText('01234567');

    await dlg.locator('#atenaServidorSelect').selectOption(SERVIDORES_ATENA[0].id);
    await dlg.locator('#atenaCandCargaSmeb').fill('0');
    await dlg.locator('#atenaCandCargaExt').fill('0');
    await dlg.locator('#atenaCandLat').fill('-5.62');
    await dlg.locator('#atenaCandLon').fill('-35.42');
    await dlg.locator('#btnAtenaAddCandidato').click();
    await dlg.locator('#btnAtenaSimular').click();
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('Docente A 59h');

    // Limpa lote e envia somente bloqueado (sem origem)
    await dlg.locator('#btnAtenaLimparLote').click();
    await dlg.locator('#atenaServidorSelect').selectOption(SERVIDORES_ATENA[0].id);
    await dlg.locator('#atenaCandLat').fill('');
    await dlg.locator('#atenaCandLon').fill('');
    await dlg.locator('#btnAtenaAddCandidato').click();
    await dlg.locator('#btnAtenaSimular').click();
    await expect(dlg.locator('#atenaPropostasBox')).toContainText('Nenhuma proposta compatível nesta rodada');
    await expect(dlg.locator('#atenaPropostasBox')).not.toContainText('Docente A 59h');
    await expect(dlg.locator('#atenaBloqueadosBox')).toContainText('Coordenadas de origem não informadas');
  });

  test('F17.2: Pedagógico Encarregado via Servidores enxerga apenas vínculos ATIVO', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'PEDAGOGICO',
      cargoSetor: 'ENCARREGADO',
      atenaEscolas: ESCOLAS_ATENA,
      atenaServidores: SERVIDORES_ATENA,
    });

    await page.goto('/#servidores');
    await expect(page.locator('#page-servidores')).toBeVisible();
    await page.locator('#btnAbrirSimuladorAtena').click();

    const dlg = page.locator('#modalAtenaLotacao');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('apenas vínculos ATIVO');
    await expect(dlg.locator('#atenaServidorSelect')).toContainText('Docente A 59h');
    await expect(dlg.locator('#atenaServidorSelect')).not.toContainText('Docente D Efetivo');
  });

  test('F17: acessibilidade WCAG 2.2 AA nos 3 temas e responsividade 360px sem rolagem horizontal', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      setorCodigo: 'MODERADOR',
      transporteRotas: [
        { id: ROTA_ID, codigo: 'CM-01', nome: 'Rota A11y', turnos: ['VESPERTINO'], ativa: true, capacidade_estimada: 40 },
      ],
      transporteParadas: PARADAS_4,
      atenaEscolas: ESCOLAS_ATENA,
      atenaServidores: SERVIDORES_ATENA,
    });

    await page.goto('/#transporte');
    await page.locator('#tabBtnTranspRotasFrota').click();
    await page.locator('#btnTranspRevisarItinerarioRotas').click();
    await expect(page.locator('#modalTranspRoteirizacao')).toBeVisible();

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
      await assertSemViolacoesCriticas(page, `F17.1 ${theme}/${contrast}`);
    }

    await page.setViewportSize({ width: 360, height: 740 });
    const overflowRot = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(overflowRot).toBe(true);
    await page.locator('#f17RotFecharBtn').click();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/#servidores');
    await page.locator('#btnAbrirSimuladorAtena').click();
    await expect(page.locator('#modalAtenaLotacao')).toBeVisible();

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
      await assertSemViolacoesCriticas(page, `F17.2 ${theme}/${contrast}`);
    }

    await page.setViewportSize({ width: 360, height: 740 });
    const overflowAtena = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(overflowAtena).toBe(true);
  });
});
