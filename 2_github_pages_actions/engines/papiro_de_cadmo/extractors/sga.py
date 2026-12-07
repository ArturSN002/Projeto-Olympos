"""Folha nominal da Prefeitura de São Gonçalo do Amarante/RN."""
from pathlib import Path
import unicodedata
from urllib.parse import parse_qs, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
import pandas as pd
from .base import BaseExtractor


ORIGEM = "https://www.saogoncalo.rn.gov.br/folhadepagamento.php"
HOSTS = {"www.saogoncalo.rn.gov.br", "saogoncalo.rn.gov.br"}
CAMPOS = {"matricula": "matricula", "funcionario": "nome_completo", "cargo": "cargo_funcao",
          "setor": "lotacao_orgao", "situacao": "situacao_vinculo", "c.h": "carga_horaria"}


class SgaExtractor(BaseExtractor):
    def extrair(self, competencia_override: str | None = None) -> Path | None:
        comp_br, comp_iso = self.calcular_competencia(competencia_override)
        ano, mes = comp_iso.split("-")
        url = self.config.get("url", ORIGEM)
        try:
            with httpx.Client(timeout=25.0, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as client:
                catalogo = self._pagina(client, url, {"ANO": ano})
                resumo = self._link_folha_normal(catalogo, url, ano, mes)
                if resumo is None:
                    self.logger.warning("Sem folha normal publicada em São Gonçalo do Amarante/RN para %s.", comp_br)
                    return None

                primeira = self._pagina(client, resumo)
                linhas = self._linhas_nominais(primeira)
                vistos = {tuple(row["matricula"] for row in linhas)}
                query = parse_qs(urlparse(resumo).query)
                paginas = [int(params["pagina"][0]) for a in primeira.select("a[href]")
                           if (params := parse_qs(urlparse(a["href"]).query)).get("pagina", [""])[0].isdigit()
                           and params.get("MES") == query["MES"] and params.get("ANO") == query["ANO"]]
                for pagina in range(2, max(paginas, default=1) + 1):
                    proxima = self._pagina(client, resumo, {"MES": query["MES"][0], "ANO": ano, "pagina": pagina})
                    lote = self._linhas_nominais(proxima)
                    chave = tuple(row["matricula"] for row in lote)
                    if chave in vistos:
                        raise ValueError(f"O portal repetiu a página nominal {pagina}.")
                    vistos.add(chave)
                    linhas.extend(lote)

                arquivo = self.output_dir / f"sga_{comp_iso}.csv"
                pd.DataFrame(linhas, columns=list(CAMPOS.values())).drop_duplicates().to_csv(arquivo, index=False, encoding="utf-8-sig")
                self.logger.info("Folha normal de São Gonçalo do Amarante/RN de %s coletada (%d páginas).", comp_br, len(vistos))
                return arquivo
        except (httpx.HTTPError, ValueError) as erro:
            self.logger.warning("Coleta incompleta da folha de São Gonçalo do Amarante/RN de %s: %s", comp_br, erro)
            return None

    @staticmethod
    def _pagina(client: httpx.Client, url: str, params: dict | None = None) -> BeautifulSoup:
        def permitida(endereco: str) -> bool:
            destino = urlparse(endereco)
            return destino.scheme == "https" and destino.hostname in HOSTS

        if not permitida(url):
            raise ValueError("Endereço fora do portal do município.")
        resposta = client.get(url, params=params)
        resposta.raise_for_status()
        if not permitida(str(resposta.url)):
            raise ValueError("O portal redirecionou para outro domínio.")
        return BeautifulSoup(resposta.text, "html.parser")

    @staticmethod
    def _link_folha_normal(soup: BeautifulSoup, base: str, ano: str, mes: str) -> str | None:
        for link in soup.select("table a[href]"):
            destino = urljoin(base, link["href"])
            partes = urlparse(destino)
            query = parse_qs(partes.query)
            if partes.path.endswith("/recursoshumanos.php") and query.get("ANO") == [ano] and query.get("MES") == [f"{mes}FN"]:
                return destino
        return None

    @staticmethod
    def _linhas_nominais(soup: BeautifulSoup) -> list[dict[str, str]]:
        for tabela in soup.select("table"):
            cabecalho = [unicodedata.normalize("NFKD", x.get_text(strip=True)).encode("ascii", "ignore").decode().lower()
                         for x in tabela.select("thead th") or tabela.select("tr th")]
            campos = {cabecalho.index(chave): coluna for chave, coluna in CAMPOS.items() if chave in cabecalho}
            if not {"matricula", "nome_completo", "cargo_funcao"}.issubset(campos.values()):
                continue
            linhas = []
            for tr in tabela.select("tr"):
                tds = tr.find_all("td", recursive=False)
                if tds and len(tds) > max(campos):
                    row = {coluna: tds[idx].get_text(" ", strip=True) for idx, coluna in campos.items()}
                    if row["matricula"] and row["nome_completo"]:
                        linhas.append(row)
            if linhas:
                return linhas
        raise ValueError("A página não retornou linhas nominais no formato esperado.")
