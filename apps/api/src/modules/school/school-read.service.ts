import { ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { paymentProviderForSegment } from "../../auth/entitlements";
import {
  DEFAULT_BILLING_POLICY,
  attendanceStats,
  AttendanceLike,
  balanceOf,
  paymentReminderOccurrences,
  penaltyForBreach,
  subjectProgressSummary,
  teacherReminderAt,
} from "./school-rules";
import { defaultCoverFileName, isPlaceholderCourseImage, musicSchoolDefaultCourses } from "./music-school-defaults";
import { segmentIdFromIntegrations } from "../../operations/business-templates";
import { onlineUnlock } from "./faeter-cohorts";
import { youtubeEmbed } from "./school-rules";

/** Leituras da gestão escolar: toda consulta começa pelo tenant da sessão. */
@Injectable()
export class SchoolReadService {
  private readonly logger = new Logger(SchoolReadService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Uma tabela pendente de migration não pode derrubar o snapshot inteiro.
   * A falha é registrada e devolvida como aviso explícito, nunca como sucesso silencioso.
   */
  private async safe<T>(label: string, query: () => Promise<T>, fallback: T, warnings: string[]): Promise<T> {
    try {
      return await query();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "erro desconhecido";
      this.logger.warn(`school/snapshot: ${label} indisponível (${detail}).`);
      warnings.push(`${label} indisponível nesta instalação.`);
      return fallback;
    }
  }

  async snapshot(tenantId: string) {
    const warnings: string[] = [];
    const [
      courses,
      people,
      rooms,
      classes,
      enrollments,
      sessions,
      attendances,
      lessonPlans,
      grades,
      guardians,
      notices,
      materials,
      billingPolicies,
      paymentReceipts,
      tuitionCharges,
      subjectProgress,
      tenantRow,
    ] = await Promise.all([
      this.safe("Cursos", () => this.prisma.schoolCourse.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 500 }), [], warnings),
      this.safe("Pessoas", () => this.prisma.schoolPerson.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 500 }), [], warnings),
      this.safe("Salas", () => this.prisma.schoolRoom.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 200 }), [], warnings),
      this.safe("Planos individuais", () => this.prisma.schoolClass.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 500 }), [], warnings),
      this.safe("Matrículas", () => this.prisma.schoolEnrollment.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 500 }), [], warnings),
      this.safe("Aulas", () => this.prisma.schoolSession.findMany({ where: { tenantId }, orderBy: { sessionDate: "desc" }, take: 500 }), [], warnings),
      this.safe("Presenças", () => this.prisma.schoolAttendance.findMany({ where: { tenantId }, orderBy: { recordedAt: "desc" }, take: 1000 }), [], warnings),
      this.safe("Resumos", () => this.prisma.schoolLessonPlan.findMany({ where: { tenantId }, orderBy: [{ classId: "asc" }, { version: "desc" }], take: 500 }), [], warnings),
      this.safe("Avaliações", () => this.prisma.schoolGrade.findMany({ where: { tenantId }, orderBy: { evaluationDate: "desc" }, take: 500 }), [], warnings),
      this.safe("Responsáveis", () => this.prisma.schoolGuardian.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: 500 }), [], warnings),
      this.safe("Avisos", () => this.prisma.schoolNotice.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 500 }), [], warnings),
      this.safe("Materiais", () => this.prisma.schoolMaterial.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 500 }), [], warnings),
      this.safe("Política de cobrança", () => this.prisma.schoolBillingPolicy.findMany({ where: { tenantId }, take: 5 }), [], warnings),
      this.safe("Recebimentos", () => this.prisma.schoolPaymentReceipt.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 500 }), [], warnings),
      this.safe("Mensalidades", () => this.prisma.schoolTuitionCharge.findMany({ where: { tenantId }, orderBy: { dueDate: "desc" }, take: 500 }), [], warnings),
      this.safe("Matérias do prontuário", () => this.prisma.schoolSubjectProgress.findMany({ where: { tenantId }, orderBy: { updatedAt: "desc" }, take: 1000 }), [], warnings),
      this.safe("Empresa", () => this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { entitlements: true, integrations: true } }), null, warnings),
    ]);

    const storedPolicy = billingPolicies[0] ?? null;
    const policy = storedPolicy
      ? {
          ...DEFAULT_BILLING_POLICY,
          ...storedPolicy,
          channels: Array.isArray(storedPolicy.channels)
            ? storedPolicy.channels.filter((channel): channel is string => typeof channel === "string")
            : DEFAULT_BILLING_POLICY.channels,
        }
      : DEFAULT_BILLING_POLICY;
    const heldDates = new Set(
      sessions.filter((session) => session.status === "HELD").map((session) => `${session.classId}:${session.sessionDate.toISOString().slice(0, 10)}`),
    );
    const sessionClass = new Map(sessions.map((session) => [session.id, session.classId]));
    const balances = enrollments.map((enrollment) => {
      const own = attendances.filter((record) =>
        record.personKind === "STUDENT" &&
        record.personId === enrollment.studentId &&
        sessionClass.get(record.sessionId) === enrollment.classId,
      );
      const teacherEvents = attendances
        .filter((record) =>
          record.personKind === "TEACHER" &&
          sessionClass.get(record.sessionId) === enrollment.classId &&
          (record.status === "ABSENT" || record.status === "CANCELLED"),
        )
        .map(() => "CANCELLED");
      const balance = balanceOf(enrollment.contractedSessions, enrollment.purchasedSessions, [
        ...own.map((record) => record.status),
        ...teacherEvents,
      ]);
      const ownReceipts = paymentReceipts.filter((receipt) => receipt.enrollmentId === enrollment.id && !receipt.voidedAt);
      const paidCents = ownReceipts.reduce((sum, receipt) => sum + Number(receipt.amountCents), 0);
      const enrollmentClass = classes.find((item) => item.id === enrollment.classId);
      const studentName = people.find((item) => item.id === enrollment.studentId)?.name ?? null;
      const teacherName = enrollmentClass
        ? people.find((item) => item.id === enrollmentClass.teacherId)?.name ?? null
        : null;
      const dueDate = enrollment.tuitionNextDueDate?.toISOString().slice(0, 10) ?? null;
      const reminderDates = dueDate
        ? paymentReminderOccurrences(dueDate, policy).slice(0, 30)
        : [];
      const classSessions = sessions.filter((session) => session.classId === enrollment.classId);
      const teacherReminders = classSessions
        .filter((session) => session.status === "SCHEDULED")
        .slice(0, 20)
        .map((session) => ({
          sessionId: session.id,
          sessionDate: session.sessionDate.toISOString().slice(0, 10),
          remindAt: teacherReminderAt(
            session.sessionDate.toISOString().slice(0, 10),
            classes.find((item) => item.id === session.classId)?.startTime ?? "00:00",
            policy.teacherReminderMinutesBefore,
          ),
          sent: false,
        }));
      return {
        enrollmentId: enrollment.id,
        classId: enrollment.classId,
        studentId: enrollment.studentId,
        status: enrollment.status,
        period: enrollment.contractPeriod ?? classes.find((item) => item.id === enrollment.classId)?.period ?? null,
        contractPeriod: enrollment.contractPeriod,
        billing: {
          mode: enrollment.billingMode,
          personId: enrollment.billingPersonId,
          asaasCustomerId: enrollment.asaasCustomerId,
          asaasSubscriptionId: enrollment.asaasSubscriptionId,
          asaasSyncStatus: enrollment.asaasSyncStatus,
          executed: false,
          confirmed: false,
        },
        tuition: {
          status: enrollment.tuitionStatus,
          cycle: enrollment.tuitionCycle,
          amountCents: enrollment.tuitionAmountCents,
          nextDueDate: enrollment.tuitionNextDueDate,
          executed: false,
          confirmed: false,
        },
        contractTotalCents: enrollment.contractTotalCents,
        paidCents,
        countedDays: [...heldDates].filter((key) => key.startsWith(`${enrollment.classId}:`)).length,
        overdueInstallments: enrollment.overdueInstallments,
        asaasSubscriptionId: enrollment.asaasSubscriptionId,
        asaasSyncStatus: enrollment.asaasSyncStatus,
        cancellationStatus: enrollment.cancellationStatus,
        penaltyCents: penaltyForBreach(enrollment.contractTotalCents, paidCents, policy.breachPenaltyPercent),
        reminders: {
          payment: reminderDates,
          teacher: teacherReminders,
          consentRequired: policy.consentRequired,
          channels: policy.channels,
          executed: false,
          confirmed: false,
        },
        paymentNotifications: {
          toStudent: ownReceipts.length > 0,
          studentMessage: "Recebemos seu pagamento.",
          toTeacher: ownReceipts.length > 0 && policy.paymentNoticeToTeacher,
          teacherName,
          teacherMessage: studentName ? `${studentName} pagou.` : "Pagamento recebido.",
          toManager: ownReceipts.length > 0 && policy.paymentNoticeToManager,
          toAdmins: ownReceipts.length > 0 && policy.paymentNoticeToAdmins,
          sent: false,
        },
        receipts: ownReceipts,
        tuitionCharges: tuitionCharges.filter((charge) => charge.enrollmentId === enrollment.id),
        ...balance,
      };
    });

    // Catálogo padrão é só da escola de música (Fermata). Escola acadêmica
    // (Faeter) cadastra os próprios cursos: nenhum curso de música é
    // sugerido nem semeado nela.
    const segmentId = segmentIdFromIntegrations(tenantRow?.integrations);
    const defaults = segmentId === "music-school" ? musicSchoolDefaultCourses() : [];
    const order = new Map<string, number>(defaults.map((course, index) => [course.name, index]));
    const orderedCourses = [...courses].sort((left, right) => {
      const a = order.get(left.name) ?? Number.MAX_SAFE_INTEGER;
      const b = order.get(right.name) ?? Number.MAX_SAFE_INTEGER;
      return a === b ? left.name.localeCompare(right.name, "pt-BR") : a - b;
    });
    // Cursos padrão que ainda usam a arte do produto fora do drive da empresa.
    const defaultCoursesStale = defaults.filter((item) => {
      const stored = courses.find((course) => course.name === item.name && course.kind === item.kind);
      if (!stored) return false;
      const current = (stored.imageUrl ?? "").trim();
      // Arte antiga (SVG/placehold/vazia) troca pela atual; capa estática do app
      // ainda não está no drive da empresa, então também precisa ser importada.
      if (defaultCoverFileName(current) !== null) return true;
      return isPlaceholderCourseImage(current) && current !== item.imageUrl;
    }).length;

    return {
      courses: orderedCourses,
      defaultCourses: defaults,
      defaultCoursesStale,
      people,
      rooms,
      classes,
      enrollments,
      sessions,
      attendances,
      lessonPlans,
      grades,
      guardians,
      notices,
      materials,
      billingPolicy: policy,
      paymentProvider: paymentProviderForSegment(
        tenantRow?.entitlements,
        segmentId || ((tenantRow?.entitlements as { modules?: unknown } | null)?.modules as string[] | undefined)?.includes("SCHOOL") ? segmentId || "school" : segmentId,
      ),
      segmentId,
      paymentReceipts: paymentReceipts.filter((receipt) => !receipt.voidedAt),
      tuitionCharges,
      subjectProgress,
      balances,
      stats: attendanceStats(attendances as AttendanceLike[]),
      warnings: warnings.filter((warning) => !warning.startsWith("Resumos indisponível nesta instalação.")),
    };
  }


  /**
   * Prontuário consolidado do aluno no tenant da sessão: matrículas (inclusive
   * evadidas), presença/faltas com matéria/curso, matérias pendentes/cumpridas
   * e notas. Nada é inferido de outro tenant.
   */
  async studentRecord(tenantId: string, studentId: string) {
    const student = await this.prisma.schoolPerson.findFirst({
      where: { id: studentId, tenantId, kind: "STUDENT" },
    });
    if (!student) throw new NotFoundException("Registro não encontrado nesta empresa: Aluno.");
    const enrollments = await this.prisma.schoolEnrollment.findMany({
      where: { tenantId, studentId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const enrollmentIds = enrollments.map((item) => item.id);
    const classIds = [...new Set(enrollments.map((item) => item.classId))];
    const [classes, attendances, subjectProgress, grades] = await Promise.all([
      this.prisma.schoolClass.findMany({ where: { tenantId, id: { in: classIds } }, take: 100 }),
      this.prisma.schoolAttendance.findMany({
        where: { tenantId, personKind: "STUDENT", personId: studentId },
        orderBy: { recordedAt: "desc" },
        take: 1000,
      }),
      this.prisma.schoolSubjectProgress.findMany({
        where: { tenantId, enrollmentId: { in: enrollmentIds } },
        orderBy: { updatedAt: "desc" },
        take: 1000,
      }),
      this.prisma.schoolGrade.findMany({
        where: { tenantId, studentId },
        orderBy: { evaluationDate: "desc" },
        take: 500,
      }),
    ]);
    const sessionIds = [...new Set(attendances.map((item) => item.sessionId))];
    const sessions = await this.prisma.schoolSession.findMany({
      where: { tenantId, id: { in: sessionIds } },
      take: 1000,
    });
    const courseIds = [...new Set([
      ...classes.map((item) => item.courseId),
      ...subjectProgress.map((item) => item.subjectId),
    ])];
    const courses = await this.prisma.schoolCourse.findMany({
      where: { tenantId, id: { in: courseIds } },
      take: 500,
    });
    const parentIds = [...new Set(courses.map((item) => item.parentId).filter((id): id is string => Boolean(id)))];
    const parents = await this.prisma.schoolCourse.findMany({
      where: { tenantId, id: { in: parentIds } },
      take: 500,
    });
    const courseById = new Map<string, (typeof courses)[number]>(
      [...courses, ...parents].map((item) => [item.id, item] as const),
    );
    const classById = new Map<string, (typeof classes)[number]>(
      classes.map((item) => [item.id, item] as const),
    );
    const sessionById = new Map<string, (typeof sessions)[number]>(
      sessions.map((item) => [item.id, item] as const),
    );
    const courseLabel = (courseId?: string | null) => {
      const course = courseId ? courseById.get(courseId) : null;
      if (!course) return null;
      const parent = course.parentId ? courseById.get(course.parentId) : null;
      return parent ? `${parent.name} · ${course.name}` : course.name;
    };
    const attendanceHistory = attendances.map((record) => {
      const session = sessionById.get(record.sessionId);
      const schoolClass = session ? classById.get(session.classId) : null;
      return {
        ...record,
        sessionDate: session?.sessionDate ?? null,
        classId: session?.classId ?? null,
        courseId: schoolClass?.courseId ?? null,
        courseName: courseLabel(schoolClass?.courseId),
      };
    });
    const present = attendanceHistory.filter((item) => item.status === "PRESENT" || item.status === "MAKEUP").length;
    const absences = attendanceHistory.filter((item) => item.status === "ABSENT" || item.status === "JUSTIFIED").length;
    return {
      student,
      enrollments: enrollments.map((enrollment) => {
        const schoolClass = classById.get(enrollment.classId);
        const progress = subjectProgress
          .filter((item) => item.enrollmentId === enrollment.id)
          .map((item) => ({ ...item, subjectName: courseById.get(item.subjectId)?.name ?? null }));
        return {
          ...enrollment,
          className: schoolClass?.name ?? null,
          courseId: schoolClass?.courseId ?? null,
          courseName: courseLabel(schoolClass?.courseId),
          teacherId: schoolClass?.teacherId ?? null,
          subjectProgress: progress,
          subjectSummary: subjectProgressSummary(progress),
        };
      }),
      attendance: {
        present,
        absences,
        percentage: present + absences ? Math.round((present / (present + absences)) * 100) : 0,
        history: attendanceHistory,
      },
      subjectSummary: subjectProgressSummary(subjectProgress),
      grades: grades.map((grade) => ({
        ...grade,
        courseName: courseLabel(classById.get(grade.classId)?.courseId),
      })),
    };
  }

  private async linkedStudent(tenantId: string, userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user?.email) return null;
    return this.prisma.schoolPerson.findFirst({
      where: { tenantId, kind: "STUDENT", active: true, email: { equals: user.email, mode: "insensitive" } },
    });
  }

  /** X-ray do próprio aluno: identidade derivada do login, nunca de :id livre. */
  async studentSelfRecord(tenantId: string, userId: string) {
    const student = await this.linkedStudent(tenantId, userId);
    if (!student) throw new ForbiddenException("Seu login não está vinculado a um cadastro de aluno nesta empresa (mesmo e-mail).");
    const record = await this.studentRecord(tenantId, student.id);
    const enrollmentIds = record.enrollments.map((e: any) => e.id);
    const [tuitionCharges, receipts, examAttempts] = await Promise.all([
      this.prisma.schoolTuitionCharge.findMany({ where: { tenantId, enrollmentId: { in: enrollmentIds } }, orderBy: { dueDate: "desc" }, take: 200 }),
      this.prisma.schoolPaymentReceipt.findMany({ where: { tenantId, enrollmentId: { in: enrollmentIds } }, orderBy: { createdAt: "desc" }, take: 200 }),
      this.prisma.schoolExamAttempt.findMany({ where: { tenantId, studentId: student.id }, orderBy: { createdAt: "desc" }, take: 200 }).catch(() => []),
    ]);
    return { ...record, entryDate: record.enrollments.at(-1)?.createdAt ?? student.createdAt, tuitionCharges, receipts, examAttempts };
  }

  /** Materiais/YouTube somente dos cursos das matrículas ativas; online libera por mensalidade paga. */
  async studentSelfMaterials(tenantId: string, userId: string) {
    const student = await this.linkedStudent(tenantId, userId);
    if (!student) throw new ForbiddenException("Seu login não está vinculado a um cadastro de aluno nesta empresa (mesmo e-mail).");
    const enrollments = await this.prisma.schoolEnrollment.findMany({ where: { tenantId, studentId: student.id, status: "ACTIVE" }, take: 100 });
    const classes = await this.prisma.schoolClass.findMany({ where: { tenantId, id: { in: enrollments.map((e) => e.classId) } }, take: 100 });
    const courseIds = [...new Set(classes.map((c) => c.courseId))];
    const subjects = await this.prisma.schoolCourse.findMany({ where: { tenantId, parentId: { in: courseIds }, active: true }, orderBy: { createdAt: "asc" }, take: 500 });
    const charges = await this.prisma.schoolTuitionCharge.findMany({ where: { tenantId, enrollmentId: { in: enrollments.map((e) => e.id) } }, take: 500 });
    const progress = await this.prisma.schoolSubjectProgress.findMany({ where: { tenantId, enrollmentId: { in: enrollments.map((e) => e.id) }, status: "COMPLETED" }, take: 500 });
    const completedNames = subjects.filter((s) => progress.some((p) => p.subjectId === s.id)).map((s) => s.name);
    const onlineClassIds = new Set(classes.filter((c) => c.modality === "ONLINE").map((c) => c.id));
    const hasOnline = enrollments.some((e) => onlineClassIds.has(e.classId));
    const unlock = hasOnline ? onlineUnlock(subjects.map((s) => s.name), charges as any, completedNames) : null;
    const allowedCourseIds = new Set(courseIds);
    if (unlock) for (const s of subjects) if (unlock.unlockedSubjects.includes(s.name)) allowedCourseIds.add(s.id);
    else for (const s of subjects) allowedCourseIds.add(s.id);
    const materials = await this.prisma.schoolMaterial.findMany({
      where: { tenantId, OR: [{ courseId: { in: [...allowedCourseIds] } }, { courseId: null, lessonPlanId: null }] },
      orderBy: { createdAt: "desc" }, take: 500,
    });
    return {
      student: { id: student.id, name: student.name },
      online: unlock,
      materials: materials
        .filter((m) => !m.courseId || allowedCourseIds.has(m.courseId))
        .map((m) => ({ ...m, embedUrl: m.kind === "YOUTUBE" ? youtubeEmbed(m.url) : null })),
    };
  }

  /** Cursos padrão de referência apenas para o segmento Escola de Música e Instrumentos.
   * O dono da escola cadastra os cursos que realmente oferece; esta lista é apenas sugestão inicial.
   * Escola acadêmica (Faeter) recebe lista vazia: catálogo próprio, sem cursos de música.
   */
  async defaultCourses(tenantId: string): Promise<ReturnType<typeof musicSchoolDefaultCourses>> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { integrations: true },
    });
    return segmentIdFromIntegrations(tenant?.integrations) === "music-school"
      ? musicSchoolDefaultCourses()
      : [];
  }
}
