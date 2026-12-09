export type AutomationControls = { enabled: boolean; chatbot: boolean; ai: boolean };

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Interruptores da empresa. Ausente = ligado (compatível com empresas que já
 * operam); somente `false` explícito desliga. O geral vence chatbot e IA.
 */
export function resolveAutomationControls(integrations: unknown): AutomationControls {
  const controls = object(object(integrations).automationControls);
  return {
    enabled: controls.enabled !== false,
    chatbot: controls.chatbot !== false,
    ai: controls.ai !== false,
  };
}

export const canUseChatbot = (controls: AutomationControls) => controls.enabled && controls.chatbot;
export const canUseAi = (controls: AutomationControls) => controls.enabled && controls.ai;

/**
 * O menu genérico de triagem nunca é fallback automático: exige opt-in
 * explícito do canal, anexo CHATBOT e interruptores da empresa ligados.
 */
export function genericMenuAllowed(input: {
  controls: AutomationControls;
  attached: ReadonlySet<string>;
  channelSettings: unknown;
}): boolean {
  return canUseChatbot(input.controls)
    && input.attached.has("CHATBOT")
    && object(input.channelSettings).genericMenuOptIn === true;
}
