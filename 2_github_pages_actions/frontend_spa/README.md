# Hub Olympos V6.1 — Frontend SPA (TypeScript Estrito + PWA Offline-First + GitHub Pages)

Interface web moderna, responsiva e modular do **Hub Olympos** da Secretaria Municipal de Educação Básica (SMEB) de Ceará-Mirim/RN, escrita em **TypeScript 100% estrito** (`allowJs: false`, `noUnusedLocals: true`, `noUnusedParameters: true`), empacotada com **Vite + Code Splitting**, auditada com **Vitest**, **Biome**, **Playwright E2E** e **`@axe-core/playwright` (WCAG 2.2 AA)**, folha de estilos modular em **13 parciais CSS (`src/styles/`)** + parciais de recursos e **PWA `v6.1.0`** com cache offline Zero-PII.

---

## 🏛️ Arquitetura do Sistema

```
                   ┌────────────────────────────────────────┐
                   │    Frontend Estático (GitHub Pages)    │
                   │ HTML5 + CSS Modular + TypeScript Strict│
                   └──────────────────┬─────────────────────┘
                                      │
                   Requisições JSON   │ (POST via text/plain
                     Sem Preflight    │  sem bloqueio CORS)
                                      ▼
                   ┌────────────────────────────────────────┐
                   │       Backend Serverless (GAS)         │
                   │    doPost() Gateway + SHA-256 Auth     │
                   └──────┬──────────────────────────┬──────┘
                          │                          │
              Operações   │              Automação   │ Gatilho
              em Lote     │              Contínua    │ de Scraping
                          ▼                          ▼
               ┌─────────────────────┐    ┌─────────────────────┐
               │    Google Drive /   │    │   GitHub Actions    │
               │ Google Sheets (SMEB)│    │ Fogo de Prometheus  │
               │  Documentos & Lotes │    │   Papiro de Cadmo   │
               └─────────────────────┘    └─────────────────────┘
```

---

## ✨ Recursos da Versão 2.0

1. **Paleta Harmônica 60-30-10:**
   - **60% Dominante:** Telas limpas, fundos neutros (`#f8fafc` / `#ffffff`) ou escuros profundos (`#0f172a` / `#1e293b`).
   - **30% Estrutural:** Azul-marinho institucional (`#1e293b` / `#334155`) para topbars, cartões e botões primários.
   - **10% Destaque:** Ouro solar potiguar (`#d97706` / `#f59e0b`) para botões de ação e contadores vitais.
2. **Modo Escuro Completo:** Alternância suave com persistência via `localStorage` e suporte ao padrão do sistema operacional.
3. **Identidade Visual por Persona:** Ícones SVG personalizados para cada uma das 17 personas do ecossistema SMEB.
4. **Sem IDs Técnicos Expostos:** Nomes claros de documentos, planilhas e pastas com botões diretos de "Abrir no Drive ↗".
5. **Autenticação Integrada (Login):** Autenticação por usuário e senha com hash SHA-256 + salt e permissões baseadas em função (Gabinete, RH, Pedagógico, Jurídico).
6. **Cadastro Direto de Licenças no Hub:** Inserção de servidores diretamente na planilha de Licenças com cálculo automático da data de término e geração imediata opcional.
7. **Detecção e Exibição de Links em Lotes:** Quando um lote de portarias ou certificados conclui, os links diretos para cada arquivo gerado são exibidos com botão de cópia com 1 clique.
8. **Busca Global Multi-Ano Recursiva:** Busca fonética/tokenizada varrendo pastas ativas de 2026 e acervos de 2025.

---

## 🚀 Como Publicar nas 2 Frentes Unificadas (GitHub Monorepo + GAS)

### Opção 1 (Recomendada): Monorepo Unificado do Hub Olympos
Na raiz do projeto (`Projetos Bases/`), a pasta `.github/workflows/` já integra as três automações sem expor códigos Python/GAS no site público:
- `deploy-hub-pages.yml` — Publica **exclusivamente** a pasta `hub-olympos-frontend/` no GitHub Pages.
- `fogo_prometheus_cron.yml` — Executa o coletor diário FEMURN (`23:00 BRT` / `0 2 * * 1-5` UTC, com fallback dia seguinte → data atual) e envia para o receptor único no GAS (`hub-olympos-webapp`).
- `papiro_cadmo_mensal.yml` — Executa o ETL mensal dos 16 portais potiguares (todo dia 12 às `03:00 UTC`).

### Opção 2: Repositório Dedicado Apenas ao Frontend
1. Caso versionado isoladamente a partir de `hub-olympos-frontend/`, acesse **Settings > Pages > Source: GitHub Actions**.
2. A action `hub-olympos-frontend/.github/workflows/deploy-pages.yml` publicará a interface automaticamente no push da branch `main`.

---

## 🔌 Conexão com o Backend Google Apps Script

O frontend se comunica via requisições POST para a URL do Web App do Google Apps Script.

1. No editor do projeto GAS (`hub-olympos-webapp`), clique em **Implantar > Nova Implantação**.
2. Selecione o tipo **Aplicativo da Web**:
   - **Executar como:** *Eu (seu e-mail de administrador)*
   - **Quem pode acessar:** *Qualquer pessoa*
3. Copie a **URL do Aplicativo da Web** gerada (terminada em `/exec`).
4. Abra a interface do frontend no navegador, clique no ícone de engrenagem **⚙️** no canto superior direito e cole a URL.
5. Clique em **Testar Conexão** e depois em **Salvar URL**.

---

## 🔒 Autenticação e Perfis RBAC (Supabase Auth)

A autenticação é gerenciada nativamente pelo **Supabase Auth** com controle de acesso baseado em funções (RBAC):

| Perfil RBAC | Setor / Domínio | Acesso Permitido |
| :--- | :--- | :--- |
| `ADMIN_GABINETE` | Gabinete do Secretário | Acesso total a todas as abas, memórias e auditoria |
| `RH_COMISSAO` | Setor Pessoal / RH | Visão Geral, Portarias, Licenças e Servidores |
| `PEDAGOGICO_EVENTOS` | Coordenação Pedagógica | Visão Geral, Certificados, Declarações e Eventos |
| `JURIDICO` | Assessoria Jurídica | Visão Geral, Pareceres, Licenças e Auditoria Legal |

*Nota de Segurança: O sistema não armazena nem utiliza senhas fixas em texto claro. Novos usuários e credenciais são provisionados via Supabase Auth.*

---

## 📁 Estrutura de Arquivos Modular (`V6.1`)

```
hub-olympos-frontend/
├── index.html                    # Shell SPA leve (<= 25.6 kB) + PWA v6.1.0
├── styles.css                    # Manifesto @import para os 13 parciais CSS
├── tsconfig.json                 # strict: true, allowJs: false, noUnusedLocals/Parameters: true
├── vite.config.ts                # Empacotamento Vite com code splitting
├── vitest.config.ts              # Configuração Vitest + happy-dom (unitários TS)
├── biome.json                    # Linter estático Biome para src/ e e2e/
├── playwright.config.ts          # Configuração E2E Chromium + auditoria WCAG 2.2 AA
├── scripts/check_bundle_budget.mjs # Verificador automático de orçamento (HTML/JS gzip/SW)
├── sw.js / manifest.json         # Service Worker (olympos-shell-v6.1.0, SKIP_WAITING) & 4 shortcuts
├── e2e/                          # Suíte Playwright real (>= 25 testes + a11y WCAG 2.2 AA)
├── src/
│   ├── main.ts                   # Bootstrap TypeScript da SPA + pwaManager
│   ├── services/                 # gasApi.ts, supabaseClient.ts
│   ├── core/                     # appController, authBootstrap, navigationShell, commandPalette, dialogService, draftGuard, deviceTrust, offlineCache, pwaManager, rbacEngine, sessionGuard, slaEngine
│   ├── data/                     # Catalogação de escolas, memórias Docs, permutas vigentes e fallback Zero-PII
│   ├── modules/                  # Módulos lazy por rota (escolas/, calendario/, papiro/, pss/, inventario/, painelExecutivoGabinete, onboardingSetorial, diarios, oficios, portarias, ...)
│   ├── styles/                   # 01-tokens.css .. 13-responsive-modules.css + estilos de recurso (onda21.css)
│   ├── templates/                # Páginas HTML (pages/) e modais sob demanda (modals/)
│   └── types/                    # database.types.ts, global.d.ts, olympos.ts
└── README.md                     # Documentação e instruções de implantação
```
