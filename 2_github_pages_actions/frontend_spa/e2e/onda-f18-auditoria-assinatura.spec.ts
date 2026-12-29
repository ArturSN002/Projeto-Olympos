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

const ACHADOS_5 = [
  {
    id: '70000000-0000-4000-8000-000000000001',
    nome_exibicao_mascarado: 'Vínculo AAA111',
    tipologia: 'ACUMULO_ACIMA_60H',
    severidade: 'OBSERVACAO',
    soma_carga_horaria: 61,
    entes_envolvidos: ['Ceará-Mirim', 'Natal'],
    status_saneamento: 'PENDENTE_VERIFICACAO',
    atualizado_em: '2026-12-27T01:00:00Z',
  },
  {
    id: '70000000-0000-4000-8000-000000000002',
    nome_exibicao_mascarado: 'Vínculo BBB222',
    tipologia: 'TRIPLICE_VINCULO',
    severidade: 'ALTA',
    soma_carga_horaria: 60,
    entes_envolvidos: ['Ceará-Mirim', 'Natal', 'Parnamirim'],
    status_saneamento: 'PENDENTE_VERIFICACAO',
    atualizado_em: '2026-12-27T01:00:00Z',
  },
  {
    id: '70000000-0000-4000-8000-000000000003',
    nome_exibicao_mascarado: 'Vínculo CCC333',
    tipologia: 'CARGO_INACUMULAVEL_CF37',
    severidade: 'MEDIA',
    soma_carga_horaria: null,
    entes_envolvidos: ['Ceará-Mirim', 'Governo RN'],
    status_saneamento: 'PENDENTE_VERIFICACAO',
    atualizado_em: '2026-12-27T01:00:00Z',
  },
  {
    id: '70000000-0000-4000-8000-000000000004',
    nome_exibicao_mascarado: 'Vínculo DDD444',
    tipologia: 'CHOQUE_TURNO_DECLARADO',
    severidade: 'MEDIA',
    soma_carga_horaria: 50,
    entes_envolvidos: ['Ceará-Mirim', 'Extremoz'],
    status_saneamento: 'PENDENTE_VERIFICACAO',
    atualizado_em: '2026-12-27T01:00:00Z',
  },
  {
    id: '70000000-0000-4000-8000-000000000005',
    nome_exibicao_mascarado: 'Vínculo EEE555',
    tipologia: 'CONFLITO_LICENCA_ATIVIDADE_EXTERNA',
    severidade: 'ALTA',
    soma_carga_horaria: 40,
    entes_envolvidos: ['Ceará-Mirim', 'Touros'],
    status_saneamento: 'PENDENTE_VERIFICACAO',
    atualizado_em: '2026-12-27T01:00:00Z',
  },
];

const ACERVO_PILOTO = [
  {
    id: 9001,
    drive_file_id: 'drv-of-9001',
    tipo: 'OFICIO',
    subcategoria: 'GERAL',
    pasta_drive_id: 'p1',
    orgao_emissor: 'SMEB',
    setor_codigo: 'GABINETE',
    sigla_setor: 'GS',
    numero: null,
    ano: 2099,
    nome_arquivo: 'Ofício Sintético Piloto F18',
    assunto_ou_titulo: 'Teste Assinatura ECDSA',
    destinatario_ou_servidor: 'Unidade Teste',
    mime_type: 'application/pdf',
    drive_url: 'https://drive.google.com/file/d/drv-of-9001/view',
    pdf_export_url: null,
    criado_em: '2026-12-27T01:00:00Z',
    modificado_em: '2026-12-27T01:00:00Z',
    sincronizado_em: '2026-12-27T01:00:00Z',
  },
  {
    id: 9002,
    drive_file_id: 'drv-pt-9002',
    tipo: 'PORTARIA',
    subcategoria: 'GERAL',
    pasta_drive_id: 'p2',
    orgao_emissor: 'SMEB',
    setor_codigo: 'GABINETE',
    sigla_setor: 'GS',
    numero: null,
    ano: 2099,
    nome_arquivo: 'Portaria Sintética Piloto F18',
    assunto_ou_titulo: 'Teste Assinatura Portaria',
    destinatario_ou_servidor: 'Servidor Sintético',
    mime_type: 'application/pdf',
    drive_url: 'https://drive.google.com/file/d/drv-pt-9002/view',
    pdf_export_url: null,
    criado_em: '2026-12-27T01:00:00Z',
    modificado_em: '2026-12-27T01:00:00Z',
    sincronizado_em: '2026-12-27T01:00:00Z',
  },
];

test.describe('Onda F18 (Ciclo 6) — Auditoria Preventiva da Folha & Assinatura Institucional Verificável', () => {
  test('F18.1: bloqueia Moderador global e Jurídico em AAL1; permite Encarregado de RH em AAL2 com 5 indícios e saneamento', async ({
    page,
  }) => {
    // 1. Moderador global bloqueado pela migração 099
    await setupOlymposE2EContext(page, {
      role: 'MODERADOR',
      mfaAalLevel: 'aal2',
      folhaResumoPorCompetencia: { '2099-02': { processada: true, achados: ACHADOS_5 } },
    });
    await page.goto('/#servidores');
    await page.locator('#btnAbrirComplianceFolhaTce').click();
    const dlg = page.locator('#modalComplianceFolhaTce');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#f18FolhaAcessoNegado')).toContainText('moderador global não possui acesso');
    await expect(dlg.locator('#f18FolhaConteudo')).toBeHidden();
  });

  test('F18.1: Jurídico em AAL1 é bloqueado mesmo com perfil de encarregado', async ({ page }) => {
    await setupOlymposE2EContext(page, {
      role: 'JURIDICO',
      setorCodigo: 'JURIDICO',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal1',
    });
    // Semeia aparelho confiável (Device Trust) para que o Encarregado Jurídico consiga
    // hidratar a sessão em AAL1 e chegar a #servidores, onde o F18.1 deve exigir AAL2.
    await page.goto('/#visao-geral');
    await page.evaluate(async () => {
      localStorage.setItem('olympos_onboarding_seen_uid_11111111-1111-4111-8111-111111111111', 'v4.2-onda3');
      localStorage.setItem('olympos_onboarding_seen_role_VISITANTE', 'v4.2-onda3');
      localStorage.setItem('olympos_onboarding_seen_VISITANTE', 'v4.2-onda3');
      const pair = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign', 'verify'],
      );
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('olympos_security_store', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('device_keys')) {
            db.createObjectStore('device_keys', { keyPath: 'userId' });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('device_keys', 'readwrite');
          tx.objectStore('device_keys').put({
            userId: '11111111-1111-4111-8111-111111111111',
            deviceId: 'dev-e2e-001',
            privateKey: pair.privateKey,
            publicKeyJwk: { kty: 'EC', crv: 'P-256' },
            deviceLabel: 'Estacao E2E',
            trustedUntil: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error || new Error('IDB put error'));
        };
        req.onerror = () => reject(req.error || new Error('IDB open error'));
      });
    });
    await page.reload();
    await page.getByRole('link', { name: /Consulta de servidores/i }).click();
    await page.locator('#btnAbrirComplianceFolhaTce').click();
    const dlg = page.locator('#modalComplianceFolhaTce');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#f18FolhaAcessoNegado')).toContainText('AAL2');
    await expect(dlg.locator('#f18FolhaConteudo')).toBeHidden();
  });

  test('F18.1: competência sem lote, 5 indícios, carga nula, decisão, validação de parecer, minuta em Ofícios e WCAG', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'RH_COMISSAO',
      setorCodigo: 'RECURSOS_HUMANOS',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      folhaResumoPorCompetencia: {
        '2099-01': { processada: false, achados: [] },
        '2099-02': { processada: true, achados: ACHADOS_5 },
      },
    });
    await page.goto('/#servidores');
    await page.locator('#btnAbrirComplianceFolhaTce').click();
    const dlg = page.locator('#modalComplianceFolhaTce');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#f18FolhaConteudo')).toBeVisible();
    await expect(dlg.locator('#f18FolhaPerfilInfo')).toContainText('AAL2');

    // Competência sem lote
    await dlg.locator('#f18FolhaCompetenciaInput').fill('2099-01');
    await dlg.locator('#btnF18FolhaConsultar').click();
    await expect(dlg.locator('#f18FolhaEstadoLote')).toContainText('Competência ainda sem lote processado');

    // Competência com 5 indícios
    await dlg.locator('#f18FolhaCompetenciaInput').fill('2099-02');
    await dlg.locator('#btnF18FolhaConsultar').click();
    await expect(dlg.locator('#f18FolhaKpiTotal')).toHaveText('5');
    await expect(dlg.locator('#f18FolhaKpiPendentes')).toHaveText('5');
    await expect(dlg.locator('#f18FolhaTabelaWrap')).toContainText('Não informada');
    await expect(dlg.locator('#f18FolhaTabelaWrap')).toContainText('Carga declarada acima de 60 h');

    // Acessibilidade nos 3 temas e 360px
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
      await assertZeroWcagBlockers(page, `F18.1 ${theme}/${contrast}`);
    }
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.removeAttribute('data-contrast');
    });

    // Registra esclarecimento no primeiro achado (bloqueia parecer curto primeiro)
    await dlg.locator('.f18-btn-selecionar-achado').first().click();
    await dlg.locator('#f18FolhaDestinoSelect').selectOption('NOTIFICADO_ESCLARECIMENTO');
    await dlg.locator('#f18FolhaParecerInput').fill('curto');
    await dlg.locator('#btnF18FolhaSalvarDecisao').click();
    await expect(dlg.locator('#f18FolhaStatusBanner')).toContainText('entre 10 e 2000');

    await dlg.locator('#f18FolhaParecerInput').fill('Solicitação de esclarecimento formal registrada para conferência.');
    await dlg.locator('#btnF18FolhaSalvarDecisao').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();

    await expect(dlg.locator('#f18FolhaKpiPendentes')).toHaveText('4');
    await expect(dlg.locator('#f18FolhaKpiEsclarecimento')).toHaveText('1');

    // Abre minuta em #oficios sem numeração nem envio
    await dlg.locator('.f18-btn-minuta-achado').first().click();
    await expect(page.locator('#page-oficios')).toBeVisible();
    await expect(page.locator('#oficioAssuntoInput')).toHaveValue(/Triagem preventiva 2099-02/);
  });

  test('F18.2: cadastra chave ECDSA P-256, assina Ofício, gera QR separado, verifica sem sessão, detecta divergência e revoga chave', async ({
    page,
  }) => {
    const capturedBodies: Array<Record<string, any>> = [];
    await setupOlymposE2EContext(page, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      acervoDocumentos: ACERVO_PILOTO,
    });
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/atos-assinatura-verificavel') && req.method() === 'POST') {
        try {
          capturedBodies.push(req.postDataJSON());
        } catch {
          // noop
        }
      }
    });

    // 1. Cadastra chave em Configurações
    await page.goto('/#configuracoes');
    await page.locator('#subtabBtnAjustesAparencia').click();
    await page.locator('#btnAbrirGestaoChavesAtos').click();
    const dlgChaves = page.locator('#modalChavesAssinaturaAtos');
    await expect(dlgChaves).toBeVisible();
    await dlgChaves.locator('#btnF18GerarCadastrarChave').click();
    await expect(dlgChaves.locator('#f18ChavesStatus')).toContainText('Chave cadastrada com sucesso');
    await expect(dlgChaves.locator('#f18ChavesLocaisWrap')).toContainText('50000000-0000-4000-8000-000000000001');
    await dlgChaves.locator('#f18ChavesFecharBtn').click();

    // 2. Assina Ofício no acervo com PDF sintético
    await page.goto('/#oficios');
    const signBtn = page.locator('.acervo-btn-assinar-ato').first();
    await expect(signBtn).toBeEnabled();
    await signBtn.click();

    const dlgAssinar = page.locator('#modalAssinarAtoF18');
    await expect(dlgAssinar).toBeVisible();
    await dlgAssinar.locator('#f18AssinarPdfInput').setInputFiles({
      name: 'oficio-piloto.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Oficio sintetico original F18\n%%EOF\n'),
    });
    await expect(dlgAssinar.locator('#f18AssinarHashReadout')).toContainText('SHA-256:');
    await dlgAssinar.locator('#btnF18ConfirmarAssinatura').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();

    await expect(dlgAssinar.locator('#f18AssinarReciboSection')).toBeVisible();
    const codigo = (await dlgAssinar.locator('#f18ReciboCodigo').textContent())?.trim() || '';
    expect(codigo).toMatch(/^60000000-/);
    await expect(dlgAssinar.locator('#f18AssinarQrCanvasWrap canvas')).toBeVisible();

    // Garante que nenhuma chave privada (`d`) foi enviada
    expect(JSON.stringify(capturedBodies)).not.toContain('"d":');
    await dlgAssinar.locator('#f18AssinarFecharBtn').click();

    // 3. Verificador público sem sessão: arquivo original confere; cópia alterada diverge
    await page.evaluate(() => {
      sessionStorage.removeItem('olympos_session_rbac');
      sessionStorage.removeItem('olympos_rbac_profile_cache');
    });
    await page.goto(`/#verificar-ato?codigo_verificacao=${codigo}`);
    await expect(page.locator('#page-verificar-ato')).toBeVisible();
    await expect(page.locator('#f18VerifResultadoCard')).toContainText('Registro válido e chave ativa');

    await page.locator('#f18VerifPdfInput').setInputFiles({
      name: 'oficio-piloto.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Oficio sintetico original F18\n%%EOF\n'),
    });
    await expect(page.locator('#f18VerifHashLocalInfo')).toContainText('oficio-piloto.pdf');
    await page.locator('#btnF18VerificarAto').click();
    await expect(page.locator('#f18VerifResultadoCard')).toContainText('Arquivo conferido com sucesso');

    await page.locator('#f18VerifPdfInput').setInputFiles({
      name: 'oficio-alterado.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Oficio ALTERADO F18\n%%EOF\n'),
    });
    await expect(page.locator('#f18VerifHashLocalInfo')).toContainText('oficio-alterado.pdf');
    await page.locator('#btnF18VerificarAto').click();
    await expect(page.locator('#f18VerifResultadoCard')).toContainText('Arquivo divergente');

    // WCAG 2.2 AA e 360px no verificador público
    await assertZeroWcagBlockers(page, 'Verificador Público F18.2');
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(overflow).toBe(true);

    // 4. Código inexistente retorna 404 claro
    await page.locator('#f18VerifCodigoInput').fill('99999999-9999-4999-8999-999999999999');
    await page.locator('#btnF18VerificarAto').click();
    await expect(page.locator('#f18VerifStatusBanner')).toContainText('Nenhum manifesto encontrado');
  });

  test('F18.2: revogação de chave muda verificador público para CHAVE_INATIVA (assinatura não confirmada)', async ({
    page,
    browser,
  }) => {
    let manifestConsultResponse: Record<string, unknown> | null = null;
    await setupOlymposE2EContext(page, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      acervoDocumentos: ACERVO_PILOTO,
    });
    await page.goto('/#configuracoes');
    await page.locator('#subtabBtnAjustesAparencia').click();
    await page.locator('#btnAbrirGestaoChavesAtos').click();
    const dlgChaves = page.locator('#modalChavesAssinaturaAtos');
    await dlgChaves.locator('#btnF18GerarCadastrarChave').click();
    await expect(dlgChaves.locator('#f18ChavesLocaisWrap')).toContainText('50000000-0000-4000-8000-000000000001');
    await dlgChaves.locator('#f18ChavesFecharBtn').click();

    await page.goto('/#oficios');
    await page.locator('.acervo-btn-assinar-ato').first().click();
    const dlgAssinar = page.locator('#modalAssinarAtoF18');
    await expect(dlgAssinar.locator('#f18AssinarChaveSelect')).toBeEnabled();
    await dlgAssinar.locator('#f18AssinarPdfInput').setInputFiles({
      name: 'oficio-rev.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Revogacao F18\n%%EOF\n'),
    });
    await expect(dlgAssinar.locator('#f18AssinarHashReadout')).toContainText('SHA-256:');
    await dlgAssinar.locator('#btnF18ConfirmarAssinatura').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(dlgAssinar.locator('#f18AssinarReciboSection')).toBeVisible();
    const codigo = (await dlgAssinar.locator('#f18ReciboCodigo').textContent())?.trim() || '';
    const pdfHash = (await dlgAssinar.locator('#f18ReciboHash').textContent())?.trim() || '';
    const assinadoEm = (await dlgAssinar.locator('#f18ReciboData').textContent())?.trim() || new Date().toISOString();
    expect(codigo).toMatch(/^60000000-/);
    await dlgAssinar.locator('#f18AssinarFecharBtn').click();

    // Revoga chave
    await page.goto('/#configuracoes');
    await page.locator('#subtabBtnAjustesAparencia').click();
    await page.locator('#btnAbrirGestaoChavesAtos').click();
    await dlgChaves.locator('.f18-btn-revogar-local').first().click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-danger').click();
    await expect(dlgChaves.locator('#f18ChavesStatus')).toContainText('CHAVE_INATIVA');
    await dlgChaves.locator('#f18ChavesFecharBtn').click();

    // Verifica na mesma aba que o manifesto continua consultável porém CHAVE_INATIVA
    const verifRespPromise = page.waitForResponse(
      (resp) => resp.url().includes('/functions/v1/atos-assinatura-verificavel') && resp.request().method() === 'GET',
    );
    await page.goto(`/#verificar-ato?codigo_verificacao=${codigo}`);
    const verifResp = await verifRespPromise;
    expect(verifResp.status()).toBe(200);
    manifestConsultResponse = await verifResp.json();
    expect(manifestConsultResponse?.ok).toBe(true);
    await expect(page.locator('#f18VerifResultadoCard')).toBeVisible();
    await expect(page.locator('#f18VerifResultadoCard')).toContainText('Chave inativa');
    await expect(page.locator('#f18VerifEstadoBadge')).toContainText('CHAVE_INATIVA');

    // Abre contexto anônimo totalmente novo (sem sessão, sem sessionStorage) e recarrega
    const anonCtx = await browser.newContext();
    try {
      const anonPage = await anonCtx.newPage();
      await setupOlymposE2EContext(anonPage, { authenticated: false });
      await anonPage.route('**/functions/v1/atos-assinatura-verificavel**', (route) => {
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Headers': '*',
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            },
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            ok: true,
            dados: {
              codigo_verificacao: codigo,
              pdf_sha256: pdfHash,
              tipo: 'OFICIO',
              modalidade_assinatura: 'ECDSA_P256_INSTITUCIONAL',
              assinado_em: assinadoEm,
              assinatura_confirmada: false,
              estado: 'CHAVE_INATIVA',
            },
          }),
        });
      });

      await anonPage.goto(`/#verificar-ato?codigo_verificacao=${codigo}`);
      await expect(anonPage.locator('#loginScreen')).toBeHidden();
      await expect(anonPage.locator('#page-verificar-ato')).toBeVisible();
      await expect(anonPage.locator('#f18VerifCodigoInput')).toHaveValue(codigo);
      await expect(anonPage.locator('#f18VerifResultadoCard')).toBeVisible();
      await expect(anonPage.locator('#f18VerifEstadoBadge')).toContainText('CHAVE_INATIVA');

      await anonPage.reload();
      await expect(anonPage.locator('#loginScreen')).toBeHidden();
      await expect(anonPage.locator('#page-verificar-ato')).toBeVisible();
      await expect(anonPage.locator('#f18VerifCodigoInput')).toHaveValue(codigo);
      await expect(anonPage.locator('#f18VerifEstadoBadge')).toContainText('CHAVE_INATIVA');
    } finally {
      await anonCtx.close();
    }
  });

  test('F18.2: entrada anônima direta via QR + reload (ato ativo) e restauração direta de #servidores sem modal de login', async ({
    browser,
  }) => {
    const codigoAtivo = '60000000-0000-4000-8000-000000000099';
    const anonCtx = await browser.newContext();
    try {
      const anonPage = await anonCtx.newPage();
      await setupOlymposE2EContext(anonPage, { authenticated: false });
      await anonPage.route('**/functions/v1/atos-assinatura-verificavel**', (route) => {
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Headers': '*',
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            },
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            ok: true,
            dados: {
              codigo_verificacao: codigoAtivo,
              pdf_sha256: 'a'.repeat(64),
              tipo: 'PORTARIA',
              modalidade_assinatura: 'ECDSA_P256_INSTITUCIONAL',
              assinado_em: '2026-12-27T01:00:00Z',
              assinatura_confirmada: true,
              estado: 'ASSINATURA_CONFERIDA',
            },
          }),
        });
      });

      await anonPage.goto(`/#verificar-ato?codigo_verificacao=${codigoAtivo}`);
      await expect(anonPage.locator('#loginScreen')).toBeHidden();
      await expect(anonPage.locator('#page-verificar-ato')).toBeVisible();
      await expect(anonPage.locator('#f18VerifCodigoInput')).toHaveValue(codigoAtivo);
      await expect(anonPage.locator('#f18VerifResultadoCard')).toContainText('Registro válido e chave ativa');

      await anonPage.reload();
      await expect(anonPage.locator('#loginScreen')).toBeHidden();
      await expect(anonPage.locator('#f18VerifCodigoInput')).toHaveValue(codigoAtivo);
      await expect(anonPage.locator('#f18VerifResultadoCard')).toContainText('Registro válido e chave ativa');
    } finally {
      await anonCtx.close();
    }

    // Restauração de sessão privada a partir apenas do localStorage (sessionStorage vazio)
    const authCtx = await browser.newContext();
    try {
      const authPage = await authCtx.newPage();
      await setupOlymposE2EContext(authPage, {
        role: 'RH_COMISSAO',
        setorCodigo: 'RECURSOS_HUMANOS',
        cargoSetor: 'ENCARREGADO',
        mfaAalLevel: 'aal2',
      });
      await authPage.addInitScript(() => {
        try {
          sessionStorage.removeItem('olympos_session_rbac');
          sessionStorage.removeItem('olympos_rbac_profile_cache');
        } catch {
          // noop
        }
      });
      await authPage.goto('/#servidores');
      await expect(authPage.locator('#page-servidores')).toBeVisible();
      await expect(authPage.locator('#btnAbrirComplianceFolhaTce')).toBeVisible();
      await expect(authPage.locator('#loginScreen')).toBeHidden();
    } finally {
      await authCtx.close();
    }
  });

  test('F18.2: seletor com duas chaves mantém escolha estável, reenvio é idempotente (200) e outra chave gera 409', async ({
    page,
  }) => {
    const registrarBodies: Array<Record<string, any>> = [];
    await setupOlymposE2EContext(page, {
      role: 'ADMIN_GABINETE',
      setorCodigo: 'GABINETE',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      acervoDocumentos: ACERVO_PILOTO,
    });
    page.on('request', (req) => {
      if (req.url().includes('/functions/v1/atos-assinatura-verificavel') && req.method() === 'POST') {
        try {
          const b = req.postDataJSON();
          if (b?.acao === 'registrar') registrarBodies.push(b);
        } catch {
          // noop
        }
      }
    });

    // Cadastra duas chaves locais distintas
    await page.goto('/#configuracoes');
    await page.locator('#subtabBtnAjustesAparencia').click();
    await page.locator('#btnAbrirGestaoChavesAtos').click();
    const dlgChaves = page.locator('#modalChavesAssinaturaAtos');
    await dlgChaves.locator('#btnF18GerarCadastrarChave').click();
    await expect(dlgChaves.locator('#f18ChavesLocaisWrap')).toContainText('50000000-0000-4000-8000-000000000001');
    await dlgChaves.locator('#btnF18GerarCadastrarChave').click();
    await expect(dlgChaves.locator('#f18ChavesLocaisWrap')).toContainText('50000000-0000-4000-8000-000000000002');
    await dlgChaves.locator('#f18ChavesFecharBtn').click();

    await page.goto('/#oficios');
    const signBtn = page.locator('.acervo-btn-assinar-ato').first();
    await signBtn.click();

    const dlgAssinar = page.locator('#modalAssinarAtoF18');
    const sel = dlgAssinar.locator('#f18AssinarChaveSelect');
    await expect(sel).toBeEnabled();
    await expect(sel.locator('option')).toHaveCount(2);

    const key1 = '50000000-0000-4000-8000-000000000001';
    const key2 = '50000000-0000-4000-8000-000000000002';
    const pdfPayload = {
      name: 'oficio-idempotente.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Oficio duas chaves F18\n%%EOF\n'),
    };

    // Seleciona explicitamente a segunda chave e assina
    await sel.selectOption(key2);
    await dlgAssinar.locator('#f18AssinarPdfInput').setInputFiles(pdfPayload);
    await expect(dlgAssinar.locator('#f18AssinarHashReadout')).toContainText('SHA-256:');
    await expect(sel).toHaveValue(key2);
    await dlgAssinar.locator('#btnF18ConfirmarAssinatura').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(dlgAssinar.locator('#f18AssinarReciboSection')).toBeVisible();
    const codigo1 = (await dlgAssinar.locator('#f18ReciboCodigo').textContent())?.trim() || '';
    expect(codigo1).toMatch(/^60000000-/);
    expect(registrarBodies[0]?.key_id).toBe(key2);
    await dlgAssinar.locator('#f18AssinarFecharBtn').click();

    // Reabre, confirma que seletor permanece bloqueado até carregar 2 opções, reenvia com mesma chave (200)
    await signBtn.click();
    await expect(sel).toBeEnabled();
    await expect(sel.locator('option')).toHaveCount(2);
    await sel.selectOption(key2);
    await dlgAssinar.locator('#f18AssinarPdfInput').setInputFiles(pdfPayload);
    await dlgAssinar.locator('#btnF18ConfirmarAssinatura').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(dlgAssinar.locator('#f18AssinarReciboSection')).toBeVisible();
    const codigo2 = (await dlgAssinar.locator('#f18ReciboCodigo').textContent())?.trim() || '';
    expect(codigo2).toBe(codigo1);
    expect(registrarBodies[1]?.key_id).toBe(key2);

    // Tenta enviar o mesmo PDF com a primeira chave -> conflito 409
    await sel.selectOption(key1);
    await dlgAssinar.locator('#btnF18ConfirmarAssinatura').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();
    await expect(dlgAssinar.locator('#f18AssinarStatus')).toContainText('Conflito');
    expect(registrarBodies[2]?.key_id).toBe(key1);
  });

  test('F18.1: conflito PT409 preserva alerta de não aplicação após releitura e limpa seleção/parecer', async ({
    page,
  }) => {
    await setupOlymposE2EContext(page, {
      role: 'RH_COMISSAO',
      setorCodigo: 'RECURSOS_HUMANOS',
      cargoSetor: 'ENCARREGADO',
      mfaAalLevel: 'aal2',
      simularConflitoPt409ProximoSaneamento: true,
      folhaResumoPorCompetencia: {
        '2099-02': { processada: true, achados: ACHADOS_5 },
      },
    });
    await page.goto('/#servidores');
    await page.locator('#btnAbrirComplianceFolhaTce').click();
    const dlg = page.locator('#modalComplianceFolhaTce');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#f18FolhaConteudo')).toBeVisible();
    await expect(dlg.locator('#f18FolhaPerfilInfo')).toContainText('AAL2');
    await dlg.locator('#f18FolhaCompetenciaInput').fill('2099-02');
    await dlg.locator('#btnF18FolhaConsultar').click();
    await expect(dlg.locator('#f18FolhaKpiPendentes')).toHaveText('5');

    await dlg.locator('.f18-btn-selecionar-achado').first().click();
    await dlg.locator('#f18FolhaDestinoSelect').selectOption('ARQUIVADO_JUSTIFICADO');
    await dlg.locator('#f18FolhaParecerInput').fill('Parecer de teste para validar conflito PT409 concorrente.');
    await dlg.locator('#btnF18FolhaSalvarDecisao').click();
    await page.locator('dialog[id^="olymposDialogModal_"] .olympos-dialog-actions .btn-primary').click();

    await expect(dlg.locator('#f18FolhaStatusBanner')).toContainText('A decisão não foi aplicada');
    await expect(dlg.locator('#f18FolhaKpiPendentes')).toHaveText('4');
    await expect(dlg.locator('#f18FolhaTabelaWrap')).toContainText('Regularidade comprovada');
    await expect(dlg.locator('#f18FolhaParecerInput')).toHaveValue('');
  });
});
