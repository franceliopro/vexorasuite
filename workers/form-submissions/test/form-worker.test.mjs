import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../index.mjs";

const ORIGIN = "https://altoaraguaiaimoveis.com.br";

function request(method = "POST", origin = ORIGIN) {
  return new Request("https://altoaraguaiaimoveis.com.br/api/forms/anunciar", {
    method,
    headers: { origin, "content-type": "application/json" },
    body: method === "POST" ? JSON.stringify({ name: "Ana Souza" }) : undefined,
  });
}

test("sem destino configurado, POST falha explicitamente com 503", async () => {
  const response = await handleRequest(request(), { ALLOWED_ORIGIN: ORIGIN });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.match(body.error, /não está disponível/);
  assert.equal(body.ok, undefined);
});

test("variáveis antigas de CMS não reativam destino nenhum", async () => {
  const response = await handleRequest(request(), {
    ALLOWED_ORIGIN: ORIGIN,
    SUBMISSIONS_PROVIDER: "directus",
    DIRECTUS_URL: "https://directus.example.test",
    DIRECTUS_TOKEN: "token-apenas-no-servidor",
  });
  assert.equal(response.status, 503);
});

test("origem não autorizada é recusada", async () => {
  const response = await handleRequest(request("POST", "https://outro.example.test"), {
    ALLOWED_ORIGIN: ORIGIN,
  });
  assert.equal(response.status, 403);
});

test("OPTIONS responde preflight e GET é recusado", async () => {
  const options = await handleRequest(request("OPTIONS"), { ALLOWED_ORIGIN: ORIGIN });
  assert.equal(options.status, 204);
  const get = await handleRequest(request("GET"), { ALLOWED_ORIGIN: ORIGIN });
  assert.equal(get.status, 405);
});
