"""
Hub Olympos — Onda 8 (Sprint 8.2): Motor Catalogador Híbrido FEMURN
Primário de alto volume: Gemma 4 31B (`gemma-4-31b-it`, soft-cap 8.500 / 10.000 RPD)
Escalonamento pontual: Gemini 3.5 Flash Lite (`gemini-3.5-flash-lite`, soft-cap 340 / 400 RPD)
Fallback determinístico em cascata quando chave ausente, cota esgotada ou HTTP 429.
"""

import json
import os
import re
import time
import random
from email.utils import parsedate_to_datetime
from typing import Any, Callable, Optional

import urllib.error
import urllib.request

MODEL_GEMMA_BATCH = "gemma-4-31b-it"
MODEL_GEMINI_ESPECIALISTA = "gemini-3.5-flash-lite"
MODEL_GEMINI_EMBEDDING = "gemini-embedding-2-preview"
PROMPT_VERSAO = "v8.1-gemma4"

MODEL_LIMITS: dict[str, dict[str, int]] = {
    MODEL_GEMMA_BATCH: {"rpm": 25, "tpm": 14000, "rpd": 12000, "soft_cap": 10200},
    MODEL_GEMINI_ESPECIALISTA: {"rpm": 10, "tpm": 200000, "rpd": 400, "soft_cap": 340},
    MODEL_GEMINI_EMBEDDING: {"rpm": 75, "tpm": 25000, "rpd": 800, "soft_cap": 680},
}

SOFT_CAPS_DEFAULT = {
    modelo: limits["soft_cap"]
    for modelo, limits in MODEL_LIMITS.items()
}

TIPOS_ATOS_CANONICOS = {
    "PORTARIA",
    "DECRETO",
    "LEI",
    "EXTRATO_CONTRATO",
    "EDITAL_LICITACAO",
    "EDITAL_PSS",
    "AVISO_PREGAO",
    "TERMO_JUSTIFICATIVA",
    "PERMUTA_CESSAO",
    "NOMEACAO_DIRETOR",
    "REPUBLICACAO",
    "RESOLUCAO",
    "PARECER",
    "OUTRO_ATO",
}

_LOCAL_QUOTA_MEM: dict[str, int] = {
    MODEL_GEMMA_BATCH: 0,
    MODEL_GEMINI_ESPECIALISTA: 0,
    MODEL_GEMINI_EMBEDDING: 0,
}

_RUN_IA_METRICS: dict[str, int] = {
    "tentativas": 0,
    "sucessos": 0,
    "falhas_402": 0,
    "falhas_429": 0,
    "outras_falhas": 0,
}


_METRICAS_POR_MODELO: dict[str, dict[str, int]] = {}


def _registrar_metrica(modelo: str, evento: str) -> None:
    _RUN_IA_METRICS[evento] += 1
    if modelo not in _METRICAS_POR_MODELO:
        _METRICAS_POR_MODELO[modelo] = dict.fromkeys(_RUN_IA_METRICS, 0)
    _METRICAS_POR_MODELO[modelo][evento] += 1


def resetar_metricas_execucao_ia() -> None:
    """Reinicia contadores de telemetria IA por execução do pipeline."""
    _METRICAS_POR_MODELO.clear()
    for k in _RUN_IA_METRICS:
        _RUN_IA_METRICS[k] = 0


def obter_metricas_execucao_ia() -> dict[str, Any]:
    """Retorna os contadores da execução atual e a taxa percentual de falhas IA."""
    tentativas = int(_RUN_IA_METRICS.get("tentativas", 0))
    sucessos = int(_RUN_IA_METRICS.get("sucessos", 0))
    falhas_402 = int(_RUN_IA_METRICS.get("falhas_402", 0))
    falhas_429 = int(_RUN_IA_METRICS.get("falhas_429", 0))
    outras_falhas = int(_RUN_IA_METRICS.get("outras_falhas", 0))
    total_falhas = falhas_402 + falhas_429 + outras_falhas
    taxa_falha_ia = round((total_falhas / tentativas) * 100.0, 2) if tentativas > 0 else 0.0
    return {
        "tentativas": tentativas,
        "sucessos": sucessos,
        "falhas_402": falhas_402,
        "falhas_429": falhas_429,
        "outras_falhas": outras_falhas,
        "taxa_falha_ia": taxa_falha_ia,
        "por_modelo": {nome: valores.copy() for nome, valores in _METRICAS_POR_MODELO.items()},
    }

# Janela deslizante de 60s para controle de RPM e TPM por modelo: list[(timestamp, tokens_estimados)]
_RATE_WINDOW_LOG: dict[str, list[tuple[float, int]]] = {}


def estimar_tokens_texto(texto: str) -> int:
    """Estimativa conservadora (~4 chars/token) para controle preventivo de TPM."""
    if not texto:
        return 0
    return max(1, (len(texto) + 3) // 4)


def _aguardar_janela_rpm_tpm(
    modelo: str,
    tokens_est: int,
    sleep_fn: Callable[[float], None] = time.sleep,
    clock_fn: Callable[[], float] = time.monotonic,
) -> float:
    """Garante respeito à janela deslizante de 60s para RPM e TPM configurados."""
    limits = MODEL_LIMITS.get(modelo)
    if not limits:
        return 0.0

    rpm = limits["rpm"]
    tpm = limits["tpm"]
    tokens_req = min(max(1, tokens_est), tpm)
    espera_total = 0.0

    for _ in range(3):
        agora = clock_fn()
        hist = [entry for entry in _RATE_WINDOW_LOG.get(modelo, []) if (agora - entry[0]) < 60.0]
        _RATE_WINDOW_LOG[modelo] = hist

        usadas_rpm = len(hist)
        usados_tpm = sum(t for _, t in hist)
        if usadas_rpm < rpm and (usados_tpm + tokens_req) <= tpm:
            break

        mais_antigo = hist[0][0] if hist else agora
        wait_s = max(0.05, 60.05 - (agora - mais_antigo))
        sleep_fn(min(wait_s, 61.0))
        espera_total += wait_s

    agora_reg = clock_fn()
    hist_atual = [entry for entry in _RATE_WINDOW_LOG.get(modelo, []) if (agora_reg - entry[0]) < 60.0]
    hist_atual.append((agora_reg, tokens_req))
    _RATE_WINDOW_LOG[modelo] = hist_atual
    return espera_total


def _default_http_post(url: str, json_payload: dict[str, Any], headers: dict[str, str], timeout: int = 35) -> tuple[int, Any]:
    data = json.dumps(json_payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, json.loads(raw) if raw else {}
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace") if err.fp else str(err)
        try:
            body = json.loads(raw) if raw else {"error": raw}
            if err.code == 429 and isinstance(body, dict):
                body["_retry_after"] = err.headers.get("Retry-After", "")
            return err.code, body
        except json.JSONDecodeError:
            return err.code, raw


def _normalizar_supabase_url(raw_url: str | None) -> str:
    clean = str(raw_url or "").strip().rstrip("/")
    if not clean:
        return ""
    clean = re.sub(r"/(?:rest|auth|functions|storage)/v1(?:/.*)?$", "", clean, flags=re.IGNORECASE)
    return clean.rstrip("/")


def extrair_json_defensivo(raw_text: str) -> Optional[dict[str, Any]]:
    """Extrai e valida JSON mesmo quando o modelo Gemma retorna cercas Markdown ou texto auxiliar."""
    if not raw_text or not isinstance(raw_text, str):
        return None

    clean = raw_text.strip()
    clean = re.sub(r"^```(?:json)?\s*", "", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\s*```$", "", clean)

    parsed = None
    try:
        parsed = json.loads(clean)
    except json.JSONDecodeError:
        match_obj = re.search(r"\{[\s\S]*\}", clean)
        if not match_obj:
            return None
        try:
            parsed = json.loads(match_obj.group(0))
        except json.JSONDecodeError:
            return None

    if not isinstance(parsed, dict):
        return None

    tipo = str(parsed.get("tipo_ato_canonico") or "OUTRO_ATO").strip().upper()
    if tipo not in TIPOS_ATOS_CANONICOS:
        tipo = "OUTRO_ATO"

    titulo_canonico = str(parsed.get("titulo_canonico") or "").strip()[:180]
    secretaria_origem = str(parsed.get("secretaria_origem") or "").strip()[:160]
    resumo_executivo = str(parsed.get("resumo_executivo") or "").strip()[:700]
    if not titulo_canonico and not resumo_executivo:
        return None

    rel_raw = parsed.get("relevancia_smeb")
    if isinstance(rel_raw, bool):
        relevancia_smeb = rel_raw
    else:
        relevancia_smeb = str(rel_raw or "").strip().lower() in ("true", "1", "sim", "yes")

    motivo_rel = str(parsed.get("motivo_relevancia_smeb") or "").strip()[:240]

    servidores_raw = parsed.get("servidores")
    servidores = [str(s).strip().upper() for s in servidores_raw if str(s).strip()] if isinstance(servidores_raw, list) else []

    matriculas_raw = parsed.get("matriculas")
    matriculas = [str(m).strip() for m in matriculas_raw if str(m).strip()] if isinstance(matriculas_raw, list) else []

    prazos_raw = parsed.get("prazos_detectados")
    prazos = [p for p in prazos_raw if isinstance(p, (str, dict))][:10] if isinstance(prazos_raw, list) else []

    tags_raw = parsed.get("tags_tematicas")
    tags = [str(t).strip().lower() for t in tags_raw if str(t).strip()][:10] if isinstance(tags_raw, list) else []

    try:
        conf = float(parsed.get("confianca_ia", 0.8))
    except (TypeError, ValueError):
        conf = 0.7
    conf = max(0.0, min(1.0, round(conf, 3)))

    numero_ato = str(parsed.get("numero_ato") or "").strip()[:40]
    # Proteção contra falso positivo de citação da Lei 14.133/2021 quando tipo != LEI
    if tipo != "LEI" and re.fullmatch(r"14\.?133(?:/\d{2,4})?", numero_ato):
        numero_ato = ""

    return {
        "tipo_ato_canonico": tipo,
        "titulo_canonico": titulo_canonico,
        "secretaria_origem": secretaria_origem,
        "relevancia_smeb": relevancia_smeb,
        "motivo_relevancia_smeb": motivo_rel,
        "resumo_executivo": resumo_executivo,
        "servidores": servidores[:15],
        "matriculas": matriculas[:15],
        "numero_ato": numero_ato,
        "cnpj_fornecedor": str(parsed.get("cnpj_fornecedor") or "").strip()[:32],
        "valor_global": str(parsed.get("valor_global") or "").strip()[:48],
        "prazos_detectados": prazos,
        "tags_tematicas": tags,
        "confianca_ia": conf,
    }


def consumir_cota_supabase(
    modelo: str,
    supabase_url: str | None = None,
    service_key: str | None = None,
    delta: int = 1,
    tokens_in: int = 0,
    tokens_out: int = 0,
    http_post_fn: Optional[Callable[..., tuple[int, Any]]] = None,
) -> dict[str, Any]:
    """Verifica/consome cota atômica no Supabase (`rpc_consumir_cota_ia`) com fallback em memória."""
    post = http_post_fn or _default_http_post
    url_base = _normalizar_supabase_url(supabase_url or os.getenv("SUPABASE_URL"))
    key = (service_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    cap_padrao = SOFT_CAPS_DEFAULT.get(modelo, 10200)

    if url_base and key:
        endpoint = f"{url_base}/rest/v1/rpc/rpc_consumir_cota_ia"
        hdrs = {
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        try:
            st, body = post(
                endpoint,
                {
                    "p_modelo": modelo,
                    "p_delta": int(delta),
                    "p_tokens_in": int(tokens_in),
                    "p_tokens_out": int(tokens_out),
                },
                hdrs,
                15,
            )
            if 200 <= st < 300 and isinstance(body, dict) and "permitido" in body:
                return body
        except Exception:
            pass

    # Fallback em memória caso Supabase não esteja configurado ou migration 043 não aplicada ainda
    usadas = _LOCAL_QUOTA_MEM.get(modelo, 0)
    if usadas + delta > cap_padrao:
        return {"permitido": False, "modelo": modelo, "usadas": usadas, "soft_cap": cap_padrao, "restantes": 0}
    _LOCAL_QUOTA_MEM[modelo] = usadas + delta
    return {
        "permitido": True,
        "modelo": modelo,
        "usadas": usadas + delta,
        "soft_cap": cap_padrao,
        "restantes": max(0, cap_padrao - (usadas + delta)),
    }


def _espera_limite(data: Any, tentativa: int) -> float:
    """Retry-After pode ser segundos ou uma data HTTP em UTC."""
    valor = str(data.get("_retry_after") or "") if isinstance(data, dict) else ""
    minimo = 0.0
    if valor.isdecimal():
        minimo = float(valor)
    elif valor:
        try:
            minimo = parsedate_to_datetime(valor).timestamp() - time.time()
        except (ValueError, TypeError, OverflowError):
            pass
    return max(minimo, 2.0 ** (tentativa + 1)) + random.uniform(0, 0.5)


def chamar_modelo_google_ai(
    modelo: str,
    prompt_texto: str,
    api_key: str,
    http_post_fn: Optional[Callable[..., tuple[int, Any]]] = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> tuple[int, str, dict[str, int]]:
    """
    Invoca generativelanguage.googleapis.com/v1beta em formato compatível com Gemma 4 31B e Gemini 3.5 Flash Lite.
    Diretrizes e JSON Schema são enviados no papel `user` (sem systemInstruction/responseMimeType).
    """
    post = http_post_fn or _default_http_post
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent?key={api_key}"
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt_texto}]}],
        "generationConfig": {
            "temperature": 0.1,
            "maxOutputTokens": 900,
        },
    }
    headers = {"Content-Type": "application/json"}

    last_status = 0
    tokens_in_est = estimar_tokens_texto(prompt_texto)
    for tentativa in range(2):
        # Evita sleep artificial em testes unitários que injetam http_post_fn síncrono customizado
        if http_post_fn is None or sleep_fn is not time.sleep:
            _aguardar_janela_rpm_tpm(modelo, tokens_in_est + payload["generationConfig"]["maxOutputTokens"], sleep_fn=sleep_fn)

        _registrar_metrica(modelo, "tentativas")
        try:
            st, data = post(endpoint, payload, headers, 35)
        except Exception as err_post:
            _registrar_metrica(modelo, "outras_falhas")
            print(f"[IA-CATALOGER] Exceção ao consultar {modelo}: {err_post}")
            if tentativa == 0:
                sleep_fn(1.0)
                continue
            return last_status, "", {"in": 0, "out": 0}

        last_status = st
        if 200 <= st < 300 and isinstance(data, dict):
            _registrar_metrica(modelo, "sucessos")
            cands = data.get("candidates") or []
            parts = (((cands[0] or {}).get("content") or {}).get("parts") or []) if cands else []
            txt = "".join(str(p.get("text") or "") for p in parts if isinstance(p, dict))
            usage = data.get("usageMetadata") or {}
            tokens = {
                "in": int(usage.get("promptTokenCount") or tokens_in_est),
                "out": int(usage.get("candidatesTokenCount") or estimar_tokens_texto(txt)),
            }
            return st, txt, tokens
        if st == 402:
            _registrar_metrica(modelo, "falhas_402")
            print(f"[IA-CATALOGER] HTTP 402 (créditos/faturamento Gemini API) em {modelo} — interrompendo sem retry.")
            return 402, "", {"in": 0, "out": 0}
        if st == 429:
            _registrar_metrica(modelo, "falhas_429")
            print(f"[IA-CATALOGER] Modelo {modelo} retornou HTTP 429 (rate limit).")
            # O chamador reserva cota novamente antes de uma nova tentativa.
            espera = _espera_limite(data, tentativa)
            return 429, "", {"in": 0, "out": 0, "espera_ms": int(espera * 1000)}
        _registrar_metrica(modelo, "outras_falhas")
        err_snippet = ""
        try:
            err_snippet = json.dumps(data, ensure_ascii=False) if isinstance(data, dict) else str(data or "")
        except Exception:
            err_snippet = str(data or "")
        err_snippet = err_snippet.replace(api_key, "***") if api_key else err_snippet
        print(f"[IA-CATALOGER] Modelo {modelo} retornou HTTP {st}: {err_snippet[:220]}")
        if st >= 500 and tentativa == 0:
            sleep_fn(1.0)
            continue
        break
    return last_status, "", {"in": 0, "out": 0}


def montar_prompt_catalogacao(entidade: str, orgao: str, data_circ: str, codigo: str, texto: str) -> str:
    trecho = str(texto or "").strip()[:4200]
    return (
        "Você é um catalogador administrativo oficial da Prefeitura Municipal de Ceará-Mirim/RN.\n"
        "Analise o ato oficial publicado no Diário Oficial da FEMURN abaixo e responda SOMENTE com um objeto JSON válido (sem comentários nem texto fora do JSON).\n\n"
        f"Entidade: {entidade}\n"
        f"Órgão informado pelo portal: {orgao}\n"
        f"Data de circulação: {data_circ}\n"
        f"Código FEMURN: {codigo}\n\n"
        "Regras estritas:\n"
        "1. NÃO confunda citações de leis no texto (ex.: 'Lei nº 14.133/2021', 'art. 141') com o número do ato administrativo.\n"
        "2. Defina relevancia_smeb=true para atos da Secretaria Municipal de Educação Básica (SMEB), escolas, CMEIs, creches, professores, merenda, transporte escolar, FUNDEB, PSS escolar ou licitações/obras vinculadas à Educação.\n"
        "3. `tipo_ato_canonico` deve ser exatamente um de: PORTARIA, DECRETO, LEI, EXTRATO_CONTRATO, EDITAL_LICITACAO, EDITAL_PSS, AVISO_PREGAO, TERMO_JUSTIFICATIVA, PERMUTA_CESSAO, NOMEACAO_DIRETOR, REPUBLICACAO, RESOLUCAO, PARECER, OUTRO_ATO.\n"
        "4. Esquema JSON obrigatório:\n"
        "{\n"
        '  "tipo_ato_canonico": "STRING",\n'
        '  "titulo_canonico": "Título claro e fiel ao ato real",\n'
        '  "secretaria_origem": "Nome oficial da secretaria/órgão de origem",\n'
        '  "relevancia_smeb": true,\n'
        '  "motivo_relevancia_smeb": "Justificativa em até 15 palavras",\n'
        '  "resumo_executivo": "Resumo objetivo em 2 frases institucionais",\n'
        '  "servidores": ["NOME COMPLETO EM MAIÚSCULAS"],\n'
        '  "matriculas": ["12345"],\n'
        '  "numero_ato": "Número real do ato ou string vazia",\n'
        '  "cnpj_fornecedor": "",\n'
        '  "valor_global": "",\n'
        '  "prazos_detectados": ["Descrição e data se houver"],\n'
        '  "tags_tematicas": ["tag1", "tag2"],\n'
        '  "confianca_ia": 0.92\n'
        "}\n\n"
        "Texto integral da matéria:\n"
        f"{trecho}"
    )


def catalogar_publicacao_hibrida(
    entidade: str,
    orgao: str,
    data_circ: str,
    codigo: str,
    texto_integral: str,
    api_key: str | None = None,
    supabase_url: str | None = None,
    service_key: str | None = None,
    http_post_fn: Optional[Callable[..., tuple[int, Any]]] = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> Optional[dict[str, Any]]:
    """
    Cataloga ato FEMURN usando Gemma 4 31B (10k RPD) com 1 retry corretivo para JSON
    e escalonamento pontual para Gemini 3.5 Flash Lite (400 RPD) se confianca_ia < 0.75.
    """
    key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
    if not key:
        return None

    prompt = montar_prompt_catalogacao(entidade, orgao, data_circ, codigo, texto_integral)
    resultado_final: Optional[dict[str, Any]] = None
    modelo_usado = ""

    # 1. Tenta primário: Gemma 4 31B
    cota_gemma = consumir_cota_supabase(
        MODEL_GEMMA_BATCH,
        supabase_url=supabase_url,
        service_key=service_key,
        delta=1,
        http_post_fn=http_post_fn,
    )
    if cota_gemma.get("permitido"):
        st, raw_txt, _tok = chamar_modelo_google_ai(
            MODEL_GEMMA_BATCH, prompt, key, http_post_fn=http_post_fn, sleep_fn=sleep_fn
        )
        if st == 429:
            espera = _tok.get("espera_ms", 0) / 1000
            # Não prender a execução do lote quando a cota exige uma pausa longa.
            if espera <= 30:
                sleep_fn(espera)
                nova_cota = consumir_cota_supabase(
                    MODEL_GEMMA_BATCH, supabase_url=supabase_url,
                    service_key=service_key, delta=1, http_post_fn=http_post_fn,
                )
                if nova_cota.get("permitido"):
                    st, raw_txt, _tok = chamar_modelo_google_ai(
                        MODEL_GEMMA_BATCH, prompt, key, http_post_fn=http_post_fn, sleep_fn=sleep_fn
                    )
        if 200 <= st < 300 and (_tok.get("in") or _tok.get("out")) and (supabase_url or os.getenv("SUPABASE_URL")):
            consumir_cota_supabase(
                MODEL_GEMMA_BATCH,
                supabase_url=supabase_url,
                service_key=service_key,
                delta=0,
                tokens_in=_tok.get("in", 0),
                tokens_out=_tok.get("out", 0),
                http_post_fn=http_post_fn,
            )
        parsed = extrair_json_defensivo(raw_txt) if 200 <= st < 300 else None
        # Retry corretivo único se Gemma retornou texto fora do formato JSON (sem gastar além se 429/402)
        if parsed is None and 200 <= st < 300 and raw_txt:
            cota_retry = consumir_cota_supabase(
                MODEL_GEMMA_BATCH,
                supabase_url=supabase_url,
                service_key=service_key,
                delta=1,
                http_post_fn=http_post_fn,
            )
            if cota_retry.get("permitido"):
                retry_prompt = (
                    "Sua resposta anterior não era um JSON válido. "
                    "Responda EXCLUSIVAMENTE com o JSON do esquema pedido, sem cercas markdown.\n\n"
                    f"Texto anterior truncado/inválido:\n{raw_txt[:800]}\n\n{prompt[:2800]}"
                )
                st2, raw_txt2, _tok2 = chamar_modelo_google_ai(
                    MODEL_GEMMA_BATCH, retry_prompt, key, http_post_fn=http_post_fn, sleep_fn=sleep_fn
                )
                if 200 <= st2 < 300:
                    if (_tok2.get("in") or _tok2.get("out")) and (supabase_url or os.getenv("SUPABASE_URL")):
                        consumir_cota_supabase(
                            MODEL_GEMMA_BATCH,
                            supabase_url=supabase_url,
                            service_key=service_key,
                            delta=0,
                            tokens_in=_tok2.get("in", 0),
                            tokens_out=_tok2.get("out", 0),
                            http_post_fn=http_post_fn,
                        )
                    parsed = extrair_json_defensivo(raw_txt2)
        if parsed is not None:
            resultado_final = parsed
            modelo_usado = MODEL_GEMMA_BATCH

    # 2. Escalonamento pontual para Gemini 3.5 Flash Lite (10 RPM / 200k TPM / 400 RPD) se Gemma falhou OU baixa confiança
    precisa_especialista = (
        resultado_final is None
        or resultado_final["confianca_ia"] < 0.75
        or resultado_final["tipo_ato_canonico"] == "OUTRO_ATO"
    )
    if precisa_especialista and locals().get("st", 0) != 402:
        if locals().get("st") == 429:
            sleep_fn(_espera_limite({}, 1))
        cota_flash = consumir_cota_supabase(
            MODEL_GEMINI_ESPECIALISTA,
            supabase_url=supabase_url,
            service_key=service_key,
            delta=1,
            http_post_fn=http_post_fn,
        )
        if cota_flash.get("permitido"):
            st_f, raw_f, _tok_f = chamar_modelo_google_ai(
                MODEL_GEMINI_ESPECIALISTA, prompt, key, http_post_fn=http_post_fn, sleep_fn=sleep_fn
            )
            if 200 <= st_f < 300:
                if (_tok_f.get("in") or _tok_f.get("out")) and (supabase_url or os.getenv("SUPABASE_URL")):
                    consumir_cota_supabase(
                        MODEL_GEMINI_ESPECIALISTA,
                        supabase_url=supabase_url,
                        service_key=service_key,
                        delta=0,
                        tokens_in=_tok_f.get("in", 0),
                        tokens_out=_tok_f.get("out", 0),
                        http_post_fn=http_post_fn,
                    )
                parsed_f = extrair_json_defensivo(raw_f)
                if parsed_f is not None:
                    resultado_final = parsed_f
                    modelo_usado = MODEL_GEMINI_ESPECIALISTA

    if resultado_final is None:
        return None

    resultado_final["modelo_ia"] = modelo_usado
    resultado_final["prompt_versao"] = PROMPT_VERSAO
    resultado_final["catalogado_por_ia"] = True
    return resultado_final
