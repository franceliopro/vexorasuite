import {
  campaignEligible,
  dropoutMainCourse,
  enrollMainCourse,
  leadAudience,
  looseCourseParticipations,
  prospectSegment,
  reactivateMainCourse,
  registerLooseCourseParticipation,
  setCampaignOptOut,
} from "./loose-course-leads";

describe("cursos soltos Faeter: lead sem login e audiências calculadas", () => {
  it("participante de Homilética vira lead de remarketing segmentado por curso", () => {
    const meta = registerLooseCourseParticipation({}, { courseName: "Homilética", edition: "2026-1", origin: "formulário", consent: true });
    expect(leadAudience(meta)).toBe("prospect");
    expect(campaignEligible(meta, "prospect")).toBe(true);
    expect(prospectSegment([{ metadata: meta }], "Homilética", "2026-1")).toHaveLength(1);
    expect(prospectSegment([{ metadata: meta }], "Homilética", "2026-2")).toHaveLength(0);
  });

  it("mesma pessoa em vários cursos é um lead só, sem duplicar participação", () => {
    let meta = registerLooseCourseParticipation({}, { courseName: "Homilética", edition: "2026-1" });
    meta = registerLooseCourseParticipation(meta, { courseName: "Homilética", edition: "2026-1" });
    meta = registerLooseCourseParticipation(meta, { courseName: "Escatologia" });
    expect(looseCourseParticipations(meta)).toHaveLength(2);
  });

  it("matrícula no Bacharel tira do remarketing sem apagar histórico", () => {
    let meta = registerLooseCourseParticipation({}, { courseName: "Homilética" });
    meta = enrollMainCourse(meta, "Bacharel em Teologia");
    expect(leadAudience(meta)).toBe("student");
    expect(campaignEligible(meta, "prospect")).toBe(false);
    expect(looseCourseParticipations(meta)).toHaveLength(1);
  });

  it("desistência do Bacharel entra no winback; retorno sai do winback", () => {
    let meta = enrollMainCourse(registerLooseCourseParticipation({}, { courseName: "Homilética" }), "Bacharel em Teologia");
    meta = dropoutMainCourse(meta, "Bacharel em Teologia");
    expect(leadAudience(meta)).toBe("winback");
    expect(campaignEligible(meta, "winback")).toBe(true);
    expect(campaignEligible(meta, "prospect")).toBe(false);
    meta = reactivateMainCourse(meta, "Bacharel em Teologia");
    expect(leadAudience(meta)).toBe("student");
    expect(campaignEligible(meta, "winback")).toBe(false);
  });

  it("opt-out suprime qualquer campanha", () => {
    const meta = setCampaignOptOut(registerLooseCourseParticipation({}, { courseName: "Homilética" }), true);
    expect(leadAudience(meta)).toBe("opted-out");
    expect(campaignEligible(meta, "prospect")).toBe(false);
  });
});
