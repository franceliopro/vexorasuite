import { createRequire } from "node:module";
import { assertPublicHttpsUrl } from "../../common/fetch-guarded";
import { BROWSER_TASK_LIMITS, type PageSignals } from "./browser-task-policy";
import type { ReadOnlyPageDriver } from "./browser-runner";

/**
 * Driver real (Chromium headless via playwright-core, imagem pinada no compose).
 * Isolamento por tarefa: contexto novo, sem storage/cookies de nenhuma empresa,
 * downloads e service workers bloqueados. Interceptação de rede é a trava dura:
 * somente GET/HEAD para HTTPS público — qualquer POST/PUT/etc. (submit, beacon
 * de ação, compra) é abortado antes de sair do navegador.
 */
export async function createPlaywrightDriver(): Promise<ReadOnlyPageDriver> {
  const requireFn = createRequire(__filename);
  // Dependência só existe na imagem do browser-worker; a API nunca a carrega.
  const { chromium } = requireFn("playwright-core") as {
    chromium: { launch(options: Record<string, unknown>): Promise<any> };
  };
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-extensions"],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: false,
    serviceWorkers: "block",
    locale: "pt-BR",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(BROWSER_TASK_LIMITS.navigationTimeoutMs);

  const hostAllowed = new Map<string, boolean>();
  await page.route("**/*", async (route: any) => {
    const request = route.request();
    const method = String(request.method() || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") return route.abort("blockedbyclient");
    let url: URL;
    try {
      url = new URL(request.url());
    } catch {
      return route.abort("blockedbyclient");
    }
    if (url.protocol !== "https:" && url.protocol !== "data:" && url.protocol !== "blob:")
      return route.abort("blockedbyclient");
    if (url.protocol === "https:") {
      let allowed = hostAllowed.get(url.hostname);
      if (allowed === undefined) {
        allowed = await assertPublicHttpsUrl(url.toString())
          .then(() => true)
          .catch(() => false);
        hostAllowed.set(url.hostname, allowed);
      }
      if (!allowed) return route.abort("blockedbyclient");
    }
    return route.continue();
  });
  if (typeof page.routeWebSocket === "function") {
    await page.routeWebSocket("**/*", (ws: any) => ws.close({ code: 1008, reason: "read-only" }));
  }
  page.on("dialog", (dialog: any) => void dialog.dismiss().catch(() => undefined));

  return {
    async goto(url: string) {
      await assertPublicHttpsUrl(url);
      const response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: BROWSER_TASK_LIMITS.navigationTimeoutMs,
      });
      return { finalUrl: page.url(), httpStatus: response ? response.status() : null };
    },
    async signals(): Promise<PageSignals> {
      return page.evaluate(() => {
        const captchaSelectors = [
          ".g-recaptcha",
          ".h-captcha",
          ".cf-turnstile",
          "iframe[src*='recaptcha']",
          "iframe[src*='hcaptcha']",
          "iframe[src*='challenges.cloudflare.com']",
        ];
        return {
          hasPasswordField: Boolean(document.querySelector("input[type='password']")),
          formCount: document.querySelectorAll("form").length,
          hasSubmitControl: Boolean(
            document.querySelector(
              "form button[type='submit'], form input[type='submit'], form button:not([type])",
            ),
          ),
          captchaMarkers: captchaSelectors.filter((s) => document.querySelector(s)),
        };
      });
    },
    async extract() {
      return page.evaluate(() => ({
        title: document.title || "",
        text: (document.body?.innerText || "").slice(0, 20_000),
        links: Array.from(document.querySelectorAll("a[href]"))
          .slice(0, 50)
          .map((a) => ({
            text: (a.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120),
            href: (a as HTMLAnchorElement).href.slice(0, 2048),
          }))
          .filter((l) => l.href.startsWith("https://")),
      }));
    },
    async screenshotBase64() {
      const buffer = await page.screenshot({ type: "jpeg", quality: 55, fullPage: false });
      return Buffer.from(buffer).toString("base64");
    },
    async close() {
      await context.close().catch(() => undefined);
      await browser.close().catch(() => undefined);
    },
  };
}
