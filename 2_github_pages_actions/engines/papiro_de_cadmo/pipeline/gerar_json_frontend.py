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
    df = pd.read_csv(csv_path, dtype=str).fillna("")
    spa_dir = raiz.parent.parent / "frontend_spa" / "data"
    snapshot = spa_dir / "servidores_consolidados.json.gz"
    campos = ("n", "g", "m", "l", "e", "r")
    vigentes: Dict[str, List[dict]] = {}
    anteriores: List[dict] = []
    if snapshot.is_file():
        with gzip.open(snapshot, "rt", encoding="utf-8") as arquivo:
            anteriores = json.load(arquivo)
        for row in anteriores:
            if row["e"] and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", row["r"]):
                vigentes.setdefault(row["e"], []).append({k: row[k] for k in campos})

    for ente, grupo in df.groupby("ente_origem"):
        if not ente or ente.casefold() in {"teste", "testerpc"}:
            continue
        competencia = grupo["competencia"].max()
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", competencia):
            raise ValueError(f"Competência inválida no snapshot de {ente}.")
        if not vigentes.get(ente) or competencia >= max(row["r"] for row in vigentes[ente]):
            candidatos = [
                {"n": row["nome_completo"].strip().upper(), "g": row["cargo_funcao"].strip().upper(),
                 "m": sanitizar_matricula(row["matricula"]), "l": row["lotacao_orgao"].strip().upper(),
                 "e": ente, "r": competencia}
                for _, row in grupo[grupo["competencia"].eq(competencia)].iterrows()
                if row["nome_completo"].strip()
            ]
            if candidatos:
                vigentes[ente] = candidatos

    registros = []
    for ente in sorted(vigentes):
        grupo = vigentes[ente]
        if grupo:
            recente = max(row["r"] for row in grupo)
            chaves = {tuple(row[k] for k in campos) for row in grupo if row["r"] == recente}
            registros.extend(dict(zip(campos, chave)) for chave in sorted(chaves))
    if not registros:
        raise ValueError("A consolidação gerou um snapshot vazio.")

    counts_ente: Dict[str, int] = {}
    competencia_por_ente: Dict[str, str] = {}
    total_estaduais = 0
    for row in registros:
        counts_ente[row["e"]] = counts_ente.get(row["e"], 0) + 1
        competencia_por_ente[row["e"]] = row["r"]
        total_estaduais += bool(re.search(r"estado|governo|seec", row["e"], re.IGNORECASE))

    # Cálculo de múltiplos vínculos (auditoria constitucional: 1 contagem por pessoa única)
    def _norm_chave_pessoa(nome_val: Any) -> str:
        nfkd = unicodedata.normalize("NFKD", str(nome_val or "").strip())
        sem_acento = "".join(c for c in nfkd if not unicodedata.combining(c))
        limpo = re.sub(r"[^\w\s]", " ", sem_acento).lower()
        return re.sub(r"\s+", " ", limpo).strip()

    vinculos_por_pessoa: Dict[str, set] = {}
    for row in registros:
        chave_pessoa = _norm_chave_pessoa(row["n"])
        if not chave_pessoa:
            continue
        vid = (row["e"], row["m"], row["g"])
        vinculos_por_pessoa.setdefault(chave_pessoa, set()).add(vid)

    total_multiplos = sum(1 for vids in vinculos_por_pessoa.values() if len(vids) > 1)

    atualizado_em = datetime.now(timezone.utc).isoformat()
    kpis_anteriores = spa_dir / "resumo_kpis.json"
    if anteriores == registros and kpis_anteriores.is_file():
        atualizado_em = json.loads(kpis_anteriores.read_text(encoding="utf-8")).get("atualizado_em") or atualizado_em
    resumo_kpis = {
        "competencia": max(competencia_por_ente.values()),
        "competencia_por_ente": competencia_por_ente,
        "atualizado_em": atualizado_em,
        "total_acervo": len(registros),
        "total_municipais": len(registros) - total_estaduais,
        "total_estaduais": total_estaduais,
        "total_multiplos": total_multiplos,
        "total_entes": len(counts_ente),
        "por_ente": counts_ente
    }

    # Destinos de gravação
    destinos_dir = [processed_dir]

    # Diretório da SPA no monorepo Olympos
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
        gz_servidores_path.write_bytes(gzip.compress(payload_bytes, compresslevel=9, mtime=0))
        logger.info(f"Base consolidada gzip (nível 9) salva em: {gz_servidores_path}")

    return resumo_kpis


if __name__ == "__main__":
    gerar_catalogos_frontend()
