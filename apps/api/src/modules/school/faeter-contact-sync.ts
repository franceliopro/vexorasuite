import { normalizeEmail, normalizePhoneDigits } from "../../operations/lead-foundation";
import {
  dropoutMainCourse,
  enrollMainCourse,
  looseCourseParticipations,
  mainEnrollment,
} from "../../operations/loose-course-leads";

/**
 * Vínculo matrícula (Bacharel) → contato/lead, dentro da mesma transação.
 * O participante de curso teológico é um Contact sem login; ao matricular no
 * curso principal ele sai do remarketing de prospecto, ao desistir entra no
 * winback e ao reativar sai do winback. O casamento é por e-mail/telefone
 * normalizados no mesmo tenant — nunca cria contato novo nem toca contato de
 * outra empresa. Sem contato correspondente, a matrícula segue normalmente
 * (retorna null): audiência é consequência, não pré-requisito da matrícula.
 */

export type MainEnrollmentSyncStatus = "ACTIVE" | "DROPOUT";

/** Curso principal da Faeter: só o Bacharel move a audiência do lead. */
export function isMainCourseName(courseName: unknown): boolean {
  return typeof courseName === "string" && /bacharel/i.test(courseName);
}

type PersonLike = { name?: string | null; email?: string | null; phone?: string | null };
type ContactLike = { id: string; email?: string | null; phone?: string | null; metadata?: unknown };

/** Escolhe o contato da mesma pessoa; prefere quem já tem histórico de lead. */
export function pickLinkedContact(contacts: ContactLike[], person: PersonLike): ContactLike | null {
  const email = normalizeEmail(person.email);
  const phone = normalizePhoneDigits(person.phone);
  if (!email && !phone) return null;
  const matches = contacts.filter((contact) =>
    (email && normalizeEmail(contact.email) === email)
    || (phone && normalizePhoneDigits(contact.phone)?.slice(-9) === phone.slice(-9)));
  if (!matches.length) return null;
  return matches.find((contact) => looseCourseParticipations(contact.metadata).length || mainEnrollment(contact.metadata))
    ?? matches[0]!;
}

export async function syncMainEnrollmentContact(
  tx: any,
  tenantId: string,
  person: PersonLike,
  courseName: string,
  status: MainEnrollmentSyncStatus,
): Promise<string | null> {
  if (!isMainCourseName(courseName)) return null;
  const email = normalizeEmail(person.email);
  const phone = normalizePhoneDigits(person.phone);
  if (!email && !phone) return null;
  const candidates = await tx.contact.findMany({
    where: {
      tenantId,
      OR: [
        ...(email ? [{ email: { equals: email, mode: "insensitive" } }] : []),
        ...(phone ? [{ phone: { contains: phone.slice(-9) } }] : []),
      ],
    },
    select: { id: true, email: true, phone: true, metadata: true },
    take: 20,
  });
  const contact = pickLinkedContact(candidates, person);
  if (!contact) return null;
  const metadata = status === "DROPOUT"
    ? dropoutMainCourse(contact.metadata, courseName)
    : enrollMainCourse(contact.metadata, courseName);
  await tx.contact.update({ where: { id: contact.id }, data: { metadata } });
  return contact.id;
}
