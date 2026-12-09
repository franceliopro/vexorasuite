import {
  buildCertificatePdf,
  certificateKey,
  ejaApprovalKey,
  isCompletedEnrollment,
  normalizeCalibration,
  normalizeCompetence,
  normalizeEjaCourse,
  pageSizeMm,
} from "./faeter-ops";
import { isMainCourseName, pickLinkedContact, syncMainEnrollmentContact } from "./faeter-contact-sync";
import { leadAudience, registerLooseCourseParticipation } from "../../operations/loose-course-leads";

describe("EJA: curso, competência e chave idempotente", () => {
  it("aceita só Ensino Médio ou Completo", () => {
    expect(normalizeEjaCourse("ensino medio")).toBe("Ensino Médio");
    expect(normalizeEjaCourse(" Completo ")).toBe("Completo");
    expect(() => normalizeEjaCourse("Fundamental")).toThrow(/Ensino Médio ou Completo/);
  });

  it("competência AAAA-MM e chave por aluno/curso/competência", () => {
    expect(normalizeCompetence("2026-12")).toBe("2026-12");
    expect(() => normalizeCompetence("12/2026")).toThrow(/AAAA-MM/);
    expect(ejaApprovalKey("aluno-1", "Ensino Médio", "2026-12"))
      .toBe("eja-approval:aluno-1:ensino-medio:2026-12");
    expect(ejaApprovalKey("aluno-1", "Ensino Médio", "2027-01"))
      .not.toBe(ejaApprovalKey("aluno-1", "Ensino Médio", "2026-12"));
  });
});

describe("certificado: conclusão, calibragem mm e PDF multipágina", () => {
  it("concluído só com todas as matérias COMPLETED; desistente nunca", () => {
    expect(isCompletedEnrollment("ACTIVE", ["COMPLETED", "COMPLETED"])).toBe(true);
    expect(isCompletedEnrollment("ACTIVE", ["COMPLETED", "PENDING"])).toBe(false);
    expect(isCompletedEnrollment("ACTIVE", [])).toBe(false);
    expect(isCompletedEnrollment("DROPPED_OUT", ["COMPLETED"])).toBe(false);
  });

  it("calibragem valida papel/orientação e rejeita texto fora da página", () => {
    const calibration = normalizeCalibration({ paper: "A4", orientation: "landscape", xMm: 25, yMm: 70, widthMm: 247 });
    expect(pageSizeMm(calibration)).toEqual({ width: 297, height: 210 });
    expect(() => normalizeCalibration({ paper: "A5", orientation: "portrait", xMm: 100, widthMm: 100 }))
      .toThrow(/ultrapassa a largura/);
    expect(() => normalizeCalibration({ yMm: 500 })).toThrow(/ultrapassa a altura/);
  });

  it("chave anti-duplicação por participante/curso/turma", () => {
    expect(certificateKey("contact", "c1", "Homilética", "2026-1"))
      .toBe("certificate:contact:c1:homiletica:2026-1");
  });

  it("gera PDF com uma página por aluno", async () => {
    const calibration = normalizeCalibration({});
    const pdf = await buildCertificatePdf(["Aluno Um", "Aluno Dois", "Aluno Três"], calibration);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)).toHaveLength(3);
  });
});

describe("vínculo matrícula Bacharel → contato/audiência", () => {
  it("só o Bacharel é curso principal", () => {
    expect(isMainCourseName("Bacharel em Teologia")).toBe(true);
    expect(isMainCourseName("Homilética")).toBe(false);
    expect(isMainCourseName("EJA — Ensino Médio")).toBe(false);
  });

  it("casa por e-mail/telefone e prefere contato com histórico de lead", () => {
    const meta = registerLooseCourseParticipation({}, { courseName: "Homilética" });
    const picked = pickLinkedContact(
      [
        { id: "sem-historico", email: "ana@exemplo.com", metadata: {} },
        { id: "lead", phone: "+55 65 99999-0001", metadata: meta },
      ],
      { email: "ANA@exemplo.com", phone: "65999990001" },
    );
    expect(picked?.id).toBe("lead");
    expect(pickLinkedContact([{ id: "x", email: "outra@exemplo.com" }], { email: "ana@exemplo.com" })).toBeNull();
  });

  it("matricular sai do remarketing, desistir entra no winback, reativar sai", async () => {
    let metadata: any = registerLooseCourseParticipation({}, { courseName: "Homilética", edition: "2026-1" });
    const tx = {
      contact: {
        findMany: jest.fn(async () => [{ id: "c1", email: "ana@exemplo.com", phone: null, metadata }]),
        update: jest.fn(async ({ data }: any) => { metadata = data.metadata; }),
      },
    };
    const person = { name: "Ana", email: "ana@exemplo.com", phone: null };
    expect(leadAudience(metadata)).toBe("prospect");
    await syncMainEnrollmentContact(tx, "tenant-1", person, "Bacharel em Teologia", "ACTIVE");
    expect(leadAudience(metadata)).toBe("student");
    await syncMainEnrollmentContact(tx, "tenant-1", person, "Bacharel em Teologia", "DROPOUT");
    expect(leadAudience(metadata)).toBe("winback");
    await syncMainEnrollmentContact(tx, "tenant-1", person, "Bacharel em Teologia", "ACTIVE");
    expect(leadAudience(metadata)).toBe("student");
    // Curso solto/EJA não move audiência nem grava contato.
    tx.contact.update.mockClear();
    await syncMainEnrollmentContact(tx, "tenant-1", person, "Homilética", "ACTIVE");
    expect(tx.contact.update).not.toHaveBeenCalled();
  });

  it("participação concluída atualiza sem duplicar (certificado de curso solto)", async () => {
    const { looseCourseParticipations } = await import("../../operations/loose-course-leads");
    let meta = registerLooseCourseParticipation({}, { courseName: "Homilética", edition: "2026-1" });
    meta = registerLooseCourseParticipation(meta, {
      courseName: "Homilética", edition: "2026-1", completedAt: "2026-12-09T00:00:00.000Z",
    });
    const participations = looseCourseParticipations(meta);
    expect(participations).toHaveLength(1);
    expect(participations[0]?.completedAt).toBe("2026-12-09T00:00:00.000Z");
  });
});
