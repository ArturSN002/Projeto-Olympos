#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CLI de Migração Histórica — System Maestro V12 -> Hub Olympos (Onda 32 / V7.0.0)
Lê exports JSON (Firestore aninhado) ou CSV do Maestro V12, valida CPFs (Módulo 11),
normaliza as 3 dimensões de status e gera payload pronto para `rpc_transporte_importar_lote_maestro`.
Por segurança LGPD, nenhum CPF bruto é impresso em stdout ou logs.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import hmac
import json
import os
import re
from pathlib import Path
from typing import Any


def normalizar_cpf(raw: Any) -> str:
    return re.sub(r"\D", "", str(raw or ""))


def validar_cpf_modulo11(raw: Any) -> bool:
    digits = normalizar_cpf(raw)
    if len(digits) != 11 or len(set(digits)) == 1:
        return False

    soma1 = sum(int(digits[i]) * (10 - i) for i in range(9))
    r1 = (soma1 * 10) % 11
    if r1 == 10:
        r1 = 0
    if r1 != int(digits[9]):
        return False

    soma2 = sum(int(digits[i]) * (11 - i) for i in range(10))
    r2 = (soma2 * 10) % 11
    if r2 == 10:
        r2 = 0
    return r2 == int(digits[10])


def mascarar_cpf(digits: str) -> str:
    if len(digits) != 11:
        return "***.***.***-**"
    return f"***.{digits[3:6]}.{digits[6:9]}-**"


def calcular_cpf_hash(cpf_digits: str, pepper: str) -> str:
    if pepper:
        return hmac.new(pepper.encode("utf-8"), cpf_digits.encode("utf-8"), hashlib.sha256).hexdigest()
    return hashlib.sha256(cpf_digits.encode("utf-8")).hexdigest()


def _pick(obj: dict[str, Any], paths: list[str], default: Any = "") -> Any:
    for path in paths:
        cur: Any = obj
        found = True
        for part in path.split("."):
            if isinstance(cur, dict) and part in cur and cur[part] is not None:
                cur = cur[part]
            else:
                found = False
                break
        if found and str(cur).strip() != "":
            return cur
    return default


def _parse_list(val: Any) -> list[str]:
    if isinstance(val, list):
        return [str(x).strip().upper() for x in val if str(x).strip()]
    return [x.strip().upper() for x in re.split(r"[,;|/]+", str(val or "")) if x.strip()]


def normalizar_registro_maestro(raw: dict[str, Any], pepper: str = "") -> dict[str, Any]:
    cpf_digits = normalizar_cpf(
        _pick(raw, ["dados_pessoais.cpf_aluno", "dados_pessoais.cpf", "CPF_ALUNO", "cpf_aluno", "cpf"])
    )
    nome = re.sub(
        r"\s+",
        " ",
        str(_pick(raw, ["dados_pessoais.nome_aluno", "dados_pessoais.nome", "NOME_ALUNO", "nome_completo", "nome"])),
    ).strip()

    st_ativ = str(_pick(raw, ["status_sistema.status_atividade", "STATUS_ATIVIDADE", "status_atividade"], "PENDENTE")).strip().upper()
    if st_ativ in {"OK", "APROVADO"}:
        st_ativ = "ATIVO"
    if st_ativ not in {"PENDENTE", "ATIVO", "SUSPENSO", "CANCELADO", "INATIVO"}:
        st_ativ = "PENDENTE"

    st_val = str(_pick(raw, ["status_sistema.status_validacao", "STATUS_VALIDACAO", "status_validacao"], "PENDENTE")).strip().upper()
    if st_val == "OK":
        st_val = "APROVADO"
    if st_val not in {"PENDENTE", "EM_ANALISE", "ANALISE_HUMANA", "PENDENCIA", "ALERTA_FRAUDE", "APROVADO", "APROVADO_MANUAL", "REJEITADO"}:
        st_val = "PENDENTE"

    st_docs = str(_pick(raw, ["status_sistema.status_docs", "STATUS_DOCS", "status_docs"], "PENDENTE")).strip().upper()
    if st_docs in {"OK", "EMITIDO"}:
        st_docs = "GERADO"
    if st_docs not in {"PENDENTE", "GERADO", "ERRO", "ANALISE_HUMANA"}:
        st_docs = "PENDENTE"

    nasc_raw = str(_pick(raw, ["dados_pessoais.data_nascimento", "DATA_NASCIMENTO", "data_nascimento"])).strip()
    nasc_iso = nasc_raw[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", nasc_raw) else ""

    return {
        "id_aluno": str(_pick(raw, ["metadados.id_aluno", "ID_ALUNO", "id_aluno"])).strip().upper(),
        "cpf_valid": validar_cpf_modulo11(cpf_digits),
        "cpf_hash": calcular_cpf_hash(cpf_digits, pepper) if cpf_digits else "",
        "cpf_digits": cpf_digits,
        "cpf_mascarado": mascarar_cpf(cpf_digits),
        "nome_completo": nome,
        "email": str(_pick(raw, ["dados_pessoais.email_aluno", "dados_pessoais.email", "EMAIL_ALUNO", "email"])).strip().lower(),
        "telefone": str(_pick(raw, ["dados_pessoais.contato_aluno", "dados_pessoais.telefone", "CONTATO_ALUNO", "telefone"])).strip(),
        "data_nascimento": nasc_iso,
        "instituicao_ensino": str(
            _pick(raw, ["dados_academicos.instituicao_aluno", "dados_academicos.instituicao", "INSTITUICAO_ALUNO", "instituicao_ensino"])
        ).strip(),
        "matricula_academica": str(
            _pick(raw, ["dados_academicos.matricula_aluno", "MATRICULA_ALUNO", "matricula_academica"])
        ).strip(),
        "rota_nome": str(_pick(raw, ["logistica.rota_aluno", "logistica.rota", "ROTA_ALUNO", "rota_nome"])).strip(),
        "turnos": _parse_list(_pick(raw, ["logistica.turno_aluno", "logistica.turnos", "TURNO_ALUNO", "turnos"], [])),
        "dias_semana": _parse_list(_pick(raw, ["logistica.dias_aluno", "logistica.dias", "DIAS_ALUNO", "dias_semana"], [])),
        "status_atividade": st_ativ,
        "status_validacao": st_val,
        "status_docs": st_docs,
        "hash_validacao_declaracao": str(
            _pick(raw, ["metadados.hash_validacao_declaracao", "HASH_VALIDACAO_DECLARACAO", "hash_validacao_declaracao"])
        ).strip(),
    }


def carregar_registros_arquivo(path: Path, conteudo: bytes | None = None) -> list[dict[str, Any]]:
    raw_txt = (path.read_bytes() if conteudo is None else conteudo).decode("utf-8-sig")
    if path.suffix.lower() == ".json":
        parsed = json.loads(raw_txt)
        if isinstance(parsed, dict) and isinstance(parsed.get("registros"), list):
            return [x for x in parsed["registros"] if isinstance(x, dict)]
        if isinstance(parsed, list):
            return [x for x in parsed if isinstance(x, dict)]
        return []

    linhas = [ln for ln in raw_txt.splitlines() if ln.strip()]
    if not linhas:
        return []
    delim = ";" if (";" in linhas[0] and "," not in linhas[0]) else ","
    reader = csv.DictReader(linhas, delimiter=delim)
    return [dict(row) for row in reader]


def processar_lote(path: Path, semestre_codigo: str, pepper: str = "") -> dict[str, Any]:
    conteudo = path.read_bytes()
    brutos = carregar_registros_arquivo(path, conteudo)
    validos: list[dict[str, Any]] = []
    invalidos: list[dict[str, Any]] = []
    vistos: set[str] = set()
    duplicados = 0

    for idx, row in enumerate(brutos, start=1):
        norm = normalizar_registro_maestro(row, pepper=pepper)
        if not norm["cpf_valid"] or len(norm["nome_completo"]) < 3:
            invalidos.append({"linha": idx, "motivo": "CPF inválido ou nome ausente"})
            continue
        if norm["cpf_hash"] in vistos:
            duplicados += 1
            invalidos.append({"linha": idx, "motivo": "CPF duplicado no lote", "cpf_mascarado": norm["cpf_mascarado"]})
            continue
        vistos.add(norm["cpf_hash"])
        validos.append(norm)

    return {
        "semestre_codigo": semestre_codigo,
        "nome_arquivo": path.name,
        "arquivo_sha256": hashlib.sha256(conteudo).hexdigest(),
        "total_lidos": len(brutos),
        "total_validos": len(validos),
        "total_invalidos": len(invalidos),
        "total_duplicados": duplicados,
        "registros": validos,
        "erros": invalidos,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Migração Histórica System Maestro V12 -> Hub Olympos")
    parser.add_argument("--input", required=True, help="Caminho para export .json ou .csv do Maestro V12")
    parser.add_argument("--semestre", default="2026_1", help="Código do semestre destino (ex.: 2026_1)")
    parser.add_argument("--output-json", default="", help="Arquivo restrito para a saída detalhada com dados pessoais")
    parser.add_argument("--dry-run", action="store_true", default=True, help="Executa apenas simulação local")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]{4}_[12]", args.semestre):
        parser.error("--semestre deve ter o formato AAAA_1 ou AAAA_2")

    pepper = os.environ.get("TRANSPORTE_CPF_PEPPER") or os.environ.get("OLYMPOS_SECRET_TOKEN") or ""
    resumo = processar_lote(Path(args.input), args.semestre, pepper=pepper)

    if args.output_json:
        Path(args.output_json).write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                "ok": True,
                "dry_run": bool(args.dry_run),
                "semestre_codigo": resumo["semestre_codigo"],
                "arquivo_sha256": resumo["arquivo_sha256"],
                "total_lidos": resumo["total_lidos"],
                "total_validos": resumo["total_validos"],
                "total_invalidos": resumo["total_invalidos"],
                "total_duplicados": resumo["total_duplicados"],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
