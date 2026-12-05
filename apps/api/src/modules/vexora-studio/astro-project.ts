import AdmZip from "adm-zip";

export type AstroPage = { slug: string; title: string; subtitle: string; body: string; cta: string };
export type AstroBrand = { primaryColor: string; accentColor: string; headingFontFamily: string; bodyFontFamily: string; logoLight?: string | null; logoDark?: string | null };
export type AstroInput = { siteName: string; mode: "astro" | "static"; brand: AstroBrand; pages: AstroPage[] };
export type AstroProject = { files: Record<string, string> };

const esc = (value: string) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeColor = (value: string | undefined, fallback: string) => (value && /^#[\da-f]{6}$/i.test(value) ? value : fallback);
const slugify = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pagina";

/** Gera a estrutura de um projeto Astro (ou HTML estático) sem tocar em disco. */
export function buildAstroProject(input: AstroInput): AstroProject {
  const pages = input.pages.length ? input.pages : [{ slug: "", title: input.siteName, subtitle: "", body: "", cta: "Fale conosco" }];
  const primary = safeColor(input.brand.primaryColor, "#2563EB");
  const accent = safeColor(input.brand.accentColor, "#F59E0B");
  const heading = esc(input.brand.headingFontFamily || "Inter");
  const body = esc(input.brand.bodyFontFamily || "Inter");
  const logoLight = input.brand.logoLight || "/logo-claro.png";
  const logoDark = input.brand.logoDark || "/logo-escuro.png";
  const files: Record<string, string> = {};

  const css = `:root{--primary:${primary};--accent:${accent};--heading:${heading};--body:${body}}\n*{box-sizing:border-box}body{margin:0;font:16px/1.6 var(--body),system-ui,sans-serif;color:#182235;background:#f7f8fc}header,footer{padding:18px clamp(16px,4vw,48px);display:flex;align-items:center;justify-content:space-between;gap:12px}header{background:#0d1320;color:#fff}header img{height:34px;width:auto}main{max-width:1040px;margin:auto;padding:clamp(40px,7vw,90px) clamp(16px,4vw,48px)}h1,h2,h3{font-family:var(--heading),system-ui,sans-serif;line-height:1.08;margin:0 0 16px}h1{font-size:clamp(32px,6vw,58px)}p{color:#4a5870}.cta{display:inline-block;margin-top:22px;padding:14px 22px;border-radius:10px;background:var(--accent);color:#09251b;font-weight:800;text-decoration:none}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}nav a{color:#c9d6f5;text-decoration:none;margin-left:14px}footer{color:#738097;font-size:13px}\n`;

  if (input.mode === "static") {
    files["index.html"] = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(input.siteName)}</title><link rel="stylesheet" href="./styles.css"><header><img src="${esc(logoLight)}" alt="${esc(input.siteName)}"><nav>${pages.map((page) => `<a href="${page.slug ? "./" + slugify(page.slug) + ".html" : "./index.html"}">${esc(page.title)}</a>`).join("")}</nav></header><main><h1>${esc(pages[0]!.title)}</h1><p>${esc(pages[0]!.subtitle || pages[0]!.body)}</p><a class="cta" href="#">${esc(pages[0]!.cta)}</a></main><footer>${esc(input.siteName)}</footer></html>`;
    files["styles.css"] = css;
    for (const page of pages.slice(1)) {
      files[slugify(page.slug) + ".html"] = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(page.title)} · ${esc(input.siteName)}</title><link rel="stylesheet" href="./styles.css"><header><img src="${esc(logoLight)}" alt="${esc(input.siteName)}"></header><main><h1>${esc(page.title)}</h1><p>${esc(page.body)}</p></main><footer>${esc(input.siteName)}</footer></html>`;
    }
    files["README.md"] = `# ${input.siteName}\n\nSite estático gerado pela Véxora.\n`;
    return { files };
  }

  files["package.json"] = JSON.stringify({ name: slugify(input.siteName), type: "module", scripts: { dev: "astro dev", build: "astro build", preview: "astro preview" }, dependencies: { astro: "^5.0.0" } }, null, 2);
  files["astro.config.mjs"] = `import { defineConfig } from 'astro/config';\n\nexport default defineConfig({ output: 'static' });\n`;
  files["tsconfig.json"] = JSON.stringify({ extends: "astro/tsconfigs/strict", include: [".astro/types.d.ts", "**/*"], exclude: ["dist"] }, null, 2);
  files["src/styles/global.css"] = css;
  files["src/components/Header.astro"] = `<header>\n  <img src="${logoLight}" alt="${esc(input.siteName)}" class="logo-light" />\n  <img src="${logoDark}" alt="${esc(input.siteName)}" class="logo-dark" />\n  <nav>\n${pages.map((page) => `    <a href="${page.slug ? "/" + slugify(page.slug) : "/"}">${esc(page.title)}</a>`).join("\n")}\n  </nav>\n</header>\n`;
  files["src/components/Footer.astro"] = `<footer>${esc(input.siteName)}</footer>\n`;
  files["src/layouts/Base.astro"] = `---\nimport '../styles/global.css';\nimport Header from '../components/Header.astro';\nimport Footer from '../components/Footer.astro';\nconst { title } = Astro.props;\n---\n<!doctype html>\n<html lang="pt-BR">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>{title}</title>\n  </head>\n  <body>\n    <Header />\n    <main><slot /></main>\n    <Footer />\n  </body>\n</html>\n`;
  for (const page of pages) {
    const path = page.slug ? `src/pages/${slugify(page.slug)}.astro` : "src/pages/index.astro";
    files[path] = `---\nimport Base from '../layouts/Base.astro';\n---\n<Base title="${esc(page.title)} · ${esc(input.siteName)}">\n  <h1>${esc(page.title)}</h1>\n  <p>${esc(page.subtitle || page.body)}</p>\n  <a class="cta" href="#">${esc(page.cta)}</a>\n</Base>\n`;
  }
  files["public/logo-claro.png"] = "";
  files["public/logo-escuro.png"] = "";
  files["README.md"] = `# ${input.siteName}\n\nProjeto Astro gerado pela Véxora.\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n`;
  return { files };
}

/** Empacota os arquivos em um .zip em memória. */
export function zipAstroProject(project: AstroProject): Buffer {
  const zip = new AdmZip();
  for (const [path, content] of Object.entries(project.files)) {
    if (path.endsWith(".png") && content === "") continue;
    zip.addFile(path, Buffer.from(content, "utf8"));
  }
  return zip.toBuffer();
}