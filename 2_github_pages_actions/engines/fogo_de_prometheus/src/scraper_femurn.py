import io
import os
import re
import json
import time
import base64
import unicodedata
from datetime import date, datetime, timezone, timedelta

try:
    import pytz
    TZ_FORTALEZA = pytz.timezone("America/Fortaleza")
except ImportError:
    TZ_FORTALEZA = timezone(timedelta(hours=-3))

import urllib.request
from urllib.parse import quote
try:
    import requests
except ImportError:
    class _RequestsFallback:
        RequestException = Exception

        @staticmethod
        def post(url, json=None, timeout=90):
            data = json_module.dumps(json).encode("utf-8")
            req = urllib.request.Request(
                url, data=data, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read().decode("utf-8")
                return type("Resp", (), {"status_code": r.status, "text": body})()

    json_module = json
    requests = _RequestsFallback()

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None

try:
    import pytesseract
    from PIL import Image
except ImportError:
    pytesseract = None
    Image = None

try:
    from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout
except ImportError:
    sync_playwright = None
    PlaywrightTimeout = TimeoutError

FEMURN_SEARCH_URL = "https://www.diariomunicipal.com.br/femurn/pesquisar"
MAX_PDFS_POR_LOTE_WEBHOOK = 10

FOLDER_PUBLICACOES_DIARIO = "17h2eWxeZqXReWO397KeEd8UlZ2VOqVol"
FOLDER_PORTARIAS_2026 = "1QEewN0R3bCksLxLhmOSFq20EQYI3g64Q"
FOLDER_PORTARIAS_PUBLICADAS_SMEB = FOLDER_PUBLICACOES_DIARIO
FOLDER_ATOS_OUTRAS_SECRETARIAS = FOLDER_PUBLICACOES_DIARIO
FOLDER_GABINETE_2026 = "16YaFjfO6DRPVzJtRzLsynrOI0llNXQ8L"
FOLDER_JURIDICO_2026 = "1N6UgdyGTVdIP4PW02dDBstsi4LIhgmRJ"
FOLDER_PLANILHAS_DIARIO = FOLDER_PUBLICACOES_DIARIO


def obter_pasta_drive_destino(
    categoria: str,
    entidade: str,
    orgao: str = "",
    relevancia_smeb: bool | None = None,
) -> str:
    """Determina a pasta oficial unificada do Diário Oficial no Google Drive (PDFs e planilhas)."""
    _ = (categoria, entidade, orgao, relevancia_smeb)
    return FOLDER_PUBLICACOES_DIARIO


def _carregar_sa_info():
    """Decodifica GCP_SA_KEY (JSON ou Base64) sem expor a chave privada."""
    sa_json = os.environ.get("GCP_SA_KEY", "").strip()
    if not sa_json:
        return None
    try:
        return json.loads(sa_json)
    except json.JSONDecodeError:
        return json.loads(base64.b64decode(sa_json).decode("utf-8"))


def _obter_email_sa():
    """Retorna o e-mail público da Service Account configurada em GCP_SA_KEY."""
    try:
        info = _carregar_sa_info()
        if isinstance(info, dict):
            return str(info.get("client_email") or "").strip()
    except Exception:
        pass
    return ""


_SA_QUOTA_EXCEEDED_FOLDERS: set[str] = set()


def resetar_cache_quota_drive_sa():
    """Limpa o cache em memória de pastas cujo Drive pessoal retornou storageQuotaExceeded."""
    _SA_QUOTA_EXCEEDED_FOLDERS.clear()


def _diagnosticar_erro_drive_sa(err: Exception, folder_id: str, contexto: str) -> str:
    """
    Classifica falhas da Service Account no Google Drive:
    - 'QUOTA_EXCEEDED' para HTTP 403 storageQuotaExceeded (Drive pessoal -> fallback GAS);
    - 'PERMISSION_OR_NOT_FOUND' para HTTP 404/403 real de compartilhamento;
    - 'OTHER' nos demais casos.
    """
    msg = str(err or "")
    msg_low = msg.lower()
    is_quota_error = (
        ("storagequotaexceeded" in msg_low)
        or ("do not have storage quota" in msg_low)
        or ("403" in msg_low and "quota" in msg_low)
    )
    if is_quota_error:
        if folder_id not in _SA_QUOTA_EXCEEDED_FOLDERS:
            _SA_QUOTA_EXCEEDED_FOLDERS.add(folder_id)
            print(
                f"[DRIVE SA QUOTA] ({contexto}) Pasta {folder_id} em Drive pessoal (@gmail.com): "
                "Service Account possui cota 0 (storageQuotaExceeded); delegando upload ao WebApp GAS (cota do proprietário)."
            )
        return "QUOTA_EXCEEDED"
    if "404" in msg_low or "notfound" in msg_low or "file not found" in msg_low or "insufficientpermissions" in msg_low or "403" in msg_low:
        sa_email = _obter_email_sa() or "Service Account GCP_SA_KEY"
        print(
            f"[DRIVE SA DIAGNÓSTICO] ({contexto}) Pasta {folder_id} inacessível para a Service Account "
            f"({sa_email}) — compartilhe a pasta no Google Drive como Editor com esse e-mail."
        )
        return "PERMISSION_OR_NOT_FOUND"
    return "OTHER"


def _criar_cliente_drive_sa():
    """Inicializa cliente Google Drive v3 autenticado via GCP_SA_KEY quando disponível."""
    sa_info = _carregar_sa_info()
    if not sa_info:
        return None
    from google.oauth2 import service_account
    from googleapiclient.discovery import build

    credentials = service_account.Credentials.from_service_account_info(
        sa_info,
        scopes=["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/drive"]
    )
    return build("drive", "v3", credentials=credentials)


def upload_pdf_direto_drive(pdf_bytes: bytes, nome_arquivo: str, folder_id: str):
    """
    Realiza upload direto do PDF no Google Drive via Google Cloud Service Account (GCP_SA_KEY).
    Elimina a necessidade de tráfego pesado de pdf_base64 no webhook do GAS quando a pasta suportar cota (Shared Drive).
    """
    if not pdf_bytes or folder_id in _SA_QUOTA_EXCEEDED_FOLDERS:
        return None

    try:
        service = _criar_cliente_drive_sa()
        if not service:
            return None
        from googleapiclient.http import MediaInMemoryUpload

        # Checa existência prévia para idempotência (compatível com Shared Drives)
        query = f"'{folder_id}' in parents and name = '{nome_arquivo}' and trashed = false"
        res = service.files().list(
            q=query,
            fields="files(id, name, webViewLink)",
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute()
        existentes = res.get("files", [])

        media = MediaInMemoryUpload(pdf_bytes, mimetype="application/pdf", resumable=True)

        if existentes:
            file_id = existentes[0]["id"]
            updated = service.files().update(
                fileId=file_id,
                media_body=media,
                fields="id, webViewLink",
                supportsAllDrives=True,
            ).execute()
            link = updated.get("webViewLink") or f"https://drive.google.com/file/d/{file_id}/view"
            print(f"[DRIVE SA OK] Arquivo existente atualizado: {nome_arquivo} (ID: {file_id})")
            return {"file_id": file_id, "url": link}
        else:
            meta = {"name": nome_arquivo, "parents": [folder_id]}
            created = service.files().create(
                body=meta,
                media_body=media,
                fields="id, webViewLink",
                supportsAllDrives=True,
            ).execute()
            file_id = created.get("id")
            link = created.get("webViewLink") or f"https://drive.google.com/file/d/{file_id}/view"
            print(f"[DRIVE SA OK] Novo PDF criado no Drive: {nome_arquivo} (ID: {file_id})")
            return {"file_id": file_id, "url": link}
    except Exception as err:
        kind = _diagnosticar_erro_drive_sa(err, folder_id, "PDF")
        if kind != "QUOTA_EXCEEDED":
            print(f"[AVISO] Upload direto via Service Account falhou (fallback para Base64/GAS): {err}")
        return None


def upload_planilha_diaria_drive(caminho_csv: str, dt_referencia: str, folder_id: str = FOLDER_PLANILHAS_DIARIO):
    """
    Envia a planilha diária CSV do FEMURN diretamente para FOLDER_PLANILHAS_DIARIO
    (17h2eWxeZqXReWO397KeEd8UlZ2VOqVol) como Google Planilha, evitando criação na raiz do Drive.
    """
    if not caminho_csv or not os.path.isfile(caminho_csv) or folder_id in _SA_QUOTA_EXCEEDED_FOLDERS:
        return None

    try:
        service = _criar_cliente_drive_sa()
        if not service:
            return None
        from googleapiclient.http import MediaInMemoryUpload

        with open(caminho_csv, "rb") as f:
            csv_bytes = f.read()
        if not csv_bytes:
            return None

        nome_sheet = os.path.splitext(os.path.basename(caminho_csv))[0]
        nome_escapado = nome_sheet.replace("'", "\\'")
        sheet_mime = "application/vnd.google-apps.spreadsheet"
        media = MediaInMemoryUpload(csv_bytes, mimetype="text/csv", resumable=False)

        # 1. Procura diretamente na pasta oficial do Diário
        q_pasta = (
            f"'{folder_id}' in parents and name = '{nome_escapado}' "
            f"and mimeType = '{sheet_mime}' and trashed = false"
        )
        res_pasta = service.files().list(
            q=q_pasta,
            fields="files(id, name, webViewLink)",
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute()
        existentes = res_pasta.get("files", [])

        if existentes:
            file_id = existentes[0]["id"]
            updated = service.files().update(
                fileId=file_id,
                media_body=media,
                fields="id, webViewLink",
                supportsAllDrives=True,
            ).execute()
            link = updated.get("webViewLink") or f"https://docs.google.com/spreadsheets/d/{file_id}/edit"
            print(f"[DRIVE SA PLANILHA] Planilha diária atualizada na pasta {folder_id}: {nome_sheet} (ID: {file_id})")
            return {"file_id": file_id, "url": link, "folder_id": folder_id}

        # 2. Saneamento: caso exista na raiz do Drive, move para folder_id e atualiza
        q_raiz = (
            f"'root' in parents and name = '{nome_escapado}' "
            f"and mimeType = '{sheet_mime}' and trashed = false"
        )
        res_raiz = service.files().list(
            q=q_raiz,
            fields="files(id, parents, webViewLink)",
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute()
        na_raiz = res_raiz.get("files", [])
        if na_raiz:
            file_id = na_raiz[0]["id"]
            prev_parents = ",".join(na_raiz[0].get("parents") or ["root"])
            moved = service.files().update(
                fileId=file_id,
                addParents=folder_id,
                removeParents=prev_parents,
                media_body=media,
                fields="id, webViewLink",
                supportsAllDrives=True,
            ).execute()
            link = moved.get("webViewLink") or f"https://docs.google.com/spreadsheets/d/{file_id}/edit"
            print(f"[DRIVE SA PLANILHA] Planilha movida da raiz para pasta {folder_id}: {nome_sheet} (ID: {file_id})")
            return {"file_id": file_id, "url": link, "folder_id": folder_id}

        # 3. Cria diretamente dentro da pasta oficial (nunca na raiz)
        meta = {
            "name": nome_sheet,
            "parents": [folder_id],
            "mimeType": sheet_mime,
        }
        created = service.files().create(
            body=meta,
            media_body=media,
            fields="id, webViewLink",
            supportsAllDrives=True,
        ).execute()
        file_id = created.get("id")
        link = created.get("webViewLink") or f"https://docs.google.com/spreadsheets/d/{file_id}/edit"
        print(f"[DRIVE SA PLANILHA] Nova planilha criada em {folder_id}: {nome_sheet} (ID: {file_id})")
        return {"file_id": file_id, "url": link, "folder_id": folder_id}
    except Exception as err:
        kind = _diagnosticar_erro_drive_sa(err, folder_id, "PLANILHA")
        if kind != "QUOTA_EXCEEDED":
            print(f"[AVISO] Upload da planilha diária para pasta {folder_id} falhou: {err}")
        return None

KEYWORDS_EDUCACAO = [
    # Termos institucionais e de carreira docente
    "educação", "smeb", "professor", "professora", "magistério", "pedagog", "escola",
    "creche", "cme", "cmei", "fundeb", "permuta", "cessão", "processo seletivo",
    "readaptação", "licença", "merenda", "transporte escolar",
    
    # Termos de liderança estritamente educacional / escolar (sem palavras isoladas genéricas)
    "diretor escolar", "diretora escolar", "diretor de escola", "diretora de escola",
    "direção escolar", "gestor escolar", "gestora escolar", "gestão escolar",
    "vice-diretor escolar", "vice-diretora escolar", "vice-direção escolar",
    "coordenação pedagógica", "coordenador pedagógico", "coordenadora pedagógica",
    "cuidador", "mediador", "ensino",
    
    # Vínculo formal de lotação na Educação
    "junto à secretaria municipal de educação", "junto a secretaria municipal de educacao",
    "junto à secretaria de educação", "junto a secretaria de educacao",
    "secretaria municipal de educação básica",
    
    # Republicações e retificações (avaliadas com contexto educacional)
    "republicação", "republicado", "republicada",
    "republicado por incorreção", "republicada por incorreção",
    "incorreção", "retificação"
]

KEYWORDS_LEGISLATIVO = [
    "educação", "smeb", "escola", "magistério", "professor", "ensino"
]


def normalizar_texto_sem_acentos(texto):
    """Remove acentos e converte para minúsculas para busca semântica insensível a grafia."""
    if not texto:
        return ""
    nfkd = unicodedata.normalize("NFKD", str(texto))
    sem_acento = "".join(c for c in nfkd if not unicodedata.combining(c))
    return sem_acento.lower()


def calcular_proximo_dia_util(ref_date: date) -> date:
    """Avança para o próximo dia útil (segunda a sexta-feira), pulando sábados e domingos."""
    nxt = ref_date + timedelta(days=1)
    while nxt.weekday() >= 5:
        nxt += timedelta(days=1)
    return nxt


def resolver_datas_tentativa_autonoma(
    agora_brt: datetime | None = None,
    cron_schedule: str = "",
) -> tuple[str, str]:
    """
    Para execução autônoma (sem data customizada):
    - Rodada das 00:05 BRT (`5 3 * * 1-5`) ou execução antes das 18h BRT (inclui cron das 23h atrasado após 00h):
      prioriza o dia útil corrente (ou próximo dia útil caso caia em fim de semana), com fallback no dia atual.
    - Rodada noturna das 23:00 BRT (`0 2 * * 1-5`, >= 18h BRT):
      prioriza o próximo dia útil (DD/MM/AAAA), fazendo fallback automático para o dia atual se vazio.
    """
    ref = agora_brt.astimezone(TZ_FORTALEZA) if agora_brt is not None else datetime.now(TZ_FORTALEZA)
    dt_hoje = ref.strftime("%d/%m/%Y")
    dt_prox_util = calcular_proximo_dia_util(ref.date()).strftime("%d/%m/%Y")
    sched = str(cron_schedule or "").strip()

    if sched in ("5 3 * * 1-5", "10 3 * * 1-5") or ref.hour < 18:
        dt_primaria = dt_hoje if ref.weekday() < 5 else dt_prox_util
        return dt_primaria, dt_hoje

    return dt_prox_util, dt_hoje


def obter_intervalo_datas():
    hoje = datetime.now(TZ_FORTALEZA).strftime("%d/%m/%Y")
    dt_ini = os.getenv("DATA_INICIO_CUSTOM", "").strip() or hoje
    dt_fim = os.getenv("DATA_FIM_CUSTOM", "").strip() or hoje
    return dt_ini, dt_fim


def dividir_intervalo_em_blocos(dt_ini_str: str, dt_fim_str: str, max_dias: int = 7) -> list[tuple[str, str]]:
    """
    Divide um intervalo DD/MM/AAAA em fatias consecutivas de no máximo `max_dias` dias inclusivos.
    Evita perda por timeout de 30 min no GitHub Actions em backfills extensos.
    """
    try:
        d_ini = datetime.strptime(str(dt_ini_str or "").strip(), "%d/%m/%Y").date()
        d_fim = datetime.strptime(str(dt_fim_str or "").strip(), "%d/%m/%Y").date()
    except ValueError:
        return [(dt_ini_str, dt_fim_str)]

    if d_fim < d_ini:
        d_ini, d_fim = d_fim, d_ini

    passo = max(1, int(max_dias or 7))
    blocos: list[tuple[str, str]] = []
    atual = d_ini
    while atual <= d_fim:
        fim_bloco = min(d_fim, atual + timedelta(days=passo - 1))
        blocos.append((atual.strftime("%d/%m/%Y"), fim_bloco.strftime("%d/%m/%Y")))
        atual = fim_bloco + timedelta(days=1)
    return blocos


def contem_palavra_chave(texto, lista_termos):
    texto_norm = normalizar_texto_sem_acentos(texto)
    for termo in lista_termos:
        if normalizar_texto_sem_acentos(termo) in texto_norm:
            return True
    return False


# Padrões de validação de contexto educacional estrito
PADRAO_VINCULO_EDUCACAO = (
    r"(?:JUNTO\s+[AÀÁ]\s+SECRETARIA\s+(?:MUNICIPAL\s+)?(?:DE\s+)?EDUCACAO|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+EDUCACAO|SECRETARIA\s+DE\s+EDUCACAO|\bSMEB\b|"
    r"ESCOLA\s+MUNICIPAL|CENTRO\s+MUNICIPAL\s+DE\s+EDUCACAO\s+INFANTIL|\bCMEI\b|"
    r"UNIDADE\s+ESCOLAR|REDE\s+MUNICIPAL\s+DE\s+ENSINO|ENSINO\s+FUNDAMENTAL)"
)

# Padrões que identificam secretarias de terceiros sem vínculo com Educação
PADRAO_SECRETARIAS_TERCEIROS = (
    r"(?:SECRETARIA\s+MUNICIPAL\s+DE\s+SAUDE|SECRETARIA\s+DE\s+SAUDE|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+OBRAS|SECRETARIA\s+DE\s+OBRAS|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+TRIBUTACAO|SECRETARIA\s+DE\s+TRIBUTACAO|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+FINANCAS|SECRETARIA\s+DE\s+FINANCAS|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+ADMINISTRACAO|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+ASSISTENCIA\s+SOCIAL|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+TURISMO|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+AGRICULTURA|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+JUVENTUDE|"
    r"SECRETARIA\s+MUNICIPAL\s+DE\s+SEGURANCA|HOSPITAL\s+MUNICIPAL)"
)


def classificar_tipo_ato(titulo_e_texto, orgao_origem: str = ""):
    t = normalizar_texto_sem_acentos(titulo_e_texto).upper()
    orgao_origem_norm = normalizar_texto_sem_acentos(orgao_origem).upper()
    origem_educacao = "EDUCACAO" in orgao_origem_norm or "SMEB" in orgao_origem_norm

    # 1. Prioridade: Republicações e Retificações de Atos
    if any(k in t for k in ["REPUBLICAC", "REPUBLICAD", "RETIFICAC", "INCORRECAO"]):
        return "REPUBLICACAO"

    # 2. Prioridade: Nomeações e Funções Gratificadas de Direção Escolar
    termos_diretor_escolar_explicito = (
        "DIRETOR ESCOLAR" in t or "DIRETORA ESCOLAR" in t or
        "DIRETOR DE ESCOLA" in t or "DIRETORA DE ESCOLA" in t or
        "DIRECAO ESCOLAR" in t or "GESTOR ESCOLAR" in t or
        "GESTORA ESCOLAR" in t or "GESTAO ESCOLAR" in t or
        "VICE-DIRETOR ESCOLAR" in t or "VICE-DIRETORA ESCOLAR" in t
    )

    padrao_verbo_nomeacao_diretor = (
        r"(?:(?:NOMEAR|NOMEIA|NOMEIO|DESIGNAR|DESIGNA)[\s\S]*?(?:DIRETOR|DIRETORA)|"
        r"FUNCAO\s+GRATIFICADA[\s\S]*?(?:DIRETOR|DIRETORA)|"
        r"CARGO\s+EM\s+COMISSAO[\s\S]*?(?:DIRETOR|DIRETORA))"
    )

    tem_verbo_diretor = bool(re.search(padrao_verbo_nomeacao_diretor, t))
    tem_contexto_educacao = origem_educacao or bool(re.search(PADRAO_VINCULO_EDUCACAO, t))
    pertence_outra_secretaria = bool(re.search(PADRAO_SECRETARIAS_TERCEIROS, t))

    # Regra estrita: Para classificar como NOMEACAO_DIRETOR, deve ser explicitamente diretor escolar
    # OU conter verbo de nomeação + diretor E validação de contexto educacional E não ser de secretaria de terceiro
    if termos_diretor_escolar_explicito or (tem_verbo_diretor and tem_contexto_educacao and not (pertence_outra_secretaria and not termos_diretor_escolar_explicito)):
        return "NOMEACAO_DIRETOR"

    # 3. Permutas e Cessões Funcionais
    if "PERMUTA" in t or "CESSAO" in t:
        return "PERMUTA_RH"

    # 4. Editais, PSS, Licitações e Pregões
    if "TERMO DE JUSTIFICATIVA" in t or "ORDEM CRONOLOGICA" in t:
        return "TERMO_JUSTIFICATIVA"

    if "AVISO DE PREGAO" in t or "PREGAO ELETRONICO" in t:
        return "AVISO_PREGAO"

    if "EXTRATO DE CONTRATO" in t or "EXTRATO DO CONTRATO" in t or "EXTRATO DE ADITIVO" in t:
        return "EXTRATO_CONTRATO"

    if "EDITAL" in t or "PROCESSO SELETIVO" in t or "CONVOCACAO" in t:
        return "EDITAL_PSS"

    # 5. Portarias Gerais
    if "PORTARIA" in t:
        return "PORTARIA"

    # 6. Decretos e Leis
    if "DECRETO" in t or "LEI " in t or "LEI MUNICIPAL" in t:
        return "NORMATIVO_JURIDICO"

    return "ATO_GABINETE"


def classificar_escopo_e_relevancia_smeb(entidade: str, orgao: str, titulo: str = "", texto: str = "") -> tuple[str, str, bool, str]:
    """Determina o escopo institucional municipal e se o ato possui relevância para a SMEB."""
    ent_norm = normalizar_texto_sem_acentos(entidade)
    org_clean = str(orgao or "").strip() or ("Câmara Municipal" if "camara" in ent_norm else "Prefeitura Geral")
    org_norm = normalizar_texto_sem_acentos(org_clean)
    conteudo = f"{titulo}\n{texto[:3000]}"

    if "camara" in ent_norm or "camara" in org_norm:
        rel = contem_palavra_chave(conteudo, KEYWORDS_LEGISLATIVO)
        motivo = "Menção legislativa à educação/SMEB" if rel else "Ato legislativo geral da Câmara Municipal"
        return "CAMARA_MUNICIPAL", org_clean, rel, motivo

    if "educacao" in org_norm or "smeb" in org_norm:
        return "SMEB", org_clean, True, "Publicado diretamente pela Secretaria Municipal de Educação Básica"

    if "gabinete" in org_norm:
        rel = contem_palavra_chave(conteudo, KEYWORDS_EDUCACAO) and not bool(
            re.search(PADRAO_SECRETARIAS_TERCEIROS, normalizar_texto_sem_acentos(conteudo).upper())
            and not re.search(PADRAO_VINCULO_EDUCACAO, normalizar_texto_sem_acentos(conteudo).upper())
        )
        motivo = "Ato do Gabinete com vínculo à rede escolar" if rel else "Ato geral do Gabinete do Prefeito"
        return "GABINETE_PREFEITO", org_clean, rel, motivo

    if "prefeitura" in org_norm and "geral" in org_norm:
        rel = contem_palavra_chave(conteudo, KEYWORDS_EDUCACAO)
        motivo = "Vinculado à Educação Municipal" if rel else "Ato geral do Executivo Municipal"
        return "PREFEITURA_GERAL", org_clean, rel, motivo

    rel = contem_palavra_chave(conteudo, KEYWORDS_EDUCACAO)
    motivo = f"Menção à rede escolar em ato de {org_clean}" if rel else f"Ato setorial de {org_clean}"
    return "OUTRAS_SECRETARIAS", org_clean, rel, motivo


def extrair_entidades_estruturadas(texto_integral, titulo_ato=""):
    """
    Sugestão 3.4.1 (NER Leve): Extrai automaticamente do texto das publicações da FEMURN
    o número do ato, matrículas e nomes de servidores citados.
    Ignora números de Leis/Artigos citados no corpo (ex.: Lei nº 14.133/2021).
    """
    texto_combinado = f"{titulo_ato}\n{texto_integral or ''}"
    cabecalho = f"{titulo_ato}\n{(texto_integral or '')[:700]}"

    # Sanitiza citações legislativas/normativas no corpo para não gerar falsos números de ato (ex.: Lei 14.133)
    cabecalho_limpo = re.sub(
        r"\b(?:lei(?:\s+(?:federal|municipal|estadual|complementar))?|art(?:igo)?\.?|inciso|par[aá]grafo|§)\s*(?:n[º°.]?\s*)?[\d.\-/]+",
        " ",
        cabecalho,
        flags=re.IGNORECASE,
    )

    # 1. Número do Ato (ex: 045/2026) sem capturar leis referenciadas
    match_num = re.search(
        r"(?:(?:REPUBLICA[ÇC][ÃA]O(?:\s+POR\s+INCORRE[ÇC][ÃA]O)?|REPUBLICAD[OA](?:\s+POR\s+INCORRE[ÇC][ÃA]O)?)\s+(?:D[AEO]\s+)?(?:PORTARIA|EDITAL|DECRETO|LEI|EXTRATO|CONTRATO)|"
        r"PORTARIA|EDITAL|DECRETO|LEI|REPUBLICA[ÇC][ÃA]O|REPUBLICAD[OA]|EXTRATO|CONTRATO|RESOLU[ÇC][ÃA]O|AVISO|TERMO)(?:[^\d\n]{1,40})?(?:N[º°.]?\s*)?(\d{1,4}(?:[.]\d{3})?(?:[./-]\d{2,4})?)",
        cabecalho_limpo,
        re.IGNORECASE
    )
    numero_ato = match_num.group(1).strip() if match_num else ""
    if re.fullmatch(r"14\.?133(?:/\d{2,4})?", numero_ato):
        numero_ato = ""

    # 2. Matrículas (ex: Matrícula nº 12345-6, mat. 9988)
    matriculas = []
    for m_mat in re.finditer(
        r"matr[íi]cula(?:\s*n[º°.]?)?\s*[:\-]?\s*([\d.\-/]{2,14})",
        texto_combinado,
        re.IGNORECASE
    ):
        val = m_mat.group(1).strip(" .,-")
        if val and val not in matriculas:
            matriculas.append(val)

    # 3. Nomes de Servidores (padrões comuns em portarias da SMEB/Prefeitura e nomeação de diretores)
    servidores = []
    padroes_servidor = [
        r"servidor(?:\(a\)|a)?\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s']{5,70}?)(?=\s*[-–,]\s*matr[íi]cula|\s*,\s*matr[íi]cula|\s*,\s*portador|\s*,\s*ocupante|\s*,\s*lotad)",
        r"(?:conceder|concede|designar|designa|nomear|nomeia|exonerar|exonera|readaptar|readapta)\s+(?:(?:a|o|ao|à|o\(a\)|a\(o\))\s+servidor(?:\(a\)|a)?\s+)?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s']{5,70}?)(?=\s*[-–,]\s*matr[íi]cula|\s*,\s*matr[íi]cula|\s*,\s*CPF)",
        r"(?:nomear|nomeia|designar|designa)\s+(?:a\s+senhora|o\s+senhor|o\(a\)\s+servidor\(a\)|a\s+servidora|o\s+servidor)?\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s']{5,70}?)(?=\s*,\s*para\s+|\s+para\s+(?:exercer|ocupar|responder|assumir|a\s+fun[çc][ãa]o|o\s+cargo))",
        r"(?:cargo\s+em\s+comissão|função\s+gratificada)\s+de\s+diretor(?:a)?\s+(?:escolar|de\s+escola)[^,\n]*?,\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s']{5,70}?)(?=\s*[-–,.\n]|\s+matr[íi]cula)"
    ]
    for pat in padroes_servidor:
        for m_srv in re.finditer(pat, texto_combinado, re.IGNORECASE):
            nome = re.sub(r"\s+", " ", m_srv.group(1)).strip(" -–,.")
            # Evita capturar termos genéricos
            if len(nome.split()) >= 2 and nome.upper() not in [s.upper() for s in servidores]:
                servidores.append(nome.upper())

    return {
        "numero_ato": numero_ato,
        "matriculas": matriculas[:15],
        "servidores": servidores[:15]
    }


MESES_PT_EXTENSO = {
    1: "Janeiro", 2: "Fevereiro", 3: "Março", 4: "Abril",
    5: "Maio", 6: "Junho", 7: "Julho", 8: "Agosto",
    9: "Setembro", 10: "Outubro", 11: "Novembro", 12: "Dezembro"
}


def formatar_data_por_extenso(data_str):
    """Converte datas em formato DD/MM/AAAA ou AAAA-MM-DD para 'DD de Mês de AAAA'."""
    if not data_str:
        return ""
    partes = re.split(r"[-/]", str(data_str).strip())
    if len(partes) == 3:
        try:
            if len(partes[0]) == 4:  # AAAA-MM-DD
                ano, mes, dia = partes[0], int(partes[1]), int(partes[2])
            else:  # DD/MM/AAAA
                dia, mes, ano = int(partes[0]), int(partes[1]), partes[2]
            nome_mes = MESES_PT_EXTENSO.get(mes, f"{mes:02d}")
            return f"{dia} de {nome_mes} de {ano}"
        except (ValueError, KeyError):
            pass
    return str(data_str)


def extrair_edicao_femurn(texto: str, codigo: str) -> str | None:
    """Lê a edição do cabeçalho do próprio ato, inclusive a extraordinária."""
    cabecalhos = re.findall(
        r"\bEDIÇÃO\s*:?\s*(\d{4,6}(?:[a-zª]?\s+EXTRAORDINÁRIA)?)"
        r"\s+CÓDIGO IDENTIFICADOR\s*:?\s*([A-F0-9]{6,10})\b",
        texto or "", re.IGNORECASE,
    )
    edicoes = {" ".join(ed.split()) for ed, cod in cabecalhos if cod.upper() == codigo.upper()}
    return edicoes.pop() if len(edicoes) == 1 else None


def extrair_titulo_h5_materia(html_str: str) -> str:
    """Extrai o título oficial da matéria a partir do <h5> dentro de <div id='materia'> na página FEMURN."""
    if not html_str or not isinstance(html_str, str):
        return ""
    raw_h5 = ""
    if BeautifulSoup is not None:
        try:
            soup = BeautifulSoup(html_str, "html.parser")
            h5_el = (
                soup.select_one("div#materia h5")
                or soup.select_one("div.materia h5")
                or soup.select_one("div.documento__corpo h5")
            )
            if h5_el is not None:
                raw_h5 = h5_el.get_text(" ", strip=True)
        except Exception:
            raw_h5 = ""
    if not raw_h5:
        m_div = re.search(
            r'<div[^>]+id=["\']materia["\'][^>]*>[\s\S]{0,1200}?<h5[^>]*>([\s\S]*?)</h5>',
            html_str,
            re.IGNORECASE,
        )
        if not m_div:
            m_div = re.search(
                r'<div[^>]+class=["\'][^"\']*\bmateria\b[^"\']*["\'][^>]*>[\s\S]{0,1200}?<h5[^>]*>([\s\S]*?)</h5>',
                html_str,
                re.IGNORECASE,
            )
        if m_div:
            raw_h5 = re.sub(r"<[^>]+>", " ", m_div.group(1))
    clean = re.sub(r"\s+", " ", str(raw_h5 or "")).strip()
    return clean[:240]


def sanitizar_nome_arquivo_materia(titulo: str, cod_id: str = "") -> str:
    """Sanitiza o título oficial (h5) para nome de arquivo PDF seguro no Drive/SO."""
    base = re.sub(r'[\\/:*?"<>|\r\n\t]+', " - ", str(titulo or ""))
    base = re.sub(r"\s{2,}", " ", base)
    base = re.sub(r"(?:\s*-\s*){2,}", " - ", base).strip(" .-_")
    if not base:
        base = f"Materia_FEMURN_{cod_id}" if cod_id else "Materia_FEMURN"
    if len(base) > 140:
        base = base[:140].rstrip(" .-_")
    return f"{base}.pdf"


def formatar_nome_arquivo_oficial(categoria, numero_ato, data_circulacao, orgao="SMEB", cod_id=""):
    """
    Padroniza o nome do arquivo oficial capturado no Diário Oficial (fallback quando <h5> não está disponível).
    Exemplo: 'Portaria - SMEB nº 163 de 29 de Outubro de 2026.pdf'
    """
    cat_upper = str(categoria or "").upper()
    tipo = "Ato Oficial"
    if "REPUBLIC" in cat_upper:
        tipo = "Republicação"
    elif "TERMO_JUSTIFICATIVA" in cat_upper or "JUSTIFICATIVA" in cat_upper:
        tipo = "Termo de Justificativa"
    elif "EXTRATO" in cat_upper:
        tipo = "Extrato de Contrato"
    elif "EDITAL" in cat_upper:
        tipo = "Edital"
    elif "DECRETO" in cat_upper:
        tipo = "Decreto"
    elif "LEI" in cat_upper:
        tipo = "Lei"
    elif "NORMATIVO" in cat_upper:
        tipo = "Ato Normativo"
    elif "RESOLU" in cat_upper:
        tipo = "Resolução"
    elif "AVISO" in cat_upper:
        tipo = "Aviso"
    elif "PARECER" in cat_upper:
        tipo = "Parecer"
    elif "PORTARIA" in cat_upper or "PERMUTA" in cat_upper or "NOMEACAO" in cat_upper or "DIRETOR" in cat_upper:
        tipo = "Portaria"
    elif "GABINETE" in cat_upper:
        tipo = "Ato do Gabinete"

    orgao_str = str(orgao or "SMEB").strip()
    orgao_norm = normalizar_texto_sem_acentos(orgao_str)
    if not orgao_str or "educacao" in orgao_norm or "smeb" in orgao_norm:
        orgao_tag = "SMEB"
    elif "gabinete" in orgao_norm or "prefeitura" in orgao_norm:
        orgao_tag = "Gabinete"
    elif "camara" in orgao_norm:
        orgao_tag = "Câmara"
    else:
        orgao_tag = re.sub(r"^Secretaria\s+Municipal\s+d[aeo]\s+", "", orgao_str, flags=re.IGNORECASE).strip()[:28] or "Município"

    data_extenso = formatar_data_por_extenso(data_circulacao)

    num_limpo = ""
    if numero_ato:
        # Se contiver sufixo de ano (ex: 163/2026), remove para não duplicar o ano no nome
        num_limpo = re.sub(r"/\d{4}$", "", str(numero_ato)).strip()
        num_limpo = re.sub(r"[\\/:*?\"<>|]", "-", num_limpo).strip()

    if num_limpo:
        titulo_base = f"{tipo} - {orgao_tag} nº {num_limpo}"
    elif cod_id:
        titulo_base = f"{tipo} - {orgao_tag} ({cod_id})"
    else:
        titulo_base = f"{tipo} - {orgao_tag}"

    if data_extenso:
        titulo_base = f"{titulo_base} de {data_extenso}"

    # Sanitiza caracteres proibidos em sistemas de arquivos (Windows, Linux, Drive)
    nome_seguro = re.sub(r'[\\/:*?"<>|]', '_', titulo_base)
    nome_seguro = re.sub(r'\s+', ' ', nome_seguro).strip()
    return f"{nome_seguro}.pdf", titulo_base


def extrair_texto_com_fallback_ocr(texto_html, pdf_bytes=None, page_opt=None):
    """
    Sugestão 3.4.2: Caso a matéria na FEMURN contenha tabelas escaneadas ou texto HTML esparso (< 120 chars),
    aplica extração via pypdf sobre os bytes do PDF e, se necessário, OCR via Tesseract (lang='por').
    """
    texto_base = (texto_html or "").strip()
    if len(texto_base) >= 120:
        return texto_base, "HTML_NATIVO"

    partes_recuperadas = [texto_base] if texto_base else []
    metodo_usado = "HTML_NATIVO"

    # Camada 1: Extração via pypdf dos bytes do PDF
    if pdf_bytes and PdfReader is not None:
        try:
            leitor = PdfReader(io.BytesIO(pdf_bytes))
            texto_pdf = "\n".join((p.extract_text() or "") for p in leitor.pages).strip()
            if texto_pdf and len(texto_pdf) > len(texto_base):
                partes_recuperadas.append(texto_pdf)
                metodo_usado = "PYPDF_FALLBACK"
        except Exception as err:
            print(f"[AVISO] Falha no fallback pypdf: {err}")

    texto_atual = "\n".join(partes_recuperadas).strip()
    if len(texto_atual) >= 120:
        return texto_atual, metodo_usado

    # Camada 2: OCR via Tesseract sobre screenshot da página (se disponível)
    if page_opt is not None and pytesseract is not None and Image is not None:
        try:
            png_bytes = page_opt.screenshot(full_page=True)
            img = Image.open(io.BytesIO(png_bytes))
            texto_ocr = pytesseract.image_to_string(img, lang="por").strip()
            if texto_ocr:
                partes_recuperadas.append(texto_ocr)
                metodo_usado = "TESSERACT_OCR"
        except Exception as err:
            print(f"[AVISO] Falha no fallback OCR Tesseract: {err}")

    return "\n".join(partes_recuperadas).strip(), metodo_usado


try:
    import gemma_cataloger
except ImportError:
    try:
        from . import gemma_cataloger  # type: ignore
    except ImportError:
        gemma_cataloger = None


def montar_resumo_espaco_google_chat(dt_ini, lista_final, total_outros_municipais=0):
    """
    Sugestão 3.4.3: Monta o payload de Resumo Executivo para o Espaço do Google Chat da SMEB,
    contendo tanto o texto estruturado quanto o Card interativo (cardsV2) com links clicáveis e entidades NER.
    """
    total = len(lista_final or [])
    extra_mun = int(total_outros_municipais or 0)
    nota_mun = f"\n🏛️ _+ {extra_mun} ato(s) geral(is) da Prefeitura/Câmara catalogado(s) no Hub Olympos._" if extra_mun > 0 else ""

    if total == 0:
        texto_simples = (
            f"🔥 *Fogo de Prometheus — Monitor FEMURN ({dt_ini})*\n"
            f"ℹ️ Nenhuma publicação referente à SMEB / Educação de Ceará-Mirim foi localizada na edição de hoje."
            f"{nota_mun}"
        )
        return {"text": texto_simples}

    contagem_categorias = {}
    linhas_resumo = [
        f"🔥 *Fogo de Prometheus — Resumo Diário FEMURN ({dt_ini})*",
        f"📌 *{total} publicação(ões)* da Educação / SMEB Ceará-Mirim identificada(s):\n"
    ]

    widgets_itens = []
    for idx, pub in enumerate(lista_final[:15], start=1):
        cat = pub.get("categoria", "ATO_GABINETE")
        contagem_categorias[cat] = contagem_categorias.get(cat, 0) + 1
        titulo = pub.get("titulo_ato", "Ato Oficial")
        orgao = pub.get("orgao", "SMEB")
        cod = pub.get("codigo_identificador", "--")
        url = pub.get("url_origem", "")
        ner = pub.get("entidades_ner") or {}
        servidores = ner.get("servidores") or []
        matriculas = ner.get("matriculas") or []

        detalhe_ner = ""
        if servidores:
            detalhe_ner += f" | 👤 Servidor(es): {', '.join(servidores[:2])}"
        if matriculas:
            detalhe_ner += f" (Mat.: {', '.join(matriculas[:2])})"

        link_fmt = f"<{url}|Abrir Matéria>" if url else f"Cód: {cod}"
        linhas_resumo.append(f"{idx}. *[{cat}]* {titulo} — _{orgao}_{detalhe_ner} • {link_fmt}")

        widgets_itens.append({
            "decoratedText": {
                "topLabel": f"{cat} • {orgao} (ID: {cod})",
                "text": f"<b>{titulo}</b>{detalhe_ner}",
                "wrapText": True,
                "button": {
                    "text": "Ver Ato",
                    "onClick": {"openLink": {"url": url or FEMURN_SEARCH_URL}}
                }
            }
        })

    resumo_categorias = " • ".join(f"{k}: {v}" for k, v in contagem_categorias.items())
    linhas_resumo.append(f"\n📊 *Distribuição por Tipo:* {resumo_categorias}")
    if extra_mun > 0:
        linhas_resumo.append(f"🏛️ _+ {extra_mun} ato(s) geral(is) da Prefeitura/Câmara catalogado(s) no Hub._")

    return {
        "text": "\n".join(linhas_resumo),
        "cardsV2": [
            {
                "cardId": f"prometheus-smeb-{dt_ini.replace('/', '-')}",
                "card": {
                    "header": {
                        "title": "🔥 Fogo de Prometheus — Resumo Diário FEMURN",
                        "subtitle": f"SMEB Ceará-Mirim/RN • Edição {dt_ini} ({total} atos)"
                    },
                    "sections": [
                        {
                            "header": f"Resumo por Categoria ({resumo_categorias})",
                            "widgets": widgets_itens
                        }
                    ]
                }
            }
        ]
    }


def enviar_resumo_espaco_google_chat(chat_webhook_url, dt_ini, lista_final, total_outros_municipais=0):
    """
    Sugestão 3.4.3: Envia o resumo executivo diretamente para o Espaço do Google Chat via Webhook.
    """
    if not chat_webhook_url:
        return None
    payload_chat = montar_resumo_espaco_google_chat(dt_ini, lista_final, total_outros_municipais=total_outros_municipais)
    for tentativa in range(1, 3):
        try:
            resp = requests.post(chat_webhook_url, json=payload_chat, timeout=30)
            print(f"[GOOGLE CHAT SPACE] Status {resp.status_code}: Resumo enviado com sucesso.")
            return {"status_code": resp.status_code, "payload": payload_chat}
        except Exception as err:
            print(f"[AVISO] Falha ao enviar resumo ao Google Chat (tentativa {tentativa}/2): {err}")
            if tentativa < 2:
                time.sleep(2)
    return None


def selecionar_opcao_por_texto_parcial(page, selector_select, texto_alvo, textos_fallback=None):
    """
    Localiza um <select> na página que contenha uma <option> cujo texto case com texto_alvo
    (ou textos_fallback) de forma insensível a acentos/maiúsculas e seleciona a opção.
    """
    alvos = [texto_alvo] + (textos_fallback or [])
    alvos_norm = [normalizar_texto_sem_acentos(a) for a in alvos if a]

    # Coleta os <select> candidatos (primeiro pelo seletor específico, depois todos os <select> da página)
    candidatos = []
    try:
        if selector_select:
            candidatos.extend(page.locator(selector_select).all())
    except Exception:
        pass

    try:
        todos_selects = page.locator("select").all()
        if not candidatos:
            candidatos = todos_selects
        else:
            # Adiciona demais selects da página como fallback caso o id/name do portal seja diferente
            candidatos.extend(todos_selects)
    except Exception:
        pass

    for sel in candidatos:
        try:
            # Executa busca rápida diretamente no DOM do Chromium + dispara eventos nativos/jQuery
            res = sel.evaluate(
                """(selectEl, alvosNorm) => {
                    const norm = (s) => (s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
                    const opts = Array.from(selectEl.options || []);
                    for (const alvo of alvosNorm) {
                        for (const opt of opts) {
                            const txt = norm(opt.text || opt.textContent || '');
                            if (txt && txt.includes(alvo)) {
                                selectEl.value = opt.value;
                                opt.selected = true;
                                selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                                selectEl.dispatchEvent(new Event('input', { bubbles: true }));
                                if (window.jQuery) {
                                    try { window.jQuery(selectEl).trigger('change'); } catch (e) {}
                                }
                                return {
                                    matched: true,
                                    value: opt.value,
                                    label: (opt.text || opt.textContent || '').trim()
                                };
                            }
                        }
                    }
                    return { matched: false, totalOptions: opts.length };
                }""",
                alvos_norm
            )
            if res and res.get("matched"):
                val = res.get("value")
                label = res.get("label")
                try:
                    if val is not None and str(val) != "":
                        sel.select_option(value=str(val))
                    elif label:
                        sel.select_option(label=label)
                except Exception:
                    pass
                print(f"[SELECT OK] '{label}' selecionado (valor={val}).")
                return label
        except Exception:
            # Fallback caso sel.evaluate não esteja disponível em objetos mock de teste
            try:
                opcoes = sel.locator("option").all()
                for alvo_n in alvos_norm:
                    for opt in opcoes:
                        label = (opt.inner_text() or "").strip()
                        if alvo_n in normalizar_texto_sem_acentos(label):
                            val = opt.get_attribute("value")
                            if val:
                                sel.select_option(value=val)
                                return label
            except Exception:
                pass

    return None


def preencher_datas_pesquisa(page, dt_ini_br, dt_fim_br):
    """
    Preenche os campos 'Circulação de' e 'até' suportando tanto <input type='date'> (YYYY-MM-DD)
    quanto <input type='text'> com máscara brasileira (DD/MM/YYYY).
    """
    def para_iso(dt_br):
        partes = str(dt_br).strip().split("/")
        if len(partes) == 3:
            return f"{partes[2]}-{partes[1]}-{partes[0]}"
        return dt_br

    dt_ini_iso = para_iso(dt_ini_br)
    dt_fim_iso = para_iso(dt_fim_br)

    seletores_data = (
        "input[type='date'], input[name*='data'], input[id*='data'], "
        "input[name*='inicio'], input[name*='fim'], input[name*='de'], input[name*='ate'], "
        "input.datepicker, input[placeholder*='/']"
    )
    inputs_data = page.locator(seletores_data).all()

    if len(inputs_data) >= 2:
        for inp, val_br, val_iso in [(inputs_data[0], dt_ini_br, dt_ini_iso), (inputs_data[1], dt_fim_br, dt_fim_iso)]:
            try:
                tipo = (inp.get_attribute("type") or "text").lower()
                if tipo == "date":
                    inp.fill(val_iso)
                else:
                    try:
                        inp.fill(val_br)
                    except Exception:
                        inp.fill(val_iso)
            except Exception as err:
                print(f"[AVISO] Erro ao preencher campo de data: {err}")
        print(f"[DATAS] Período configurado: {dt_ini_br} até {dt_fim_br}")
    else:
        print(f"[AVISO] Campos de data não localizados pelo seletor ({len(inputs_data)} encontrados).")


def listar_orgaos_entidade(page, entidade_alvo: str) -> list[str]:
    """Lê dinamicamente todas as <option> de Órgãos da entidade no portal FEMURN."""
    try:
        page.goto(FEMURN_SEARCH_URL, wait_until="networkidle", timeout=60000)
        seletor_entidade = "select[name*='entidade'], select[id*='entidade'], select[id*='municipio'], select[name*='municipio']"
        ent_ok = selecionar_opcao_por_texto_parcial(page, seletor_entidade, entidade_alvo)
        if not ent_ok:
            return []
        page.wait_for_timeout(2500)
        try:
            page.wait_for_load_state("networkidle", timeout=10000)
        except Exception:
            pass

        seletor_orgao = "select[name*='busca_avancada[orgao]'], select[id*='busca_avancada_orgao'], select[name*='orgao'], select[id*='orgao'], select[id*='unidade'], select[name*='unidade']"
        sel = page.locator(seletor_orgao).first
        if not sel:
            return []
        opcoes = sel.evaluate(
            """(el) => Array.from(el.options || []).map(o => ({
                val: String(o.value || '').trim(),
                txt: String(o.text || o.textContent || '').trim()
            }))"""
        )
        vistos = set()
        lista = []
        for o in (opcoes or []):
            val = str(o.get("val") or "").strip()
            txt = str(o.get("txt") or "").strip()
            norm = normalizar_texto_sem_acentos(txt)
            if not txt or not val:
                continue
            if norm in ("selecione", "todos", "todas", "todos os orgaos", "-- selecione --"):
                continue
            if txt not in vistos:
                vistos.add(txt)
                lista.append(txt)
        return lista
    except Exception as err:
        print(f"[AVISO] Não foi possível listar órgãos de '{entidade_alvo}': {err}")
        return []


def buscar_codigos_ja_catalogados_supabase(
    supabase_url: str | None = None,
    service_key: str | None = None,
) -> dict[str, dict]:
    """
    Consulta no Supabase os códigos FEMURN já persistidos com metadados completos
    (catalogado_por_ia, url_drive e relevancia_smeb) para skip idempotente pré-download/pré-IA.
    """
    url_base = _normalize_supabase_url(supabase_url or os.getenv("SUPABASE_URL"))
    key = (service_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url_base or not key or not hasattr(requests, "get"):
        return {}
    try:
        resp = requests.get(
            f"{url_base}/rest/v1/publicacoes_diario"
            "?select=codigo_femurn,catalogado_por_ia,url_drive,relevancia_smeb"
            "&order=data_publicacao.desc&limit=2000",
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Accept": "application/json"},
            timeout=20,
        )
        if 200 <= resp.status_code < 300:
            rows = resp.json() or []
            out: dict[str, dict] = {}
            for r in rows:
                if not isinstance(r, dict):
                    continue
                cod = str(r.get("codigo_femurn") or "").strip().upper()
                if cod:
                    out[cod] = {
                        "catalogado_por_ia": bool(r.get("catalogado_por_ia")),
                        "url_drive": str(r.get("url_drive") or "").strip(),
                        "relevancia_smeb": bool(r.get("relevancia_smeb", True)),
                    }
            return out
    except Exception:
        pass
    return {}


def carregar_codigos_ja_catalogados_ia(supabase_url: str | None = None, service_key: str | None = None) -> set[str]:
    """Consulta no Supabase quais codigo_femurn já possuem catalogado_por_ia=true para evitar reuso de cota."""
    mapa = buscar_codigos_ja_catalogados_supabase(supabase_url=supabase_url, service_key=service_key)
    return {cod for cod, meta in mapa.items() if meta.get("catalogado_por_ia")}


def executar_ciclo_pesquisa(
    page,
    entidade_alvo,
    orgao_alvo,
    aplicar_filtro_keywords,
    lista_keywords=None,
    urls_ja_processadas=None,
    codigos_ja_catalogados=None,
    dt_ini_override: str | None = None,
    dt_fim_override: str | None = None,
    codigos_skip_download: set[str] | None = None,
):
    publicacoes_coletadas = []
    if dt_ini_override:
        dt_ini = dt_ini_override
        dt_fim = dt_fim_override or dt_ini_override
    else:
        dt_ini, dt_fim = obter_intervalo_datas()
    termos_filtro = lista_keywords if lista_keywords is not None else KEYWORDS_EDUCACAO
    if urls_ja_processadas is None:
        urls_ja_processadas = set()
    if codigos_ja_catalogados is None:
        codigos_ja_catalogados = set()

    page.goto(FEMURN_SEARCH_URL, wait_until="networkidle", timeout=60000)

    # 1. Selecionar Município (Entidade)
    seletor_entidade = "select[name*='entidade'], select[id*='entidade'], select[id*='municipio'], select[name*='municipio']"
    entidade_selecionada = selecionar_opcao_por_texto_parcial(page, seletor_entidade, entidade_alvo)
    if not entidade_selecionada:
        print(f"[AVISO] Entidade não localizada no select: {entidade_alvo}")
        return []

    # 2. Aguardar carregamento AJAX do dropdown de Órgão (se aplicável)
    page.wait_for_timeout(2500)
    try:
        page.wait_for_load_state("networkidle", timeout=10000)
    except Exception:
        pass

    if orgao_alvo:
        seletor_orgao = "select[name*='busca_avancada[orgao]'], select[id*='busca_avancada_orgao'], select[name*='orgao'], select[id*='orgao'], select[id*='unidade'], select[name*='unidade']"
        fallbacks_orgao = []
        if "Educação" in orgao_alvo:
            fallbacks_orgao = ["Secretaria Municipal de Educação", "Educação Básica", "Educação"]
        elif "Gabinete" in orgao_alvo:
            fallbacks_orgao = ["Gabinete"]

        orgao_selecionado = selecionar_opcao_por_texto_parcial(
            page, seletor_orgao, orgao_alvo, textos_fallback=fallbacks_orgao
        )
        if not orgao_selecionado:
            print(f"[INFO] Órgão '{orgao_alvo}' sem matérias ou não listado no AJAX; pulando ciclo.")
            return []

    # 3. Preencher intervalo "Circulação de" e "até"
    preencher_datas_pesquisa(page, dt_ini, dt_fim)

    # 4. Submeter pesquisa
    botao_pesquisar = page.locator("button[type='submit'], input[type='submit'], button:has-text('Pesquisar')").first
    botao_pesquisar.click()
    page.wait_for_load_state("networkidle", timeout=45000)

    # 5. Extrair links das matérias encontradas na tabela de resultados
    links_materias = page.locator("a[href*='/materia/'], a:has-text('Visualizar'), a:has-text('Ver matéria')").all()
    itens_materias = []
    codigos_vistos_ciclo = set()

    for lk in links_materias:
        href = lk.get_attribute("href")
        if not href:
            continue
        url_completa = href if href.startswith("http") else f"https://www.diariomunicipal.com.br{href}"
        m_cod_url = re.search(r"/materia/([A-Za-z0-9]+)", url_completa)
        chave_dedup = m_cod_url.group(1).upper() if m_cod_url else url_completa

        if chave_dedup in urls_ja_processadas or chave_dedup in codigos_vistos_ciclo:
            continue

        # Captura também o texto do container/card na página de busca como contexto adicional
        texto_contexto = ""
        try:
            texto_contexto = lk.evaluate(
                """(el) => {
                    const container = el.closest('tr, li, article, .materia, .resultado, .item, div.row, div.card') || el.parentElement;
                    return container ? (container.innerText || '').trim() : '';
                }"""
            )
        except Exception:
            pass

        codigos_vistos_ciclo.add(chave_dedup)
        itens_materias.append((chave_dedup, url_completa, texto_contexto))

    print(f"[CICLO] {entidade_alvo} | {orgao_alvo or 'Todos'}: {len(itens_materias)} matérias novas listadas.")

    recatalogar_forca_total = os.getenv("RECATALOGAR_IA", "false").strip().lower() == "true"
    skip_download_set = codigos_skip_download if codigos_skip_download is not None else set()

    # 6. Baixar/extrair cada matéria via page.request.get (imune a net::ERR_ABORTED em links /download/materia/)
    for chave_dedup, url_mat, texto_contexto in itens_materias:
        try:
            if (
                not recatalogar_forca_total
                and chave_dedup in skip_download_set
            ):
                urls_ja_processadas.add(chave_dedup)
                print(f"[SKIP IDEMPOTENTE] {chave_dedup} já catalogado e sincronizado; pulando download/IA.")
                continue

            urls_ja_processadas.add(chave_dedup)
            urls_ja_processadas.add(url_mat)

            texto_html = ""
            pdf_bytes = b""
            titulo_h5 = ""
            html_raw_para_pdf = ""

            # 6.1 Tenta buscar a versão HTML de visualização (/femurn/materia/CODIGO) se disponível
            url_vis = url_mat.replace("/download/materia/", "/materia/")
            url_dl = url_mat if "/download/materia/" in url_mat else url_mat.replace("/materia/", "/download/materia/")

            # Busca via cliente HTTP do contexto Playwright (prioriza /materia/ para extrair div#materia > h5)
            candidate_urls = [url_vis, url_dl] if url_dl != url_vis else [url_mat]
            for candidate_url in candidate_urls:
                try:
                    resp = page.request.get(candidate_url, timeout=30000)
                    if not resp.ok:
                        continue
                    raw_bytes = resp.body()
                    ct = (resp.headers.get("content-type") or "").lower()

                    if raw_bytes.startswith(b"%PDF") or "application/pdf" in ct:
                        pdf_bytes = raw_bytes
                    elif b"<html" in raw_bytes[:800].lower() or b"<!doctype" in raw_bytes[:800].lower() or "html" in ct:
                        html_str = raw_bytes.decode("utf-8", errors="replace")
                        if not html_raw_para_pdf or len(html_str) > len(html_raw_para_pdf):
                            html_raw_para_pdf = html_str
                        cand_h5 = extrair_titulo_h5_materia(html_str)
                        if cand_h5 and (not titulo_h5 or len(cand_h5) > len(titulo_h5)):
                            titulo_h5 = cand_h5
                        if BeautifulSoup is not None:
                            soup = BeautifulSoup(html_str, "html.parser")
                            texto_extraido = soup.get_text(separator="\n", strip=True)
                            if len(texto_extraido) > len(texto_html):
                                texto_html = texto_extraido
                    elif raw_bytes:
                        # Caso retorne RTF, DOC ou texto plano em /download/materia/
                        texto_bruto = raw_bytes.decode("utf-8", errors="ignore")
                        if len(texto_bruto) < 50:
                            texto_bruto = raw_bytes.decode("latin-1", errors="ignore")
                        if texto_bruto.startswith("{\\rtf"):
                            # Remove tags de controle RTF básicas preservando o texto
                            texto_bruto = re.sub(r"\\[a-z]+\d*\s?|[{}]", " ", texto_bruto)
                        if len(texto_bruto.strip()) > len(texto_html):
                            texto_html = texto_bruto.strip()
                except Exception as req_err:
                    print(f"[AVISO] Falha ao requisitar {candidate_url}: {req_err}")

            # 6.1b Só renderiza HTML -> PDF via Chromium se nenhum endpoint candidato retornou PDF nativo
            if not pdf_bytes and html_raw_para_pdf:
                temp_page = page.context.new_page()
                try:
                    temp_page.set_content(html_raw_para_pdf, wait_until="domcontentloaded", timeout=15000)
                    pdf_bytes = temp_page.pdf(format="A4", print_background=True)
                except Exception as pdf_html_err:
                    print(f"[AVISO] Falha ao converter HTML em PDF via Chromium para {url_mat}: {pdf_html_err}")
                finally:
                    temp_page.close()

            # 6.2 Combina com o texto do card da listagem se necessário
            if texto_contexto and texto_contexto not in texto_html:
                texto_html = f"{texto_contexto}\n{texto_html}".strip()

            # 6.3 Caso o servidor não tenha retornado PDF nativo, gera um PDF A4 limpo a partir do texto extraído
            if not pdf_bytes and texto_html:
                temp_page = page.context.new_page()
                try:
                    html_fallback = (
                        "<html><head><meta charset='utf-8'></head>"
                        "<body style='font-family:serif;padding:24px;line-height:1.5;white-space:pre-wrap;'>"
                        f"<h3>Diário Oficial dos Municípios do RN (FEMURN) — Cód: {chave_dedup}</h3><hr>"
                        f"{texto_html}</body></html>"
                    )
                    temp_page.set_content(html_fallback, wait_until="domcontentloaded", timeout=15000)
                    pdf_bytes = temp_page.pdf(format="A4", print_background=True)
                finally:
                    temp_page.close()

            # Sugestão 3.4.2: Fallback de pypdf/OCR se o texto HTML for esparso ou o download for PDF direto
            texto_integral, metodo_extracao = extrair_texto_com_fallback_ocr(texto_html, pdf_bytes, None)

            if aplicar_filtro_keywords and not contem_palavra_chave(texto_integral, termos_filtro):
                continue

            # Extrair Código Identificador FEMURN (pelo texto ou diretamente pela URL /materia/DD6CE488)
            match_cod = re.search(r"Código Identificador:\s*([A-F0-9]{6,10})", texto_integral, re.IGNORECASE)
            if match_cod:
                cod_id = match_cod.group(1).upper()
            elif re.match(r"^[A-F0-9]{6,12}$", chave_dedup, re.IGNORECASE):
                cod_id = chave_dedup.upper()
            else:
                cod_id = datetime.now().strftime("%H%M%S")

            # Extrair título oficial prioritariamente do <h5> dentro de div#materia
            match_titulo = re.search(
                r"((?:REPUBLICA[ÇC][ÃA]O(?:\s+POR\s+INCORRE[ÇC][ÃA]O)?|REPUBLICAD[OA](?:\s+POR\s+INCORRE[ÇC][ÃA]O)?|"
                r"PORTARIA|EDITAL|DECRETO|LEI|EXTRATO|AVISO|TERMO|RESOLU[ÇC][ÃA]O)"
                r"(?:\s+(?:D[AEO]\s+)?(?:PORTARIA|EDITAL|DECRETO|LEI))?"
                r"\s*(?:N[º°.]?\s*[\d./-]+)?[^\n]*)",
                texto_integral,
                re.IGNORECASE
            )
            titulo_ato = titulo_h5 or (match_titulo.group(1).strip()[:180] if match_titulo else f"Ato_FEMURN_{cod_id}")

            pdf_b64 = base64.b64encode(pdf_bytes).decode("utf-8") if pdf_bytes else ""
            categoria = classificar_tipo_ato(f"{titulo_ato} {texto_integral[:600]}", orgao_origem=orgao_alvo or "")

            # Sugestão 3.4.1: Extração estruturada NER (Servidores, Matrículas, Nº do Ato)
            entidades_ner = extrair_entidades_estruturadas(texto_integral, titulo_ato)

            # Data real de circulação extraída do corpo da matéria (essencial em backfills multi-dia)
            m_data_circ = re.search(
                r"CIRCULA[ÇC][ÃA]O\s*[:\n\r\s]*(\d{2}/\d{2}/\d{4})",
                texto_integral,
                re.IGNORECASE
            )
            data_circ_item = m_data_circ.group(1) if m_data_circ else dt_ini

            # Escopo municipal + relevância SMEB determinística
            escopo_orgao, secretaria_origem, relevancia_smeb, motivo_rel = classificar_escopo_e_relevancia_smeb(
                entidade_alvo, orgao_alvo or "", titulo_ato, texto_integral
            )

            # Enriquecimento Onda 8 via Gemma 4 31B (+ escalonamento Gemini 3.5 Flash Lite se confiança < 0.75)
            ia_meta = None
            recatalogar_ia = os.getenv("RECATALOGAR_IA", "false").strip().lower() == "true"
            ia_ativa = os.getenv("PROMETHEUS_CATALOGACAO_IA_ATIVO", "true").strip().lower() != "false"
            if (
                ia_ativa
                and gemma_cataloger is not None
                and os.getenv("GEMINI_API_KEY", "").strip()
                and (recatalogar_ia or cod_id.upper() not in codigos_ja_catalogados)
            ):
                ia_meta = gemma_cataloger.catalogar_publicacao_hibrida(
                    entidade=entidade_alvo,
                    orgao=secretaria_origem,
                    data_circ=data_circ_item,
                    codigo=cod_id,
                    texto_integral=texto_integral,
                )

            if ia_meta:
                categoria = ia_meta.get("tipo_ato_canonico") or categoria
                if ia_meta.get("secretaria_origem"):
                    secretaria_origem = ia_meta["secretaria_origem"]
                if "relevancia_smeb" in ia_meta:
                    relevancia_smeb = bool(ia_meta["relevancia_smeb"]) or (escopo_orgao == "SMEB")
                if ia_meta.get("motivo_relevancia_smeb"):
                    motivo_rel = ia_meta["motivo_relevancia_smeb"]
                if ia_meta.get("numero_ato"):
                    entidades_ner["numero_ato"] = ia_meta["numero_ato"]
                if ia_meta.get("servidores"):
                    for srv_ia in ia_meta["servidores"]:
                        if srv_ia not in (entidades_ner.get("servidores") or []):
                            entidades_ner.setdefault("servidores", []).append(srv_ia)
                if ia_meta.get("matriculas"):
                    for mat_ia in ia_meta["matriculas"]:
                        if mat_ia not in (entidades_ner.get("matriculas") or []):
                            entidades_ner.setdefault("matriculas", []).append(mat_ia)

            # Padronização de Título e Nome de Arquivo:
            # Sempre prioriza o <h5> extraído de div#materia quando disponível; não sobrescreve por "Portaria - ...".
            if titulo_h5:
                tit_oficial = titulo_h5
                nome_arq = sanitizar_nome_arquivo_materia(titulo_h5, cod_id=cod_id)
            else:
                nome_arq, tit_oficial = formatar_nome_arquivo_oficial(
                    categoria=categoria,
                    numero_ato=entidades_ner.get("numero_ato"),
                    data_circulacao=data_circ_item,
                    orgao=secretaria_origem or orgao_alvo or "SMEB",
                    cod_id=cod_id
                )
                if ia_meta and ia_meta.get("titulo_canonico"):
                    tit_oficial = ia_meta["titulo_canonico"]

            # Upload de PDFs no Drive: todas as publicações do Diário Oficial unificadas em 17h2eW...
            url_drive_sa = ""
            eh_portaria_ou_normativo = categoria in ("PORTARIA", "NOMEACAO_DIRETOR", "REPUBLICACAO", "NORMATIVO_JURIDICO")
            if pdf_bytes and (relevancia_smeb or eh_portaria_ou_normativo):
                pasta_id = obter_pasta_drive_destino(
                    categoria,
                    entidade_alvo,
                    orgao=secretaria_origem or orgao_alvo or "",
                    relevancia_smeb=relevancia_smeb,
                )
                sa_drive_res = upload_pdf_direto_drive(pdf_bytes, nome_arq, pasta_id)
                if sa_drive_res:
                    url_drive_sa = sa_drive_res.get("url", "")
                    pdf_b64 = ""
            elif not relevancia_smeb:
                pdf_b64 = ""

            print(f"[MATERIA OK] Cód: {cod_id} | Escopo: {escopo_orgao} | SMEB: {relevancia_smeb} | Cat: {categoria} | Título: {tit_oficial or titulo_ato}")

            publicacoes_coletadas.append({
                "codigo_identificador": cod_id,
                "edicao": extrair_edicao_femurn(texto_html, cod_id) or extrair_edicao_femurn(texto_integral, cod_id),
                "data_circulacao": data_circ_item,
                "entidade": entidade_alvo,
                "orgao": secretaria_origem or orgao_alvo or "Câmara Municipal",
                "escopo_orgao": escopo_orgao,
                "secretaria_origem": secretaria_origem,
                "relevancia_smeb": relevancia_smeb,
                "motivo_relevancia_smeb": motivo_rel,
                "titulo_ato": tit_oficial if tit_oficial else titulo_ato,
                "titulo_original": titulo_ato,
                "nome_arquivo": nome_arq,
                "categoria": categoria,
                "metodo_extracao": metodo_extracao,
                "entidades_ner": entidades_ner,
                "url_origem": url_mat,
                "url_materia": url_vis,
                "url_drive": url_drive_sa,
                "resumo_texto": texto_integral[:1500],
                "texto_completo": texto_integral[:12000],
                "resumo_ia": (ia_meta or {}).get("resumo_executivo") or "",
                "tags_ia": (ia_meta or {}).get("tags_tematicas") or [],
                "prazos_ia": (ia_meta or {}).get("prazos_detectados") or [],
                "catalogado_por_ia": bool(ia_meta),
                "modelo_ia": (ia_meta or {}).get("modelo_ia") or None,
                "confianca_ia": (ia_meta or {}).get("confianca_ia"),
                "prompt_versao": (ia_meta or {}).get("prompt_versao") or None,
                "pdf_base64": pdf_b64
            })
        except Exception as err:
            print(f"[ERRO] Falha ao processar matéria {url_mat}: {err}")

    return publicacoes_coletadas


def _assinar_payload_webhook_gas(payload_base: dict, token: str, action: str = "fogo_prometheus") -> dict:
    """Adiciona metadados HMAC anti-replay compatíveis com 01_router_main.gs ao payload do webhook."""
    import hashlib
    import hmac
    import uuid

    clean_token = str(token or "").strip()
    assinado = dict(payload_base)
    assinado["action"] = action
    assinado["token"] = clean_token
    assinado.setdefault("dados", {})
    if clean_token:
        ts = str(int(time.time() * 1000))
        nonce = str(uuid.uuid4())
        canonical = f"{action}:{ts}:{nonce}:{{}}"
        sig = hmac.new(clean_token.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256).hexdigest()
        assinado.update(
            {
                "gateway_proxy": True,
                "gateway_timestamp": int(ts),
                "gateway_nonce": nonce,
                "gateway_signature": sig,
                "gateway_user_id": "cron-prometheus",
                "gateway_user_role": "MODERADOR",
            }
        )
    return assinado


def enviar_lotes_webhook(webhook_url, token, dt_ini, lista_final) -> dict:
    """Envia as publicações em lotes (chunks) ao GAS e retorna mapa codigo -> urlDrive gerado."""
    urls_drive_por_codigo = {}
    if not lista_final:
        payload_vazio = _assinar_payload_webhook_gas(
            {
                "modulo": "fogo_prometheus",
                "data_referencia": dt_ini,
                "total_publicacoes": 0,
                "publicacoes": [],
            },
            token,
        )
        resp = requests.post(webhook_url, json=payload_vazio, timeout=90)
        print(f"[WEBHOOK GAS - Lote Vazio] Status {resp.status_code}: {resp.text}")
        return urls_drive_por_codigo

    for idx in range(0, len(lista_final), MAX_PDFS_POR_LOTE_WEBHOOK):
        fatia = lista_final[idx:idx + MAX_PDFS_POR_LOTE_WEBHOOK]
        payload = _assinar_payload_webhook_gas(
            {
                "modulo": "fogo_prometheus",
                "data_referencia": dt_ini,
                "total_publicacoes": len(fatia),
                "publicacoes": fatia,
            },
            token,
        )
        for tentativa in range(1, 4):
            try:
                resp = requests.post(webhook_url, json=payload, timeout=90)
                print(f"[WEBHOOK GAS - Lote {idx // MAX_PDFS_POR_LOTE_WEBHOOK + 1}] Status {resp.status_code}: {resp.text}")
                try:
                    data_resp = resp.json()
                    if isinstance(data_resp, dict) and data_resp.get("ok") is False:
                        print(
                            f"[WEBHOOK GAS AVISO] GAS rejeitou lote ({data_resp.get('code') or 'ERR'}): "
                            f"{data_resp.get('mensagem') or 'verifique OLYMPOS_SECRET_TOKEN entre GitHub e ScriptProperties'}"
                        )
                    elif isinstance(data_resp, dict) and isinstance(data_resp.get("detalhes"), list):
                        for det in data_resp["detalhes"]:
                            if isinstance(det, dict):
                                c_det = str(det.get("codigo") or "").strip().upper()
                                u_det = str(det.get("urlDrive") or det.get("url_drive") or "").strip()
                                if c_det and u_det:
                                    urls_drive_por_codigo[c_det] = u_det
                except Exception:
                    pass
                break
            except requests.RequestException as err:
                print(f"[AVISO] Falha na tentativa {tentativa}/3 de envio ao Webhook: {err}")
                if tentativa < 3:
                    time.sleep(3 * tentativa)

    return urls_drive_por_codigo


def _normalize_supabase_url(raw_url: str | None) -> str:
    clean = str(raw_url or "").strip().rstrip("/")
    if not clean:
        return ""
    clean = re.sub(r"/(?:rest|auth|functions|storage)/v1(?:/.*)?$", "", clean, flags=re.IGNORECASE)
    return clean.rstrip("/")


def sincronizar_supabase_publicacoes(publicacoes: list, dt_referencia: str) -> bool:
    """Realiza batch upsert atômico e idempotente das matérias mineradas na tabela publicacoes_diario do Supabase."""
    supabase_url = _normalize_supabase_url(os.getenv("SUPABASE_URL"))
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not supabase_url or not service_role_key:
        print("[SUPABASE] SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados. Pulando persistência direta no Supabase.")
        return False

    if not publicacoes:
        print("[SUPABASE] Nenhuma publicação para sincronizar nesta execução.")
        return True

    endpoint = f"{supabase_url}/rest/v1/publicacoes_diario?on_conflict=codigo_femurn"
    headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=representation"
    }

    url_backup_sheet = "https://docs.google.com/spreadsheets/d/1tU6rvgB2jNGaGqHK1oecNMQX7-5QcB8Q-1fNgzWcZqs/edit"

    # Converter para o schema de publicacoes_diario SSOT V3
    lote = []
    for pub in publicacoes:
        data_pub = pub.get("data_publicacao") or pub.get("data_circulacao") or dt_referencia
        if "/" in str(data_pub):
            partes = str(data_pub).split("/")
            if len(partes) == 3:
                data_pub = f"{partes[2]}-{partes[1]}-{partes[0]}"

        entidades = pub.get("entidades_ner") or {}
        servidores = entidades.get("servidores") or []
        if isinstance(servidores, str):
            servidores = [servidores]

        matriculas = entidades.get("matriculas") or []
        if isinstance(matriculas, str):
            matriculas = [matriculas]

        cod_femurn = str(pub.get("codigo_identificador") or "").strip()
        url_drive = str(pub.get("url_drive") or pub.get("urlDrive") or "")

        lote.append({
            "codigo_femurn": cod_femurn,
            "data_publicacao": data_pub,
            "edicao": str(pub.get("edicao") or "").strip() or None,
            "titulo": str(pub.get("titulo_ato") or (f"Publicação FEMURN - {cod_femurn}" if cod_femurn else "Publicação SMEB")),
            "ato_tipo": str(pub.get("categoria", "Ato Oficial")),
            "orgao": " ".join(str(pub.get("orgao") or "SMEB").split()),
            "numero_ato": str(entidades.get("numero_ato") or ""),
            "servidores_envolvidos": servidores,
            "matriculas": matriculas,
            "url_drive": url_drive,
            "url_planilha_backup": url_backup_sheet,
            "escopo_orgao": str(pub.get("escopo_orgao") or "SMEB"),
            "secretaria_origem": " ".join(str(pub.get("secretaria_origem") or pub.get("orgao") or "SMEB").split()),
            "relevancia_smeb": bool(pub.get("relevancia_smeb", True)),
            "motivo_relevancia_smeb": str(pub.get("motivo_relevancia_smeb") or ""),
            "resumo_ia": str(pub.get("resumo_ia") or ""),
            "tags_ia": pub.get("tags_ia") if isinstance(pub.get("tags_ia"), list) else [],
            "prazos_ia": pub.get("prazos_ia") if isinstance(pub.get("prazos_ia"), list) else [],
            "catalogado_por_ia": bool(pub.get("catalogado_por_ia", False)),
            "modelo_ia": pub.get("modelo_ia"),
            "confianca_ia": pub.get("confianca_ia"),
            "prompt_versao": pub.get("prompt_versao"),
            "conteudo_ner": {
                "codigo_identificador": cod_femurn,
                "entidade": pub.get("entidade"),
                "orgao": pub.get("orgao"),
                "secretaria_origem": pub.get("secretaria_origem") or pub.get("orgao"),
                "url_materia": pub.get("url_materia") or pub.get("url_origem"),
                "link_pdf": pub.get("link_pdf"),
                "numero_ato": entidades.get("numero_ato"),
                "resumo_texto": pub.get("resumo_texto", "")[:1000] if pub.get("resumo_texto") else "",
                "resumo_ia": pub.get("resumo_ia", "")
            }
        })

    chunk_size = 50
    sucesso_total = True
    read_headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Accept": "application/json",
    }
    patch_headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    insert_headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    for i in range(0, len(lote), chunk_size):
        chunk = lote[i:i + chunk_size]
        lote_idx = i // chunk_size + 1
        try:
            resp = requests.post(endpoint, json=chunk, headers=headers, timeout=60)
            if resp.status_code == 400 and ("42703" in (resp.text or "") or "PGRST204" in (resp.text or "")):
                # Fallback caso Migration 042 (colunas Onda 8) ainda não tenha sido aplicada no remoto
                onda8_cols = {
                    "resumo", "texto_completo", "escopo_orgao", "secretaria_origem", "relevancia_smeb",
                    "motivo_relevancia_smeb", "resumo_ia", "tags_ia", "prazos_ia",
                    "catalogado_por_ia", "modelo_ia", "confianca_ia", "prompt_versao"
                }
                chunk = [{k: v for k, v in item.items() if k not in onda8_cols} for item in chunk]
                resp = requests.post(endpoint, json=chunk, headers=headers, timeout=60)
            if 200 <= resp.status_code < 300:
                print(f"[SUPABASE - Lote {lote_idx}] {len(chunk)} publicações gravadas com sucesso (HTTP {resp.status_code}).")
            elif resp.status_code == 400 and "42P10" in (resp.text or ""):
                # Fallback idempotente para índice único parcial (WHERE codigo_femurn IS NOT NULL)
                cods = [str(item.get("codigo_femurn") or "").strip() for item in chunk if str(item.get("codigo_femurn") or "").strip()]
                existentes = set()
                if cods and hasattr(requests, "get"):
                    cods_csv = ",".join(f'"{c.replace(chr(34), "")}"' for c in cods)
                    check_url = f"{supabase_url}/rest/v1/publicacoes_diario?select=codigo_femurn&codigo_femurn=in.({quote(cods_csv, safe=',')})"
                    r_check = requests.get(check_url, headers=read_headers, timeout=30)
                    if 200 <= r_check.status_code < 300:
                        try:
                            for row in (r_check.json() or []):
                                if isinstance(row, dict) and row.get("codigo_femurn"):
                                    existentes.add(str(row["codigo_femurn"]).strip())
                        except Exception:
                            pass

                novos = [item for item in chunk if str(item.get("codigo_femurn") or "").strip() not in existentes]
                atualizar = [item for item in chunk if str(item.get("codigo_femurn") or "").strip() in existentes]
                lote_ok = True

                if novos:
                    r_ins = requests.post(
                        f"{supabase_url}/rest/v1/publicacoes_diario",
                        json=novos,
                        headers=insert_headers,
                        timeout=60,
                    )
                    if not (200 <= r_ins.status_code < 300):
                        print(f"[SUPABASE FALLBACK ERRO POST - Lote {lote_idx}] HTTP {r_ins.status_code}: {r_ins.text}")
                        lote_ok = False

                for item in atualizar:
                    cod = str(item.get("codigo_femurn") or "").strip()
                    if not cod or not hasattr(requests, "patch"):
                        continue
                    r_upd = requests.patch(
                        f"{supabase_url}/rest/v1/publicacoes_diario?codigo_femurn=eq.{quote(cod, safe='')}",
                        json=item,
                        headers=patch_headers,
                        timeout=30,
                    )
                    if not (200 <= r_upd.status_code < 300):
                        print(f"[SUPABASE FALLBACK ERRO PATCH - {cod}] HTTP {r_upd.status_code}: {r_upd.text}")
                        lote_ok = False

                if lote_ok:
                    print(
                        f"[SUPABASE FALLBACK 42P10 - Lote {lote_idx}] Inseridos {len(novos)} novo(s), "
                        f"atualizados {len(atualizar)} existente(s) com sucesso."
                    )
                else:
                    sucesso_total = False
            else:
                print(f"[SUPABASE ERRO - Lote {lote_idx}] HTTP {resp.status_code}: {resp.text}")
                sucesso_total = False
        except Exception as err:
            print(f"[SUPABASE EXCEPTION] Erro de comunicação: {err}")
            sucesso_total = False

    return sucesso_total


def registrar_notificacoes_femurn(
    publicacoes: list,
    dt_referencia: str,
    supabase_url: str | None = None,
    service_role_key: str | None = None,
) -> bool:
    """Envia alerta consolidado da edição FEMURN para public.notificacoes (não-bloqueante)."""
    url_base = _normalize_supabase_url(supabase_url or os.getenv("SUPABASE_URL"))
    srv_key = service_role_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url_base or not srv_key or not publicacoes:
        return False

    try:
        dt_clean = str(dt_referencia or "").strip() or "hoje"
        total = len(publicacoes)
        primeiro_titulo = str(publicacoes[0].get("titulo_ato") or publicacoes[0].get("categoria") or "Ato SMEB").strip()
        notif = [{
            "destinatario_roles": ["MODERADOR", "ADMIN_GABINETE", "RH_COMISSAO", "JURIDICO"],
            "categoria": "FEMURN",
            "severidade": "AVISO",
            "titulo": f"FEMURN ({dt_clean}): {total} publicação(ões) relevante(s)",
            "mensagem": f"Primeiro destaque: {primeiro_titulo[:180]}. Consulte o Diário Oficial no Hub.",
            "link_rota": "#diario-oficial",
            "dedup_key": f"femurn_lote:{dt_clean}:{total}",
        }]
        resp = requests.post(
            f"{url_base.rstrip('/')}/rest/v1/notificacoes?on_conflict=dedup_key",
            json=notif,
            headers={
                "apikey": srv_key,
                "Authorization": f"Bearer {srv_key}",
                "Content-Type": "application/json",
                "Prefer": "resolution=ignore-duplicates,return=minimal",
            },
            timeout=20,
        )
        return 200 <= resp.status_code < 300
    except Exception as err:
        print(f"[FEMURN NOTIF AVISO] Falha não-bloqueante ao notificar: {err}")
        return False


def gerar_planilha_diaria_csv(publicacoes: list, dt_referencia: str, output_dir: str = ".") -> str:
    """
    Gera o arquivo de planilha diária com nome padronizado 'Publicações de dd-mm-yyyy.csv'.
    Exporta todas as colunas canônicas para arquivamento na pasta FOLDER_PLANILHAS_DIARIO (17h2eWxeZqXReWO397KeEd8UlZ2VOqVol).
    """
    import csv

    dt_clean = str(dt_referencia or "").strip()
    dia, mes, ano = "01", "01", "2026"
    if "/" in dt_clean:
        partes = dt_clean.split("/")
        if len(partes) == 3:
            dia, mes, ano = partes[0].zfill(2), partes[1].zfill(2), partes[2]
    elif "-" in dt_clean:
        partes = dt_clean.split("-")
        if len(partes) == 3:
            if len(partes[0]) == 4:
                ano, mes, dia = partes[0], partes[1].zfill(2), partes[2].zfill(2)
            else:
                dia, mes, ano = partes[0].zfill(2), partes[1].zfill(2), partes[2]
    else:
        try:
            hoje = datetime.now(TZ_FORTALEZA)
            dia, mes, ano = f"{hoje.day:02d}", f"{hoje.month:02d}", f"{hoje.year}"
        except Exception:
            dia, mes, ano = "07", "11", "2026"

    nome_arquivo = f"Publicações de {dia}-{mes}-{ano}.csv"
    caminho = os.path.join(output_dir, nome_arquivo)

    colunas = [
        "Data Circulação",
        "Código FEMURN",
        "Órgão",
        "Categoria",
        "Nº do Ato",
        "Título do Ato",
        "Servidores Identificados (NER)",
        "Matrículas",
        "URL do PDF no Drive",
        "Relevância SMEB",
        "Resumo IA"
    ]

    try:
        os.makedirs(output_dir, exist_ok=True)
        with open(caminho, mode="w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f)
            writer.writerow(colunas)
            for pub in publicacoes:
                entidades = pub.get("entidades_ner") or {}
                servidores = entidades.get("servidores") or []
                servidores_str = ", ".join(servidores) if isinstance(servidores, list) else str(servidores or "")

                matriculas = entidades.get("matriculas") or []
                matriculas_str = ", ".join(matriculas) if isinstance(matriculas, list) else str(matriculas or "")

                data_pub = pub.get("data_publicacao") or pub.get("data_circulacao") or f"{dia}/{mes}/{ano}"
                cod = pub.get("codigo_identificador") or pub.get("codigo") or ""
                orgao = pub.get("secretaria_origem") or pub.get("orgao") or "SMEB"
                cat = pub.get("categoria") or "ATO_OFICIAL"
                num_ato = entidades.get("numero_ato") or ""
                titulo = pub.get("titulo_ato") or pub.get("resumo") or "Ato Oficial"
                url_pdf = pub.get("url_drive") or pub.get("urlDrive") or pub.get("link_pdf") or pub.get("url_materia") or ""
                rel_smeb = "Sim" if pub.get("relevancia_smeb", True) else "Geral Municipal"
                resumo_ia = str(pub.get("resumo_ia") or "").replace("\n", " ").strip()[:350]

                writer.writerow([
                    data_pub,
                    cod,
                    orgao,
                    cat,
                    num_ato,
                    titulo,
                    servidores_str,
                    matriculas_str,
                    url_pdf,
                    rel_smeb,
                    resumo_ia
                ])
        print(f"[PROMETHEUS] Planilha diária gerada: {nome_arquivo} ({len(publicacoes)} matérias)")
    except Exception as errCsv:
        print(f"[PROMETHEUS AVISO] Não foi possível gerar CSV local: {errCsv}")

    return caminho


def _executar_rodada_coleta(
    page,
    modo_coleta: str,
    secao_custom: str,
    urls_ja_processadas: set,
    codigos_catalogados: set,
    dt_ini_override: str | None = None,
    dt_fim_override: str | None = None,
    codigos_skip_download: set[str] | None = None,
    checkpoint_supabase: bool = False,
    dt_referencia_checkpoint: str = "",
) -> list:
    """Executa uma rodada completa (INTEGRAL ou SMEB_ONLY) com checkpoint incremental por órgão no Supabase."""
    coletadas = []
    dt_ckpt = dt_referencia_checkpoint or dt_fim_override or dt_ini_override or ""

    def _persistir_checkpoint(lote_orgao: list, label_orgao: str) -> None:
        coletadas.extend(lote_orgao)
        if checkpoint_supabase and lote_orgao:
            webhook_url_ckpt = os.getenv("GAS_WEBHOOK_URL")
            token_ckpt = os.getenv("OLYMPOS_SECRET_TOKEN")
            pendentes_gas = [
                p for p in lote_orgao
                if p.get("relevancia_smeb", True) and not p.get("url_drive") and p.get("pdf_base64")
            ]
            if webhook_url_ckpt and pendentes_gas:
                urls_ckpt = enviar_lotes_webhook(webhook_url_ckpt, token_ckpt, dt_ckpt, pendentes_gas) or {}
                for p in pendentes_gas:
                    cod_u = str(p.get("codigo_identificador") or "").strip().upper()
                    if cod_u and urls_ckpt.get(cod_u):
                        p["url_drive"] = urls_ckpt[cod_u]
                    p["pdf_base64"] = ""
                    p["_gas_enviado"] = True
            sincronizar_supabase_publicacoes(lote_orgao, dt_ckpt)
            print(f"[CHECKPOINT SUPABASE] {len(lote_orgao)} matéria(s) persistida(s) após '{label_orgao}'.")

    if modo_coleta == "INTEGRAL" and not secao_custom:
        orgaos_prefeitura = listar_orgaos_entidade(page, "Prefeitura Municipal de Ceará-Mirim")
        if orgaos_prefeitura:
            print(f"[PROMETHEUS INTEGRAL] {len(orgaos_prefeitura)} órgão(s) detectado(s) na Prefeitura Municipal de Ceará-Mirim.")
            for org_nome in orgaos_prefeitura:
                lote_org = executar_ciclo_pesquisa(
                    page,
                    entidade_alvo="Prefeitura Municipal de Ceará-Mirim",
                    orgao_alvo=org_nome,
                    aplicar_filtro_keywords=False,
                    urls_ja_processadas=urls_ja_processadas,
                    codigos_ja_catalogados=codigos_catalogados,
                    dt_ini_override=dt_ini_override,
                    dt_fim_override=dt_fim_override,
                    codigos_skip_download=codigos_skip_download,
                )
                _persistir_checkpoint(lote_org, org_nome)
        else:
            lote_pref = executar_ciclo_pesquisa(
                page,
                entidade_alvo="Prefeitura Municipal de Ceará-Mirim",
                orgao_alvo=None,
                aplicar_filtro_keywords=False,
                urls_ja_processadas=urls_ja_processadas,
                codigos_ja_catalogados=codigos_catalogados,
                dt_ini_override=dt_ini_override,
                dt_fim_override=dt_fim_override,
                codigos_skip_download=codigos_skip_download,
            )
            _persistir_checkpoint(lote_pref, "Prefeitura Municipal (Geral)")

        lote_cam = executar_ciclo_pesquisa(
            page,
            entidade_alvo="Câmara Municipal de Ceará-Mirim",
            orgao_alvo=None,
            aplicar_filtro_keywords=False,
            urls_ja_processadas=urls_ja_processadas,
            codigos_ja_catalogados=codigos_catalogados,
            dt_ini_override=dt_ini_override,
            dt_fim_override=dt_fim_override,
            codigos_skip_download=codigos_skip_download,
        )
        _persistir_checkpoint(lote_cam, "Câmara Municipal de Ceará-Mirim")
    else:
        lote_smeb = executar_ciclo_pesquisa(
            page,
            entidade_alvo="Prefeitura Municipal de Ceará-Mirim",
            orgao_alvo="Secretaria Municipal de Educação Básica",
            aplicar_filtro_keywords=False,
            urls_ja_processadas=urls_ja_processadas,
            codigos_ja_catalogados=codigos_catalogados,
            dt_ini_override=dt_ini_override,
            dt_fim_override=dt_fim_override,
            codigos_skip_download=codigos_skip_download,
        )
        _persistir_checkpoint(lote_smeb, "SMEB")
        lote_gab = executar_ciclo_pesquisa(
            page,
            entidade_alvo="Prefeitura Municipal de Ceará-Mirim",
            orgao_alvo="Gabinete do Prefeito",
            aplicar_filtro_keywords=True,
            lista_keywords=KEYWORDS_EDUCACAO,
            urls_ja_processadas=urls_ja_processadas,
            codigos_ja_catalogados=codigos_catalogados,
            dt_ini_override=dt_ini_override,
            dt_fim_override=dt_fim_override,
            codigos_skip_download=codigos_skip_download,
        )
        _persistir_checkpoint(lote_gab, "Gabinete do Prefeito")
        lote_cam_edu = executar_ciclo_pesquisa(
            page,
            entidade_alvo="Câmara Municipal de Ceará-Mirim",
            orgao_alvo=None,
            aplicar_filtro_keywords=True,
            lista_keywords=KEYWORDS_LEGISLATIVO,
            urls_ja_processadas=urls_ja_processadas,
            codigos_ja_catalogados=codigos_catalogados,
            dt_ini_override=dt_ini_override,
            dt_fim_override=dt_fim_override,
            codigos_skip_download=codigos_skip_download,
        )
        _persistir_checkpoint(lote_cam_edu, "Câmara Municipal (Legislativo)")
        if secao_custom:
            print(f"[PROMETHEUS] Executando ciclo para seção solicitada via SECAO_DIARIO_OFICIAL: {secao_custom}")
            lote_custom = executar_ciclo_pesquisa(
                page,
                entidade_alvo="Prefeitura Municipal de Ceará-Mirim",
                orgao_alvo=secao_custom,
                aplicar_filtro_keywords=False,
                urls_ja_processadas=urls_ja_processadas,
                codigos_ja_catalogados=codigos_catalogados,
                dt_ini_override=dt_ini_override,
                dt_fim_override=dt_fim_override,
                codigos_skip_download=codigos_skip_download,
            )
            _persistir_checkpoint(lote_custom, secao_custom)
    return coletadas


def calcular_sla_publicacao_brt(data_ref_str: str, dt_exec_utc: datetime | None = None) -> dict:
    """
    Calcula o horário efetivo de execução em America/Fortaleza e se a entrega atendeu ao SLA <= 08:00 BRT.
    Em coletas noturnas (ex.: 23:00 BRT visando a edição do dia seguinte), data_referencia > data_brt => SLA atendido.
    """
    dt_base_utc = dt_exec_utc or datetime.now(timezone.utc)
    if dt_base_utc.tzinfo is None:
        dt_base_utc = dt_base_utc.replace(tzinfo=timezone.utc)
    dt_brt = dt_base_utc.astimezone(TZ_FORTALEZA)
    horario_brt = dt_brt.strftime("%H:%M")

    raw = str(data_ref_str or "").strip()
    data_ref_date = dt_brt.date()
    try:
        if "/" in raw:
            d, m, y = raw.split("/")[:3]
            data_ref_date = datetime(int(y), int(m), int(d)).date()
        elif "-" in raw:
            partes = raw.split("-")[:3]
            if len(partes[0]) == 4:
                data_ref_date = datetime(int(partes[0]), int(partes[1]), int(partes[2])).date()
            else:
                data_ref_date = datetime(int(partes[2]), int(partes[1]), int(partes[0])).date()
    except Exception:
        pass

    if data_ref_date > dt_brt.date():
        dentro_sla = True
    elif data_ref_date == dt_brt.date():
        dentro_sla = (dt_brt.hour < 8) or (dt_brt.hour == 8 and dt_brt.minute == 0)
    else:
        dentro_sla = False

    return {
        "data_referencia": data_ref_date.strftime("%Y-%m-%d"),
        "horario_brt": horario_brt,
        "dentro_sla_08h": dentro_sla,
    }


def registrar_execucao_diario_supabase(
    exec_data: dict,
    supabase_url: str | None = None,
    service_role_key: str | None = None,
) -> bool:
    """Registra execução consolidada do pipeline Fogo de Prometheus em public.diario_execucoes (não-bloqueante)."""
    url_base = _normalize_supabase_url(supabase_url or os.getenv("SUPABASE_URL"))
    srv_key = service_role_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url_base or not srv_key:
        return False

    try:
        payload = {
            "data_referencia": exec_data.get("data_referencia"),
            "modo_coleta": str(exec_data.get("modo_coleta") or "INTEGRAL").upper()[:20],
            "usou_fallback_data": bool(exec_data.get("usou_fallback_data", False)),
            "status": str(exec_data.get("status") or "OK").upper()[:20],
            "duracao_ms": max(0, int(exec_data.get("duracao_ms") or 0)),
            "horario_brt": str(exec_data.get("horario_brt") or "")[:16],
            "dentro_sla_08h": bool(exec_data.get("dentro_sla_08h", True)),
            "total_publicacoes": max(0, int(exec_data.get("total_publicacoes") or 0)),
            "total_smeb": max(0, int(exec_data.get("total_smeb") or 0)),
            "ia_tentativas": max(0, int(exec_data.get("ia_tentativas") or 0)),
            "ia_sucessos": max(0, int(exec_data.get("ia_sucessos") or 0)),
            "ia_falhas_402": max(0, int(exec_data.get("ia_falhas_402") or 0)),
            "ia_falhas_429": max(0, int(exec_data.get("ia_falhas_429") or 0)),
            "ia_outras_falhas": max(0, int(exec_data.get("ia_outras_falhas") or 0)),
            "taxa_falha_ia": round(float(exec_data.get("taxa_falha_ia") or 0.0), 2),
            "metodo_upload_drive": str(exec_data.get("metodo_upload_drive") or "NONE")[:32],
            "github_run_id": str(exec_data.get("github_run_id") or "")[:64] or None,
            "detalhes_json": exec_data.get("detalhes_json") if isinstance(exec_data.get("detalhes_json"), dict) else {},
        }
        resp = requests.post(
            f"{url_base.rstrip('/')}/rest/v1/diario_execucoes",
            json=payload,
            headers={
                "apikey": srv_key,
                "Authorization": f"Bearer {srv_key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
            timeout=15,
        )
        ok = 200 <= resp.status_code < 300
        if not ok:
            print(f"[TELEMETRIA DIARIO AVISO] HTTP {resp.status_code} ao registrar diario_execucoes.")
        return ok
    except Exception as err:
        print(f"[TELEMETRIA DIARIO AVISO] Falha não-bloqueante ao registrar diario_execucoes: {err}")
        return False


def main():
    t0_exec = time.monotonic()
    _gemma_mod = None
    try:
        try:
            import gemma_cataloger as _gemma_mod  # type: ignore
        except ImportError:
            from . import gemma_cataloger as _gemma_mod  # type: ignore
        if hasattr(_gemma_mod, "resetar_metricas_execucao_ia"):
            _gemma_mod.resetar_metricas_execucao_ia()
    except Exception:
        _gemma_mod = None

    todas_publicacoes = []
    urls_ja_processadas = set()
    usou_fallback_data = False
    modo_coleta = os.getenv("PROMETHEUS_MODO_COLETA", "INTEGRAL").strip().upper()
    secao_custom = os.getenv("SECAO_DIARIO_OFICIAL", "").strip()
    mapa_catalogados = buscar_codigos_ja_catalogados_supabase()
    codigos_catalogados = {cod for cod, meta in mapa_catalogados.items() if meta.get("catalogado_por_ia")}
    recatalogar_ia = os.getenv("RECATALOGAR_IA", "false").strip().lower() == "true"
    codigos_skip_download = (
        set()
        if recatalogar_ia
        else {
            cod
            for cod, meta in mapa_catalogados.items()
            if meta.get("catalogado_por_ia") and (meta.get("url_drive") or not meta.get("relevancia_smeb"))
        }
    )
    has_custom_dates = bool(os.getenv("DATA_INICIO_CUSTOM", "").strip() or os.getenv("DATA_FIM_CUSTOM", "").strip())
    dt_ini_cfg, dt_fim_cfg = obter_intervalo_datas()
    dt_referencia_efetiva = dt_fim_cfg or dt_ini_cfg

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(locale="pt-BR")
        page = context.new_page()

        if has_custom_dates:
            blocos_datas = dividir_intervalo_em_blocos(dt_ini_cfg, dt_fim_cfg, max_dias=7)
            if len(blocos_datas) > 1:
                print(f"[PROMETHEUS CHUNKS] Intervalo {dt_ini_cfg}..{dt_fim_cfg} dividido em {len(blocos_datas)} blocos de até 7 dias.")
            for idx_blk, (blk_ini, blk_fim) in enumerate(blocos_datas, 1):
                if len(blocos_datas) > 1:
                    print(f"[PROMETHEUS BLOCO {idx_blk}/{len(blocos_datas)}] Coletando {blk_ini} até {blk_fim}...")
                lote_blk = _executar_rodada_coleta(
                    page,
                    modo_coleta,
                    secao_custom,
                    urls_ja_processadas,
                    codigos_catalogados,
                    dt_ini_override=blk_ini,
                    dt_fim_override=blk_fim,
                    codigos_skip_download=codigos_skip_download,
                    checkpoint_supabase=True,
                    dt_referencia_checkpoint=blk_fim,
                )
                todas_publicacoes.extend(lote_blk)
        else:
            cron_schedule = os.getenv("PROMETHEUS_CRON_SCHEDULE", "").strip()
            dt_primaria, dt_fallback = resolver_datas_tentativa_autonoma(cron_schedule=cron_schedule)
            modo_agenda = "00h10" if (cron_schedule in ("5 3 * * 1-5", "10 3 * * 1-5") or datetime.now(TZ_FORTALEZA).hour < 18) else "Noturna (próximo dia útil)"
            print(f"[PROMETHEUS AGENDA {modo_agenda}] Tentativa 1: {dt_primaria}")
            todas_publicacoes = _executar_rodada_coleta(
                page,
                modo_coleta,
                secao_custom,
                urls_ja_processadas,
                codigos_catalogados,
                dt_ini_override=dt_primaria,
                dt_fim_override=dt_primaria,
                codigos_skip_download=codigos_skip_download,
                checkpoint_supabase=True,
                dt_referencia_checkpoint=dt_primaria,
            )
            dt_referencia_efetiva = dt_primaria

            if not todas_publicacoes and dt_fallback and dt_fallback != dt_primaria:
                usou_fallback_data = True
                print(
                    f"[PROMETHEUS FALLBACK] Nenhuma matéria encontrada para {dt_primaria}. "
                    f"Executando Tentativa 2 com a data de fallback ({dt_fallback})."
                )
                todas_publicacoes = _executar_rodada_coleta(
                    page,
                    modo_coleta,
                    secao_custom,
                    urls_ja_processadas,
                    codigos_catalogados,
                    dt_ini_override=dt_fallback,
                    dt_fim_override=dt_fallback,
                    codigos_skip_download=codigos_skip_download,
                    checkpoint_supabase=True,
                    dt_referencia_checkpoint=dt_fallback,
                )
                dt_referencia_efetiva = dt_fallback

        browser.close()

    # Deduplicar por código identificador
    unicos = {pub["codigo_identificador"]: pub for pub in todas_publicacoes}
    lista_final = list(unicos.values())
    lista_smeb = [pub for pub in lista_final if pub.get("relevancia_smeb", True)]
    total_outros_municipais = max(0, len(lista_final) - len(lista_smeb))

    dt_ini = dt_referencia_efetiva

    webhook_url = os.getenv("GAS_WEBHOOK_URL")
    token = os.getenv("OLYMPOS_SECRET_TOKEN")
    chat_webhook_url = os.getenv("GOOGLE_CHAT_WEBHOOK_URL", "").strip()
    urls_gas = {}

    # Envia primeiro ao Webhook GAS os atos ainda não enviados em checkpoint incremental
    lista_smeb_pendente = [pub for pub in lista_smeb if not pub.get("_gas_enviado")]
    if webhook_url and (lista_smeb_pendente or not lista_final):
        urls_gas = enviar_lotes_webhook(webhook_url, token, dt_ini, lista_smeb_pendente) or {}
        if urls_gas:
            for pub in lista_final:
                cod_u = str(pub.get("codigo_identificador") or "").strip().upper()
                if cod_u and not pub.get("url_drive") and urls_gas.get(cod_u):
                    pub["url_drive"] = urls_gas[cod_u]
    elif not webhook_url:
        payload = {
            "token": token,
            "modulo": "fogo_prometheus",
            "data_referencia": dt_ini,
            "total_publicacoes": len(lista_final),
            "total_smeb": len(lista_smeb),
            "total_outros_municipais": total_outros_municipais,
            "publicacoes": lista_final
        }
        print(json.dumps(payload, indent=2, ensure_ascii=False))

    # Opção A: Planilha e webhook GAS focam nos atos relevantes à SMEB; Supabase guarda 100% do município
    caminho_csv = gerar_planilha_diaria_csv(lista_smeb, dt_ini)
    if caminho_csv and lista_final:
        upload_planilha_diaria_drive(caminho_csv, dt_ini, FOLDER_PLANILHAS_DIARIO)

    supa_ok = sincronizar_supabase_publicacoes(lista_final, dt_ini)
    if supa_ok:
        registrar_notificacoes_femurn(lista_smeb or lista_final[:5], dt_ini)

    # Radar Preditivo FEMURN (Custo $0: Camada 1 Determinística + Camada 2 Embedding opcional)
    try:
        try:
            import radar_preditivo
        except ImportError:
            from . import radar_preditivo  # type: ignore
        if hasattr(radar_preditivo, "executar_radar_diario"):
            resumo_radar = radar_preditivo.executar_radar_diario(lista_smeb or lista_final, dt_ini)
            print(
                f"[RADAR PREDITIVO] Alertas: {len(resumo_radar.get('alertas', []))} | "
                f"Servidores SMEB: {len(resumo_radar.get('pessoas_citadas', []))} | "
                f"Prazos: {len(resumo_radar.get('prazos_detectados', []))} | "
                f"IA Vetorial: {resumo_radar.get('vetorizado_com_ia', False)}"
            )
    except Exception as err_radar:
        print(f"[RADAR PREDITIVO AVISO] Execução opcional falhou sem bloquear scraper: {err_radar}")

    # Sugestão 3.4.3: Enviar resumo executivo SMEB + nota de atos municipais gerais para o Google Chat
    if chat_webhook_url:
        enviar_resumo_espaco_google_chat(
            chat_webhook_url, dt_ini, lista_smeb, total_outros_municipais=total_outros_municipais
        )

    # Onda 15 — Telemetria consolidada em public.diario_execucoes
    ia_metrics = (
        _gemma_mod.obter_metricas_execucao_ia()
        if (_gemma_mod and hasattr(_gemma_mod, "obter_metricas_execucao_ia"))
        else {"tentativas": 0, "sucessos": 0, "falhas_402": 0, "falhas_429": 0, "outras_falhas": 0, "taxa_falha_ia": 0.0}
    )
    sla_info = calcular_sla_publicacao_brt(dt_ini)
    qtd_com_drive = sum(1 for p in lista_final if p.get("url_drive"))
    if urls_gas:
        metodo_drive = "MISTO" if qtd_com_drive > len(urls_gas) else "GAS_WEBHOOK"
    elif qtd_com_drive > 0:
        metodo_drive = "DRIVE_SA"
    else:
        metodo_drive = "NONE"

    duracao_ms = max(0, int((time.monotonic() - t0_exec) * 1000))
    tem_falha_ia = ia_metrics["tentativas"] > 0 and ia_metrics["sucessos"] == 0 and (
        ia_metrics["falhas_402"] > 0 or ia_metrics["falhas_429"] > 0 or ia_metrics["outras_falhas"] > 0
    )
    status_exec = "PARCIAL" if (lista_final and (not supa_ok or tem_falha_ia)) else "OK"
    registrar_execucao_diario_supabase({
        "data_referencia": sla_info["data_referencia"],
        "modo_coleta": modo_coleta if modo_coleta in ("INTEGRAL", "SMEB_ONLY") else "INTEGRAL",
        "usou_fallback_data": usou_fallback_data,
        "status": status_exec,
        "duracao_ms": duracao_ms,
        "horario_brt": sla_info["horario_brt"],
        "dentro_sla_08h": sla_info["dentro_sla_08h"],
        "total_publicacoes": len(lista_final),
        "total_smeb": len(lista_smeb),
        "ia_tentativas": ia_metrics["tentativas"],
        "ia_sucessos": ia_metrics["sucessos"],
        "ia_falhas_402": ia_metrics["falhas_402"],
        "ia_falhas_429": ia_metrics["falhas_429"],
        "ia_outras_falhas": ia_metrics["outras_falhas"],
        "taxa_falha_ia": ia_metrics["taxa_falha_ia"],
        "metodo_upload_drive": metodo_drive,
        "github_run_id": os.getenv("GITHUB_RUN_ID", "").strip(),
        "detalhes_json": {
            "dt_referencia_br": dt_ini,
            "ia_por_modelo": ia_metrics.get("por_modelo", {}),
            "has_custom_dates": has_custom_dates,
            "urls_gas_retornadas": len(urls_gas),
        },
    })


if __name__ == "__main__":
    main()
