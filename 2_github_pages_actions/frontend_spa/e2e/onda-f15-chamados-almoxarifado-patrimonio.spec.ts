import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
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

test.describe('Onda F15 (Ciclo 3) — Chamados ↔ Almoxarifado e Inventário', () => {
  test('1. Fluxo completo: Falta → Reserva → Saída Efetivada e Troca Patrimonial sem baixa prematura', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      pendenciasChamados: [
        {
          id: 7001,
          numero_protocolo: 'MAN-2026-7001',
          setor: 'ENGENHARIA',
          setor_codigo: 'ENGENHARIA',
          status: 'EM_ANALISE',
          categoria_operacional: 'MANUTENCAO_ESCOLAR',
          assunto_tipo: 'Reparo elétrico e troca de equipamento',
          justificativa: 'Equipamento da sala 02 parou após queda de energia.',
          codigo_inep: '24052248',
          escola_id: 'esc_001',
          criado_em: '2026-12-20T10:00:00Z',
        },
      ],
      inventarioItens: [
        {
          id: 'item-def-1',
          codigo_unico: 'SMEB-PAT-2026-00010',
          nome_detalhado: 'Bebedouro Industrial Defeituoso',
          categoria: 'ELETRODOMESTICO',
          estado_conservacao: 'AVARIADO',
          status_item: 'ALOCADO',
          lotacao_atual_escola_id: 'esc_001',
          lotacao_atual_nome: 'E.M. Adele de Oliveira',
          atualizado_em: '2026-12-20T10:00:00Z',
        },
        {
          id: 'item-sub-1',
          codigo_unico: 'SMEB-PAT-2026-00099',
          nome_detalhado: 'Bebedouro Industrial Novo',
          categoria: 'ELETRODOMESTICO',
          estado_conservacao: 'NOVO',
          status_item: 'EM_ESTOQUE',
          lotacao_atual_escola_id: null,
          lotacao_atual_nome: 'Depósito Central SMEB',
          atualizado_em: '2026-12-20T10:00:00Z',
        },
      ],
      inventarioLotes: [
        {
          id: 'lote-f15-1',
          codigo_lote: 'CON-2026-0101',
          nome_item: 'Fio Elétrico 2,5mm (Rolo 100m)',
          categoria: 'FERRAMENTA',
          modo_rastreio: 'CONSUMIVEL_QUANTITATIVO',
          unidade_medida: 'RL',
          quantidade_entrada: 10,
          saldo_atual_deposito: 5,
          saldo_reservado_deposito: 0,
          estoque_minimo: 2,
          data_entrada_deposito: '2026-12-01',
        },
      ],
    });

    await page.goto('/#chamados');
    await expect(page.locator('#page-chamados')).toBeVisible();
    await page.evaluate(async () => {
      await (window as any).OlymposChamadosTimeline?.open(7001);
    });
    const drawer = page.locator('#chamadoTimelineDrawer');
    await expect(drawer).toBeVisible();
    await expect(page.locator('#f15DrawerDetails')).toBeVisible();

    // 1a. Solicitar acima do saldo (8 > 5) → registra EM FALTA
    await page.selectOption('#f15MatLoteSelect', 'lote-f15-1');
    await page.fill('#f15MatQuantidade', '8');
    await expect(page.locator('#f15MatPreview')).toContainText(/em falta/i);
    await page.click('#f15BtnSolicitarMat');
    await expect(page.locator('#f15KpiFalta')).toHaveText('1');
    await expect(page.locator('#f15KpiReservado')).toHaveText('0');
    await expect(page.locator('#f15KpiSaida')).toHaveText('0');

    // 1b. Reservar dentro do saldo (2 <= 5) → RESERVADO sem baixar saída física
    await page.selectOption('#f15MatLoteSelect', 'lote-f15-1');
    await page.fill('#f15MatQuantidade', '2');
    await expect(page.locator('#f15MatPreview')).toContainText('reservado');
    await page.click('#f15BtnSolicitarMat');
    await expect(page.locator('#f15KpiReservado')).toHaveText('1');
    await expect(page.locator('#f15KpiSaida')).toHaveText('0');

    // 1c. Efetivar saída física → SAIDA_EFETIVADA com código de remessa
    await page.locator('.f15-saida-recebedor').first().fill('Carlos Técnico');
    await page.locator('.f15-btn-efetivar-saida').first().click();
    await expect(page.locator('#f15KpiSaida')).toHaveText('1');
    await expect(page.locator('#f15DrawerDetails')).toContainText('REM-2026-F15-');

    // 1d. Registrar troca patrimonial → bem defeituoso vai para EM_MANUTENCAO (PENDENTE_CONFIRMACAO), NUNCA BAIXADO
    await page.selectOption('#f15TrocaDefeituosoSelect', 'item-def-1');
    await page.selectOption('#f15TrocaSubstitutoSelect', 'item-sub-1');
    await page.fill('#f15TrocaMotivo', 'Motor queimado; recolhido para laudo técnico');
    await page.click('#f15BtnRegistrarTroca');
    await expect(page.locator('#f15DrawerDetails')).toContainText('Pendente de Confirmação');
    await expect(page.locator('#f15DrawerDetails')).not.toContainText('Baixa Confirmada');

    await assertZeroWcagBlockers(page, 'Drawer Chamado F15');
    await page.keyboard.press('Escape');

    // 1e. Verificar no Inventário: saldo disponível deduziu os 2 entregues (3 restantes), fila Trocas e reservas visível
    await page.goto('/#inventario');
    await expect(page.locator('#page-inventario')).toBeVisible();
    await expect(page.locator('#invTabTrocasBadge')).toContainText('2');

    // Confirma que bem defeituoso está Em Manutenção (não Baixado)
    await expect(page.locator('#invItensTbody')).toContainText('Em Manutenção');
    await expect(page.locator('#invItensTbody')).not.toContainText('Baixado');

    // Aba Trocas e reservas → confirma baixa definitiva com laudo
    await page.click('[data-inv-tab="pendencias-chamados"]');
    await expect(page.locator('#invTrocasPendentesTbody')).toContainText('SMEB-PAT-2026-00010');
    await page.locator('.inv-btn-confirmar-desfecho').first().click();
    const modal = page.locator('#modalInvConfirmarDesfecho');
    await expect(modal).toBeVisible();
    await page.selectOption('#invDesfechoDecisao', 'CONFIRMAR_BAIXA');
    await page.fill('#invDesfechoLaudo', 'Laudo técnico #42: placa principal e compressor sem viabilidade de reparo.');
    await page.click('#btnInvDesfechoSubmit');
    await expect(modal).not.toBeVisible();
    await expect(page.locator('#invTrocasPendentesTbody')).toContainText('Baixa Confirmada');

    // Mobile 360px sem overflow horizontal
    await page.setViewportSize({ width: 360, height: 780 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await assertZeroWcagBlockers(page, 'Inventário Trocas e Reservas 360px');

    expect(pageErrors).toEqual([]);
  });

  test('2. Segregação RBAC: perfil ENGENHARIA reserva e vincula troca, mas não confirma baixa', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      setorCodigo: 'ENGENHARIA',
      cargoSetor: 'MEMBRO',
      pendenciasChamados: [
        {
          id: 7002,
          numero_protocolo: 'MAN-2026-7002',
          setor: 'ENGENHARIA',
          setor_codigo: 'ENGENHARIA',
          status: 'EM_ANALISE',
          categoria_operacional: 'MANUTENCAO_ESCOLAR',
          assunto_tipo: 'Troca de projetor sala 04',
          codigo_inep: '24052248',
          escola_id: 'esc_001',
          criado_em: '2026-12-20T10:00:00Z',
        },
      ],
      inventarioItens: [
        {
          id: 'item-eng-1',
          codigo_unico: 'SMEB-PAT-2026-00501',
          nome_detalhado: 'Projetor Multimídia Sala 04',
          categoria: 'AUDIOVISUAL',
          estado_conservacao: 'AVARIADO',
          status_item: 'ALOCADO',
          lotacao_atual_escola_id: 'esc_001',
          lotacao_atual_nome: 'E.M. Adele de Oliveira',
        },
      ],
    });

    await page.goto('/#chamados');
    await page.evaluate(async () => {
      await (window as any).OlymposChamadosTimeline?.open(7002);
    });
    await expect(page.locator('#f15FormSolicitarMaterial')).toBeVisible();
    await expect(page.locator('#f15FormRegistrarTroca')).toBeVisible();

    await page.selectOption('#f15TrocaDefeituosoSelect', 'item-eng-1');
    await page.fill('#f15TrocaMotivo', 'Lâmpada estourada durante aula');
    await page.click('#f15BtnRegistrarTroca');
    await expect(page.locator('#f15DrawerDetails')).toContainText('Pendente de Confirmação');
    // ENGENHARIA não pode ver botões de baixa definitiva nem efetivação de saída física
    await expect(page.locator('.f15-btn-desfecho')).toHaveCount(0);
    await expect(page.locator('.f15-btn-efetivar-saida')).toHaveCount(0);
    await expect(page.locator('#f15DrawerDetails')).toContainText('inventario.baixar_ajustar');

    expect(pageErrors).toEqual([]);
  });

  test('3. Degradação graciosa quando Onda B4 (migrações 092–093) ainda não foi aplicada', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, { simulateB4Pending: true });
    await page.goto('/#inventario');
    await page.click('[data-inv-tab="pendencias-chamados"]');
    await expect(page.locator('#invF15BackendNotice')).toBeVisible();
    await expect(page.locator('#invF15BackendNotice')).toContainText('Onda B4');
    await expect(page.locator('#invF15BackendNotice')).toContainText('092');

    expect(pageErrors).toEqual([]);
  });

  test('4. Alinhamento à 092: reposição, promoção 1-clique Falta → Reserva, saída via modal e abertura fria do chamado', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      pendenciasChamados: [
        {
          id: 7004,
          numero_protocolo: 'MAN-2026-7004',
          setor: 'ENGENHARIA',
          setor_codigo: 'ENGENHARIA',
          status: 'EM_ANALISE',
          categoria_operacional: 'MANUTENCAO_ESCOLAR',
          assunto_tipo: 'Reposição de cabo elétrico bloco B',
          justificativa: 'Aguardando chegada de rolos no almoxarifado.',
          codigo_inep: '24052248',
          escola_id: 'esc_001',
          criado_em: '2026-12-21T09:00:00Z',
        },
      ],
      inventarioLotes: [
        {
          id: 'lote-f15-4',
          codigo_lote: 'CON-2026-0404',
          nome_item: 'Cabo Elétrico 4mm (Rolo 100m)',
          categoria: 'FERRAMENTA',
          modo_rastreio: 'CONSUMIVEL_QUANTITATIVO',
          unidade_medida: 'RL',
          quantidade_entrada: 2,
          saldo_atual_deposito: 2,
          saldo_reservado_deposito: 0,
          estoque_minimo: 1,
          data_entrada_deposito: '2026-12-01',
        },
      ],
    });

    // Registra FALTA_ESTOQUE (solicitado 5 > disponível 2)
    await page.goto('/#chamados');
    await page.evaluate(async () => {
      await (window as any).OlymposChamadosTimeline?.open(7004);
    });
    await page.selectOption('#f15MatLoteSelect', 'lote-f15-4');
    await page.fill('#f15MatQuantidade', '5');
    await page.click('#f15BtnSolicitarMat');
    await expect(page.locator('#f15KpiFalta')).toHaveText('1');
    await page.keyboard.press('Escape');

    // Repõe +5 unidades no Inventário (saldo físico vai a 7) e promove a falta pela aba Trocas e reservas
    await page.goto('/#inventario');
    await page.click('[data-inv-tab="consumiveis"]');
    await page.locator('.inv-btn-cons-mov').first().click();
    await page.selectOption('#invConsTipo', 'REPOSICAO_CONSUMIVEL');
    await page.fill('#invConsQuantidade', '5');
    await page.click('#btnInvConsSubmit');
    await expect(page.locator('#invLotesTbody')).toContainText('7 RL disponível');

    await page.click('[data-inv-tab="pendencias-chamados"]');
    await page.fill('#invSearchInput', '7004');
    await expect(page.locator('#invMateriaisChamadosTbody')).toContainText('Em Falta');
    await page.locator('.inv-btn-promover-falta-fila').first().click();
    await expect(page.locator('#invMateriaisChamadosTbody')).toContainText('Reservado p/ Chamado');

    // Cancelar o modal preserva a reserva; reabrir e confirmar com nome manual conclui a saída
    await page.locator('.inv-btn-efetivar-saida-fila').first().click();
    const modalSaida = page.locator('#modalInvEfetivarSaidaChamado');
    await expect(modalSaida).toBeVisible();
    await modalSaida.getByRole('button', { name: 'Cancelar' }).click();
    await expect(modalSaida).not.toBeVisible();
    await expect(page.locator('#invMateriaisChamadosTbody')).toContainText('Reservado p/ Chamado');

    await page.locator('.inv-btn-efetivar-saida-fila').first().click();
    await expect(modalSaida).toBeVisible();
    await page.fill('#invSaidaChamadoRecebedor', 'Mariana Engenharia');
    await page.click('#btnInvSaidaChamadoSubmit');
    await expect(modalSaida).not.toBeVisible();
    await expect(page.locator('#invMateriaisChamadosTbody')).toContainText('Saída Efetivada');
    await expect(page.locator('#invMateriaisChamadosTbody')).toContainText('Mariana Engenharia');

    // Abertura fria do chamado diretamente da aba Trocas e reservas
    await page.reload();
    await page.goto('/#inventario');
    await page.click('[data-inv-tab="pendencias-chamados"]');
    await page.locator('.inv-btn-abrir-chamado').first().click();
    await expect(page.locator('#chamadoTimelineDrawer')).toBeVisible();
    await expect(page.locator('#timelineDrawerProtocolo')).toContainText('MAN-2026-7004');

    expect(pageErrors).toEqual([]);
  });

  test('5. Aceite B4 (093): cancelar troca patrimonial com laudo restaura lotação de origem e devolve substituto ao depósito', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupOlymposE2EContext(page, {
      pendenciasChamados: [
        {
          id: 7005,
          numero_protocolo: 'MAN-2026-7005',
          setor: 'ENGENHARIA',
          setor_codigo: 'ENGENHARIA',
          status: 'EM_ANALISE',
          categoria_operacional: 'MANUTENCAO_ESCOLAR',
          assunto_tipo: 'Troca de impressora da secretaria',
          codigo_inep: '24052248',
          escola_id: 'esc_001',
          criado_em: '2026-12-22T09:00:00Z',
        },
      ],
      inventarioItens: [
        {
          id: 'item-def-5',
          codigo_unico: 'SMEB-PAT-2026-00701',
          nome_detalhado: 'Impressora Laser Sala Secretaria',
          categoria: 'INFORMATICA',
          estado_conservacao: 'BOM',
          status_item: 'ALOCADO',
          lotacao_atual_escola_id: 'esc_001',
          lotacao_atual_nome: 'E.M. Adele de Oliveira',
        },
        {
          id: 'item-sub-5',
          codigo_unico: 'SMEB-PAT-2026-00702',
          nome_detalhado: 'Impressora Laser Reserva',
          categoria: 'INFORMATICA',
          estado_conservacao: 'NOVO',
          status_item: 'EM_ESTOQUE',
          lotacao_atual_escola_id: null,
          lotacao_atual_nome: 'Depósito Central SMEB',
        },
      ],
    });

    await page.goto('/#chamados');
    await page.evaluate(async () => {
      await (window as any).OlymposChamadosTimeline?.open(7005);
    });
    await page.selectOption('#f15TrocaDefeituosoSelect', 'item-def-5');
    await page.selectOption('#f15TrocaSubstitutoSelect', 'item-sub-5');
    await page.fill('#f15TrocaMotivo', 'Suspeita de falha de fusor em teste');
    await page.click('#f15BtnRegistrarTroca');
    await expect(page.locator('#f15DrawerDetails')).toContainText('Pendente de Confirmação');
    await expect(page.locator('.f15-btn-desfecho[data-decisao="CANCELAR"]')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/#inventario');
    await page.click('[data-inv-tab="pendencias-chamados"]');
    await page.locator('.inv-btn-confirmar-desfecho').first().click();
    const modal = page.locator('#modalInvConfirmarDesfecho');
    await expect(modal).toBeVisible();
    await page.selectOption('#invDesfechoDecisao', 'CANCELAR');
    await page.fill('#invDesfechoLaudo', 'Falha era apenas cabo de energia; troca cancelada após teste.');
    await page.click('#btnInvDesfechoSubmit');
    await expect(modal).not.toBeVisible();
    await expect(page.locator('#invTrocasPendentesTbody')).toContainText('Cancelada');

    await page.click('[data-inv-tab="itens"]');
    const rowDef = page.locator('#invItensTbody tr', { hasText: 'SMEB-PAT-2026-00701' });
    const rowSub = page.locator('#invItensTbody tr', { hasText: 'SMEB-PAT-2026-00702' });
    await expect(rowDef).toContainText('Alocado');
    await expect(rowSub).toContainText('Em Estoque');
    await expect(rowSub).toContainText('Depósito Central SMEB');

    expect(pageErrors).toEqual([]);
  });
});
