# Hub Olympos V7.1.0 — Frontend SPA & Dual-PWA (`/transporte/`)

Interface web modular do **Hub Olympos** da Secretaria Municipal de Educação Básica (SMEB) de Ceará-Mirim/RN, escrita em **TypeScript 100% estrito** (`allowJs: false`, `noUnusedLocals: true`, `noUnusedParameters: true`), empacotada com **Vite + Code Splitting (Dual-Entry Backoffice + Portal `/transporte/`)**, auditada com **Modern Web Guidance (`legacy-scan = 0 findings`)**, **Vitest** (`35` suítes / `111` testes), **Biome** (`214` arquivos), **Playwright E2E** (`25` specs / `84` testes) e **`@axe-core/playwright` (WCAG 2.2 AA)**, folha de estilos modular (`29` arquivos em `src/styles/`), Web Components nativos (`src/components/`), **UI5 Web Components v2 *lazy*** e **Dual-PWA `v7.0.0`** (`olympos-shell-v7.0.0` e `olympos-transporte-v7.0.0`).

---

## 🏛️ Arquitetura do Sistema

```
                   ┌───────────────────────────────────────────────┐
                   │   Frontend Estático + Dual-PWA (GitHub Pages) │
                   │   SPA Backoffice (/) + Portal /transporte/    │
                   │   TS Strict + Web Components + UI5 Lazy       │
                   └──────────────┬────────────────────────┬───────┘
                                  │                        │
               HTTPS REST /       │                        │ Gateway HMAC /
               Realtime / VAPID   │                        │ GAS WebApp
                                  ▼                        ▼
                   ┌─────────────────────────┐  ┌─────────────────────────┐
                   │ Supabase (PostgreSQL +  │  │ Backend Serverless (GAS)│
                   │  12 Edge Functions)     │  │  doPost() + Drive Sync  │
                   └─────────────────────────┘  └──────────┬──────────────┘
                                                           │
                                                           ▼
                                                ┌─────────────────────────┐
                                                │ Google Workspace &      │
                                                │ GitHub Actions (ETL/CI) │
                                                └─────────────────────────┘
```

---

## ✨ Recursos Consolidados (`V6.1` → `V7.1.0 / Ondas 20–41 & F1–F12`)

1. **Design System 60-30-10 & Temas Sincronizados:** Claro (*Scientific Daylight* `#F8F9FA`), Escuro (*Obsidian Void* `#0B0D12`) e **Alto Contraste WCAG 2.2 AA/AAA**, sincronizados automaticamente com os temas Horizon (`sap_horizon`, `sap_horizon_dark`, `sap_horizon_hcb`) em `src/core/ui5Bridge.ts`.
2. **UI Modular Lazy & Web Components (`Ondas 23–25`):**
   - Web Components nativos (`src/components/`: `<olympos-calendar>`, `<olympos-datepicker>`, `<olympos-toast-stack>`, `<olympos-copy-chip>`, `<olympos-dropzone>`), **Vanilla Calendar Pro** (`203` dias LDB), **SortableJS**, **Chart.js**, **Floating UI**, **Tom Select**, **Maska** e **GLightbox**.
   - **UI5 Web Components v2 sob demanda** em chunks acíclicos (`vendor-ui5-core`, `vendor-ui5-fiori`): `<ui5-tabcontainer>` com as **7 sub-abas de Ajustes** (`#configuracoes`), `<ui5-timeline>`, `<ui5-wizard>`, `<ui5-multi-combobox>` e `<ui5-illustrated-message>`.
3. **Cibersegurança & Console Hardening (`Onda 24 / V6.4.0`):** Aviso Anti-Self-XSS, redação automática de JWTs/segredos/PII no console (`consoleSecurity.ts`), `safeUrl.ts`, remoção de credenciais/tokens das globais `window`, congelamento de objetos globais, clones defensivos RBAC/Sessão e zero `onclick=` inline ou `sourcemap` em produção.
4. **Memórias SSOT Supabase & Onboarding Setorial (`Ondas 21–22`):** Central Executiva do Gabinete (Boletim PDF `pdf-lib`), snapshots offline Zero-PII (`offlineCache.ts`), Memórias Operacionais SSOT no Supabase com espelhamento append-only e guias dos setores.
5. **Transporte Escolar & Universitário Completo (`Ondas 26–32 / V6.6.0 → V7.0.0`):**
   - **Backoffice (`#transporte`, `src/modules/transporte/`):** Gestão de semestres, Mesa de Auditoria estritamente humana (zero OCR/IA) com visualizador seguro HMAC no Drive e `10` templates pré-prontos, moderação do mural, catálogo de rotas/paradas MapLibre, geração nativa de PDF/carteirinha (`7` combinações de turno, zero Google Slides), governança LGPD (portabilidade e anonimização) e importação histórica **System Maestro V12** com *Dry-Run*.
   - **Portal Dual-PWA Público (`/transporte/`, `src/portal-transporte/`):** Inscrição, renovação e substituição documental, *Minha Carteirinha* digital offline, rotas disponíveis, mural moderado offline, **Cartório Digital Zero-PII (`?validar=`)**, leitor **Fiscal QR offline** com sync idempotente e notificações **Web Push VAPID W3C** em `transporte/sw.js` (sem módulo de motorista, sem SOS, sem GPS em tempo real e sem FCM).
6. **Modernização Web Nativa, Responsividade & Produtividade (`Ondas F1–F12 / V7.1.0`):**
   - **Plataforma Nativa (`F1–F8`):** `37` modais em `<dialog>` nativo no Top Layer (`modalManager.ts` / `dialogService.ts`), toasts `popover="manual"`, **View Transitions API** (`viewTransition.ts`), switches nativos (`role="switch"`), validação acessível (`formValidationA11y.ts`), `fetchTimeout.ts` e `tableStandard.ts` com `0 findings` no `modern-web-guidance legacy-scan`.
   - **Responsividade Intrínseca (`F9`):** Container Queries (`@container modal-card` / `surface-card`), grids fluidos `.form-grid-2` / `.form-grid-3` e `.modal-body-scroll`, sombras CSS em tabelas roláveis e filtros retráteis mobile no Diário Oficial.
   - **Produtividade no Hub (`F10–F11`):** **Command Palette 2.0** (`Ctrl+K` com categorias e histórico Zero-PII), envio rápido `Ctrl+Enter` (com exclusão de ações destrutivas), **Densidade Compacta** restrita a `@media (pointer: fine)`, `DraftGuard` expandido com strip *Retomar rascunhos* na Visão Geral, `filterState.ts` + `uiStates.ts` (chips removíveis, persistência limpa no logout, empty states acionáveis, `setButtonBusy` e `<olympos-copy-chip>` nas 5 telas de consulta).
   - **UX Mobile de Campo no `/transporte/` (`F12`):** Abas horizontais `scroll-snap` (`<= 640px`), barra sticky no wizard de inscrição, progresso de anexos na Etapa 4, **Modo Embarque QR** com alto contraste e rolagem automática no Fiscal QR em `<= 480px`, validados em matriz `320px–1440px`.

---

## 🚀 Como Publicar & Validar (GitHub Monorepo + Dual-PWA)

### Pipeline Unificado (`deploy_pages.yml` e `e2e_playwright.yml`)
- **`deploy_pages.yml`** executa `npm audit --omit=dev --audit-level=high`, `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run build`, `npm run check:budget` e publica no GitHub Pages.
- Após o deploy, `npm run test:e2e:pages` confere a revisão e os hashes publicados, abre o Portal do Transporte pelo Hub e verifica os bloqueios de acesso sem sessão no Supabase. O teste também abre a tela de PIN sem solicitar envio. A execução local do comando usa a URL pública e requer Chromium do Playwright ou o Chrome já instalado.
- **`e2e_playwright.yml`** valida a suíte Playwright completa com Chromium contra `vite preview` + auditoria **`@axe-core/playwright` (WCAG 2.2 AA)** no Backoffice e no Portal `/transporte/`.
- **Coleta Diária FEMURN (`fogo_prometheus_cron.yml`):** Coletor automático integrado ao webhook do GAS (`hub-olympos-webapp`, originalmente planejado na janela noturna das `23:00 BRT` e operando em redundância com disparo pontual do GAS sem fila).

```bash
npm audit --omit=dev --audit-level=high
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
npm run check:budget
npm run test:e2e
```

---

## 🔒 Autenticação e Perfis RBAC (Supabase Auth)

A autenticação no backoffice é gerenciada nativamente pelo **Supabase Auth** com matriz RBAC dinâmica (`rbacEngine.ts`: `10` setores e `56` permissões catalogadas, além do login de campo/fiscal isolado via `transporte-auth`):

| Perfil / Setor RBAC | Domínio | Acesso Permitido |
| :--- | :--- | :--- |
| `MODERADOR` / `ADMIN_GABINETE` | Moderação & Gabinete | Acesso pleno a expediente, ajustes, memórias, portarias, auditoria e governança LGPD (anonimização exclusiva `MODERADOR`) |
| `RH_COMISSAO` | Setor Pessoal / RH | Visão Geral, Portarias, Licenças, PSS e Servidores |
| `PEDAGOGICO_EVENTOS` | Coordenação Pedagógica | Visão Geral, Certificados, Declarações, Eventos, Escolas e Inventário |
| `JURIDICO` | Assessoria Jurídica | Visão Geral, Pareceres, Ofícios, PSS e Consultas Legais |
| `TRANSPORTE_ESCOLAR` | Transporte Escolar & Universitário | Backoffice `#transporte`, Mesa de Auditoria, Rotas, Mural, Templates e Importação Maestro |

*Nota de Segurança: O sistema não armazena nem utiliza senhas fixas em texto claro. Novos usuários e credenciais são provisionados via Supabase Auth.*

---

## 📁 Estrutura de Arquivos Modular (`V7.1.0`)

```
hub-olympos-frontend/
├── index.html                           # Shell SPA principal (<= 25.6 kB) + PWA v7.0.0
├── styles.css                           # Manifesto @import modular
├── transporte/                          # Portal Público & Fiscal Dual-PWA isolado (/transporte/)
│   ├── index.html                       # Shell dedicado Dual-PWA (<= 25.6 kB)
│   ├── manifest.json                    # Manifest Transporte SMEB (v7.0.0)
│   └── sw.js                            # Service Worker isolado (olympos-transporte-v7.0.0 + Web Push VAPID)
├── tsconfig.json                        # strict: true, allowJs: false, noUnusedLocals/Parameters: true
├── vite.config.ts                       # Code splitting dual-entry + chunks UI5/vendor acíclicos
├── vitest.config.ts                     # Vitest + happy-dom (35 suítes / 111 testes)
├── biome.json                           # Linter estático Biome para src/ e e2e/ (214 arquivos)
├── playwright.config.ts                 # Playwright Chromium E2E + @axe-core/playwright WCAG 2.2 AA
├── scripts/check_bundle_budget.mjs      # Verificador Dual-PWA (HTML <= 25.6 kB, main <= 122.88 kB, portal <= 90 kB gzip)
├── sw.js / manifest.json                # Service Worker principal (olympos-shell-v7.0.0) & 4 shortcuts
├── e2e/                                 # 25 specs E2E (84 testes, incluindo ondas F1–F12 multi-viewport)
├── src/
│   ├── main.ts                          # Bootstrap SPA + consoleSecurity + pwaManager
│   ├── components/                      # Web Components nativos (<olympos-*>)
│   ├── core/                            # appController, authBootstrap, commandPalette, filterState, uiStates, shortcuts, draftGuard, deviceTrust, ui5Bridge, rbacEngine, ...
│   ├── data/                            # Catalogação de escolas, memórias Docs, permutas vigentes e fallbacks Zero-PII
│   ├── modules/                         # Módulos lazy por rota (transporte/, escolas/, calendario/, papiro/, pss/, inventario/, configuracoes, ...)
│   ├── portal-transporte/               # Código do Dual-PWA /transporte/ (main, portalApi, cpfUtils, portal.css)
│   ├── shared/transporte/               # Motores compartilhados (carteira, cartorioFiscal, muralRotas, comunicacaoTemplates, maestroMigracao)
│   ├── services/                        # gasApi.ts, supabaseClient.ts
│   ├── styles/                          # 29 arquivos CSS modulares (tokens, layout, ondas e transporte)
│   ├── templates/                       # Páginas HTML (pages/) e modais sob demanda (modals/)
│   └── types/                           # database.types.ts, global.d.ts, olympos.ts
└── README.md                            # Documentação técnica do frontend SPA & Dual-PWA
```
