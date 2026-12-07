/**
 * Worker do formulário público do Alto Araguaia Imóveis.
 *
 * Payload e Directus foram removidos em 2026-12-07 e o processo de
 * submissões ainda não foi implantado direito: será revisto depois.
 * Sem destino configurado, todo POST falha explicitamente com 503 —
 * nunca finge registro nem perde o lead em silêncio.
 */

const JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
});

const UNAVAILABLE =
  "O canal de envio não está disponível no momento. Use um dos canais oficiais de contato.";

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function corsHeaders(origin) {
  const headers = { vary: "Origin" };
  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
}

function allowedOrigin(env, origin) {
  const configured = (env.ALLOWED_ORIGIN ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!configured.length || !origin) return { allowed: true, origin: null };
  return configured.includes(origin)
    ? { allowed: true, origin }
    : { allowed: false, origin: null };
}

export async function handleRequest(request, env) {
  const cors = allowedOrigin(env, request.headers.get("origin"));

  if (!cors.allowed) {
    return json({ error: "Origem não autorizada." }, 403, corsHeaders(cors.origin));
  }
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(cors.origin),
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400",
      },
    });
  }
  if (request.method !== "POST") {
    return json({ error: "Método não permitido." }, 405, {
      ...corsHeaders(cors.origin),
      allow: "POST, OPTIONS",
    });
  }

  return json({ error: UNAVAILABLE }, 503, corsHeaders(cors.origin));
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
