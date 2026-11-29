"""
Módulo de Geração de Catálogos JSON e Resumos de KPIs para o Frontend SPA.
O Papiro de Cadmo — Projeto Olympos / SMEB Ceará-Mirim
"""
from datetime import datetime, timezone
import gzip
import json
import logging
import re
import unicodedata
from pathlib import Path
from typing import Any, Dict, List, Optional
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("papiro.gerador_json")


def sanitizar_matricula(val: Any) -> str:
    if pd.isna(val) or val is None:
        return ""
    s = str(val).strip()
    if s.endswith(".0"):
        s = s[:-2]
    return s


def gerar_catalogos_frontend(csv_path: Optional[Path] = None, include_raw_spa: bool = False) -> Dict[str, Any]:
    raiz = Path(__file__).resolve().parent.parent
    processed_dir = raiz / "data" / "processed"

    if csv_path is None:
        arquivos = sorted(processed_dir.glob("servidores-intermunicipais-*.csv"), reverse=True)
        if not arquivos:
            logger.error("Nenhum arquivo CSV consolidado encontrado em data/processed.")
            return {}
        csv_path = arquivos[0]

    logger.info(f"Gerando JSONs de alta performance a partir de {csv_path.name}...")
    df = pd.read_csv(csv_path, dtype=str)
    df = df.fillna("")

    total_acervo = len(df)
    counts_ente = df["ente_origem"].value_counts().to_dict()

    is_estadual = df["ente_origem"].str.contains("Estado|Governo|SEEC", case=False, na=False)
    total_estaduais = int(is_estadual.sum())
    total_municipais = total_acervo - total_estaduais

    # Cálculo de múltiplos vínculos (auditoria constitucional: 1 contagem por pessoa única)
    def _norm_chave_pessoa(nome_val: Any) -> str:
        nfkd = unicodedata.normalize("NFKD", str(nome_val or "").strip())
        sem_acento = "".join(c for c in nfkd if not unicodedata.combining(c))
        limpo = re.sub(r"[^\w\s]", " ", sem_acento).lower()
        return re.sub(r"\s+", " ", limpo).strip()

    vinculos_por_pessoa: Dict[str, set] = {}
    for _, row in df.iterrows():
        chave_pessoa = _norm_chave_pessoa(row.get("nome_completo", ""))
        if not chave_pessoa:
            continue
        vid = (
            str(row.get("ente_origem", "")).strip(),
            sanitizar_matricula(row.get("matricula", "")),
            str(row.get("cargo_funcao", "")).strip(),
        )
        vinculos_por_pessoa.setdefault(chave_pessoa, set()).add(vid)

    total_multiplos = sum(1 for vids in vinculos_por_pessoa.values() if len(vids) > 1)

    resumo_kpis = {
        "competencia": csv_path.stem.replace("servidores-intermunicipais-", ""),
        "atualizado_em": datetime.now(timezone.utc).isoformat(),
        "total_acervo": total_acervo,
        "total_municipais": total_municipais,
        "total_estaduais": total_estaduais,
        "total_multiplos": total_multiplos,
        "total_entes": len(counts_ente),
        "por_ente": counts_ente
    }

    # Gera registros compactos estritamente com as 6 chaves públicas (LGPD - zero CPF/carga/situacao)
    competencia_padrao = str(resumo_kpis.get("competencia", "")).strip()
    registros = []
    for _, row in df.iterrows():
        registros.append({
            "n": str(row.get("nome_completo", "")).strip().upper(),
            "g": str(row.get("cargo_funcao", "")).strip().upper(),
            "m": sanitizar_matricula(row.get("matricula", "")),
            "l": str(row.get("lotacao_orgao", "")).strip().upper(),
            "e": str(row.get("ente_origem", "")).strip(),
            "r": str(row.get("competencia", "")).strip() or competencia_padrao
        })

    # Destinos de gravação
    destinos_dir = [processed_dir]

    # Diretório da SPA no monorepo Olympos
    spa_dir = raiz.parent.parent / "frontend_spa" / "data"
    if spa_dir.parent.exists():
        spa_dir.mkdir(parents=True, exist_ok=True)
        destinos_dir.append(spa_dir)

    payload_bytes = json.dumps(registros, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    for d in destinos_dir:
        json_kpis_path = d / "resumo_kpis.json"
        with open(json_kpis_path, "w", encoding="utf-8") as f:
            json.dump(resumo_kpis, f, ensure_ascii=False, indent=2)
        logger.info(f"Resumo KPIs salvo em: {json_kpis_path}")

        if d == processed_dir or include_raw_spa:
            json_servidores_path = d / "servidores_consolidados.json"
            with open(json_servidores_path, "wb") as f:
                f.write(payload_bytes)
            logger.info(f"Base consolidada ({len(registros)} servidores) salva em: {json_servidores_path}")

        gz_servidores_path = d / "servidores_consolidados.json.gz"
        with gzip.open(gz_servidores_path, "wb", compresslevel=9) as f_gz:
            f_gz.write(payload_bytes)
        logger.info(f"Base consolidada gzip (nível 9) salva em: {gz_servidores_path}")

    return resumo_kpis


if __name__ == "__main__":
    gerar_catalogos_frontend()
