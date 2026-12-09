import { canUseAi, canUseChatbot, genericMenuAllowed, resolveAutomationControls } from "./automation-controls";

describe("automation controls", () => {
  it("defaults on for legacy companies and only explicit false disables", () => {
    expect(resolveAutomationControls({})).toEqual({ enabled: true, chatbot: true, ai: true });
    expect(resolveAutomationControls({ automationControls: { enabled: false } })).toEqual({ enabled: false, chatbot: true, ai: true });
    const masterOff = resolveAutomationControls({ automationControls: { enabled: false, chatbot: true, ai: true } });
    expect(canUseChatbot(masterOff)).toBe(false);
    expect(canUseAi(masterOff)).toBe(false);
  });

  it("generic menu requires opt-in, CHATBOT attachment and company switches", () => {
    const controls = resolveAutomationControls({});
    expect(genericMenuAllowed({ controls, attached: new Set(["CHATBOT"]), channelSettings: {} })).toBe(false);
    expect(genericMenuAllowed({ controls, attached: new Set(["IA"]), channelSettings: { genericMenuOptIn: true } })).toBe(false);
    expect(genericMenuAllowed({ controls, attached: new Set(["CHATBOT"]), channelSettings: { genericMenuOptIn: true } })).toBe(true);
    const off = resolveAutomationControls({ automationControls: { chatbot: false } });
    expect(genericMenuAllowed({ controls: off, attached: new Set(["CHATBOT"]), channelSettings: { genericMenuOptIn: true } })).toBe(false);
  });
});
