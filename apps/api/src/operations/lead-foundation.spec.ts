import {
  applyLeadAttribution,
  buildLeadTimeline,
  leadIdentityKeys,
  nextLeadAction,
  normalizeEmail,
  normalizePhoneDigits,
} from "./lead-foundation";

describe("fundação de pessoa/lead único", () => {
  it("normaliza telefone/e-mail e monta chaves de dedupe determinísticas", () => {
    expect(normalizePhoneDigits("+55 (66) 99639-4979")).toBe("5566996394979");
    expect(normalizePhoneDigits("123")).toBeNull();
    expect(normalizeEmail(" Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
    expect(normalizeEmail("sem-arroba")).toBeNull();
    expect(leadIdentityKeys({ phone: "+55 66 99639-4979", email: "ANA@exemplo.com", externalId: " wa-1 " }))
      .toEqual(["external:wa-1", "phone:5566996394979", "email:ana@exemplo.com"]);
    expect(leadIdentityKeys({})).toEqual([]);
  });

  it("preserva o primeiro toque e registra o seguinte como lastTouch", () => {
    const first = applyLeadAttribution(
      {},
      { attribution: { utm_source: "Google", utm_campaign: "Verão" }, consent: true, source: "landing" },
      new Date("2026-12-08T10:00:00Z"),
    );
    expect(first.leadOrigin).toEqual({ source: "google" });
    expect(first.consent).toMatchObject({ status: "granted", source: "landing" });
    const second = applyLeadAttribution(
      first,
      { attribution: { utm_source: "Instagram" } },
      new Date("2026-12-08T11:00:00Z"),
    );
    const attribution = second.attribution as Record<string, unknown>;
    expect(attribution.origin).toBe("google");
    expect((attribution.lastTouch as Record<string, unknown>).origin).toBe("instagram");
    // Sem consentimento explícito novo, o consentimento anterior permanece.
    expect(second.consent).toMatchObject({ status: "granted" });
  });

  it("nunca infere consentimento de UTM ou origem", () => {
    const result = applyLeadAttribution({}, { attribution: { utm_source: "google", gclid: "abc" } });
    expect(result.consent).toBeUndefined();
    const denied = applyLeadAttribution(result, { consent: false });
    expect(denied.consent).toMatchObject({ status: "denied" });
  });

  it("monta linha do tempo única ordenada a partir dos registros existentes", () => {
    const events = buildLeadTimeline({
      audit: [{ id: "a1", action: "contact.created", createdAt: new Date("2026-12-08T09:00:00Z"), details: { source: "landing" } }],
      conversations: [{ id: "c1", status: "OPEN", channel: "WHATSAPP", createdAt: new Date("2026-12-08T10:00:00Z"), assigneeName: "Ana" }],
      tasks: [{ id: "t1", title: "Ligar", status: "OPEN", dueAt: new Date("2026-12-09T10:00:00Z"), createdAt: new Date("2026-12-08T11:00:00Z"), assigneeId: "u1" }],
      payments: [{ id: "p1", status: "PENDING", createdAt: new Date("2026-12-08T08:00:00Z") }],
    });
    expect(events.map((event) => event.id)).toEqual(["task:t1", "conversation:c1", "audit:a1", "payment:p1"]);
    expect(events[1]?.details).toMatchObject({ assignee: "Ana" });
  });

  it("próxima ação vem só de tarefa aberta real", () => {
    expect(nextLeadAction([])).toBeNull();
    expect(nextLeadAction([{ id: "t1", title: "Feita", status: "DONE" }])).toBeNull();
    const next = nextLeadAction([
      { id: "t2", title: "Depois", status: "OPEN", dueAt: new Date("2026-12-10T10:00:00Z") },
      { id: "t1", title: "Antes", status: "OPEN", dueAt: new Date("2026-12-09T10:00:00Z"), assigneeId: "u1" },
    ]);
    expect(next).toMatchObject({ taskId: "t1", title: "Antes", assigneeId: "u1" });
  });
});
