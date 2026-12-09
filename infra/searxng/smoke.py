#!/usr/bin/env python3
"""Smoke test real do SearXNG privado, com o MESMO POST da API
(apps/api/src/ai/local-services.ts: form q/format/language/categories/safesearch).

Critério (para não quebrar a CI por rede externa flaky, sem fingir sucesso):
- PASS     (exit 0, status="ok"):       alguma tentativa devolve results não-vazio.
- DEGRADED (exit 0, status="degraded"): todas as tentativas devolvem JSON válido
  com results=[] E unresponsive_engines não-vazio (engines externas
  timeout/bloqueadas). É falha explícita e registrável: o JSON impresso vira
  artefato da CI e o workflow emite ::warning::. Não prova busca útil.
- FAIL     (exit 1, status="fail"):     falha determinística nossa — HTTP != 200,
  corpo não-JSON, results não-lista, conexão recusada, ou results=[] sem
  nenhuma engine indisponível (engines responderam e nada voltou: config quebrada).

Uso: dentro do container (CI) ou apontando SEARXNG_SMOKE_URL para a origem.
Stdout é só o registro JSON (uma linha); resumo humano vai para stderr.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("SEARXNG_SMOKE_URL", "http://127.0.0.1:8080").rstrip("/")
QUERIES = ["software", "Brasil", "inteligência artificial"]


def attempt(query):
    body = urllib.parse.urlencode(
        {
            "q": query,
            "format": "json",
            "language": "pt-BR",
            "categories": "general",
            "safesearch": "1",
        }
    ).encode()
    req = urllib.request.Request(
        BASE + "/search",
        data=body,
        headers={
            "accept": "application/json",
            "content-type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            status, raw = resp.status, resp.read(512 * 1024)
    except urllib.error.HTTPError as e:
        return {"query": query, "error": f"http_{e.code}"}
    except Exception as e:  # conexão recusada/timeout do próprio serviço
        return {"query": query, "error": f"unreachable:{type(e).__name__}"}
    if status != 200:
        return {"query": query, "error": f"http_{status}"}
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        return {"query": query, "error": "invalid_json"}
    if not isinstance(data.get("results"), list):
        return {"query": query, "error": "results_not_list"}
    unresponsive = data.get("unresponsive_engines") or []
    return {
        "query": query,
        "results": len(data["results"]),
        "unresponsive_engines": [str(u[0]) if isinstance(u, list) and u else str(u) for u in unresponsive],
    }


def main():
    attempts = []
    for query in QUERIES:
        result = attempt(query)
        attempts.append(result)
        if result.get("results", 0) > 0:
            record = {"status": "ok", "attempts": attempts}
            print(json.dumps(record, ensure_ascii=False))
            print(f"SearXNG smoke OK: {result['results']} resultado(s) para {query!r}", file=sys.stderr)
            return 0
    # Nenhum resultado: só é degradado (externo) se TODA tentativa foi JSON
    # válido e ao menos uma reportou engine externa indisponível.
    all_valid = all("results" in a for a in attempts)
    any_unresponsive = any(a.get("unresponsive_engines") for a in attempts)
    if all_valid and any_unresponsive:
        record = {"status": "degraded", "attempts": attempts}
        print(json.dumps(record, ensure_ascii=False))
        print("SearXNG smoke DEGRADED: JSON válido, zero resultados, engines externas indisponíveis.", file=sys.stderr)
        return 0
    record = {"status": "fail", "attempts": attempts}
    print(json.dumps(record, ensure_ascii=False))
    print("SearXNG smoke FAIL: falha determinística (ver attempts).", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
