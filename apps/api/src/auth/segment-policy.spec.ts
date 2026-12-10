import { effectiveSegmentId, segmentRouteDenial } from "./segment-policy";

const music = "music-school";
const academic = "school";

describe("isolamento por segmento escolar", () => {
  it("Fermata (music-school) não chama turma, prova nem InfinitePay da Faeter", () => {
    for (const path of [
      "school-library/materials",
      "school/cohorts",
      "school/cohorts/abc/enrollments",
      "school/cohort-lessons",
      "school-teacher/exams",
      "school-teacher/exams/abc/release",
      "school-teacher/classes",
      "school/enrollments/abc/subject-progress",
      "school/enrollments/abc/dropout",
      "school/enrollments/abc/tuition-charge",
      "school/tuition-charges/abc/remind",
      "integrations/infinitepay",
      "integrations/infinitepay/checkout",
    ]) {
      expect(segmentRouteDenial(music, { path, method: "POST" })).toBeTruthy();
    }
    expect(segmentRouteDenial(music, { path: "school/records", recordKind: "SUBJECT" })).toBeTruthy();
    expect(segmentRouteDenial(music, { path: "finance/dashboard", financeProvider: "INFINITEPAY" })).toBeTruthy();
  });

  it("Faeter (school) não chama plano individual, catálogo de música nem Asaas da Fermata", () => {
    for (const path of [
      "music-school/classes",
      "music-school/balances",
      "school/default-courses",
      "school/seed-default-courses",
      "school-enrollments/templates/fermata",
      "school/enrollments/abc/subscription",
      "integrations/asaas",
      "integrations/asaas/customers/sync-students",
      "integrations/asaas/enrollments/abc/subscription",
    ]) {
      expect(segmentRouteDenial(academic, { path, method: "POST" })).toBeTruthy();
    }
    for (const recordKind of ["CLASS", "SESSION", "LESSON_PLAN", "PAYMENT_RECEIPT", "MARK_OVERDUE"]) {
      expect(segmentRouteDenial(academic, { path: "school/records", recordKind })).toBeTruthy();
    }
    expect(segmentRouteDenial(academic, { path: "school/attendances", pairedAttendance: true })).toBeTruthy();
    expect(segmentRouteDenial(academic, { path: "finance/dashboard", financeProvider: "ASAAS" })).toBeTruthy();
  });

  it("fluxos legítimos de cada segmento continuam liberados", () => {
    // Fermata: individual + Asaas.
    for (const path of ["music-school/classes", "school/seed-default-courses", "school/enrollments/abc/subscription", "integrations/asaas/customers/sync-students"]) {
      expect(segmentRouteDenial(music, { path, method: "POST" })).toBeNull();
    }
    expect(segmentRouteDenial(music, { path: "school/records", recordKind: "SESSION" })).toBeNull();
    expect(segmentRouteDenial(music, { path: "school/attendances", pairedAttendance: true })).toBeNull();
    // Faeter: turma/prova/InfinitePay.
    for (const path of ["school/cohorts", "school/cohort-lessons", "school-teacher/exams", "school/enrollments/abc/tuition-charge", "integrations/infinitepay/checkout"]) {
      expect(segmentRouteDenial(academic, { path, method: "POST" })).toBeNull();
    }
    expect(segmentRouteDenial(academic, { path: "school/records", recordKind: "SUBJECT" })).toBeNull();
    // Compartilhados dos dois.
    for (const segment of [music, academic]) {
      for (const path of ["school/snapshot", "school-registry/students", "school-registry/courses", "school-enrollments/overview", "school-enrollments/links", "school/students/abc/record", "documents/recent"]) {
        expect(segmentRouteDenial(segment, { path, method: "GET" })).toBeNull();
      }
      for (const recordKind of ["COURSE", "STUDENT", "TEACHER", "ENROLLMENT", "ROOM", "GUARDIAN", "NOTICE", "MATERIAL", "BILLING_POLICY"]) {
        expect(segmentRouteDenial(segment, { path: "school/records", recordKind })).toBeNull();
      }
    }
  });

  it("Rastreabem e genérico não são afetados (Asaas preservado)", () => {
    for (const segment of ["vehicle-tracking", "", "generic"]) {
      expect(segmentRouteDenial(segment, { path: "integrations/asaas/customers/sync" })).toBeNull();
      expect(segmentRouteDenial(segment, { path: "finance/dashboard", financeProvider: "ASAAS" })).toBeNull();
    }
  });

  it("legado sem segmento com SCHOOL contratado resolve acadêmico; sem SCHOOL, nada muda", () => {
    expect(effectiveSegmentId("", ["SCHOOL", "FINANCE"])).toBe("school");
    expect(effectiveSegmentId("segmento-removido", ["SCHOOL", "FINANCE"])).toBe("school");
    expect(effectiveSegmentId("", ["INBOX", "FINANCE"])).toBe("");
    expect(effectiveSegmentId("music-school", ["SCHOOL"])).toBe("music-school");
    expect(effectiveSegmentId("vehicle-tracking", ["SCHOOL"])).toBe("vehicle-tracking");
  });
});
