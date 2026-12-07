"""
Módulo de Sincronização e Ingestão em Lote no Supabase - O Papiro de Cadmo.
Consolida os registros de folha intermunicipal e realiza batch upsert na tabela
public.folha_intermunicipal utilizando SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.
Versão 2.0.0 — Projeto Olympos
"""
import os
import hashlib
import json
import logging
import re
import unicodedata
from pathlib import Path
from typing import Optional, List, Dict, Any, Union
from datetime import datetime, timezone
import time
import requests
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("papiro.supabase_uploader")


class ResultadoSincronizacao(dict):
    """
    Dicionário estruturado com o resultado da sincronização no Supabase.
    Avalia como True em contexto booleano se sucesso for True, e False caso contrário,
    mantendo compatibilidade estrita com asserções booleanas legadas e testes unitários.
    """
    def __bool__(self) -> bool:
        return bool(self.get("sucesso", False))


def _validar_origem(ente: str, competencia: str) -> None:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", competencia) or not ente or ente.casefold() in {"teste", "testerpc"}:
        raise ValueError("A base contém competência ou ente inválido.")


def _montar_folha(df: pd.DataFrame) -> List[Dict[str, Any]]:
    registros = []
    for _, row in df.iterrows():
        mes_ano = str(row.get("competencia", "")).strip()
        municipio = str(row.get("ente_origem", "")).strip()
        _validar_origem(municipio, mes_ano)
        registros.append({
            "mes_ano": mes_ano, "municipio": municipio,
            "cargo": str(row.get("cargo_funcao", "")).strip() or "Não informado",
            "dados_remuneracao": {campo: str(row.get(campo, "")).strip() for campo in (
                "matricula", "nome_completo", "carga_horaria", "lotacao_orgao", "situacao_vinculo"
            )},
        })
    return registros


def normalizar_postgrest_endpoint(base_url: str, tabela: str = "folha_intermunicipal") -> str:
    """
    Normaliza a URL do endpoint PostgREST suportando:
    - URLs base com ou sem barra final (ex: 'https://xxx.supabase.co/')
    - URLs base contendo ou não o sufixo residual '/rest/v1' ou '/rest/v1/'
    - Nomes de tabela qualificados com schema (ex: 'public.folha_intermunicipal')
    - Supressão de barras finais que quebram o roteamento PostgREST (causa-raiz do erro PGRST125)
    Retorna rigorosamente: https://{host}/rest/v1/{tabela_limpa}
    """
    url = (base_url or "").strip().rstrip("/")
    if url.endswith("/rest/v1"):
        url = url[:-len("/rest/v1")].rstrip("/")

    # Remove prefixo de schema caso venha como "public.folha_intermunicipal" e barras
    tabela_limpa = (tabela or "").strip().strip("/")
    if tabela_limpa.startswith("public."):
        tabela_limpa = tabela_limpa[len("public."):].strip().strip("/")
    elif "." in tabela_limpa:
        tabela_limpa = tabela_limpa.split(".")[-1].strip().strip("/")

    if not tabela_limpa:
        tabela_limpa = "folha_intermunicipal"

    return f"{url}/rest/v1/{tabela_limpa}"


def sincronizar_folha_supabase(
    caminho_csv: Path,
    tamanho_lote: int = 200,
    tabela: str = "folha_intermunicipal"
) -> ResultadoSincronizacao:
    """
    Realiza a leitura do CSV consolidado e envia os registros em lotes para a tabela
    folha_intermunicipal do Supabase. Retorna um dicionário estruturado com o resultado da operação.
    """
    supabase_url = os.environ.get("SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")

    if not supabase_url or not service_key:
        logger.warning("[SUPABASE] SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas. Pulando sincronização.")
        resultado = ResultadoSincronizacao(
            sucesso=False,
            total=0,
            enviados=0,
            motivo="SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas"
        )
        try:
            if caminho_csv and Path(caminho_csv).parent.exists():
                status_path = Path(caminho_csv).parent / "status_supabase.json"
                with open(status_path, "w", encoding="utf-8") as f:
                    json.dump(dict(resultado), f, indent=2, ensure_ascii=False)
        except Exception:
            pass
        return resultado

    caminho = Path(caminho_csv)
    if not caminho.exists():
        logger.error(f"[SUPABASE] Arquivo CSV não encontrado: {caminho}")
        resultado = ResultadoSincronizacao(
            sucesso=False,
            total=0,
            enviados=0,
            motivo=f"Arquivo CSV não encontrado: {caminho}"
        )
        try:
            if caminho.parent.exists():
                status_path = caminho.parent / "status_supabase.json"
                with open(status_path, "w", encoding="utf-8") as f:
                    json.dump(dict(resultado), f, indent=2, ensure_ascii=False)
        except Exception:
            pass
        return resultado

    try:
        df = pd.read_csv(caminho, dtype=str)
        df.fillna("", inplace=True)
    except Exception as e:
        logger.error(f"[SUPABASE] Falha ao ler CSV {caminho}: {e}")
        resultado = ResultadoSincronizacao(
            sucesso=False,
            total=0,
            enviados=0,
            motivo=f"Falha ao ler CSV {caminho}: {e}"
        )
        try:
            status_path = caminho.parent / "status_supabase.json"
            with open(status_path, "w", encoding="utf-8") as f:
                json.dump(dict(resultado), f, indent=2, ensure_ascii=False)
        except Exception:
            pass
        return resultado

    endpoint = normalizar_postgrest_endpoint(supabase_url, tabela)
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=ignore-duplicates,return=minimal",
        "Content-Profile": "public",
        "Accept-Profile": "public"
    }

    registros = _montar_folha(df)

    total_registros = len(registros)
    logger.info(f"[SUPABASE] Iniciando envio de {total_registros} registros em lotes de {tamanho_lote} para {endpoint}...")

    sucessos = 0
    erros: List[str] = []
    max_retries = 3

    for idx in range(0, total_registros, tamanho_lote):
        fatia = registros[idx:idx + tamanho_lote]
        lote_num = idx // tamanho_lote + 1

        for tentativa in range(1, max_retries + 1):
            try:
                resp = requests.post(endpoint, params={"on_conflict": "ingestao_hash"}, json=fatia, headers=headers, timeout=60)
                if 200 <= resp.status_code < 300:
                    sucessos += len(fatia)
                    logger.info(f"[SUPABASE - Lote {lote_num}] {len(fatia)} registros enviados com sucesso (HTTP {resp.status_code}).")
                    break
                elif resp.status_code == 404:
                    msg_erro = (
                        f"HTTP 404 ao gravar o lote {lote_num}. "
                        "Verifique se o path da tabela está correto e se o schema 'public' está exposto no PostgREST."
                    )
                    logger.error(f"[SUPABASE ERRO 404 - Lote {lote_num}] {msg_erro}")
                    erros.append(msg_erro)
                    break
                elif resp.status_code in (429, 500, 502, 503, 504):
                    msg_erro = f"HTTP {resp.status_code} transitório no lote {lote_num}."
                    logger.warning(f"[SUPABASE RETRY {tentativa}/{max_retries}] {msg_erro}")
                    if tentativa < max_retries:
                        time.sleep(tentativa * 1.5)
                    else:
                        erros.append(msg_erro)
                else:
                    msg_erro = f"HTTP {resp.status_code} no lote {lote_num}."
                    logger.error(f"[SUPABASE ERRO - Lote {lote_num}] {msg_erro}")
                    erros.append(msg_erro)
                    break
            except Exception as err:
                msg_erro = f"Falha de rede {type(err).__name__} no lote {lote_num} (tentativa {tentativa}/{max_retries})."
                logger.error(f"[SUPABASE EXCEPTION] {msg_erro}")
                if tentativa < max_retries:
                    time.sleep(tentativa * 1.5)
                else:
                    erros.append(msg_erro)

    logger.info(f"[SUPABASE] Sincronização concluída: {sucessos}/{total_registros} registros persistidos.")
    sucesso = total_registros > 0 and sucessos == total_registros and not erros
    resultado = ResultadoSincronizacao(
        sucesso=sucesso,
        total=total_registros,
        enviados=sucessos,
        tamanho_lote=tamanho_lote,
        endpoint=endpoint,
        erros=erros,
        timestamp=datetime.now(timezone.utc).isoformat()
    )

    try:
        status_path = caminho.parent / "status_supabase.json"
        with open(status_path, "w", encoding="utf-8") as f:
            json.dump(dict(resultado), f, indent=2, ensure_ascii=False)
    except Exception as e_json:
        logger.warning(f"[SUPABASE] Falha ao salvar status_supabase.json: {e_json}")

    return resultado


def _normalizar_nome_ascii(val: Any) -> str:
    nfkd = unicodedata.normalize("NFKD", str(val or "").strip())
    return "".join(c for c in nfkd if not unicodedata.combining(c)).lower()


def _montar_servidores(df: pd.DataFrame) -> List[Dict[str, Any]]:
    por_hash: Dict[str, Dict[str, Any]] = {}
    for _, row in df.iterrows():
        nome = str(row.get("nome_completo", "")).strip()
        if not nome:
            continue
        ente = str(row.get("ente_origem", "")).strip()
        mat = str(row.get("matricula", "")).strip()
        cargo = str(row.get("cargo_funcao", "")).strip() or "Não informado"
        lotacao = str(row.get("lotacao_orgao", "")).strip()
        comp = str(row.get("competencia", "")).strip()
        _validar_origem(ente, comp)
        chave_bruta = f"{ente.lower()}|{mat or _normalizar_nome_ascii(nome)}|{cargo.lower()}"
        mat_hash = hashlib.sha256(chave_bruta.encode("utf-8")).hexdigest()
        if mat_hash in por_hash and por_hash[mat_hash]["competencia"] > comp:
            continue
        por_hash[mat_hash] = {
            "nome": nome,
            "nome_norm": _normalizar_nome_ascii(nome),
            "matricula_hash": mat_hash,
            "cargo": cargo,
            "funcao": cargo,
            "lotacao": lotacao,
            "ente_origem": ente,
            "competencia": comp,
            "status": str(row.get("situacao_vinculo", "")).strip() or "ATIVO",
        }

    return list(por_hash.values())


def sincronizar_servidores_ssot_supabase(caminho_csv: Path, tamanho_lote: int = 200) -> ResultadoSincronizacao:
    """Atualiza o cadastro de servidores do Cadmo sem sobrescrever competências mais recentes."""
    supabase_url = os.environ.get("SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not supabase_url or not service_key:
        return ResultadoSincronizacao(sucesso=False, total=0, enviados=0, motivo="Credenciais do Supabase ausentes")
    try:
        registros = _montar_servidores(pd.read_csv(caminho_csv, dtype=str).fillna(""))
    except (OSError, ValueError):
        return ResultadoSincronizacao(sucesso=False, total=0, enviados=0, motivo="CSV de servidores inválido")
    endpoint = normalizar_postgrest_endpoint(supabase_url, "rpc/cadmo_upsert_servidores")
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Content-Profile": "public",
    }

    enviados = 0
    erros: List[str] = []
    for idx in range(0, len(registros), tamanho_lote):
        fatia = registros[idx:idx + tamanho_lote]
        try:
            resp = requests.post(endpoint, json={"p_registros": fatia}, headers=headers, timeout=60)
            if 200 <= resp.status_code < 300:
                enviados += len(fatia)
            else:
                erros.append(f"HTTP {resp.status_code} no lote {idx // tamanho_lote + 1} do cadastro de servidores.")
        except Exception as err:
            erros.append(f"Falha de rede {type(err).__name__} no cadastro de servidores.")

    return ResultadoSincronizacao(
        sucesso=bool(registros) and enviados == len(registros) and not erros,
        total=len(registros),
        enviados=enviados,
        erros=erros,
    )


def sincronizar_cadmo_supabase(caminho_csv: Path) -> ResultadoSincronizacao:
    """Publica cada competência por ente em uma transação para folha e cadastro de servidores."""
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    resultado = ResultadoSincronizacao(sucesso=False, total=0, enviados=0, erros=[])
    try:
        if not url or not key:
            raise ValueError("Credenciais do Supabase ausentes")
        df = pd.read_csv(caminho_csv, dtype=str).fillna("")
        resultado["total"] = len(df)
        endpoint = normalizar_postgrest_endpoint(url, "rpc/cadmo_ingestir_folha")
        headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        for (ente, competencia), linhas in df.groupby(["ente_origem", "competencia"], sort=True):
            folha = _montar_folha(linhas)
            servidores = _montar_servidores(linhas)
            payload = {"p_ente": ente, "p_competencia": competencia, "p_folha": folha, "p_servidores": servidores}
            erro_lote = None
            for tentativa in range(3):
                try:
                    resp = requests.post(endpoint, json=payload, headers=headers, timeout=90)
                    if 200 <= resp.status_code < 300:
                        resultado["enviados"] += len(folha)
                        erro_lote = None
                        break
                    erro_lote = f"HTTP {resp.status_code}"
                    if resp.status_code not in (429, 500, 502, 503, 504):
                        break
                except requests.RequestException as exc:
                    erro_lote = type(exc).__name__
                if tentativa < 2:
                    time.sleep((tentativa + 1) * 1.5)
            if erro_lote is not None:
                resultado["erros"].append(f"{ente} {competencia}: {erro_lote}")
                break
        resultado["sucesso"] = bool(resultado["total"]) and resultado["total"] == resultado["enviados"] and not resultado["erros"]
    except (OSError, ValueError, KeyError) as erro:
        resultado["erros"].append(f"Falha ao preparar a ingestão: {type(erro).__name__}")
    resultado["timestamp"] = datetime.now(timezone.utc).isoformat()
    (Path(caminho_csv).parent / "status_supabase.json").write_text(json.dumps(resultado, ensure_ascii=False), encoding="utf-8")
    logger.info("Cadmo: %d de %d linhas processadas no Supabase.", resultado["enviados"], resultado["total"])
    return resultado


def main():
    raiz = Path(__file__).resolve().parent.parent
    processed_dir = raiz / "data" / "processed"

    arquivos = sorted(processed_dir.glob("servidores-intermunicipais-*.csv"), reverse=True)
    if not arquivos:
        logger.info("Nenhum arquivo consolidado encontrado em data/processed.")
        return

    csv_alvo = arquivos[0]
    if not sincronizar_cadmo_supabase(csv_alvo):
        raise SystemExit("A sincronização da folha e da base de servidores não foi concluída.")


if __name__ == "__main__":
    main()

