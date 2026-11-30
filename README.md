# Hub Olympos V6.1 🏛️

**Plataforma Integrada de Gestão Educacional, Governança Documental, Automação Serverless e Inteligência de Dados Públicos**  
*Secretaria Municipal de Educação Básica (SMEB) — Ceará-Mirim / RN*

[![Deploy Frontend](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/deploy_pages.yml/badge.svg)](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/deploy_pages.yml)
[![Playwright E2E](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/e2e_playwright.yml/badge.svg)](https://github.com/ArturSN002/Projeto-Olympos/actions/workflows/e2e_playwright.yml)

---

## 1. Visão Geral & Evolução Arquitetural (`V3.0` → `V6.1 / Ondas 20–21`)

Iniciado na fundação arquitetural do **Hub Olympos V3.0** e evoluído continuamente até a **V6.1 (Ondas 20 e 21)**, o sistema unifica a operação administrativa, documental, comunicacional e analítica da Secretaria Municipal de Educação Básica de Ceará-Mirim/RN sob arquitetura **Zero-Trust** e custo zero de infraestrutura:

- **PWA `v6.1.0` Offline-First Zero-PII, Central Executiva & Multi-Setor (`Onda 21 / V6.1`):** Snapshots locais estritamente **Zero-PII** (`offlineCache.ts` em IndexedDB + fallback `localStorage`) para consulta em campo em **Escolas**, **Calendário Escolar** e **Diário Oficial**, controle explícito de atualização SW (`SKIP_WAITING` + toast *Nova versão disponível* em `pwaManager.ts`), **4 shortcuts** no `manifest.json`, **Central Executiva do Gabinete** (`painelExecutivoGabinete.ts`) com SLA/Cotas IA/DR e geração vetorial **PDF mensal (`pdf-lib` lazy)**, e painel de **Implantação Multi-Setorial** (`onboardingSetorial.ts` + `5_manuais_instalacao/guia_implantacao_multi_setor.md`) cobrindo os 9 setores organizacionais da SMEB.
- **Qualidade Automatizada, Vitest, Biome, Bundle Budget & WCAG 2.2 AA (`Onda 20 / V6.0`):** Pipeline de verificação automatizada com **Vitest** (`11` suítes unitárias / `32` testes sob `happy-dom`), **Biome** lint (`npm run lint`), verificador estrito de orçamento de bundle (`scripts/check_bundle_budget.mjs`), **33 testes E2E Playwright** em Chromium real e auditoria automática **`@axe-core/playwright` (WCAG 2.2 AA)** nos temas Claro, Escuro e Alto Contraste integrados ao CI/CD.

- **Fonte Única da Verdade (SSOT) no Supabase PostgreSQL:** Repositório relacional e vetorial (`pgvector` + `pgcrypto`) com `58` migrations canônicas (`001–058`), incluindo SSOT paginada Zero-PII de Servidores & Permutas (`Onda 18`, eliminando `servidores_consolidados.json` do bundle `dist/data/`) e Row Level Security (RLS) granular.
- **TypeScript 100% Estrito & CSS Modular (`Onda 19 / V5.9`):** Migração integral de todo o código legado de `frontend_spa/js/` para `src/` sob `tsconfig.json` estrito (`strict: true`, `allowJs: false`, `noUnusedLocals: true`, `noUnusedParameters: true`), decomposição de módulos grandes (`core/`, `escolas/`, `calendario/`, `papiro/`), divisão da folha de estilos em **13 parciais modulares (`src/styles/01-tokens.css` .. `13-responsive-modules.css`)**, substituição de `document.write()` por Blob URL + `iframe.srcdoc` em `qrPatrimonio.ts` e PWA **v5.9.0**.
- **Hierarquia Organizacional & RBAC Dinâmico (10 Setores · 5 Níveis):** Matriz dinâmica de permissões para **Visitante**, **Membro Setorial**, **Encarregado de Setor**, **Gabinete da Secretaria** e **Moderador do Sistema**, com séries numéricas independentes por setor.
- **Segurança Zero-Trust & Device Trust (Onda 16):** Gateway Edge assinado por HMAC-SHA256 com rotação Dual-Key (`gas-gateway`), verificação em duas etapas (2FA TOTP), timeout de sessão de 6 horas, trilha imutável de auditoria (`audit_logs`) e prova de posse **WebCrypto ECDSA P-256 (`extractable: false` em `IndexedDB`)** via Edge Function `device-trust` para janela curta pós-logout voluntário (`15 min`), preservando **Step-Up 2FA obrigatório** em operações críticas/LGPD/RBAC.
- **Produtividade da Interface (Onda 16):** Paleta de Comandos global (`Ctrl+K` / `Cmd+K`, *lazy-loaded*), substituição integral de diálogos nativos por `OlymposDialog` acessível (`role="alertdialog"` / WCAG 2.2 AA), autosave de rascunhos em sessão (`OlymposDraftGuard` para Ofícios, Mural e Chamados) e memória de filtros com botão *"Limpar filtros"* em Ofícios, Portarias e Diário Oficial.
- **Módulos Operacionais Integrados:**
  - **Atos & Expediente:** Ofícios (Editor híbrido TipTap PR/2018 + acervo Drive/Supabase), Portarias & Licenças (*Pincel de Homero*), Certificados autenticáveis com QR Code ECDSA P-256 (*Lira de Orfeu*) e Relatórios Executivos (PDF/XLSX).
  - **Comunicação & Atendimento:** Mural Institucional e Chat Interno em tempo real (Supabase Realtime + anexos privados), Central de Chamados & Pendências (Kanban + SLA útil de 420 min/dia) e Calendário Escolar/Agenda Intersetorial.
  - **Inteligência & Transparência:** Diário Oficial FEMURN (*Fogo de Prometheus* às 23:00 BRT, com timeout estendido para `60 min`, conversão PDF fora do loop de URLs e checkpoint incremental GAS Drive -> Supabase na pasta `17h2eWxeZqXReWO397KeEd8UlZ2VOqVol`), Oráculo Semântico Vetorial (`$0`), Consulta Integrada de Servidores (SSOT Zero-PII + decifragem auditada), Processos Seletivos Simplificados (*Motor Niké*), Inventário Patrimonial & Almoxarifado (*Forja de Hefesto* com QR Code sem `document.write()`), Mapa Georreferenciado da Rede Escolar e Permutas (*Papiro de Cadmo*).
- **Observabilidade & Qualidade Contínua:** Painel de telemetria de pipelines (`public.diario_execucoes` e `public.sync_jobs`), suíte unitária **Vitest** (`11` suítes / `32` testes), suíte **Playwright E2E + `@axe-core/playwright` (`33` testes)** em navegador real e bateria automatizada de **38 módulos (`M1–M38`)**.
- **Governança Estrita & Eliminação de Código Legado:** Exclusão física definitiva dos módulos standalone obsoletos (`modulos_standalone/`) e da pasta legada `frontend_spa/js/`, com proteção permanente via `.gitignore` e testes automatizados.

---

## 2. Camadas da Arquitetura

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                   Camada de Apresentação (Frontend SPA)                  │
│   TypeScript + Vite (Code Splitting) + Preact Signals (~1,6 kB)          │
│   Design System 60-30-10 | Ctrl+K | OlymposDialog | DraftGuard | WCAG    │
└───────────────────▲─────────────────────────────────▲────────────────────┘
                    │                                 │
                    │ HTTPS REST / Realtime / WebCrypto│ Edge Gateway (HMAC)
                    ▼                                 ▼
┌────────────────────────────────────┐    ┌────────────────────────────────┐
│   Supabase (PostgreSQL + Edge)     │    │  Google Apps Script (clasp)    │
│  - public.publicacoes_diario       │    │  - 00_main.gs / 01_router      │
│  - public.pendencias_chamados      │    │  - 04_module_prometheus.gs     │
│  - public.trusted_devices (P-256)  │    │  - 05_module_pincel_homero.gs  │
│  - public.diario_execucoes/sync    │    │  - 06_module_lira_orfeu.gs     │
│  - Edge: gas-gateway, device-trust │    │  - 07_module_pendencias_...gs  │
│  - Edge: oraculo-busca, ia-assist. │    │  - 08_service_supabase.gs      │
└───────────────────▲────────────────┘    └───────────────▲────────────────┘
                    │                                     │
                    │ Batch UPSERT (PostgREST)            │ Triggers / Drive
                    │                                     │
┌───────────────────┴────────────────┐    ┌───────────────┴────────────────┐
│   Camada de Coleta, ETL & IA       │    │   Workspace & Planilhas SMEB   │
│  - scraper_femurn.py (23:00 BRT)   │    │  - Chamados (90 min/tarefa)    │
│  - gemma_cataloger.py (RPM/TPM/RPD)│    │  - Acervo Docs/Drive 2025–2026 │
│  - papiro_de_cadmo (Transparência) │    │  - Backup Planilhas Diário     │
└────────────────────────────────────┘    └────────────────────────────────┘
```

### 2.1. Camada de Apresentação (Frontend SPA)
Localizada em `2_github_pages_actions/frontend_spa/`:
- **Stack Tecnológico:** TypeScript estrito (`npx tsc --noEmit`), Vite com *code splitting* (`dist/index.html <= 25.600 B`, entry `main-*.js <= 122.880 B` gzip) e **Preact Signals** para reatividade atômica nos filtros e filas.
- **Design System 60-30-10:**
  * **60% Base Dominante:** *Obsidian Void* (`#0B0D12`) no modo escuro e *Scientific Daylight* (`#F8F9FA`) no modo claro.
  * **30% Superfícies & Tipografia:** Cartões de superfície (`#131720` / `#FFFFFF`), bordas hairline (`#1F2533` / `#DADCE0`) e tipografia legível (Inter, JetBrains Mono e Plus Jakarta Sans).
  * **10% Foco & Destaque:** Acentos em Azul Elétrico (`#4E8DF5` / `#1A73E8`), ouro institucional e modo **Alto Contraste WCAG 2.2 AA/AAA**.
- **Componentes & Produtividade:**
  * `.glass-nav`: barra de navegação flutuante com vidro translúcido e selo orgânico de cargo/setor.
  * `.spotlight-card`: cartões interativos com iluminação radial sensível ao cursor.
  * **Núcleo Onda 16:** `commandPalette.ts` (`Ctrl+K` / `Cmd+K`), `dialogService.ts` (`OlymposDialog`), `draftGuard.ts`, `deviceTrust.ts` (WebCrypto P-256 em `IndexedDB`) e `modalManager.ts` com *focus trap* e `inert`. *(Nota histórica: o antigo widget de inspeção `#inspectorWidget` introduzido na V3.0 foi removido da interface de produção na Onda 16 para manter o painel de preferências limpo.)*

### 2.2. Camada de Dados, SSOT & Edge Functions (Supabase)
Localizada em `2_github_pages_actions/supabase/`:
- **Migrations (`migrations/`, `001` a `058`):**
  * **`public.publicacoes_diario`:** colunas canônicas (`codigo_femurn`, `orgao`, `numero_ato`, `matriculas`, `url_drive`, `url_planilha_backup`) com índice único `uq_publicacoes_diario_codigo_femurn` e RLS de leitura pública.
  * **`public.pendencias_chamados` & `vw_pendencias_chamados_ativas`:** gestão de chamados com auto-promoção de urgência por SLA de 24h.
  * **Governança, Comunicação & Observabilidade:** matriz RBAC de 10 setores, cotas de IA (`RPM`/`TPM`/`RPD`), Mural & Chat Realtime com anexos privados, Inventário Patrimonial, PSS (*Motor Niké*), telemetria (`public.diario_execucoes`, `public.sync_jobs`) e **Aparelhos Confiáveis** (`public.trusted_devices` + `public.trusted_device_challenges`, Migration `056`).
- **Edge Functions (`functions/`):** `gas-gateway`, `device-trust`, `ia-assistente`, `oraculo-busca`, `triagem-vetorial`, `notification-dispatcher`, `telegram-webhook` e `municipal-news`, todas protegidas por `_shared/security.ts` (CORS Allowlist sem `*`, cabeçalhos de segurança e comparação em tempo constante).

### 2.3. Camada de Negócios & Automação Serverless (Google Apps Script)
Localizada em `1_google_apps_script/hub_webapp/` (deploy automatizado via `clasp`):
- **`00_main.gs` e `01_router_main.gs`:** WebApp unificado com autenticação HMAC-SHA256 Dual-Key, proteção anti-replay por nonce e compatibilidade CORS.
- **`04_module_prometheus.gs`:** Leitura desacoplada da SSOT Supabase, gestão segura de destinatários do boletim diário (com validação e escape HTML) e espelhamento em planilha Google.
- **`05_module_pincel_homero.gs`:** Emissão de ofícios/portarias em lote e sincronização Drive REST v3 (com fallback e telemetria em `sync_jobs`).
- **`06_module_lira_orfeu.gs`:** Criação dinâmica de abas, campos de Carga Horária e Nota, QR Code ECDSA P-256 e **3 gatilhos desmembrados**:
  1. `certificados_higienizar`: padroniza nomes, e-mails e remove duplicatas.
  2. `certificados_gerar_pdfs`: gera os PDFs no Drive (sem disparar e-mails).
  3. `certificados_enviar_emails`: envia os certificados já gerados respeitando cotas diárias.
- **`07_module_pendencias_chamados.gs`:** Motor matemático de SLA útil (`08h00–15h00`, seg–sex, `420 min`/dia, `90 min`/tarefa) e gatilho `onFormSubmitChamado` com envio exclusivo na abertura da solicitação (**sem envio de e-mail ao finalizar**).

### 2.4. Camada de Coleta, ETL & IA Híbrida (Python)
Localizada em `2_github_pages_actions/engines/`:
- **`fogo_de_prometheus/src/scraper_femurn.py` + `gemma_cataloger.py`:** Coleta automatizada do Diário Oficial (FEMURN) seg–sex às **23:00 BRT** (com fallback automático dia seguinte → dia atual), catalogação inteligente sob cotas controladas (**Gemma 4 31B**: 25 RPM / 14k TPM / 12k RPD; **Gemini 3.5 Flash Lite**: 10 RPM / 200k TPM / 400 RPD; **Gemini Embedding 2**: 75 RPM / 25k TPM / 800 RPD), persistência via batch UPSERT (`?on_conflict=codigo_femurn`) e telemetria de SLA (`<= 08:00 BRT`).
- **`papiro_de_cadmo/`:** Coleta mensal de portais da transparência para cruzamento de vínculos e permutas.

### 2.5. Pipeline de Espelhos & CI/CD
- **`sync_mirrors.py`:** Sincronização canônica dos espelhos de workflows e módulos.
- **GitHub Actions (`.github/workflows/`):** `deploy_pages.yml` (auditoria NPM, `tsc --noEmit`, Vite build e deploy Pages), `e2e_playwright.yml` (testes E2E reais em Chromium contra `vite preview`), `fogo_prometheus_cron.yml`, `papiro_cadmo_cron.yml`, `oraculo_ingestao.yml` e `clasp_deploy.yml`.

---

## 3. Estrutura Canônica do Monorepo

```text
Olympos/
├── .github/workflows/
│   ├── deploy_pages.yml                  # Auditoria, lint, Vitest, tsc, build, check:budget e deploy GitHub Pages
│   ├── e2e_playwright.yml                # Lint, Vitest, build, budget e suíte E2E Playwright + WCAG 2.2 AA
│   ├── fogo_prometheus_cron.yml          # Coleta FEMURN (23:00 BRT) + catalogação IA
│   ├── papiro_cadmo_cron.yml             # Coleta mensal de transparência / permutas
│   ├── oraculo_ingestao.yml              # Ingestão vetorial incremental pgvector
│   └── clasp_deploy.yml                  # Publicação automatizada GAS via clasp
├── 1_google_apps_script/hub_webapp/      # Backend unificado Google Apps Script
│   ├── 00_main.gs / 01_router_main.gs / 02_config_ids.gs
│   ├── 04_module_prometheus.gs           # Diário Oficial & Boletim sanitizado
│   ├── 05_module_pincel_homero.gs        # Ofícios, Portarias, Licenças & Sync Drive
│   ├── 06_module_lira_orfeu.gs           # Certificados & Declarações (3 gatilhos)
│   ├── 07_module_pendencias_chamados.gs  # Motor de SLA (420 min/dia) & Chamados
│   └── 08_service_supabase.gs            # Cliente REST Supabase & telemetria sync_jobs
├── 2_github_pages_actions/
│   ├── frontend_spa/                     # SPA (TypeScript 100% Estrito + Vite + Preact Signals + PWA v6.1.0)
│   │   ├── index.html / styles.css / package.json / tsconfig.json / vitest.config.ts / biome.json / playwright.config.ts
│   │   ├── scripts/                      # check_bundle_budget.mjs (HTML <= 25.6 kB, main-*.js <= 122.88 kB gzip)
│   │   ├── src/core/                     # appController, authBootstrap, navigationShell, commandPalette, dialogService, draftGuard, deviceTrust, offlineCache, pwaManager, rbacEngine, sessionGuard, modalManager, shortcuts
│   │   ├── src/modules/                  # Módulos lazy por rota (escolas/, calendario/, papiro/, pss/, inventario/, painelExecutivoGabinete, onboardingSetorial, pipelineTelemetria, ...)
│   │   ├── src/services/                 # gasApi.ts e supabaseClient.ts
│   │   ├── src/styles/                   # 13 parciais modulares (01-tokens.css .. 13-responsive-modules.css) + estilos de onda
│   │   ├── src/templates/                # Templates HTML modulares de páginas e modais
│   │   └── e2e/                          # 8 specs E2E Playwright (onda15, onda16, auth-device-trust, oficios-portarias, diario-oficial, inventario-pss, onda21-pwa-gabinete, a11y-wcag)
│   ├── supabase/
│   │   ├── migrations/                   # 58 migrations SQL canônicas (001–058)
│   │   └── functions/                    # Edge Functions Deno (gas-gateway, device-trust, ...)
│   └── engines/                          # fogo_de_prometheus/ e papiro_de_cadmo/
├── tests/                                # Suíte automatizada (38 módulos M1–M38)
├── 5_manuais_instalacao/guia_implantacao_multi_setor.md # Roteiro de implantação dos 9 setores SMEB
├── sync_mirrors.py                       # Propagação atômica para espelhos
├── .gitignore                            # Bloqueio permanente de módulos obsoletos e segredos
└── README.md                             # Documentação oficial de arquitetura e governança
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

Toda a lógica operacional reside de forma unificada em `hub_webapp/` e na interface SPA.

---

## 5. Bateria de Testes Automatizados & Quality Gate

```bash
# 1. Auditoria, Lint Biome, TypeScript, Unitários Vitest, Build, Budget e E2E Playwright + WCAG 2.2 AA
cd Olympos/2_github_pages_actions/frontend_spa
npm audit --omit=dev --audit-level=high
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
npm run check:budget
npm run test:e2e

# 2. Sincronização de espelhos e suíte global M1–M38
python Olympos/sync_mirrors.py
python Olympos/tests/run_all_tests.py
```

### Critérios de Aceite do Quality Gate (`V6.1`):
- **100% de Aprovação:** `38/38` módulos (`M1–M38`) + `32/32` unitários Vitest (`11` suítes) + `33/33` testes E2E Playwright (incluindo `@axe-core/playwright` WCAG 2.2 AA sem violações críticas ou sérias) + `0` erros Biome Lint / TypeScript estrito (`allowJs: false`) + `0` vulnerabilidades altas/críticas em produção.
- **Orçamentos de Performance Vite:** `dist/index.html <= 25.600 B` e bundle inicial `main-*.js <= 122.880 B` gzip.
- **Auditoria Estática de Segurança & UX:** Varredura contra segredos/tokens, CPFs desmascarados, diálogos nativos bloqueantes (`alert`/`confirm`/`prompt`) e jargões internos de desenvolvimento.
- **Validação de Sintaxe & SQL:** Checagem V8 de scripts JS/GAS, parsing PostgreSQL via `sqlglot` e testes criptográficos ECDSA P-256 / Step-Up MFA em Node.

---

## 6. Segurança, Privacidade e Conformidade com a LGPD

- **Zero Credenciais no Código-Fonte:** Nenhuma chave privada, token `service_role` ou credencial de serviço é versionada. Segredos são injetados exclusivamente em tempo de execução via **GitHub Secrets** (`SUPABASE_URL`, `SUPABASE_KEY`, `GEMINI_API_KEY`, `GAS_WEBHOOK_URL`, `CARTO_API_KEY`, `OLYMPOS_SECRET_TOKEN`) ou **Google Apps Script ScriptProperties**.
- **Integração Geoespacial MapLibre GL JS + Carto (`CARTO_API_KEY`):** Injetada em tempo de build no workflow `.github/workflows/deploy_pages.yml` (`window.OlymposCarto`), autenticando os estilos vetoriais nos mapas de Escolas e Permutas.
- **Princípio do Menor Privilégio (PoLP) & Cofre LGPD:** A SPA utiliza apenas a chave pública anônima com políticas RLS granulares; a revelação de dados pessoais cifrados (`pgcrypto`) exige **Step-Up 2FA (`aal2`)**, justificativa formal e registro imutável em `audit_logs`.
- **Privacidade Operacional de E-mails:** Notificações automáticas de chamados são restritas ao protocolo inicial com previsão de SLA, evitando ruído operacional no encerramento de tarefas.
