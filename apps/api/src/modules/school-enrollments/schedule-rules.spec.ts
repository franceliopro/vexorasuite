import {
  availabilityOf,
  minutesOf,
  nextDateForWeekday,
  slotsOverlap,
  slotLabel,
  spanOf,
} from "./schedule-rules";

describe("agenda escolar determinística", () => {
  it("converte horário em minutos e recusa formato inválido", () => {
    expect(minutesOf("18:30")).toBe(18 * 60 + 30);
    expect(minutesOf("07:05")).toBe(425);
    expect(minutesOf("24:00")).toBeNull();
    expect(minutesOf("18h30")).toBeNull();
    expect(minutesOf("")).toBeNull();
  });

  it("calcula o fim da aula e detecta sobreposição", () => {
    expect(spanOf({ startTime: "18:00", durationMinutes: 50 })).toEqual({ start: 1080, end: 1130 });
    const base = { weekday: 2, startTime: "18:00", durationMinutes: 50 };
    expect(slotsOverlap(base, { weekday: 2, startTime: "18:30", durationMinutes: 50 })).toBe(true);
    expect(slotsOverlap(base, { weekday: 2, startTime: "18:50", durationMinutes: 50 })).toBe(false);
    expect(slotsOverlap(base, { weekday: 3, startTime: "18:00", durationMinutes: 50 })).toBe(false);
  });

  it("bloqueia o horário assim que existe uma reserva ativa", () => {
    const slots = [
      { weekday: 2, startTime: "18:00", durationMinutes: 50 },
      { weekday: 2, startTime: "19:00", durationMinutes: 50 },
      { weekday: 4, startTime: "10:00", durationMinutes: 50 },
    ];
    const availability = availabilityOf(
      slots,
      [{ weekday: 2, startTime: "18:00", durationMinutes: 50 }],
      new Date("2026-12-01T15:00:00Z"),
    );
    expect(availability.map((slot) => [slot.startTime, slot.available])).toEqual([
      ["18:00", false],
      ["19:00", true],
      ["10:00", true],
    ]);
    expect(availability[0]?.occupied).toBe(1);
    expect(availability[0]?.nextDate).toBe("2026-12-01");
    expect(availability[1]?.nextDate).toBe("2026-12-01");
    expect(availability[2]?.nextDate).toBe("2026-12-03");
  });

  it("ocupa com uma única reserva e libera quando ela é removida", () => {
    const slot = { weekday: 6, startTime: "09:00", durationMinutes: 60 };
    expect(availabilityOf([slot], [{ weekday: 6, startTime: "09:00", durationMinutes: 60 }])[0]?.available).toBe(false);
    // Reserva vizinha que invade o intervalo também bloqueia.
    const invading = availabilityOf([slot], [{ weekday: 6, startTime: "09:30", durationMinutes: 60 }]);
    expect(invading[0]?.available).toBe(false);
    expect(availabilityOf([slot], [])[0]?.available).toBe(true);
  });

  it("ignora horários malformados em vez de inventar disponibilidade", () => {
    const result = availabilityOf([{ weekday: 2, startTime: "25:00", durationMinutes: 50 }], []);
    expect(result).toEqual([]);
  });

  it("calcula a próxima data no fuso da escola", () => {
    // 2026-12-01 02:00 UTC ainda é 30/11 (segunda) em America/Cuiaba.
    const lateNight = new Date("2026-12-01T02:00:00Z");
    expect(nextDateForWeekday(1, lateNight)).toBe("2026-11-30");
    expect(nextDateForWeekday(2, lateNight)).toBe("2026-12-01");
    expect(nextDateForWeekday(7, lateNight)).toBe("2026-12-06");
  });

  it("descreve o horário para mensagens ao cliente", () => {
    expect(slotLabel({ weekday: 2, startTime: "18:00", durationMinutes: 50 })).toBe("terça às 18:00 (50 min)");
  });
});
