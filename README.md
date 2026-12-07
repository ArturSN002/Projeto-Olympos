# Hub Olympos V7.1.0 🏛️

**Plataforma Integrada de Gestão Educacional, Transporte Escolar, Governança Documental, Automação Serverless e Inteligência de Dados Públicos**  
*Secretaria Municipal de Educação Básica (SMEB) — Ceará-Mirim / RN*

[![Deploy Frontend](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/deploy_pages.yml/badge.svg)](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/deploy_pages.yml)
[![Playwright E2E](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/e2e_playwright.yml/badge.svg)](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/e2e_playwright.yml)

---

## 1. Visão Geral & Evolução Arquitetural (`V3.0` → `V7.1.0 / Ondas 20–41 & F1–F12`)

Iniciado na fundação arquitetural do **Hub Olympos V3.0** e evoluído continuamente até a **V7.1.0 (Ondas 20–41 + Ondas Frontend `F1–F12`)**, o sistema unifica a operação administrativa, documental, comunicacional, de transporte escolar/universitário e analítica da Secretaria Municipal de Educação Básica de Ceará-Mirim/RN sob arquitetura **Zero-Trust** e custo zero de infraestrutura:

- **Fundações `V3.0 → V6.1` (Ondas 0–21):**
  - **TypeScript 100% Estrito, CSS Modular & Orçamento Vite (`Ondas 19–20`):** Todo o código em `frontend_spa/src/` sob `strict: true`, `allowJs: false`, `noUnusedLocals: true` e `noUnusedParameters: true`, estilos modulares em `src/styles/`, pipeline automatizado com **Biome**, **Vitest**, **Playwright E2E + `@axe-core/playwright` (WCAG 2.2 AA)** e verificador estrito de orçamento (`scripts/check_bundle_budget.mjs`).
  - **PWA Offline-First Zero-PII, Central Executiva & Multi-Setor (`Onda 21`):** Snapshots locais estritamente **Zero-PII** (`offlineCache.ts` em IndexedDB + fallback `localStorage`) para **Escolas**, **Calendário Escolar** e **Diário Oficial**, atualização controlada do SW (`SKIP_WAITING`), **Central Executiva do Gabinete** (`painelExecutivoGabinete.ts` com Boletim PDF `pdf-lib` lazy) e painel de **Implantação Multi-Setorial** (`onboardingSetorial.ts` + `5_manuais_instalacao/guia_implantacao_multi_setor.md`).
  - **Hierarquia Organizacional & RBAC Dinâmico (10 Setores):** Matriz dinâmica de permissões (`rbacEngine.ts` + Migrations `038–041`, `049`, `062`) para **Visitante**, **Membro Setorial**, **Encarregado de Setor**, **Gabinete da Secretaria** e **Moderador do Sistema**, com séries numéricas independentes por setor.
  - **Segurança Zero-Trust & Device Trust (`Onda 16`):** Gateway Edge assinado por HMAC-SHA256 com rotação Dual-Key (`gas-gateway`), 2FA TOTP, timeout de sessão de 6 horas, trilha imutável em `audit_logs` e prova de posse **WebCrypto ECDSA P-256 (`extractable: false`)** via `device-trust` para janela curta pós-logout (`15 min`), preservando **Step-Up 2FA (`aal2`)** em operações críticas/LGPD/RBAC.
  - **Produtividade da Interface (`Onda 16`):** Paleta de Comandos (`Ctrl+K` / `Cmd+K` lazy), `OlymposDialog` acessível (`role="alertdialog"`), autosave de rascunhos (`draftGuard.ts`) e memória de filtros com botão *"Limpar filtros"*.
- **Memórias Operacionais SSOT Supabase, Sync Append-Only & MCP `$0` (`Onda 22 / V6.2.0`):**
  - Migration `059` (`22` registros semente, trigger de histórico, RLS e RPCs) tornando o Supabase PostgreSQL a Fonte Única da Verdade (SSOT) das memórias operacionais, com espelho no Google Docs via `03_service_memorias_md.gs` estritamente **`appendParagraph`** (sem sobrescrita destrutiva), Edge Functions `memorias-sync-dispatcher` e `olympos-memorias-mcp` (`$0`), ingestão vetorial direta do Supabase e atualização das 26 skills.
- **Interface Modular Lazy & Web Components Nativos (`Ondas 23 & 23.5 / V6.3.5`):**
  - Adoção de bibliotecas especializadas carregadas sob demanda (*lazy chunks* isolados): **Vanilla Calendar Pro** (`vanillaCalendarAdapter.ts` no `#calendario`, preservando os `203` dias letivos LDB), **SortableJS** (Kanban de chamados mantendo regra zero e-mail), **Chart.js** (*tree-shaken*), **Floating UI** (`floatingOverlay.ts` com tooltips `[data-tooltip]`), **Tom Select** (`searchableSelect.ts`), **Maska** (`inputMasks.ts`) e **GLightbox** (`mediaLightbox.ts`).
  - Web Components nativos em `src/components/`: `<olympos-calendar>`, `<olympos-datepicker>`, `<olympos-toast-stack>`, `<olympos-copy-chip>` e `<olympos-dropzone>`.
- **Cibersegurança, Console Hardening & Estabilização (`Onda 24 / V6.4.0`):**
  - `consoleSecurity.ts` (aviso Anti-Self-XSS em produção e redação automática de JWT, `Bearer`, credenciais de URL, CPF e e-mail em `console.warn`/`console.error`), sanitização de links em `safeUrl.ts`, remoção de `getJwtToken` e `authState` das globais `window`, blindagem `Object.freeze` + propriedades não configuráveis via `defineImmutableGlobal`, clones defensivos de sessão e RBAC, remoção de `onclick` inline, `sourcemap: false` em produção, correção da consulta `pendencias_solicitacoes` e eliminação de sobreposição em dropdowns (`dropdownParent: 'body'`).
- **UI5 Web Components Cirúrgico Lazy & 7 Sub-abas em Ajustes (`Onda 25 / V6.5.0`):**
  - Integração sob demanda do **UI5 Web Components v2 (`@ui5/webcomponents*`)** com registro seletivo apenas para os temas `sap_horizon`, `sap_horizon_dark`, `sap_horizon_hcb` e idiomas `pt`/`pt_BR`/`en` em `ui5Bridge.ts` + `onda25_ui5.css` (`MutationObserver` sincronizado a `data-theme`/`data-contrast`), isolado em chunks acíclicos (`vendor-ui5-core`, `vendor-ui5-fiori`, `vite-preload`, `0 B` no entry `main-*.js`).
  - `<ui5-tabcontainer id="configSubtabsUi5">` em **Ajustes (`#configuracoes`)** gerenciando as **7 sub-abas** com visibilidade hierárquica por perfil (`Conectividade & Gateway`, `Oráculo Semântico`, `Aparência & Tema`, `Usuários & Permissões`, `Personas & Memórias`, `Automações & Notificações` e `Auditoria & DR`), `<ui5-timeline>` (Auditoria e Memórias), `<ui5-wizard>` (Processos Seletivos), `<ui5-multi-combobox>` (Escolas) e `<ui5-illustrated-message>` (Busca e Oráculo).
- **Ecossistema Completo de Transporte Escolar & Universitário (`Ondas 26–32 / V6.6.0 → V7.0.0`):**
  - **Fundação Relacional, RBAC Setorial & Backoffice (`Onda 26 / V6.6.0`):** Migrations `061–062` (`8` tabelas core sob RLS Zero-Trust), ampliação da matriz RBAC (`rbacEngine.ts`: `56` chaves no catálogo de permissões incluindo `6` permissões exclusivas de Transporte para o setor `TRANSPORTE_ESCOLAR`, Gabinete e Moderação), módulo Drive dedicado em GAS (`12_module_transporte_drive.gs`) e backoffice lazy em `#transporte` (`src/modules/transporte/`: `index.ts`, `paradasMap.ts`, `documentosPdf.ts`, `transporteDriveClient.ts`).
  - **Portal Público Dual-PWA `/transporte/` & Autenticação de Campo (`Onda 27 / V6.7.0`):** Pasta oficial no Drive (`1HfsSIlKBYo6PFEJCwCHmg9DJmEDrkHbW` em `02_config_ids.gs`), Migration `063`, Edge Functions `transporte-auth` (PBKDF2, PIN e kill-switch) e `transporte-publico` (assinatura HMAC compatível com o GAS), e aplicativo **Dual-PWA independente** em `transporte/` (`index.html`, `manifest.json`, Service Worker `olympos-transporte-v7.0.0` isolado do `olympos-shell-v7.0.0`) para inscrição, renovação semestral e substituição pontual de documentos (`src/portal-transporte/`).
  - **Mesa de Auditoria Humana & Carteirinha Digital Offline (`Onda 28 / V6.8.0`):** Migration `064`, fluxo de auditoria estritamente humana em backoffice com visualizador seguro de documentos no Drive (sem OCR/IA), geração nativa de PDFs e carteirinhas em `7` combinações de turno (`carteiraEngine.ts` + `pdf-lib`/`qrcode`, sem dependência de Google Slides) e aba *Minha Carteirinha* acessível offline no Dual-PWA.
  - **Cartório Digital Zero-PII & Módulo Fiscal QR Offline (`Onda 29 / V6.9.0`):** Migration `065`, verificação pública em Cartório Digital (`?validar=`, `cartorioFiscalEngine.ts`) com mascaramento Zero-PII, contas de **Fiscal SMEB**, snapshot semestral offline para fiscalização em campo e leitor de QR Code offline com sincronização idempotente (escopo estritamente sem módulo de motorista e sem botão SOS).
  - **Catálogo de Rotas & Mural Moderado Offline (`Onda 30 / V7.0.0`):** Migration `066`, ações estendidas em `transporte-publico`, motor `muralRotasEngine.ts`, aba pública de catálogo de rotas e mural institucional offline no `/transporte/` com moderação humana pela SMEB no backoffice (sem GPS em tempo real e sem check-in).
  - **Respostas Pré-Prontas (Humanas) & Web Push VAPID W3C (`Onda 31 / V7.0.0`):** Migration `067` (`10` templates padronizados, inscrições VAPID e trilha de notificações), `comunicacaoTemplatesEngine.ts`, seleção de pareceres pré-prontos na mesa de auditoria e assinatura **Web Push VAPID W3C** nativa em `transporte/sw.js` (zero OCR/IA/FCM).
  - **Governança LGPD e importação histórica do Transporte (`Onda 32 / V7.0.0`):** Migration `068` (`transporte_migracao_lotes`, permissão `transporte.lgpd_excluir`, portabilidade JSON e anonimização do titular). O módulo `#transporte` do Projeto Olympos oferece simulação e conferência da importação. O motor `maestroMigracaoEngine.ts` mantém a compatibilidade com arquivos históricos do Maestro V12.
- **Módulos Operacionais Integrados & Infraestrutura Resiliente:**
  - **Atos & Expediente:** Ofícios (Editor TipTap PR/2018 + acervo Drive/Supabase), Portarias & Licenças (*Pincel de Homero*), Certificados autenticáveis com QR Code ECDSA P-256 (*Lira de Orfeu*) e Relatórios Executivos (PDF/XLSX).
  - **Comunicação & Atendimento:** Mural Institucional e Chat Interno em tempo real (Supabase Realtime + anexos privados), Central de Chamados & Pendências (Kanban `SortableJS` + SLA útil de `420 min`/dia) e Calendário Escolar/Agenda Intersetorial (`Vanilla Calendar Pro`).
  - **Inteligência, Transparência & DR:** Diário Oficial FEMURN (*Fogo de Prometheus* com gatilho exato no GAS às `00h10` `America/Fortaleza` seg–sex via `workflow_dispatch` sem fila + redundância cron `'10 3 * * 1-5'` e pasta oficial `17h2eWxeZqXReWO397KeEd8UlZ2VOqVol`), Oráculo Semântico Vetorial (`$0`), Consulta Integrada de Servidores (SSOT Zero-PII + decifragem auditada), Processos Seletivos Simplificados (*Motor Niké*), Inventário Patrimonial & Almoxarifado (*Forja de Hefesto* com QR sem `document.write()`), Mapa Georreferenciado da Rede Escolar e Permutas (*Papiro de Cadmo*), Migration `060` (`rpc_arquivar_competencias_folha` com mitigação de advisor) e Backup DR Criptografado semanal (`dr_backup_supabase.yml` com `postgresql-client-17`, `age`, `zstd`, upload resumable via GAS Drive e retenção GFS).
- **Modernização Web Nativa, UI, Responsividade & Produtividade (`Ondas Frontend F1–F12 / V7.1.0`):**
  - **Base Moderna Nativa (`Ondas F1–F8`):** Diretrizes `modern-web-guidance` com **`legacy-scan = 0 findings`** (`DISABLE_TELEMETRY=1`): `37` modais migrados para `<dialog>` nativo no Top Layer (`modalManager.ts` + `dialogService.ts`), toasts `popover="manual"` (`olymposToastStack.ts`), **View Transitions API** (`viewTransition.ts` respeitando `prefers-reduced-motion`), switches acessíveis (`role="switch"`), validação nativa (`formValidationA11y.ts`), timeouts padronizados (`fetchTimeout.ts`) e aprimoramento incremental de tabelas (`tableStandard.ts`).
  - **Responsividade Intrínseca & Ergonomia Mobile (`Onda F9`):** Container Queries (`@container modal-card` / `@container surface-card`), classes fluidas (`.form-grid-2`, `.form-grid-3`, `.modal-body-scroll`) removendo grids inline rígidos em `10` templates, indicadores CSS de rolagem horizontal em `.table-wrapper[data-table-scroll]` e divulgação progressiva de filtros no Diário Oficial em `<= 640px`.
  - **Produtividade Operacional no Hub (`Onda F10`):** **Command Palette 2.0** (`Ctrl+K` / `Cmd+K` com agrupamento por categorias, ações rápidas em 1 clique e histórico recente Zero-PII em `olympos_cmdk_recent`), submissão rápida **`Ctrl+Enter` / `Cmd+Enter`** com guarda IME e bloqueio em ações destrutivas (`.btn-danger` / `data-no-ctrl-enter="true"`), **Modo Densidade Compacta** (`@media (pointer: fine)` preservando alvos touch mobile) e `DraftGuard` expandido para Licenças, Agenda, Escolas e Inventário com strip *Retomar rascunhos* na Visão Geral.
  - **Fluxo Rápido de Consulta & Feedback (`Onda F11`):** Persistência Zero-PII de filtros (`filterState.ts`, limpa automaticamente no logout em `authBootstrap.ts`) com pílulas removíveis (`×`), utilitários `uiStates.ts` (`renderTableEmptyState`, `renderTableSkeletonRows`, `setButtonBusy`) e `<olympos-copy-chip>` integrados às 5 telas de consulta (`Diário Oficial`, `Servidores`, `Acervo de Ofícios/Portarias`, `Inventário` e `Chamados`).
  - **UX Mobile-First de Campo no Dual-PWA `/transporte/` & Auditoria Multi-Viewport (`Onda F12`):** Sem aumento em `transporte/index.html` (`25.122 B`), faixa horizontal deslizável com `scroll-snap-type: x proximity` para as `8` abas em `<= 640px`, barra sticky de polegar no wizard de inscrição, indicador de progresso de anexos na Etapa 4, **Modo Embarque QR** (*"Destacar QR para embarque"* com alto contraste `#FFFFFF` e fechamento por `Escape`), rolagem imediata do veredito no Fiscal QR em `<= 480px` e suíte multi-viewport (`320px` a `1440px`).
- **Governança Estrita & Eliminação de Código Legado:** Exclusão física definitiva dos módulos standalone obsoletos (`modulos_standalone/`) e da pasta legada `frontend_spa/js/`, com proteção permanente via `.gitignore` e testes automatizados.

---

## 2. Camadas da Arquitetura

```text
┌──────────────────────────────────────────────────────────────────────────┐
│            Camada de Apresentação (SPA + Dual-PWA v7.0.0)                │
│  TS Strict + Vite Code Splitting + Preact Signals + Web Components/UI5   │
│  Backoffice (#root) + Portal /transporte/ | 60-30-10 | Console Hardening │
└───────────────────▲─────────────────────────────────▲────────────────────┘
                    │                                 │
                    │ HTTPS REST / Realtime / VAPID    │ Edge Gateway (HMAC)
                    ▼                                 ▼
┌────────────────────────────────────┐    ┌────────────────────────────────┐
│   Supabase (PostgreSQL + Edge)     │    │  Google Apps Script (clasp)    │
│  - public.publicacoes_diario       │    │  - 01_router_main.gs           │
│  - public.pendencias_chamados      │    │  - 03_service_memorias_md.gs   │
│  - public.trusted_devices (P-256)  │    │  - 04_module_prometheus.gs     │
│  - public.transporte_* (061–068)   │    │  - 05_homero / 06_lira / 07_*  │
│  - 12 Edge Functions (_shared)     │    │  - 12_module_transporte_drive  │
└───────────────────▲────────────────┘    └───────────────▲────────────────┘
                    │                                     │
                    │ Batch UPSERT / RPCs                 │ Triggers / Drive
                    │                                     │
┌───────────────────┴────────────────┐    ┌───────────────┴────────────────┐
│   Camada de Coleta, ETL & IA       │    │   Workspace & Planilhas SMEB   │
│  - scraper_femurn.py (GAS 00h10)   │    │  - Chamados (90 min/tarefa)    │
│  - gemma_cataloger.py (RPM/TPM/RPD)│    │  - Acervo Docs/Drive 2025–2026 │
│  - papiro_de_cadmo + Maestro V12   │    │  - Backup DR & Drive Transporte│
└────────────────────────────────────┘    └────────────────────────────────┘
```

### 2.1. Camada de Apresentação (Frontend SPA + Dual-PWA)
Localizada em `2_github_pages_actions/frontend_spa/`:
- **Stack Tecnológico:** TypeScript estrito (`npx tsc --noEmit`), Vite com *code splitting* dual-entry (`index.html` + `transporte/index.html`, orçamento validado via `scripts/check_bundle_budget.mjs`), **Preact Signals**, **Web Components nativos (`src/components/<olympos-*>`)** e **UI5 Web Components v2** em chunks *lazy*.
- **Design System 60-30-10:**
  * **60% Base Dominante:** *Obsidian Void* (`#0B0D12`) no modo escuro e *Scientific Daylight* (`#F8F9FA`) no modo claro.
  * **30% Superfícies & Tipografia:** Cartões de superfície (`#131720` / `#FFFFFF`), bordas hairline (`#1F2533` / `#DADCE0`) e tipografia legível (Inter, JetBrains Mono e Plus Jakarta Sans).
  * **10% Foco & Destaque:** Acentos em Azul Elétrico (`#4E8DF5` / `#1A73E8`), ouro institucional, temas Horizon (`ui5Bridge.ts`) e modo **Alto Contraste WCAG 2.2 AA/AAA**.
- **Componentes, Segurança & Produtividade:**
  * `.glass-nav`: barra de navegação flutuante com vidro translúcido e selo orgânico de cargo/setor.
  * `.spotlight-card`: cartões interativos com iluminação radial sensível ao cursor.
  * **Núcleo Core (`src/core/`):** `commandPalette.ts` (`Ctrl+K` / `Cmd+K`), `dialogService.ts` (`OlymposDialog`), `draftGuard.ts`, `deviceTrust.ts` (WebCrypto P-256 em `IndexedDB`), `consoleSecurity.ts`, `safeUrl.ts`, `ui5Bridge.ts`, `offlineCache.ts`, `pwaManager.ts` e `modalManager.ts` com *focus trap* e `inert`. *(Nota histórica: o antigo widget de inspeção `#inspectorWidget` introduzido na V3.0 foi removido da interface de produção na Onda 16 para manter o painel de preferências limpo.)*

### 2.2. Camada de Dados, SSOT & Edge Functions (Supabase)
Localizada em `2_github_pages_actions/supabase/`:
- **Migrations (`migrations/`, `69` arquivos SQL cobrindo `001` a `068`):**
  * **`public.publicacoes_diario`:** colunas canônicas (`codigo_femurn`, `orgao`, `numero_ato`, `matriculas`, `url_drive`, `url_planilha_backup`) com índice único `uq_publicacoes_diario_codigo_femurn` e RLS de leitura pública.
  * **`public.pendencias_chamados` & `vw_pendencias_chamados_ativas`:** gestão de chamados com auto-promoção de urgência por SLA de 24h.
  * **Governança, Comunicação & Observabilidade (`016–060`):** matriz RBAC de `10` setores, cotas de IA (`RPM`/`TPM`/`RPD`), Mural & Chat Realtime com anexos privados, Inventário Patrimonial, PSS (*Motor Niké*), telemetria (`public.diario_execucoes`, `public.sync_jobs`), **Aparelhos Confiáveis** (`056`), **SSOT Servidores/Permutas** (`058`), **Memórias SSOT Append-Only** (`059`) e saneamento `rpc_arquivar_competencias_folha` (`060`).
  * **Transporte Escolar & Universitário (`061–068`):** núcleo relacional (`8` tabelas core), permissões RBAC dedicadas, autenticação de campo, mesa de auditoria humana e carteirinha digital, Cartório Digital público + Fiscal QR, catálogo de rotas e mural moderado offline, `10` templates de resposta, assinaturas **Web Push VAPID**, governança LGPD e importação histórica de registros.
- **Edge Functions (`functions/`, `12` funções + `_shared/security.ts`):** `gas-gateway`, `device-trust`, `ia-assistente`, `oraculo-busca`, `triagem-vetorial`, `notification-dispatcher`, `telegram-webhook`, `municipal-news`, `memorias-sync-dispatcher`, `olympos-memorias-mcp`, `transporte-auth` e `transporte-publico`, todas protegidas por CORS Allowlist estrito e comparação em tempo constante.

### 2.3. Camada de Negócios & Automação Serverless (Google Apps Script)
Localizada em `1_google_apps_script/hub_webapp/` (deploy automatizado via `clasp` com `scripts/deploy_gas_clasp.ps1` e `deploy_gas_webapp.yml`):
- **`01_router_main.gs` e `02_config_ids.gs`:** WebApp unificado com autenticação HMAC-SHA256 Dual-Key, proteção anti-replay por nonce, matriz RBAC no servidor e IDs oficiais (incluindo pasta Drive do Transporte `1HfsSIlKBYo6PFEJCwCHmg9DJmEDrkHbW`).
- **`03_service_memorias_md.gs`:** Espelhamento incremental estritamente **`appendParagraph`** do Supabase para os Google Docs operacionais e backup resumable do DR.
- **`04_module_prometheus.gs`:** Leitura desacoplada da SSOT Supabase, gestão segura de destinatários do boletim diário, espelhamento em planilha Google e gatilho horário **`executarAgendamentoPrometheus00h10`** (`instalarTriggerPrometheus00h10`, Seg–Sex às `00h10` `America/Fortaleza`) disparando `fogo_prometheus_cron.yml` via `workflow_dispatch` sem fila.
- **`05_module_pincel_homero.gs`:** Emissão de ofícios/portarias em lote e sincronização Drive REST v3 (com fallback e telemetria em `sync_jobs`).
- **`06_module_lira_orfeu.gs`:** Criação dinâmica de abas, campos de Carga Horária e Nota, QR Code ECDSA P-256 e **3 gatilhos desmembrados**:
  1. `certificados_higienizar`: padroniza nomes, e-mails e remove duplicatas.
  2. `certificados_gerar_pdfs`: gera os PDFs no Drive (sem disparar e-mails).
  3. `certificados_enviar_emails`: envia os certificados já gerados respeitando cotas diárias.
- **`07_module_pendencias_chamados.gs`:** Motor matemático de SLA útil (`08h00–15h00`, seg–sex, `420 min`/dia, `90 min`/tarefa) e gatilho `onFormSubmitChamado` com envio exclusivo na abertura da solicitação (**sem envio de e-mail ao finalizar**).
- **`12_module_transporte_drive.gs`:** Recepção segura assinada por HMAC, validação de MIME/tamanho e contenção em subpastas oficiais no Drive para documentos do Transporte Escolar.

### 2.4. Camada de Coleta, ETL, Migração & IA Híbrida (Python)
Localizada em `2_github_pages_actions/engines/` e `scripts/`:
- **`fogo_de_prometheus/src/scraper_femurn.py` + `gemma_cataloger.py`:** Coleta automatizada do Diário Oficial (FEMURN) seg–sex acionada às **`00h10`** via GAS `workflow_dispatch` (com fallback `'10 3 * * 1-5'` e `resolver_datas_tentativa_autonoma`), catalogação sob cotas controladas (**Gemma 4 31B**: 25 RPM / 14k TPM / 12k RPD; **Gemini 3.5 Flash Lite**: 10 RPM / 200k TPM / 400 RPD; **Gemini Embedding 2**: 75 RPM / 25k TPM / 800 RPD), persistência via batch UPSERT (`?on_conflict=codigo_femurn`) e telemetria de SLA (`<= 08:00 BRT`).
- **`papiro_de_cadmo/`:** Coleta mensal de portais da transparência para cruzamento de vínculos e permutas.
- **`scripts/migrar_maestro_v12.py`:** utilitário local para analisar exportações JSON ou CSV do Maestro V12. A saída padrão registra o semestre, o SHA-256 da fonte e as contagens do lote, incluindo duplicatas. O arquivo solicitado com `--output-json` contém dados pessoais e deve ficar em local restrito.

### 2.5. Pipeline de Espelhos & CI/CD
- **`sync_mirrors.py`:** Sincronização canônica dos espelhos de workflows e módulos (`hub-olympos-webapp/`, `hub-olympos-frontend/`, `papiro-de-cadmo/`, `workflows_mirror/`).
- **GitHub Actions (`.github/workflows/` — `9` workflows):** `deploy_pages.yml`, `e2e_playwright.yml`, `fogo_prometheus_cron.yml`, `papiro_cadmo_cron.yml`, `oraculo_ingestao_vetorial_cron.yml`, `chat_arquivamento_drive_cron.yml`, `pendencias_alertas_prazo_cron.yml`, `dr_backup_supabase.yml` e `deploy_gas_webapp.yml`.

---

## 3. Estrutura Canônica do Monorepo

```text
Olympos/
├── .github/workflows/
│   ├── deploy_pages.yml                     # Auditoria, lint, Vitest, tsc, build, check:budget Dual-PWA e deploy Pages
│   ├── e2e_playwright.yml                   # Lint, Vitest, build, budget e suíte E2E Playwright + WCAG 2.2 AA
│   ├── fogo_prometheus_cron.yml             # Coleta FEMURN (trigger GAS 00h10 + fallback 10 3 * * 1-5) + IA
│   ├── papiro_cadmo_cron.yml                # Coleta mensal de transparência / permutas
│   ├── oraculo_ingestao_vetorial_cron.yml   # Ingestão vetorial incremental pgvector ($0 direto do Supabase)
│   ├── chat_arquivamento_drive_cron.yml     # Arquivamento incremental de chats no Drive
│   ├── pendencias_alertas_prazo_cron.yml    # Alertas preventivos 48h/24h de chamados
│   ├── dr_backup_supabase.yml               # Backup PostgreSQL integral semanal para DR_Supabase, com Auth, Transporte e schemas privados
│   └── deploy_gas_webapp.yml                # Publicação automatizada GAS via clasp
├── 1_google_apps_script/hub_webapp/         # Backend unificado Google Apps Script (13 scripts + manifest + redirect)
│   ├── 01_router_main.gs / 02_config_ids.gs / 03_service_memorias_md.gs
│   ├── 04_module_prometheus.gs              # Diário Oficial, Boletim & Trigger 00h10 sem fila
│   ├── 05_module_pincel_homero.gs           # Ofícios, Portarias, Licenças & Sync Drive
│   ├── 06_module_lira_orfeu.gs              # Certificados & Declarações (3 gatilhos)
│   ├── 07_module_olho_apolo.gs / 07_module_pendencias_chamados.gs # SLA 420 min/dia & Chamados
│   ├── 08_service_supabase.gs / 09_module_nike_pss.gs / 10_module_comunicacao_drive.gs
│   └── 11_module_hefesto_inventario.gs / 12_module_transporte_drive.gs
├── 2_github_pages_actions/
│   ├── frontend_spa/                        # SPA Backoffice + Portal Dual-PWA (/transporte/) — V7.1.0
│   │   ├── index.html / styles.css / package.json / tsconfig.json / vitest.config.ts / biome.json / playwright.config.ts
│   │   ├── transporte/                      # Dual-PWA isolado (index.html, manifest.json, sw.js v7.0.0 + Web Push VAPID)
│   │   ├── scripts/check_bundle_budget.mjs  # Budget HTML <= 25.6 kB, main-*.js <= 122.88 kB gzip, Portal <= 90 kB gzip
│   │   ├── src/components/                  # Web Components nativos (<olympos-calendar>, datepicker, toast-stack, copy-chip, dropzone)
│   │   ├── src/core/                        # appController, authBootstrap, commandPalette, filterState, uiStates, shortcuts, draftGuard, deviceTrust, ui5Bridge, rbacEngine (56 chaves), ...
│   │   ├── src/modules/                     # Módulos lazy (transporte/, escolas/, calendario/, papiro/, pss/, inventario/, configuracoes, ...)
│   │   ├── src/portal-transporte/           # Portal de campo (/transporte/) — cpfUtils, portalApi, main, portal.css
│   │   ├── src/shared/transporte/           # Motores compartilhados (carteira, cartorioFiscal, muralRotas, comunicacaoTemplates, maestroMigracao)
│   │   ├── src/styles/                      # 29 arquivos CSS modulares (01-tokens.css .. onda25_ui5.css, transporte.css)
│   │   ├── src/templates/                   # Páginas HTML (pages/) e modais sob demanda (modals/)
│   │   └── e2e/                             # 25 specs Playwright E2E (84 testes + WCAG 2.2 AA multi-viewport)
│   ├── supabase/
│   │   ├── migrations/                      # 69 arquivos SQL canônicos (001–068)
│   │   └── functions/                       # 12 Edge Functions Deno + _shared/
│   └── engines/                             # fogo_de_prometheus/, papiro_de_cadmo/ e oraculo_vetorial/
├── scripts/
│   ├── deploy_gas_clasp.ps1                 # Deploy automatizado GAS WebApp via clasp
│   ├── apply_diario_publications.py         # Utilitário auxiliar de publicações do Diário
│   └── migrar_maestro_v12.py                # Análise local de arquivos históricos do Transporte
├── tests/                                   # Suíte Python automatizada (50 módulos M1–M50 no Quality Gate)
├── 5_manuais_instalacao/                    # Manuais operacionais, secrets, GAS, Supabase e multi-setor
├── sync_mirrors.py                          # Propagação atômica para espelhos
├── .gitignore                               # Bloqueio permanente de módulos obsoletos e segredos
└── README.md                                # Documentação oficial de arquitetura e governança
```

---

## 4. Governança e Depreciação de Módulos Standalone

Desde a consolidação da V3.0, os módulos standalone legados foram **definitivamente descontinuados e excluídos fisicamente do repositório**:

- **Diretório Removido:** `Olympos/1_google_apps_script/modulos_standalone/`
  * Subpastas expurgadas: `declaracoes_lira/`, `licencas_pincel/`, `readaptacoes_pincel/`.
- **Diretórios Espelho Soltos Removidos:** `Declarações/`, `Licenças/` e `Readaptações/`.
- **Bloqueio Permanente no `.gitignore`:**
  ```gitignore
  # Modulos Standalone Obsoletos (Substituidos pelo hub_webapp e SPA V3)
  **/modulos_standalone/
  1_google_apps_script/modulos_standalone/
  Declarações/
  Licenças/
  Readaptações/
  ```

Toda a lógica operacional reside de forma unificada em `hub_webapp/` e na interface SPA / Dual-PWA.

---

## 5. Bateria de Testes Automatizados & Quality Gate

```bash
# 1. Auditoria, Lint Biome, TypeScript, Unitários Vitest, Build, Budget Dual-PWA e E2E Playwright + WCAG 2.2 AA
cd Olympos/2_github_pages_actions/frontend_spa
npm audit --omit=dev --audit-level=high
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
npm run check:budget
npm run test:e2e

# 2. Sincronização de espelhos e suíte global M1–M50
python Olympos/sync_mirrors.py
python Olympos/tests/run_all_tests.py
```

### Critérios de Aceite do Quality Gate (`V7.1.0`):
- **100% de Aprovação (Frente Frontend `F1–F12`):** `35/35` suítes **Vitest** (`111/111` testes unitários) + `25` specs **Playwright E2E** (`84/84` testes, incluindo `@axe-core/playwright` WCAG 2.2 AA multi-viewport `320px–1440px` no Backoffice e no Portal `/transporte/`) + `0` erros no **Biome Lint** (`214` arquivos) e TypeScript estrito (`allowJs: false`) + `modern-web-guidance legacy-scan = 0 findings` + `69/69` testes no **Gate Python Frontend** (`Olympos/tests`) + `0` vulnerabilidades altas/críticas em produção.
- **Orçamentos de Performance Vite (`Dual-PWA`):** `dist/index.html <= 25.600 B`, `main-*.js <= 122.880 B` gzip (`0` referências estáticas a `vendor-ui5` ou Portal Transporte), `dist/transporte/index.html <= 25.600 B` e `transportePortal-*.js <= 90.000 B` gzip, com isolamento bidirecional entre `olympos-shell-v7.0.0` e `olympos-transporte-v7.0.0`.
- **Auditoria Estática de Segurança & UX:** Varredura contra segredos/tokens, CPFs desmascarados, diálogos nativos bloqueantes (`alert`/`confirm`/`prompt`), ausência de `document.write()` / `onclick=` inline e jargões internos na interface visível.
- **Validação de Sintaxe & SQL:** Checagem V8 de scripts JS/GAS, parsing PostgreSQL via `sqlglot` (Zero-Trust RLS e ausência de GPS/SOS/OCR/IA indevidos no módulo Transporte) e testes criptográficos ECDSA P-256 / Step-Up MFA em Node VM. *(Base integral de repositório: suítes `M1–M50` em `tests/run_all_tests.py`.)*

---

## 6. Segurança, Privacidade e Conformidade com a LGPD

- **Zero Credenciais no Código-Fonte:** Nenhuma chave privada, token `service_role` ou credencial de serviço é versionada. Segredos são injetados exclusivamente em tempo de execução via **GitHub Secrets** (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GAS_WEBHOOK_URL`, `CARTO_API_KEY`, `OLYMPOS_SECRET_TOKEN`, `DR_AGE_PUBLIC_KEY`, `SUPABASE_DB_BACKUP_URL`) ou **Google Apps Script ScriptProperties**.
- **Integração Geoespacial MapLibre GL JS + Carto (`CARTO_API_KEY`):** Injetada em tempo de build no workflow `.github/workflows/deploy_pages.yml` (`window.OlymposCarto`), autenticando os estilos vetoriais nos mapas de Escolas, Permutas e Paradas de Transporte.
- **Princípio do Menor Privilégio (PoLP), Cofre LGPD & Portabilidade:** A SPA utiliza apenas a chave pública anônima com políticas RLS granulares; a revelação de dados pessoais cifrados (`pgcrypto`) exige **Step-Up 2FA (`aal2`)**, justificativa formal e registro imutável em `audit_logs`, complementados na Onda 32 por exportação/portabilidade JSON e anonimização estrita sob permissão dedicada `transporte.lgpd_excluir`.
- **Privacidade Operacional de E-mails:** Notificações automáticas de chamados e do módulo Transporte seguem políticas anti-ruído e trilhas explícitas sem disparo indevido ao encerrar chamados.
- **Monitoramento do Transporte.** A telemetria de PIN está em produção e o monitor de PIN, documentos do Drive e notificações Web Push passou na homologação manual. O agendamento horário está ativo. A primeira execução automática e a homologação do remetente institucional seguem pendentes.
- **Desempenho do backend.** A B1.7 mediu consultas do Transporte e do Oráculo e validou os resultados sob os controles de acesso. Os índices atuais foram preservados após os ensaios.
