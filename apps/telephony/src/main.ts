import { Pool } from "pg";
import { loadConfig, publicConfig } from "./config.js";
import { createWebhookHandler } from "./handler.js";
import { createTelephonyServer } from "./server.js";
import { PostgresEventStore } from "./store.js";

const config = loadConfig();
const pool = new Pool({ connectionString: config.databaseUrl });
const store = new PostgresEventStore(pool);
const handler = createWebhookHandler({
  tenants: config.tenants,
  store,
  toleranceSeconds: config.toleranceSeconds,
  mode: config.mode,
  notifyMissedCall: config.followupUrl && config.followupSecret
    ? async (input) => {
        const response = await fetch(`${config.followupUrl}/api/internal/telephony/missed-call-followup`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-telephony-followup-secret": config.followupSecret!,
          },
          body: JSON.stringify(input),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          return { ok: false, status: "FAILED", error: typeof body?.error === "string" ? body.error : `HTTP_${response.status}` };
        }
        return body as { ok: boolean; status?: string; duplicate?: boolean; error?: string };
      }
    : undefined,
});
const server = createTelephonyServer({ config, handler });

server.listen(config.port, config.host, () => {
  console.log(`Telefonia ouvindo em ${config.host}:${config.port}`, publicConfig(config));
  if (config.mode === "simulation") {
    console.log("Modo simulação: nenhuma chamada, mensagem ou IA é disparada daqui.");
  }
});
