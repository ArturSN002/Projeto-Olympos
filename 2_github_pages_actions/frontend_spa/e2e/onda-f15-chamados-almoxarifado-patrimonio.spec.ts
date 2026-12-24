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
});
