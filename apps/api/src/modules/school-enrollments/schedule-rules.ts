/**
 * Regras determinísticas da agenda escolar.
 *
 * Disponibilidade é um fato calculado: grade do professor menos horários já
 * ocupados. Nenhuma IA participa desta decisão — o modelo pode, no máximo,
 * traduzir a preferência do cliente em um filtro sobre esta lista.
 */

export const DEFAULT_TIME_ZONE = "America/Cuiaba";

export type ScheduleSlotInput = {
  id?: string;
  weekday: number;
  startTime: string;
  durationMinutes: number;
};

export type ScheduleOccupancyInput = {
  weekday: number;
  startTime: string;
  durationMinutes: number;
};

export type ScheduleAvailability = {
  id?: string;
  weekday: number;
  startTime: string;
  durationMinutes: number;
  occupied: number;
  available: boolean;
  nextDate: string;
};

/** Minutos desde a meia-noite para "HH:MM". Retorna null para horário inválido. */
export function minutesOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time ?? "").trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function spanOf(slot: { startTime: string; durationMinutes: number }): { start: number; end: number } | null {
  const start = minutesOf(slot.startTime);
  if (start === null) return null;
  const duration = Number(slot.durationMinutes);
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return { start, end: start + duration };
}

/** Dois horários do mesmo dia se sobrepõem quando um começa antes do outro terminar. */
export function slotsOverlap(
  a: { weekday: number; startTime: string; durationMinutes: number },
  b: { weekday: number; startTime: string; durationMinutes: number },
): boolean {
  if (Number(a.weekday) !== Number(b.weekday)) return false;
  const left = spanOf(a);
  const right = spanOf(b);
  if (!left || !right) return false;
  return left.start < right.end && right.start < left.end;
}

function isoDateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * Próxima data (civil) de um dia da semana, contando hoje.
 * 1 = segunda ... 7 = domingo. Datas são calculadas no fuso da escola.
 */
export function nextDateForWeekday(weekday: number, now: Date = new Date(), timeZone: string = DEFAULT_TIME_ZONE): string {
  const parts = isoDateInTimeZone(now, timeZone).split("-").map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const base = new Date(Date.UTC(year, month - 1, day));
  const target = weekday === 7 ? 0 : Number(weekday);
  const delta = (target - base.getUTCDay() + 7) % 7;
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

/**
 * Calcula a disponibilidade exibida ao cliente.
 * `occupancy` contém apenas reservas ativas; slots inativos não entram na lista.
 * Aula individual: uma reserva ativa já ocupa o horário.
 */
export function availabilityOf(
  slots: ScheduleSlotInput[],
  occupancy: ScheduleOccupancyInput[],
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIME_ZONE,
): ScheduleAvailability[] {
  return slots
    .filter((slot) => minutesOf(slot.startTime) !== null && Number(slot.weekday) >= 1 && Number(slot.weekday) <= 7)
    .map((slot) => {
      const occupied = occupancy.filter((entry) => slotsOverlap(slot, entry)).length;
      return {
        id: slot.id,
        weekday: Number(slot.weekday),
        startTime: slot.startTime.slice(0, 5),
        durationMinutes: Number(slot.durationMinutes),
        occupied,
        available: occupied === 0,
        nextDate: nextDateForWeekday(Number(slot.weekday), now, timeZone),
      };
    })
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
}

/** Texto curto usado em mensagens e no formulário externo. */
export function slotLabel(slot: { weekday: number; startTime: string; durationMinutes: number }): string {
  const names = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
  const name = names[Number(slot.weekday)] ?? `dia ${slot.weekday}`;
  return `${name} às ${slot.startTime.slice(0, 5)} (${slot.durationMinutes} min)`;
}
