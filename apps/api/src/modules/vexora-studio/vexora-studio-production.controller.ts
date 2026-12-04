import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";
import { AiService } from "../../ai/ai.service";
import { economicalProviders } from "../../ai/economical-providers";
import { dailyAiLimit, reserveAiExecution } from "../../ai/ai-budget";
import { providerApiKey } from "../../ai/provider-credentials";
import { SitesService } from "../sites/sites.service";
import sharp from "sharp";
import { landingDocument } from "../sites/landing-template";

const managers = new Set(["OWNER", "ADMIN", "MANAGER"]);
const studioSkills = [
  { id: "creative.design.director", name: "Direção de arte", description: "Define conceito, paleta, composição e consistência da peça.", stage: "art" },
  { id: "web.design.premium", name: "Designer de landing page", description: "Organiza a página em seções claras e responsivas.", stage: "landing" },
  { id: "media.instagram.redesign", name: "Especialista em Instagram", description: "Adapta mensagem para feed, reels e stories.", stage: "copy" },
  { id: "media.carousel.generate", name: "Roteirista de carrossel", description: "Planeja sequência de slides com começo, meio e chamada.", stage: "copy" },
  { id: "studio.copywriter", name: "Copywriter da empresa", description: "Escreve com a voz, oferta e público definidos no briefing.", stage: "copy" },
  { id: "studio.quality.reviewer", name: "Revisor de qualidade", description: "Verifica clareza, consistência da marca e dados que precisam de confirmação.", stage: "review" },
];
const object = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const text = (value: unknown, max = 3000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
function updateNode(node: any, updates: Record<string, string>): any {
  if (!node || typeof node !== "object") return node;
  const id = String(node.id || "");
  const next = { ...node };
  if (updates[id] && next.props && typeof next.props === "object") next.props = { ...next.props, content: updates[id] };
  if (Array.isArray(next.children)) next.children = next.children.map((child: any) => updateNode(child, updates));
  return next;
}

@UseGuards(AuthGuard)
@Controller("studio")
export class VexoraStudioProductionController {
  constructor(private readonly prisma: PrismaService, private readonly ai: AiService, private readonly sites: SitesService) {}

  @Get("skills")
  getSkills() {
    return { skills: studioSkills, stages: ["briefing", "research", "copy", "art", "landing", "review", "publish"] };
  }

  private async project(req: AuthenticatedRequest, id: string) {
    const project = await this.prisma.studioProject.findFirst({ where: { id, tenantId: req.user.tenantId } });
    if (!project) throw new BadRequestException("Projeto não encontrado nesta empresa.");
    return project;
  }

  @Patch("projects/:id/workflow")
  async saveWorkflow(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    if (!managers.has(req.user.role)) throw new ForbiddenException("Somente responsáveis podem configurar habilidades.");
    const project = await this.project(req, id);
    const current = object(project.workflow);
    const input = object(body.workflow);
    const skillIds = Array.isArray(input.skillIds) ? input.skillIds.filter((v: unknown) => typeof v === "string" && studioSkills.some((skill) => skill.id === v)).slice(0, 20) : current.skillIds || ["studio.copywriter", "creative.design.director", "studio.quality.reviewer"];
    const customSkills = Array.isArray(input.customSkills) ? input.customSkills.slice(0, 10).flatMap((value: unknown) => {
      const row = object(value);
      if (!text(row.name, 60) || !text(row.instructions, 1600)) return [];
      return [{ name: text(row.name, 60), instructions: text(row.instructions, 1600) }];
    }) : current.customSkills || [];
    const next = { ...current, skillIds, customSkills };
    return this.prisma.studioProject.update({ where: { id }, data: { workflow: next as any } });
  }

  @Post("projects/:id/stage")
  async runStage(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    if (!managers.has(req.user.role)) throw new ForbiddenException("Somente responsáveis podem executar etapas do Studio.");
    const project = await this.project(req, id);
    const stage = text(body.stage, 20);
    if (!["research", "copy", "art", "landing", "review"].includes(stage)) throw new BadRequestException("Etapa não reconhecida.");
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: req.user.tenantId }, select: { integrations: true, name: true } });
    const integrations = object(tenant.integrations);
    const assistant = object(integrations.assistant);
    const workflow = object(project.workflow);
    const outputs = object(workflow.outputs);
    const enabledSkills = new Set(Array.isArray(workflow.skillIds) ? workflow.skillIds : ["studio.copywriter", "creative.design.director", "studio.quality.reviewer"]);
    const skillNotes = studioSkills.filter((skill) => enabledSkills.has(skill.id)).map((skill) => skill.name + ": " + skill.description).concat((workflow.customSkills || []).map((skill: any) => skill.name + ": " + skill.instructions)).join("\n");
    const brief = "Empresa: " + tenant.name + "\nProjeto: " + project.title + "\nObjetivo: " + project.objective + "\nEntrega: " + project.deliverable + "\nFormato: " + project.channelFormat + "\nDestino: " + project.destinationDetails + "\nReferência e conteúdo aprovado: " + project.approvedSource + "\nIdentidade da marca: " + JSON.stringify(project.brandSnapshot) + "\nHabilidades ativas:\n" + skillNotes;
    const save = async (key: string, value: any, extra: Record<string, any> = {}) => {
      const next = { ...workflow, ...extra, outputs: { ...outputs, [key]: value }, steps: { ...object(workflow.steps), [key]: { status: "complete", completedAt: new Date().toISOString() } } };
      return this.prisma.studioProject.update({ where: { id }, data: { workflow: next as any } });
    };

    if (stage === "research") {
      const apiKey = providerApiKey("tavily", tenant.integrations, req.user.tenantId);
      if (!apiKey) throw new BadRequestException("A pesquisa web precisa da variável TAVILY_API_KEY no serviço da API.");
      const response = await fetch("https://api.tavily.com/search", { method: "POST", headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" }, body: JSON.stringify({ query: project.objective + " " + project.channelFormat, search_depth: "basic", max_results: 5, include_answer: true, include_raw_content: false, topic: "general", country: "brazil" }) });
      if (!response.ok) throw new BadRequestException("A pesquisa Tavily falhou (HTTP " + response.status + ").");
      const result = await response.json() as any;
      const data = { answer: text(result.answer, 2000), sources: Array.isArray(result.results) ? result.results.slice(0, 5).map((r: any) => ({ title: text(r.title, 180), url: text(r.url, 1000), snippet: text(r.content, 500) })) : [] };
      await save("research", data);
      return data;
    }

    if (!assistant.enabled) throw new BadRequestException("Ative e configure a IA nas conexões do assistente para executar esta etapa.");
    const providers = economicalProviders(assistant, undefined, integrations, req.user.tenantId);
    if (!providers.length) throw new BadRequestException("Configure um modelo de IA para esta empresa.");
    const limit = dailyAiLimit(assistant.dailyAiLimit);
    await this.prisma.$transaction((tx) => reserveAiExecution(tx, req.user.tenantId, limit, "studio_" + stage, req.user.sub));

    if (stage === "copy" || stage === "review") {
      const research = outputs.research ? "\nPesquisa aprovada pelo usuário: " + JSON.stringify(outputs.research) : "";
      const messages = stage === "copy"
        ? [{ role: "system" as const, content: "Você é copywriter e estrategista de conteúdo. Gere uma entrega pronta para revisão em português brasileiro, sem inventar preço, estatística, depoimento, garantia ou dado legal. Responda SOMENTE JSON válido com as chaves headline, subtitle, body, cta, caption, hashtags (array) e artPrompt. Use textos curtos que caibam em uma peça social. Habilidades: " + skillNotes }, { role: "user" as const, content: brief + research }]
        : [{ role: "system" as const, content: "Revise a entrega em português. Aponte riscos, clareza, consistência de marca e dados que precisam de confirmação. Responda SOMENTE JSON válido com approved (boolean), summary (string), checklist (array de strings), suggestedFixes (array de strings). Não declare aprovação jurídica." }, { role: "user" as const, content: brief + "\nCopy gerada: " + JSON.stringify(outputs.copy || {}) + research }];
      const generated = await this.ai.generate(messages, providers);
      let parsed: any;
      try { parsed = JSON.parse(generated.text.replace(/^\u0060\u0060\u0060(?:json)?/i, "").replace(/\u0060\u0060\u0060$/i, "").trim()); }
      catch { parsed = { raw: generated.text.slice(0, 12000) }; }
      await save(stage, parsed);
      return { ...parsed, provider: generated.provider, model: generated.model };
    }

    if (stage === "art") {
      const apiKey = providerApiKey("openrouter", integrations, req.user.tenantId);
      if (!apiKey) throw new BadRequestException("Configure a conexão OpenRouter da empresa para gerar a arte.");
      const copy = object(outputs.copy);
      if (!copy.artPrompt) throw new BadRequestException("Gere a copy antes da arte.");
      const imageResponse = await fetch("https://openrouter.ai/api/v1/images", { method: "POST", headers: { authorization: "Bearer " + apiKey, "content-type": "application/json", "http-referer": process.env.APP_URL || "https://app.vexorasuite.com.br", "x-title": "Véxora Studio" }, body: JSON.stringify({ model: process.env.OPENROUTER_IMAGE_MODEL || "google/gemini-2.5-flash-image", prompt: String(copy.artPrompt) + ". Create a polished commercial social media background, no letters, no words, no logo, with clear negative space for a Portuguese headline overlay.", aspect_ratio: "4:5" }) });
      if (!imageResponse.ok) throw new BadRequestException("O provedor de imagens falhou (HTTP " + imageResponse.status + "). Verifique o modelo e os créditos OpenRouter.");
      const imageData = await imageResponse.json() as any;
      const base64 = imageData?.data?.[0]?.b64_json;
      if (typeof base64 !== "string") throw new BadRequestException("O modelo não retornou uma imagem compatível.");
      const background = Buffer.from(base64, "base64");
      const headline = escapeXml(text(copy.headline, 100));
      const subtitle = escapeXml(text(copy.subtitle, 150));
      const cta = escapeXml(text(copy.cta, 48));
      const brand = object(project.brandSnapshot);
      const primary = /^#[\da-f]{6}$/i.test(brand.primaryColor) ? brand.primaryColor : "#2563EB";
      const svg = Buffer.from('<svg width="1080" height="1350" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#08111f" stop-opacity=".05"/><stop offset="1" stop-color="#08111f" stop-opacity=".88"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/><text x="72" y="880" fill="white" font-family="Arial,sans-serif" font-size="74" font-weight="700">' + headline + '</text><text x="76" y="980" fill="white" font-family="Arial,sans-serif" font-size="34">' + subtitle + '</text><rect x="72" y="1060" width="420" height="92" rx="24" fill="' + primary + '"/><text x="108" y="1118" fill="white" font-family="Arial,sans-serif" font-size="32" font-weight="700">' + cta + '</text></svg>');
      const finalImage = await sharp(background).resize(1080, 1350, { fit: "cover" }).composite([{ input: svg }]).png().toBuffer();
      const asset = await this.sites.uploadAsset(req.user.tenantId, req.user.role, { buffer: finalImage, size: finalImage.length, mimetype: "image/png", originalname: project.title.replace(/[^\p{L}\p{N}-]+/gu, "-").slice(0, 80) + "-studio.png" }, "/studio/arte-pronta");
      await save("art", { url: asset.url, name: asset.name, width: 1080, height: 1350, format: "PNG" });
      return { asset, previewUrl: asset.url };
    }

    if (stage === "landing") {
      if (project.destination !== "PUBLIC_SITE") throw new BadRequestException("Defina Site ou formulário como destino antes de criar uma landing page.");
      const copy = object(outputs.copy);
      const name = project.title.slice(0, 90);
      const document: any = landingDocument(name, object(project.brandSnapshot).primaryColor || "#2563EB", object(project.brandSnapshot).accentColor || "#F59E0B", object(project.brandSnapshot).logoUrl || null);
      document.root = updateNode(document.root, { landing_hero_title: text(copy.headline, 140) || name, landing_hero_subtitle: text(copy.subtitle || copy.body, 280) || project.objective, landing_services_title: "O que você encontra", landing_benefits_title: "Uma solução feita para você", landing_process_title: "Como funciona", landing_contact_title: text(copy.cta, 80) || "Vamos conversar?" });
      const site = await this.sites.createWithDocument(req.user.tenantId, req.user.role, { name, kind: "LANDING", businessArea: project.deliverable.slice(0, 80), primaryColor: object(project.brandSnapshot).primaryColor || "#2563EB", accentColor: object(project.brandSnapshot).accentColor || "#F59E0B", logoUrl: object(project.brandSnapshot).logoUrl || null }, document);
      await save("landing", { siteId: site.id, siteName: site.name, editorPath: "/?module=Sites&siteId=" + site.id, status: "Rascunho criado. Revise no editor de Sites antes de publicar." });
      return { site, editorPath: "/?module=Sites&siteId=" + site.id };
    }
    return {};
  }
}
