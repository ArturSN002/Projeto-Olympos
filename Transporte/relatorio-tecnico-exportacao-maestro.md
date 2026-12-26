# Exportação da arquitetura do Maestro

Este relatório descreve a cópia local de **System Maestro V12** e o contrato necessário para reimplementar seus fluxos em outro projeto. A pasta **Transporte** reúne o mapa de toda a arquitetura do Maestro, incluindo inscrição, carteira, auditoria e processos administrativos.

O [catálogo de funções](catalogo-funcoes-maestro.csv) registra **2.450 funções e manipuladores**. A verificação abrangeu **117 arquivos de código e configuração**. Cada entrada indica a localização no código, o que a função faz, o que a aciona, suas entradas e saídas, as dependências observadas, os efeitos, o tratamento local de falhas e o destino proposto.

## Distribuição por destino

| Grupo | Destino | Entradas |
| --- | --- | ---: |
| Frontend | GitHub Pages + Vanilla TypeScript | 1.247 |
| Backend | Google Apps Script | 114 |
| Backend | Google Apps Script (HtmlService) | 82 |
| Backend | Supabase Edge Functions | 667 |
| Backend | GitHub Actions | 94 |
| Banco de dados | Supabase (PostgreSQL) | 246 |

O destino corresponde à responsabilidade principal da função. Uma rotina que hoje valida a requisição, grava o registro e abre um arquivo no Drive pode ser reimplementada por uma Edge Function que chama o PostgreSQL e delega a leitura do arquivo ao GAS. Funções de conversão específicas do Firestore devem ser substituídas pelo contrato identificado na linha do catálogo e nas tabelas de dados deste relatório.

## Base do inventário

- **Repositório principal:** `39e5ecd19afb2f90ef2b8c8ec76fe148579988ba`. **Repositório do portal:** `c638eda90569ea237744ad0a353ec83fb2bcabf7`. Foram lidos os bytes da cópia de trabalho, incluindo alterações locais e arquivos ainda sem commit, como o GAS reorganizado, o backend TypeScript e as regras e índices do Firestore.
- **Identificação da fonte:** `e766daf5b8298ef00b295980e38b60a4596811968d270118a191ed9ec787eb7b` é o SHA-256 da lista ordenada de caminhos e hashes dos arquivos analisados. O [apêndice de cobertura](#apêndice-a--cobertura-por-arquivo) registra as contagens e o prefixo do hash de cada arquivo. A versão implantada permanece por conferir.
- **Unidade de catalogação:** declarações, métodos, construtores, getters, setters, expressões de função, callbacks e manipuladores HTML inline. A contagem inclui eventos em atributos estáticos de templates JavaScript. As funções de teste servem de evidência de comportamento. O inventário usa a fonte autoral e as rotinas legadas presentes no código local. Cópias de compilação e prévias, dependências de terceiros e scripts exclusivos de QA ficam fora da contagem.
- **Leitura do CSV:** UTF-8 com BOM, delimitador vírgula e campos delimitados por aspas. Filtre por `grupo`, `destino` ou `dominio`. `id` combina arquivo, linha e coluna na cópia de trabalho. `linha_final` delimita o corpo. Para funções anônimas, o campo `funcao` mostra o escopo e o registro do callback quando identificável.
- **Força da evidência:** chamadas e acessos no CSV são referências estáticas ao código. Um nome declarado dinamicamente, um gatilho instalado e uma importação entre projetos podem depender de configuração externa. A coluna `situacao_local` diferencia vínculos visíveis, uso por confirmar, legado explícito e rotinas de migração. Declarações homônimas conservam entradas com localizações próprias.

| Origem | Entradas | Manipuladores HTML | Funções anônimas ou aninhadas fora de atributos HTML |
| --- | ---: | ---: | ---: |
| Cloud Functions | 457 | 0 | 75 |
| GAS ponte | 38 | 0 | 0 |
| GAS núcleo | 708 | 24 | 150 |
| Portal | 1.247 | 215 | 572 |

## Arquitetura atual

| Camada | Componentes locais | Papel observado |
| --- | --- | --- |
| Portal | `GitHub/System_Maestro/index.html`, `_includes/js`, `app.js`, `sw.js` | Site Jekyll que monta o bundle JavaScript e a PWA. Mantém sessões e contexto no cliente, carteira e dados offline, inscrição, consulta, fiscalização, logística, auditoria e painéis administrativos. |
| Roteamento | `GitHub/System_Maestro/_includes/js/api_auth.js`, `functions/src/index.ts`, `GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs` | `apiCall` resolve o destino por ação, ambiente e configuração. A lista local contém 34 ações tratadas como migradas para Cloud Functions e 20 ações com comunicação congelada. Há entradas HTTP de saúde e API, além do roteador GAS. A [matriz de ações](#apêndice-b--ações-visíveis-no-código) lista as evidências por origem. |
| Backend TypeScript | `functions/src` | Firebase Cloud Functions com Firebase Admin SDK. Expõe roteamento HTTP, autenticação e permissões, regras de domínio, fila de validação e adaptadores Firestore. Os módulos em `files` fornecem contratos de arquivo, armazenamento local de teste e ponte GAS. |
| Google Workspace | `GAS/System_Maestro_Backend/cliente_ponte.gs`, `GAS/System_Maestro_Backend/MaestroCore` | Ponte instalada no cliente, gatilhos, menus, sidebars, planilhas, Drive, Slides, emissão de documentos e serviços históricos. Alguns processos ainda combinam lógica de negócio, acesso ao Firestore e operações Workspace no mesmo arquivo. |
| Dados | `firestore.rules`, `firestore.indexes.json`, implementações `firestore.ts`, `FirestoreHelper.gs` | O arquivo de regras local nega leitura e escrita direta no Firestore, e o arquivo de índices local contém listas vazias. Os serviços operam por gateways e APIs. Há registros por cliente no Firestore e arquivos históricos no Drive. |

### Fluxos e fronteiras propostos

```mermaid
flowchart LR
    P["Portal em TypeScript · GitHub Pages"] --> E["API síncrona · Supabase Edge Functions"]
    P --> R["Data API / RPC autorizada"]
    E --> R
    R --> D["PostgreSQL · Supabase"]
    E --> S["Storage privado · Supabase"]
    E --> G["GAS · recursos do Workspace"]
    D --> J["Fila e estado dos trabalhos"]
    A["Executor de lotes · GitHub Actions"] --> J
    A --> G
    A --> S
```

O browser monta telas, coleta entradas e trata cache, navegação e respostas. O dado autenticado segue o vínculo de instituição da sessão. As operações estritamente relacionais, como reservar uma vaga, podem ser chamadas por uma RPC autenticada. Um endpoint com validações HTTP, integração externa ou segredo de servidor usa Edge Functions quando necessário. GitHub Actions recebe o trabalho assíncrono, enquanto o GAS executa trechos que dependem de conta, arquivo, evento ou API do Workspace. [Funções PostgreSQL](https://supabase.com/docs/guides/database/functions) · [Supabase Edge Functions](https://supabase.com/docs/guides/functions) · [Disparo de workflows](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)

| Interface | Entrada e identidade | Saída e regra de falha |
| --- | --- | --- |
| Portal → Edge/RPC | Ação ou RPC estável, corpo validado, sessão quando exigida, contexto de instituição previamente autorizado e identificador da requisição. | Preservar os resultados, códigos de domínio e estados HTTP que o portal usa durante a transição. Falha de autorização termina a operação antes da gravação. |
| Edge → PostgreSQL | Dados normalizados, identidade verificada e operação de domínio. Restringir execução da RPC e assegurar a instituição nas chaves e consultas. | Resultado atômico para operações que combinam dados e auditoria. Uma violação de unicidade se torna o erro de domínio esperado pelo cliente. |
| Edge/Actions → GAS | Operação Workspace permitida, referência opaca do recurso, instituição autorizada, prazo e chave de repetição quando houver efeito. Validar identidade do chamador e escopo da conta executora. | Resultado com referência do arquivo ou estado do trecho. Distinguir erro permanente, alvo ausente e falha temporária por cota ou indisponibilidade. |
| Edge → fila → Actions | A solicitação autorizada cria o trabalho no PostgreSQL. Workflow agendado ou disparo autorizado inicia a busca de pendências. Usar identificadores opacos no GitHub e reservar cada item por prazo e executor. | A interface recebe protocolo ou estado. O executor confirma resultado se ainda detiver a reserva. Tentativas e retomadas conservam a identidade da operação. |
| Portal/Edge → Storage | Bucket privado e caminho por instituição ou documento. Emitir acesso restrito e temporário após verificar a titularidade e o tipo de operação. | Referência de arquivo associada ao registro. Upload parcial e metadados aguardando binário têm estado próprio e seguem reconciliação. [Controle de acesso do Storage](https://supabase.com/docs/guides/storage/security/access-control) |

## Mapa funcional para reimplementação

| Domínio | Evidência local | Comportamento a preservar e destino |
| --- | --- | --- |
| Inicialização e PWA | `main_core.js`, `data_layer.js`, `sw.js`, `index.html` | Portar para Frontend TypeScript o bootstrap, navegação, instalação, manifesto, dados offline e fila que de fato participam do fluxo. Escopar worker, caches e armazenamento ao módulo. Homologar atualização com outra aplicação já instalada na mesma origem. |
| Identidade, carteira e moderação | `api_auth.js`, `carteira.js`, `core/auth.ts`, `serviceAuthIAM.gs` | O portal usa a sessão autorizada do anfitrião. Mapear estudante, fiscal, guia, motorista, moderador e administração por instituição antes de substituir autenticação Firebase e sessões legadas. Retomar carteira com contrato explícito de expiração e escopo offline. |
| Inscrição, renovação e resgate | `inscricao.js`, `consulta.js`, `public/routes.ts`, `public/firestore.ts`, `serviceInscricao.gs` | Edge para validação de contrato, autorização e resposta. Banco para chave única por estudante e semestre, histórico e gravação consistente de cadastro e solicitações. GAS para arquivo ou modelo que ainda reside no Workspace. A validação do navegador serve como feedback inicial e a do servidor decide a gravação. |
| Consulta pública, QR e fiscalização | `consulta.js`, `admin_fiscal.js`, `public/routes.ts`, `serviceFiscal.gs` | Tela e câmera no frontend. Endpoint público estreito com validação, limitação de frequência e saída mínima. Fiscalização autenticada com permissão própria, leitura de histórico estritamente necessário e suporte aos identificadores de documentos antigos durante a transição. |
| Semestres, auditoria e painel | `admin_semestres.js`, `admin_dashboard.js`, `operacao.js`, módulos `semestres`, `dashboard` e `auditoria` | Definição do período atual e alteração de estado com auditoria transacional. Métricas usam instituição, período e população equivalentes. Manter dimensões de situação de cadastro, documento e atividade sem colapsar estados legados distintos. |
| Viagens, check-in e GPS | `mobilidade.js`, `logisticaMural/routes.ts`, `logisticaMural/firestore.ts`, `serviceLogistics_*.gs` | Frontend mantém feedback interativo, GPS e radar. Edge ou RPC aplica permissões, valida posição e contrato de retorno. PostgreSQL aplica consistência de lotação, check-in e vínculo do guia com a viagem. A visibilidade da posição atual depende do papel e da viagem. |
| Mural e votos | `mobilidade.js`, `logisticaMural`, `serviceCommunity.gs` | Preservar estados de publicação, moderação, janelas do mural e elegibilidade da votação. O banco impede votos repetidos pelo mesmo usuário. A interface mantém os resultados que aparecem em cada papel. |
| Motores, OCR e emissão | `operacao.js`, módulos `motores` e `jobs`, `serviceOCR.gs`, `serviceDocs.gs` | O endpoint curto opera consulta, confirmação manual e simulação. GitHub Actions processa itens e reconcilia falhas. GAS abre arquivos e aplica modelos Slides/Drive. Estado de motor, reservas, resultado por documento e observabilidade persistem no Supabase. |
| E-mail, OTP, push e parecer | `api_auth.js`, `comunicacao/guard.ts`, `comunicacao/mockSender.ts`, `servicePush.gs`, `_LegadoserviceEmails.gs` | Preservar os bloqueios por padrão e o transporte simulado nos testes. Separar decisão de autorização, enfileiramento e entrega. Backends de envio real e gatilhos legados dependem da configuração aprovada do anfitrião antes de qualquer ativação. |
| Privacidade e rotinas operacionais | `serviceLGPD.gs`, `MigrationService.gs`, `MigrationStudents.gs`, `FirestoreHelper.gs` | Edge autoriza solicitação do titular. Banco mantém registro e estado de execução. Actions realiza lotes de retenção e migração. GAS executa o trecho de Drive ou Sheets. Tratar arquivos e cópias vinculados ao mesmo titular no fluxo de anonimização e reconciliação. |

### Check-in com vaga concorrente

1. `confirmarEmbarque` chama `realizarCheckInOnibus` e aguarda a confirmação para atualizar a tela. Encaminhar a sessão verificada e a viagem ao backend interativo.
2. Antes da gravação, confirmar a instituição, o vínculo da sessão e a viagem autorizada. A operação PostgreSQL verifica existência, repetição, disponibilidade e capacidade dentro da transação, como faz o gateway Firestore local.
3. Registrar embarque e atualização de ocupação juntos. Duas sessões disputando uma única vaga devem produzir uma confirmação e um resultado de lotação. Uma nova tentativa do mesmo estudante precisa respeitar o resultado de duplicidade e a regra de ida e volta definida a partir da origem. [Portal](<../System Maestro V12/GitHub/System_Maestro/_includes/js/mobilidade.js#L491>) · [Gateway](<../System Maestro V12/functions/src/logisticaMural/firestore.ts#L257>)

### Inscrição e anexo privado

1. A operação autorizada normaliza entradas e cria uma referência por tentativa, com chave de repetição. Valida extensão, tipo de conteúdo e campos obrigatórios antes de confirmar a inscrição.
2. O backend verifica o objeto salvo, grava metadados e associa cadastro, semestre e evidência de auditoria quando aplicável. Na origem há caminhos `PENDENTE_GAS_BRIDGE` e `METADATA_ONLY_GAS_BRIDGE`. Preservar a diferença entre metadados recebidos e binário confirmado.
3. Reconcilie objetos órfãos ou incompletos, mantendo o protocolo da tentativa. Para documentos históricos no Drive, a ponte GAS registra a origem e devolve somente o recurso permitido. A fiscalização e a secretaria exercitam acesso ao documento certo após a migração. [Rotas públicas](<../System Maestro V12/functions/src/public/routes.ts#L211>) · [Adaptador GAS](<../System Maestro V12/functions/src/files/gasBridgeGateway.ts>)

### Lote de OCR e emissão documental

1. O operador solicita processamento. O endpoint aplica controles de ambiente, autorização e confirmação. A simulação indica o que seria processado e preserva a fila e o estado dos documentos.
2. O executor reserva trabalhos elegíveis por prazo, identificador e versão do documento. A política de tentativas deve permitir retomada e distinguir falhas permanentes de cotas ou indisponibilidade temporária. O GAS realiza o trecho curto de Drive/Slides.
3. Quando o executor cair entre produzir o arquivo e gravar o resultado, o próximo executor deve reencontrar o resultado pelo identificador lógico antes de tentar novamente. A atualização final exige posse válida da reserva. Manter idade da fila, tentativas e cobertura de erros observáveis. [Gateway de trabalhos](<../System Maestro V12/functions/src/jobs/firestore.ts>) · [Controle do motor](<../System Maestro V12/functions/src/motores/routes.ts>) · [Cotas do Apps Script](https://developers.google.com/apps-script/guides/services/quotas)

## Dados e controle de acesso

| Registro proposto | Origem observada | Restrições a definir no projeto de destino |
| --- | --- | --- |
| Instituições, usuários e vínculos | `clientes/{tenantId}`, `operadores`, documentação de papéis e sessão | Chaves opacas e vínculo verificável da conta com uma ou mais instituições. A transição precisa mapear os papéis legados e o identificador por instituição. |
| Estudantes e inscrições | `estudantes`, subcoleção `semestres`, respostas históricas de Sheets | Identidade estável, associação de estudante e período, estado de atividade, revisão documental e auditoria. CPF restrito a funções pertinentes e desligado de chaves de trabalho e registros operacionais. |
| Semestres e configuração | `semestres`, `config/semestreAtual`, `config/motores` | No máximo um semestre atual por instituição, transição auditável e mapeamento explícito de estado antigo. |
| Arquivos e documentos | Metadados em inscrição e Drive, caminho de leitura privada | Referência de origem, documento, versão, tamanho, tipo, estado de verificação e acesso temporário. Verificador público devolve campos autorizados e preserva equivalência dos códigos legados. |
| Viagens, posições e embarques | `viagens` e subcoleções de `checkins`, rotinas de logística GAS | Chave por instituição e viagem, possivelmente por sentido conforme a regra de origem. A escrita da vaga e do embarque é atômica. Posição atual e histórico são geridos de acordo com o uso autorizado. |
| Avisos, mural, votos e tokens | Serviços GAS e módulo de logística/mural | Avisos agrupados por instituição e janela. Unicidade de voto, estados de moderação e regra de distribuição explícita. Tokens e histórico de comunicação ficam em acesso restrito. |
| Auditoria e fila | `auditoria_interna`, filas de validação e estados de motores | Eventos por ação, autor e instituição. Trabalhos com chave de repetição, reserva, tentativas, transições consistentes e trilha de resultado. |

Use RLS para limitar as linhas acessíveis por instituição e papel. Defina as permissões de execução das RPCs e valide as operações sensíveis também no servidor. Mantenha a credencial de serviço no ambiente do backend. O acesso público consulta apenas a operação e os campos necessários. [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)

O GitHub Pages serve conteúdo estático. A hospedagem do login e dos formulários que coletam credenciais ou documentos sensíveis depende da origem aprovada pelo projeto anfitrião e das regras do Pages. Preserve o frontend Vanilla TypeScript e confirme a origem apropriada desses fluxos antes do lançamento. [Limites de uso do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Ordem de implementação no projeto de destino

| Etapa | Estrutura proposta | Critério de aceite |
| --- | --- | --- |
| 1. Base do anfitrião | Definir a rota, o provedor de identidade, a instituição piloto, o contrato de navegação, o build do portal e dois ambientes. Criar um módulo separado, por exemplo `frontend/src/maestro`. | Uma conta com dois vínculos alterna apenas entre instituições autorizadas. A PWA atualiza sem interferir no cache do anfitrião. |
| 2. Banco e piloto em leitura | Criar migrações em `supabase/migrations` para vínculos, estudantes, períodos, documentos e políticas. Importar uma amostra reconciliável em área temporária e iniciar com consulta de semestre e painel. | Contagens e consultas por estado coincidem com a amostra reconciliada. O acesso cruzado a instituição ou semestre falha. |
| 3. API e escrita de registros | Implementar contratos em `supabase/functions` para inscrição, consulta e operações privilegiadas. Ativar Storage privado e a ponte Workspace em `gas` para o histórico que depende dela. | Reenvio e interrupção de upload convergem para o resultado esperado. A secretaria acessa o anexo correspondente pelo protocolo e pela instituição. |
| 4. Operações interativas | Migrar auditoria, carteira, fiscalização, viagens, check-in, GPS e mural. Conservar a semântica das ações existentes até o portal novo assumir cada fluxo. | Check-in concorrente, voto repetido, QR legado, sessão expirada, mudança de semestre e carteira offline comportam-se conforme a matriz de equivalência. |
| 5. Lotes e Workspace | Adicionar workflows versionados em `.github/workflows` para reconciliação, OCR e emissão. Definir reserva e retentativa no banco, identidade do chamador e permissões por operação GAS. | Uma execução interrompida pode retomar sem duplicar resultado. A simulação preserva a fila. O controle de comunicação permanece bloqueado como definido na política de origem. |
| 6. Corte e reversão | Ativar por instituição e domínio, com um escritor por operação. Fixar marco de corte, reconciliar deltas e retirar gatilhos legados correspondentes depois da homologação. | A operação aprova contagens, anexos, trilhas de auditoria e acessos. Após a primeira escrita, a reversão reconcilia alterações, objetos e fila antes de redirecionar o tráfego para a origem. |

### Evidência de testes

O inventário detectou 8 arquivos JavaScript na árvore de testes do portal e 26 na do backend, incluindo os utilitários de QA dessas árvores. Foram usados como referência de cobertura do contrato.

| Comportamento | Evidência local |
| --- | --- |
| Roteamento e cabeçalho de autenticação | [Roteamento do portal](<../System Maestro V12/GitHub/System_Maestro/tests/unit/fase-b-cloud-routing.test.js>) · [Autenticação do portal](<../System Maestro V12/GitHub/System_Maestro/tests/unit/fase-c-auth-header.test.js>) |
| Validação pública, status mínimo, anexos e duplicidade | [Rotas públicas](<../System Maestro V12/functions/test/public.routes.test.js>) |
| Vaga, GPS e voto repetido | [Logística e mural](<../System Maestro V12/functions/test/logistica_mural.routes.test.js>) |
| Idempotência, reserva, fila e simulação | [Trabalhos de validação](<../System Maestro V12/functions/test/jobs.routes.test.js>) |
| Bloqueio de comunicação e transporte simulado | [Controle de comunicações](<../System Maestro V12/functions/test/comunicacao.guard.test.js>) |

## Pontos que dependem do anfitrião ou de confirmação em produção

1. Identificar a publicação do GitHub Pages e o commit bem-sucedido, a configuração efetiva de roteamento por ação e os serviços implantados no projeto Firebase correto. A cópia local inclui código em migração que pode diferir do ambiente ativo. [GitHub Pages](https://docs.github.com/en/rest/pages/pages) · [Firebase CLI](https://firebase.google.com/docs/cli#functions-commands)
2. Confirmar versão e dependências de cada implantação GAS, gatilhos instalados por conta, biblioteca da ponte, propriedade das planilhas e pastas, modelos de Slides e cotas. Conferir especialmente as funções homônimas do núcleo e a composição das sidebars em uma cópia controlada. [Implantações GAS](https://developers.google.com/apps-script/api/reference/rest/v1/projects.deployments) · [Gatilhos instalados](https://developers.google.com/apps-script/reference/script/script-app#getprojecttriggers)
3. Confirmar quais arquivos históricos existem e quais registros contêm somente metadados. Decidir a fonte autoritativa por campo entre Sheets, Firestore e Storage/Drive e resolver conflitos antes da carga. Identificar a regra de equivalência para a validação de QR histórico.
4. Confirmar provedor de identidade e política de origem do anfitrião, volume de check-ins no pico, latência aceitável, volume e tempo por item da fila, regras de retenção, registros obrigatórios e responsáveis por restaurar dados. Dimensionar lote GAS e concorrência do Actions com medições.
5. Conferir o fragmento local `js_ia.html`, que abre um bloco JavaScript e termina sem a tag de fechamento. O catálogo inclui o código até o fim do arquivo. O efeito da composição final da sidebar requer verificação separada.

## Apêndice A · Cobertura por arquivo

A extração sintática encontrou 0 diagnósticos nos trechos analisados. Arquivos sem funções permanecem na tabela quando fazem parte da base examinada. `app.js` referencia os módulos de origem e `firestore.rules` fornece regras de acesso. O catálogo identifica definições e callbacks estáticos em JavaScript, TypeScript e GAS. Assinaturas só de tipo, arquivos gerados sem fonte própria nessa cópia e execução configurada fora do repositório ficam descritos no escopo ou nas pendências.

| Fonte local | Origem | Total | Frontend | Backend | Banco | SHA-256 inicial |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| [GitHub/System_Maestro/_includes/admin/login.html](<../System Maestro V12/GitHub/System_Maestro/_includes/admin/login.html>) | Portal | 9 | 9 | 0 | 0 | `ab9cac6a466c` |
| [GitHub/System_Maestro/_includes/admin/menu.html](<../System Maestro V12/GitHub/System_Maestro/_includes/admin/menu.html>) | Portal | 14 | 14 | 0 | 0 | `18473e2ee8a2` |
| [GitHub/System_Maestro/_includes/admin/viagem.html](<../System Maestro V12/GitHub/System_Maestro/_includes/admin/viagem.html>) | Portal | 2 | 2 | 0 | 0 | `b3e35b4dee0c` |
| [GitHub/System_Maestro/_includes/js/admin_dashboard.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/admin_dashboard.js>) | Portal | 77 | 77 | 0 | 0 | `f78b17fcae49` |
| [GitHub/System_Maestro/_includes/js/admin_fiscal.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/admin_fiscal.js>) | Portal | 17 | 17 | 0 | 0 | `60e810e8edfe` |
| [GitHub/System_Maestro/_includes/js/admin_semestres.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/admin_semestres.js>) | Portal | 32 | 32 | 0 | 0 | `334e825b0e3e` |
| [GitHub/System_Maestro/_includes/js/admin_sos.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/admin_sos.js>) | Portal | 9 | 9 | 0 | 0 | `6a0e3dc71e89` |
| [GitHub/System_Maestro/_includes/js/api_auth.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/api_auth.js>) | Portal | 86 | 86 | 0 | 0 | `e0df144d75ed` |
| [GitHub/System_Maestro/_includes/js/carteira.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/carteira.js>) | Portal | 55 | 55 | 0 | 0 | `e1e12fe5e42d` |
| [GitHub/System_Maestro/_includes/js/consulta.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/consulta.js>) | Portal | 33 | 33 | 0 | 0 | `b1d53708786a` |
| [GitHub/System_Maestro/_includes/js/data_layer.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/data_layer.js>) | Portal | 205 | 205 | 0 | 0 | `6f77d869e88b` |
| [GitHub/System_Maestro/_includes/js/inscricao.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/inscricao.js>) | Portal | 58 | 58 | 0 | 0 | `5676c940b635` |
| [GitHub/System_Maestro/_includes/js/js_global.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/js_global.js>) | Portal | 5 | 5 | 0 | 0 | `61e411c3d25e` |
| [GitHub/System_Maestro/_includes/js/maestro_icons.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/maestro_icons.js>) | Portal | 16 | 16 | 0 | 0 | `61a9c2ab7fbf` |
| [GitHub/System_Maestro/_includes/js/main_core.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/main_core.js>) | Portal | 156 | 156 | 0 | 0 | `96ac0590c4d2` |
| [GitHub/System_Maestro/_includes/js/mobilidade.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/mobilidade.js>) | Portal | 77 | 77 | 0 | 0 | `aa37554d48d0` |
| [GitHub/System_Maestro/_includes/js/operacao.js](<../System Maestro V12/GitHub/System_Maestro/_includes/js/operacao.js>) | Portal | 184 | 184 | 0 | 0 | `3b9f5ba091da` |
| [GitHub/System_Maestro/_includes/modais.html](<../System Maestro V12/GitHub/System_Maestro/_includes/modais.html>) | Portal | 17 | 17 | 0 | 0 | `4d88f4890a85` |
| [GitHub/System_Maestro/_includes/portal_admin.html](<../System Maestro V12/GitHub/System_Maestro/_includes/portal_admin.html>) | Portal | 46 | 46 | 0 | 0 | `684e66db4f11` |
| [GitHub/System_Maestro/_includes/portal_estudante.html](<../System Maestro V12/GitHub/System_Maestro/_includes/portal_estudante.html>) | Portal | 56 | 56 | 0 | 0 | `283e878adb16` |
| [GitHub/System_Maestro/_includes/portal_publico.html](<../System Maestro V12/GitHub/System_Maestro/_includes/portal_publico.html>) | Portal | 10 | 10 | 0 | 0 | `a989f2ad2807` |
| [GitHub/System_Maestro/_includes/radar_mobilidade.html](<../System Maestro V12/GitHub/System_Maestro/_includes/radar_mobilidade.html>) | Portal | 4 | 4 | 0 | 0 | `29aa9694e4aa` |
| [GitHub/System_Maestro/404.html](<../System Maestro V12/GitHub/System_Maestro/404.html>) | Portal | 1 | 1 | 0 | 0 | `32be70ffd079` |
| [GitHub/System_Maestro/app.js](<../System Maestro V12/GitHub/System_Maestro/app.js>) | Portal | 0 | 0 | 0 | 0 | `e7ad84f944c7` |
| [GitHub/System_Maestro/index.html](<../System Maestro V12/GitHub/System_Maestro/index.html>) | Portal | 39 | 39 | 0 | 0 | `e8044a57f4f3` |
| [GitHub/System_Maestro/sw.js](<../System Maestro V12/GitHub/System_Maestro/sw.js>) | Portal | 39 | 39 | 0 | 0 | `d8770accf24c` |
| [GAS/System_Maestro_Backend/cliente_ponte.gs](<../System Maestro V12/GAS/System_Maestro_Backend/cliente_ponte.gs>) | GAS | 38 | 0 | 38 | 0 | `c7d40815d2fd` |
| [GAS/System_Maestro_Backend/MaestroCore/_LegadoserviceEmails.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/_LegadoserviceEmails.gs>) | GAS | 5 | 0 | 5 | 0 | `c30eebbfd75b` |
| [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs>) | GAS | 24 | 0 | 19 | 5 | `4b41263853de` |
| [GAS/System_Maestro_Backend/MaestroCore/config.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/config.gs>) | GAS | 6 | 0 | 6 | 0 | `4dd84fd86e64` |
| [GAS/System_Maestro_Backend/MaestroCore/fcmAuth.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/fcmAuth.gs>) | GAS | 4 | 0 | 4 | 0 | `3cfa123bf637` |
| [GAS/System_Maestro_Backend/MaestroCore/fcmSender.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/fcmSender.gs>) | GAS | 8 | 0 | 7 | 1 | `f44fb9bfcaab` |
| [GAS/System_Maestro_Backend/MaestroCore/FirestoreHelper.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/FirestoreHelper.gs>) | GAS | 23 | 0 | 4 | 19 | `ea4fa507bde9` |
| [GAS/System_Maestro_Backend/MaestroCore/js_global.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/js_global.html>) | GAS | 7 | 0 | 7 | 0 | `7940e864a6a8` |
| [GAS/System_Maestro_Backend/MaestroCore/js_ia.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/js_ia.html>) | GAS | 25 | 0 | 25 | 0 | `4a88b7f7a87b` |
| [GAS/System_Maestro_Backend/MaestroCore/js_operacoes.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/js_operacoes.html>) | GAS | 26 | 0 | 26 | 0 | `36dbe13091f6` |
| [GAS/System_Maestro_Backend/MaestroCore/main.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/main.gs>) | GAS | 8 | 0 | 8 | 0 | `d898e075e77d` |
| [GAS/System_Maestro_Backend/MaestroCore/MigrationService.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/MigrationService.gs>) | GAS | 44 | 0 | 44 | 0 | `216762ea86d3` |
| [GAS/System_Maestro_Backend/MaestroCore/MigrationStudents.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/MigrationStudents.gs>) | GAS | 4 | 0 | 4 | 0 | `c04a99f26453` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceAI.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceAI.gs>) | GAS | 7 | 0 | 7 | 0 | `50387530908b` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceAuditoria.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceAuditoria.gs>) | GAS | 32 | 0 | 26 | 6 | `fb45aba19911` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceAuth.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceAuth.gs>) | GAS | 9 | 0 | 9 | 0 | `764f9e1d7b94` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceAuthIAM.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceAuthIAM.gs>) | GAS | 46 | 0 | 39 | 7 | `f644babbc1d1` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceCommunity.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceCommunity.gs>) | GAS | 12 | 0 | 10 | 2 | `e77c9a3f183a` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceConsulta.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceConsulta.gs>) | GAS | 4 | 0 | 4 | 0 | `d4f70464afd8` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceCore.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceCore.gs>) | GAS | 12 | 0 | 12 | 0 | `7073676e61fd` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceData.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceData.gs>) | GAS | 21 | 0 | 20 | 1 | `7d5e47514b52` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceDocs.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceDocs.gs>) | GAS | 16 | 0 | 10 | 6 | `3ec0459ab64d` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceFirestoreCRUD.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceFirestoreCRUD.gs>) | GAS | 43 | 0 | 1 | 42 | `63b6eae099a1` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceFiscal.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceFiscal.gs>) | GAS | 21 | 0 | 19 | 2 | `4cf56b59797d` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceInscricao.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceInscricao.gs>) | GAS | 22 | 0 | 20 | 2 | `a9a378012241` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceLGPD.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceLGPD.gs>) | GAS | 38 | 0 | 32 | 6 | `8aca804b7eeb` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Checkin.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Checkin.gs>) | GAS | 31 | 0 | 28 | 3 | `2ccbf60581b5` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Core.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Core.gs>) | GAS | 33 | 0 | 30 | 3 | `e69733645a1f` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Notificacoes.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Notificacoes.gs>) | GAS | 8 | 0 | 8 | 0 | `f7e931c9d8cc` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Status.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceLogistics_Status.gs>) | GAS | 10 | 0 | 9 | 1 | `83b69483a8b3` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceModerator.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceModerator.gs>) | GAS | 19 | 0 | 19 | 0 | `b233f829bf18` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceOCR.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceOCR.gs>) | GAS | 31 | 0 | 24 | 7 | `0e21d4b2474d` |
| [GAS/System_Maestro_Backend/MaestroCore/servicePush.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/servicePush.gs>) | GAS | 22 | 0 | 19 | 3 | `3105ac593a65` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs>) | GAS | 4 | 0 | 4 | 0 | `908d931afd59` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceSecurity.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceSecurity.gs>) | GAS | 4 | 0 | 4 | 0 | `58769cd42bc3` |
| [GAS/System_Maestro_Backend/MaestroCore/serviceSemestres.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceSemestres.gs>) | GAS | 16 | 0 | 9 | 7 | `2cd3d68242ff` |
| [GAS/System_Maestro_Backend/MaestroCore/sidebar_ia.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/sidebar_ia.html>) | GAS | 10 | 0 | 10 | 0 | `a45f5c4ed693` |
| [GAS/System_Maestro_Backend/MaestroCore/sidebar_operacoes.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/sidebar_operacoes.html>) | GAS | 14 | 0 | 14 | 0 | `e70e33560e3d` |
| [GAS/System_Maestro_Backend/MaestroCore/style.html](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/style.html>) | GAS | 0 | 0 | 0 | 0 | `8acd99597419` |
| [GAS/System_Maestro_Backend/MaestroCore/utils.gs](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/utils.gs>) | GAS | 39 | 0 | 34 | 5 | `5caa5a21fd10` |
| [functions/src/auditoria/auth.ts](<../System Maestro V12/functions/src/auditoria/auth.ts>) | Cloud Functions | 4 | 0 | 4 | 0 | `f4014fa69991` |
| [functions/src/auditoria/firestore.ts](<../System Maestro V12/functions/src/auditoria/firestore.ts>) | Cloud Functions | 10 | 0 | 0 | 10 | `e8a6f850e400` |
| [functions/src/auditoria/routes.ts](<../System Maestro V12/functions/src/auditoria/routes.ts>) | Cloud Functions | 21 | 0 | 21 | 0 | `b7cc44ab6eb4` |
| [functions/src/auditoria/status.ts](<../System Maestro V12/functions/src/auditoria/status.ts>) | Cloud Functions | 3 | 0 | 3 | 0 | `39188b4aba57` |
| [functions/src/comunicacao/guard.ts](<../System Maestro V12/functions/src/comunicacao/guard.ts>) | Cloud Functions | 12 | 0 | 12 | 0 | `adc07f766bbb` |
| [functions/src/comunicacao/index.ts](<../System Maestro V12/functions/src/comunicacao/index.ts>) | Cloud Functions | 0 | 0 | 0 | 0 | `ff219990636d` |
| [functions/src/comunicacao/mockSender.ts](<../System Maestro V12/functions/src/comunicacao/mockSender.ts>) | Cloud Functions | 1 | 0 | 1 | 0 | `f6ffcedc332e` |
| [functions/src/comunicacao/sendersInventory.ts](<../System Maestro V12/functions/src/comunicacao/sendersInventory.ts>) | Cloud Functions | 2 | 0 | 2 | 0 | `c75fc8828d95` |
| [functions/src/core/auth.ts](<../System Maestro V12/functions/src/core/auth.ts>) | Cloud Functions | 24 | 0 | 24 | 0 | `c93a1f3b35a2` |
| [functions/src/core/cors.ts](<../System Maestro V12/functions/src/core/cors.ts>) | Cloud Functions | 5 | 0 | 5 | 0 | `f67dbea20347` |
| [functions/src/core/errors.ts](<../System Maestro V12/functions/src/core/errors.ts>) | Cloud Functions | 7 | 0 | 7 | 0 | `40e340f0024e` |
| [functions/src/core/firebaseAdmin.ts](<../System Maestro V12/functions/src/core/firebaseAdmin.ts>) | Cloud Functions | 2 | 0 | 2 | 0 | `255f2fc59c96` |
| [functions/src/core/http.ts](<../System Maestro V12/functions/src/core/http.ts>) | Cloud Functions | 12 | 0 | 12 | 0 | `6723f27db2be` |
| [functions/src/core/logger.ts](<../System Maestro V12/functions/src/core/logger.ts>) | Cloud Functions | 9 | 0 | 9 | 0 | `a5a30b59c206` |
| [functions/src/core/rateLimit.ts](<../System Maestro V12/functions/src/core/rateLimit.ts>) | Cloud Functions | 2 | 0 | 2 | 0 | `ec8de62c9bcb` |
| [functions/src/dashboard/firestore.ts](<../System Maestro V12/functions/src/dashboard/firestore.ts>) | Cloud Functions | 9 | 0 | 0 | 9 | `5c890bc1b221` |
| [functions/src/dashboard/routes.ts](<../System Maestro V12/functions/src/dashboard/routes.ts>) | Cloud Functions | 18 | 0 | 18 | 0 | `7a865d4082ed` |
| [functions/src/files/gasBridgeGateway.ts](<../System Maestro V12/functions/src/files/gasBridgeGateway.ts>) | Cloud Functions | 9 | 0 | 9 | 0 | `73bae692828c` |
| [functions/src/files/index.ts](<../System Maestro V12/functions/src/files/index.ts>) | Cloud Functions | 0 | 0 | 0 | 0 | `de67322afd16` |
| [functions/src/files/localGateway.ts](<../System Maestro V12/functions/src/files/localGateway.ts>) | Cloud Functions | 8 | 0 | 8 | 0 | `1d600823ae9b` |
| [functions/src/files/types.ts](<../System Maestro V12/functions/src/files/types.ts>) | Cloud Functions | 0 | 0 | 0 | 0 | `63fe4af56f31` |
| [functions/src/files/validation.ts](<../System Maestro V12/functions/src/files/validation.ts>) | Cloud Functions | 6 | 0 | 6 | 0 | `779c25b40a75` |
| [functions/src/index.ts](<../System Maestro V12/functions/src/index.ts>) | Cloud Functions | 3 | 0 | 3 | 0 | `628093693413` |
| [functions/src/jobs/firestore.ts](<../System Maestro V12/functions/src/jobs/firestore.ts>) | Cloud Functions | 18 | 0 | 0 | 18 | `415bb1d1e629` |
| [functions/src/jobs/routes.ts](<../System Maestro V12/functions/src/jobs/routes.ts>) | Cloud Functions | 21 | 0 | 21 | 0 | `67dd3b1f38b8` |
| [functions/src/jobs/types.ts](<../System Maestro V12/functions/src/jobs/types.ts>) | Cloud Functions | 7 | 0 | 7 | 0 | `0947a4790c43` |
| [functions/src/logisticaMural/firestore.ts](<../System Maestro V12/functions/src/logisticaMural/firestore.ts>) | Cloud Functions | 32 | 0 | 0 | 32 | `72061f285e94` |
| [functions/src/logisticaMural/routes.ts](<../System Maestro V12/functions/src/logisticaMural/routes.ts>) | Cloud Functions | 26 | 0 | 26 | 0 | `38c9d21402f0` |
| [functions/src/logisticaMural/types.ts](<../System Maestro V12/functions/src/logisticaMural/types.ts>) | Cloud Functions | 8 | 0 | 8 | 0 | `94f65da73dea` |
| [functions/src/motores/firestore.ts](<../System Maestro V12/functions/src/motores/firestore.ts>) | Cloud Functions | 16 | 0 | 0 | 16 | `525aabc1e62d` |
| [functions/src/motores/routes.ts](<../System Maestro V12/functions/src/motores/routes.ts>) | Cloud Functions | 19 | 0 | 19 | 0 | `fe47be561518` |
| [functions/src/motores/types.ts](<../System Maestro V12/functions/src/motores/types.ts>) | Cloud Functions | 8 | 0 | 8 | 0 | `a6e346b9a0f9` |
| [functions/src/public/firestore.ts](<../System Maestro V12/functions/src/public/firestore.ts>) | Cloud Functions | 16 | 0 | 0 | 16 | `5b4c57f404b6` |
| [functions/src/public/routes.ts](<../System Maestro V12/functions/src/public/routes.ts>) | Cloud Functions | 35 | 0 | 35 | 0 | `9580394b224b` |
| [functions/src/semestres/firestore.ts](<../System Maestro V12/functions/src/semestres/firestore.ts>) | Cloud Functions | 17 | 0 | 0 | 17 | `594c5502ef86` |
| [functions/src/semestres/routes.ts](<../System Maestro V12/functions/src/semestres/routes.ts>) | Cloud Functions | 18 | 0 | 18 | 0 | `1221f8d5878f` |
| [functions/src/semestres/types.ts](<../System Maestro V12/functions/src/semestres/types.ts>) | Cloud Functions | 9 | 0 | 9 | 0 | `8c436cf62364` |
| [functions/src/shared/cpf.ts](<../System Maestro V12/functions/src/shared/cpf.ts>) | Cloud Functions | 3 | 0 | 3 | 0 | `b4b840431a94` |
| [functions/src/shared/status.ts](<../System Maestro V12/functions/src/shared/status.ts>) | Cloud Functions | 3 | 0 | 3 | 0 | `a69eef2b987e` |
| [functions/src/shared/statusDashboard.ts](<../System Maestro V12/functions/src/shared/statusDashboard.ts>) | Cloud Functions | 10 | 0 | 10 | 0 | `6bb9d5ffccda` |
| [functions/src/shared/studentSchema.ts](<../System Maestro V12/functions/src/shared/studentSchema.ts>) | Cloud Functions | 18 | 0 | 18 | 0 | `7cdb79c84764` |
| [functions/src/shared/uploads.ts](<../System Maestro V12/functions/src/shared/uploads.ts>) | Cloud Functions | 6 | 0 | 6 | 0 | `77c67c263866` |
| [firestore.rules](<../System Maestro V12/firestore.rules>) | Firestore | 0 | 0 | 0 | 0 | `cd5089e4e511` |
| [GitHub/System_Maestro/_config.yml](<../System Maestro V12/GitHub/System_Maestro/_config.yml>) | Configuração | 0 | 0 | 0 | 0 | `eb92c8d952d9` |
| [GitHub/System_Maestro/manifest.json](<../System Maestro V12/GitHub/System_Maestro/manifest.json>) | Configuração | 0 | 0 | 0 | 0 | `31ee8f2aef7e` |
| [GitHub/System_Maestro/package.json](<../System Maestro V12/GitHub/System_Maestro/package.json>) | Configuração | 0 | 0 | 0 | 0 | `1626666d2ff1` |
| [functions/package.json](<../System Maestro V12/functions/package.json>) | Configuração | 0 | 0 | 0 | 0 | `5a1cff00dad3` |
| [functions/tsconfig.json](<../System Maestro V12/functions/tsconfig.json>) | Configuração | 0 | 0 | 0 | 0 | `01974fd71ddc` |
| [GAS/System_Maestro_Backend/MaestroCore/appscript.json](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/appscript.json>) | Configuração | 0 | 0 | 0 | 0 | `e89000d787df` |
| [firebase.json](<../System Maestro V12/firebase.json>) | Configuração | 0 | 0 | 0 | 0 | `195ccf00724f` |
| [firestore.indexes.json](<../System Maestro V12/firestore.indexes.json>) | Configuração | 0 | 0 | 0 | 0 | `6742255415c3` |

## Apêndice B · Ações visíveis no código

Esta matriz registra 81 identificadores observados nas listas do navegador e nos ramos estáticos dos roteadores. Um ramo pode chamar auxiliares antes do serviço de domínio. A coluna de cada origem liga à definição observada. O histórico de publicação estabelece o destino efetivo em produção.

| Ação | Lista Cloud | Lista congelada | Ramos TypeScript | Ramos GAS |
| --- | --- | --- | --- | --- |
| `abdicarCargoGuia` | Sim | — | [functions/src/logisticaMural/routes.ts:565](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L565>) `executarAbdicarGuia` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:229](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L229>) `_routerResponderOK_`, `_erroTenantFirestore_`, `abdicarCargoGuia` |
| `acionarEnvioParecerOperador` | — | Sim | — | — |
| `adquirirLeaseJobValidacaoMaestro` | Sim | — | [functions/src/jobs/routes.ts:480](<../System Maestro V12/functions/src/jobs/routes.ts#L480>) `adquirirLease` | — |
| `alterarEstadoMotor` | Sim | — | [functions/src/motores/routes.ts:459](<../System Maestro V12/functions/src/motores/routes.ts#L459>) `executarAlteracaoEstado` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:340](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L340>) `alterarEstadoMotor` |
| `alterarSenhaComOtp` | — | Sim | — | — |
| `arquivarSemestreMaestro` | Sim | — | [functions/src/semestres/routes.ts:444](<../System Maestro V12/functions/src/semestres/routes.ts#L444>) `alterarEstado`, `registrarAuditoriaSemestre` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:355](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L355>) `arquivarSemestreMaestro` |
| `atualizarEstagioCarteira` | Sim | — | [functions/src/public/routes.ts:1222](<../System Maestro V12/functions/src/public/routes.ts#L1222>) `atualizarEstagioCarteira` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:153](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L153>) `_routerResponderOK_`, `_erroTenantFirestore_`, `atualizarEstagioCarteira` |
| `atualizarGPSOnibus` | Sim | — | [functions/src/logisticaMural/routes.ts:573](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L573>) `executarAtualizarGPS` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:239](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L239>) `_routerResponderOK_`, `_erroTenantFirestore_`, `atualizarGPSOnibus` |
| `atualizarStatusAluno` | Sim | — | [functions/src/auditoria/routes.ts:429](<../System Maestro V12/functions/src/auditoria/routes.ts#L429>) `atualizarStatusAluno` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:316](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L316>) `atualizarStatusAlunoMesa` |
| `autenticarCarteiraDigital` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:141](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L141>) `_routerResponderOK_`, `_erroTenantFirestore_`, `autenticarEstudantePortal` |
| `autenticarEstudanteIAM` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:130](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L130>) `autenticarEstudanteIAM`, `autenticarEstudantePortal` |
| `autenticarOperadorIAM` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:127](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L127>) `autenticarOperadorIAM` |
| `autenticarUsuario` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:124](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L124>) `autenticarUsuario` |
| `baixarDocumentoSeguro` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:151](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L151>) `baixarDocumentoSeguro` |
| `calcularETAHibrido` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:261](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L261>) `calcularETAHibrido` |
| `close` | — | — | — | — |
| `consultarEstudantePorId` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:277](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L277>) `consultarEstudantePorId` |
| `consultarStatusCPF` | Sim | — | [functions/src/public/routes.ts:1210](<../System Maestro V12/functions/src/public/routes.ts#L1210>) `consultarStatusCPF` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:98](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L98>) `_routerResponderOK_`, `_erroTenantFirestore_`, `consultarStatusEstudante` |
| `corrigirSemestresTenantFirestore` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:339](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L339>) `corrigirSemestresTenantFirestore` |
| `declararEmergenciaOnibus` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:279](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L279>) `declararEmergenciaOnibus`, `dispararAvisoPushLote` |
| `definirSemestreAtualMaestro` | Sim | — | [functions/src/semestres/routes.ts:423](<../System Maestro V12/functions/src/semestres/routes.ts#L423>) `definirAtual`, `registrarAuditoriaSemestre` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:349](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L349>) `definirSemestreAtualMaestro` |
| `definirSenhaPrimeiroAcesso` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:150](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L150>) `definirSenhaPrimeiroAcesso` |
| `descobrirPendenciasValidacaoMaestro` | Sim | — | [functions/src/jobs/routes.ts:475](<../System Maestro V12/functions/src/jobs/routes.ts#L475>) | — |
| `dispararAvisoPushIndividual` | — | Sim | — | — |
| `dispararAvisoPushLote` | — | Sim | — | — |
| `dispararPushLoteManual` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:293](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L293>) `dispararAvisoPushLote` |
| `encerrarRotaManual` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:284](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L284>) `_routerResponderOK_`, `_erroTenantFirestore_`, `encerrarRotaManual` |
| `enviarEmailConfirmado` | — | Sim | — | — |
| `enviarEmailOTP` | — | Sim | — | — |
| `enviarParecerOperador` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:326](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L326>) `acionarEnvioParecerOperador` |
| `excluirSemestreMaestro` | Sim | — | [functions/src/semestres/routes.ts:468](<../System Maestro V12/functions/src/semestres/routes.ts#L468>) `excluirSemestre`, `registrarAuditoriaSemestre` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:358](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L358>) `excluirSemestreMaestro` |
| `executarDisparoFCM` | — | Sim | — | — |
| `exportarDadosEstudante` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:158](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L158>) `exportarDadosEstudante` |
| `fazerLoginOperador` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:161](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L161>) `_routerResponderOK_`, `_erroTenantFirestore_`, `autenticarOperadorFirestore`, `gerarTokenSessao`, `getDashboardStats` |
| `forcarExecucaoMotor` | Sim | — | [functions/src/motores/routes.ts:466](<../System Maestro V12/functions/src/motores/routes.ts#L466>) `executarDryRunMotor` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:341](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L341>) `forcarExecucaoMotor` |
| `forceRunEmailQueue` | — | Sim | — | — |
| `gerarParecerIA` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:366](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L366>) `_routerResponderOK_`, `gerarParecerIA` |
| `getAvisosAtivos` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:97](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L97>) `getAvisosAtivos` |
| `getConfiguracoesPWA` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:78](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L78>) `getSettings`, `obterSemestreAtualMaestro` |
| `getDashboardStats` | Sim | — | [functions/src/dashboard/routes.ts:289](<../System Maestro V12/functions/src/dashboard/routes.ts#L289>) `montarDashboardStatsMaestro` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:362](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L362>) `getDashboardStats` |
| `getFiltrosPush` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:290](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L290>) `buscarFiltrosParaModalPush` |
| `getFotoEstudanteBase64` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:278](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L278>) `getFotoEstudanteBase64` |
| `getListaAuditoria` | Sim | — | [functions/src/auditoria/routes.ts:425](<../System Maestro V12/functions/src/auditoria/routes.ts#L425>) `listarAuditoria` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:304](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L304>) `getListaTriagemAuditoria` |
| `getListsInscricao` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:110](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L110>) `getListsInscricao` |
| `getMuralDaSemana` | Sim | — | [functions/src/logisticaMural/routes.ts:584](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L584>) `executarGetMural` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:262](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L262>) `_routerResponderOK_`, `_erroTenantFirestore_`, `_getMuralDaSemanaFirestore_` |
| `getResumoFilaValidacaoMaestro` | Sim | — | [functions/src/jobs/routes.ts:478](<../System Maestro V12/functions/src/jobs/routes.ts#L478>) `obterResumo` | — |
| `getRotasMotorista` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:289](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L289>) `buscarRotasDoMotorista` |
| `getStatusMotores` | Sim | — | [functions/src/motores/routes.ts:457](<../System Maestro V12/functions/src/motores/routes.ts#L457>) `executarStatusMotores` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:337](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L337>) `getStatusMotoresServidor` |
| `getViagensDisponiveisPortal` | Sim | — | [functions/src/logisticaMural/routes.ts:547](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L547>) `executarGetViagens` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:198](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L198>) `_routerResponderOK_`, `_erroTenantFirestore_`, `getViagensDisponiveisPortal` |
| `healthcheckMaestro` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:338](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L338>) `executarHealthcheckMaestro_` |
| `iniciarRotaMotorista` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:288](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L288>) `iniciarRotaMotorista` |
| `invalidarTokenSessao` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:189](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L189>) `invalidarTokenSessao` |
| `listarSemestresMaestro` | Sim | — | [functions/src/semestres/routes.ts:395](<../System Maestro V12/functions/src/semestres/routes.ts#L395>) `montarRespostaLista` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:343](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L343>) `listarSemestresMaestro` |
| `marcarSemestrePassadoMaestro` | Sim | — | [functions/src/semestres/routes.ts:443](<../System Maestro V12/functions/src/semestres/routes.ts#L443>) | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:352](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L352>) `marcarSemestrePassadoMaestro` |
| `obterSemestreAtualMaestro` | Sim | — | [functions/src/semestres/routes.ts:397](<../System Maestro V12/functions/src/semestres/routes.ts#L397>) `criarSemestreFallbackMaestro` | — |
| `patchResultadoJobValidacaoMaestro` | Sim | — | [functions/src/jobs/routes.ts:488](<../System Maestro V12/functions/src/jobs/routes.ts#L488>) `patchResultado` | — |
| `prepararFilaValidacaoMaestro` | Sim | — | [functions/src/jobs/routes.ts:476](<../System Maestro V12/functions/src/jobs/routes.ts#L476>) `prepararFila` | — |
| `publicarAvisoManual` | — | Sim | — | — |
| `publicarAvisoNotificacao` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:303](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L303>) `publicarAvisoManual` |
| `publicarMensagemMural` | Sim | — | [functions/src/logisticaMural/routes.ts:587](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L587>) `executarPublicarMural` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:265](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L265>) `_routerResponderOK_`, `_erroTenantFirestore_`, `publicarMensagemMuralFirestore` |
| `realizarCheckInOnibus` | Sim | — | [functions/src/logisticaMural/routes.ts:549](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L549>) `executarCheckIn` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:207](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L207>) `_routerResponderOK_`, `_erroTenantFirestore_`, `realizarCheckInOnibus` |
| `recuperarSenhaOperador` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:186](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L186>) `solicitarRecuperacao` |
| `redefinirSenhaComToken` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:187](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L187>) `validarPinERedefinir` |
| `registrarPushToken` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:190](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L190>) `_routerResponderOK_`, `_erroTenantFirestore_`, `registrarTokenEstudante` |
| `resetarSenhaEstudanteAdmin` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:75](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L75>) `_routerResponderOK_`, `resetarSenhaEstudanteAdmin` |
| `salvarSemestreMaestro` | Sim | — | [functions/src/semestres/routes.ts:403](<../System Maestro V12/functions/src/semestres/routes.ts#L403>) `salvarSemestre`, `registrarAuditoriaSemestre` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:346](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L346>) `salvarSemestreMaestro` |
| `sincronizarCacheFiscal` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:276](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L276>) `sincronizarCacheFiscal`, `gerarSementeDiariaQR` |
| `solicitarAnonimizacaoEstudante` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:159](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L159>) `solicitarAnonimizacaoEstudante` |
| `solicitarCargoGuia` | Sim | — | [functions/src/logisticaMural/routes.ts:557](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L557>) `executarSolicitarGuia` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:219](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L219>) `_routerResponderOK_`, `_erroTenantFirestore_`, `solicitarCargoGuia` |
| `solicitarRecuperacao` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:184](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L184>) `solicitarRecuperacao` |
| `solicitarRecuperacaoSenha` | — | Sim | — | — |
| `statusRadarOnibus` | Sim | — | [functions/src/logisticaMural/routes.ts:582](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L582>) `executarStatusRadar` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:251](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L251>) `_routerResponderOK_`, `_erroTenantFirestore_`, `statusRadarOnibus` |
| `submeterInscricaoNativa` | Sim | — | [functions/src/public/routes.ts:1218](<../System Maestro V12/functions/src/public/routes.ts#L1218>) `submeterInscricaoNativa` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:103](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L103>) `_routerResponderOK_`, `_erroTenantFirestore_`, `receberInscricaoNativa` |
| `submeterResgateDocumental` | Sim | — | [functions/src/public/routes.ts:1220](<../System Maestro V12/functions/src/public/routes.ts#L1220>) `submeterResgateDocumental` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:102](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L102>) `submeterResgateDocumental` |
| `validarDocumentoPublico` | Sim | — | [functions/src/public/routes.ts:1212](<../System Maestro V12/functions/src/public/routes.ts#L1212>) `validarDocumentoPublico` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:107](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L107>) `validarDocumentoPublico` |
| `validarPinERedefinir` | — | Sim | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:185](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L185>) `validarPinERedefinir` |
| `validarTokenSessao` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:188](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L188>) |
| `verFicheiroBase64` | — | — | — | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:307](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L307>) `obterFicheiroSeguroBase64` |
| `verificarCpfRenovacao` | Sim | — | [functions/src/public/routes.ts:1214](<../System Maestro V12/functions/src/public/routes.ts#L1214>) `verificarCpfRenovacao` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:111](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L111>) `_routerResponderOK_`, `_erroTenantFirestore_`, `verificarCpfRenovacao`, `_resolverSemestreAlvoRenovacao_` |
| `verificarDuplicidadeCPF` | Sim | — | [functions/src/public/routes.ts:1216](<../System Maestro V12/functions/src/public/routes.ts#L1216>) `verificarDuplicidadeCPF` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:120](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L120>) `_routerResponderOK_`, `_erroTenantFirestore_`, `verificarDuplicidadeCPF`, `_resolverSemestreAlvoRenovacao_` |
| `votarMensagemMural` | Sim | — | [functions/src/logisticaMural/routes.ts:590](<../System Maestro V12/functions/src/logisticaMural/routes.ts#L590>) `executarVotarMural` | [GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs:270](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/apiRouter.gs#L270>) `_routerResponderOK_`, `_erroTenantFirestore_`, `votarMensagemMuralFirestore` |

## Apêndice C · Menus e gatilhos declarados

As referências abaixo identificam nomes usados em registros de menu e em criação de gatilhos pelo código. A inclusão indica uma regra declarada na fonte.

| Nome referenciado | Vínculo estático | Fonte |
| --- | --- | --- |
| `rodarMigracaoTemporariaCearaMirim` | ação de menu do Workspace | [GAS/System_Maestro_Backend/MaestroCore/main.gs:27](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/main.gs#L27>) |
| `showSidebarIA` | ação de menu do Workspace | [GAS/System_Maestro_Backend/MaestroCore/main.gs:27](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/main.gs#L27>) |
| `showSidebarOperacoes` | ação de menu do Workspace | [GAS/System_Maestro_Backend/MaestroCore/main.gs:27](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/main.gs#L27>) |
| `rodarMigracaoTemporariaCearaMirimRelay` | gatilho instalável declarado no código | [GAS/System_Maestro_Backend/MaestroCore/MigrationStudents.gs:156](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/MigrationStudents.gs#L156>) |
| `processAuto_OCR_Relay` | gatilho instalável declarado no código | [GAS/System_Maestro_Backend/MaestroCore/serviceOCR.gs:1021](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceOCR.gs#L1021>) |
| `gerarRelatorioSemanalIA` | gatilho instalável declarado no código | [GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs:154](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs#L154>) |
| `gerarRelatorioSemanalIA` | gatilho instalável declarado no código | [GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs:185](<../System Maestro V12/GAS/System_Maestro_Backend/MaestroCore/serviceReport.gs#L185>) |
