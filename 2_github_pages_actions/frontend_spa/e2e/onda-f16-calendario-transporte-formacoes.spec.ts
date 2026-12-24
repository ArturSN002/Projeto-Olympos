import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { setupOlymposE2EContext } from './helpers/olymposMock';

test.describe('Onda F16 (Ciclo 4) — Calendário ↔ Transporte/Mural & Formações ↔ Certificados', () => {
  test('Interação 5: Agenda sem transporte.ver seleciona rotas públicas e envia aviso para moderação', async ({ page }) => {
    const rotasRequests: string[] = [];
    const muralInternoMutations: string[] = [];

    const hoje = new Date();
    const amanha = new Date(hoje.getTime() + 86400000);
    const dataHojeIso = hoje.toISOString().slice(0, 10);
    const dataAmanhaIso = amanha.toISOString().slice(0, 10);

    await setupOlymposE2EContext(page, {
      role: 'PEDAGOGICO_EVENTOS',
      agendaSemAcessoAoTransporte: true,
      transporteRotas: [
        { id: 'rota-f16-1', codigo: 'QA-01', nome: 'Rota teste um', turnos: ['MATUTINO'], ativa: true },
        { id: 'rota-f16-2', codigo: 'QA-02', nome: 'Rota teste dois', turnos: ['NOTURNO'], ativa: true },
        { id: 'rota-f16-3', codigo: 'QA-03', nome: 'Rota teste desativada', ativa: false },
      ],
      calendarioAgenda: [
        {
          id: 'age_f16_feriado',
          ano: hoje.getFullYear(),
          titulo: 'Feriado Municipal E2E',
          data_inicio: dataHojeIso,
          data_fim: dataHojeIso,
          horario: 'Dia inteiro',
          setor: 'Gabinete SMEB',
          categoria: 'agenda_intersetorial',
          descricao: 'Suspensão municipal de aulas.',
          letivo: false,
          status: 'PENDENTE',
          tipo_impacto_operacional: 'FERIADO_MUNICIPAL',
          data_retorno_normal: dataAmanhaIso,
          codigos_inep_afetados: ['24012345'],
        },
      ],
    });

    page.on('request', (req) => {
      const m = req.method();
      const url = req.url();
      if (url.includes('/rest/v1/transporte_rotas')) {
        rotasRequests.push(`${m} ${url}`);
      }
      if (m !== 'GET' && url.includes('/rest/v1/mural_publicacoes')) {
        muralInternoMutations.push(`${m} ${url}`);
      }
    });

    await page.goto('/#calendario');
    await expect(page.locator('#page-calendario')).toBeVisible();

    // Abre o dia do evento seeded usando o controlador do módulo
    await page.evaluate((d) => {
      (window as any).OlymposViews?.calendario?.abrirModalDetalhesDia?.(d);
    }, dataHojeIso);

    const modalDia = page.locator('#modalDetalhesDiaCalendario');
    await expect(modalDia).toBeVisible();
    await expect(modalDia).toContainText('Feriado municipal');

    const btnNotificar = modalDia.locator('.btn-f16-notificar-transporte').first();
    await expect(btnNotificar).toBeVisible();
    await btnNotificar.click();

    const modalAviso = page.locator('#modalF16AvisoTransporte');
    await expect(modalAviso).toBeVisible();
    await expect(modalAviso).toContainText('As rotas permanentes não serão alteradas');

    await expect(modalAviso.getByRole('checkbox')).toHaveCount(2);
    await expect(modalAviso.getByText('QA-03')).toHaveCount(0);
    await modalAviso.locator('#f16BtnSelecionarTodasRotas').click();
    const envio = page.waitForRequest((req) => req.url().endsWith('/rpc_calendario_publicar_aviso_transporte_revisado'));
    await modalAviso.locator('#f16AvisoTranspSubmitBtn').click();

    expect((await envio).postDataJSON().p_payload.rotas_afetadas_ids).toEqual(['rota-f16-1', 'rota-f16-2']);
    await expect(modalAviso.locator('#f16TranspStatus')).toContainText('PENDENTE_MODERACAO');

    expect(rotasRequests).toEqual([]);
    expect(muralInternoMutations).toEqual([]);
  });

  test('Portal do Transporte: filtra aviso expirado inclusive do cache offline e exibe badge/multi-rotas', async ({ page }) => {
    const futuro = new Date(Date.now() + 3 * 86400000).toISOString();
    const passado = new Date(Date.now() - 2 * 86400000).toISOString();

    await page.addInitScript(
      ({ futuroIso, passadoIso }) => {
        localStorage.setItem(
          'olympos_transp_rotas_mural_v1',
          JSON.stringify({
            atualizadoEm: new Date().toISOString(),
            rotas: [
              {
                id: 'rota-natal-1',
                codigo: 'RN-01',
                nome: 'Ceará-Mirim → UFRN',
                turnos: ['NOTURNO'],
                dias_semana: ['SEG', 'TER'],
              },
            ],
            paradas: [],
            avisos: [
              {
                id: 'aviso-expirado',
                semana_id: '2026-W50',
                categoria: 'CALENDARIO',
                titulo: 'AVISO_EXPIRADO_NAO_EXIBIR',
                texto: 'Já deveria ter expirado.',
                autor_papel: 'STAFF_SMEB',
                autor_exibicao: 'Calendário SMEB',
                origem_calendario: 'FERIADO_MUNICIPAL',
                fixado: false,
                votos_positivos: 0,
                votos_negativos: 0,
                operacao_volta_normal_em: passadoIso,
                expira_em: passadoIso.slice(0, 10),
                criado_em: passadoIso,
              },
              {
                id: 'aviso-vigente',
                semana_id: '2026-W52',
                categoria: 'CALENDARIO',
                titulo: 'Recesso Universitário E2E',
                texto: 'Operação reduzida para UFRN.',
                autor_papel: 'STAFF_SMEB',
                autor_exibicao: 'Calendário SMEB',
                origem_calendario: 'UNIVERSITARIO',
                rotas_afetadas: [{ id: 'rota-natal-1', codigo: 'RN-01', nome: 'Ceará-Mirim → UFRN' }],
                fixado: false,
                votos_positivos: 2,
                votos_negativos: 0,
                operacao_volta_normal_em: futuroIso,
                expira_em: futuroIso.slice(0, 10),
                criado_em: new Date().toISOString(),
              },
            ],
          }),
        );
      },
      { futuroIso: futuro, passadoIso: passado },
    );

    // Simula falha de rede para exercitar o caminho de cache offline
    await page.route('**/functions/v1/transporte-publico', async (route) => {
      await route.abort('failed');
    });

    await page.goto('/transporte/#rotas-mural');
    await expect(page.locator('#muralAvisosBox')).toContainText('Recesso Universitário E2E');
    await expect(page.locator('#muralAvisosBox')).toContainText('Calendário Universitário');
    await expect(page.locator('#muralAvisosBox')).toContainText('RN-01');
    await expect(page.locator('#muralAvisosBox')).not.toContainText('AVISO_EXPIRADO_NAO_EXIBIR');
  });

  test('Interação 7: formação pedagógica → inscrição → bloqueio lista de espera → presença → PDF+QR ECDSA → download', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      calendarioAgenda: [
        {
          id: 'age_f16_form_1',
          ano: 2026,
          titulo: 'Oficina BNCC Computação E2E',
          data_inicio: '2026-12-20',
          data_fim: '2026-12-20',
          horario: '08:00 - 12:30',
          setor: 'Pedagógico',
          categoria: 'capacitacao',
          descricao: 'Formação prática docente.',
          letivo: false,
          status: 'PENDENTE',
          tipo_impacto_operacional: 'FORMACAO_PEDAGOGICA',
          carga_horaria_horas: 4.5,
        },
      ],
    });

    // Gera par de chaves ECDSA P-256 real em memória para o teste assinar o QR Code
    await page.goto('/#certificados');
    const mount = page.locator('#f16FormacoesMount');
    await expect(mount).toContainText('Oficina BNCC Computação E2E');
    await expect(mount).toContainText('4.5h');

    // Inscrição em lote com 1 INSCRITO e 1 LISTA_ESPERA
    await mount.locator('#f16FormInscricoesInput').fill(
      [
        'Maria Docente E2E;maria@smeb.rn.gov.br;24012345;INSCRITO',
        'Carlos Espera E2E;carlos@smeb.rn.gov.br;24098765;LISTA_ESPERA',
      ].join('\n'),
    );
    await mount.locator('#f16BtnRegistrarInscricoes').click();
    await expect(mount.locator('#f16FormStatus')).toContainText('2 inscrição(ões) registrada(s)');

    // LISTA_ESPERA permanece bloqueado para validação de presença
    const linhaEspera = mount.locator('tr', { hasText: 'Carlos Espera E2E' });
    await expect(linhaEspera).toContainText('Bloqueado (não inscrito)');
    await expect(linhaEspera.locator('[data-f16-switch-presenca]')).toBeDisabled();

    // Valida presença apenas dos inscritos
    await mount.locator('#f16BtnValidarTodos').click();
    await expect(mount.locator('#f16FormStatus')).toContainText('Presenças atualizadas');

    // Prepara lote elegível (somente Maria)
    await mount.locator('#f16BtnPrepararLote').click();
    await expect(mount).toContainText('Lote preparado: 1 participante(s) elegível(is)');

    // Injeta chave privada ECDSA P-256 gerada via WebCrypto em memória
    await page.evaluate(async () => {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      (window as any).__OLYMPOS_F16_SIGNING_JWK__ = await crypto.subtle.exportKey('jwk', kp.privateKey);
    });

    await mount.locator('#f16BtnEmitirRegistrar').click();
    await expect(mount.locator('#f16FormStatus')).toContainText('1 certificado(s) registrados oficialmente', {
      timeout: 15000,
    });

    // Presença agora fica travada pós-emissão e botão Baixar PDF aparece
    const linhaMaria = mount.locator('tr', { hasText: 'Maria Docente E2E' });
    await expect(linhaMaria.locator('[data-f16-switch-presenca]')).toBeDisabled();
    await expect(linhaMaria.locator('[data-f16-download-cert]')).toBeVisible();

    // Auditoria WCAG 2.2 AA na seção F16
    const axeResults = await new AxeBuilder({ page })
      .include('#f16FormacoesSection')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const graves = axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(graves).toEqual([]);

    // Zero overflow horizontal em viewport mobile 360px
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test('Degradação graciosa: B5 095/096 pendente exibe alerta claro sem quebrar #certificados', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      simulateB5Pending: true,
      calendarioAgenda: [
        {
          id: 'age_f16_form_pendente',
          ano: 2026,
          titulo: 'Formação Teste B5 Pendente',
          data_inicio: '2026-12-22',
          data_fim: '2026-12-22',
          setor: 'Pedagógico',
          categoria: 'capacitacao',
          letivo: false,
          status: 'PENDENTE',
          tipo_impacto_operacional: 'FORMACAO_PEDAGOGICA',
          carga_horaria_horas: 4,
        },
      ],
    });

    await page.goto('/#certificados');
    await expect(page.locator('#f16FormacoesMount')).toContainText('Backend B5 pendente');
    await expect(page.locator('#liraPlanilhaSelect')).toBeVisible();
  });
});
