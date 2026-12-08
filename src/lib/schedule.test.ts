import { describe, expect, it } from "vitest";
import {
  addDays,
  dueDateFor,
  instantToLocal,
  localToInstant,
  nextWeekday,
  occurrenceDates,
  startOfWeek,
  weekdayOf,
} from "./schedule";
import { isValidCpf, parseMoney, formatMoney } from "./format";

describe("datas", () => {
  it("soma dias atravessando mês e ano", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("dia da semana e próxima ocorrência", () => {
    expect(weekdayOf("2026-12-08")).toBe(2); // terça
    expect(nextWeekday("2026-12-08", 2)).toBe("2026-12-08");
    expect(nextWeekday("2026-12-09", 2)).toBe("2026-12-15");
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07");
  });
  it("converte hora local de São Paulo para instante e volta", () => {
    const i = localToInstant("2026-12-08", "14:00", "America/Sao_Paulo");
    expect(i.toISOString()).toBe("2026-12-08T17:00:00.000Z");
    expect(instantToLocal(i, "America/Sao_Paulo")).toEqual({ date: "2026-12-08", time: "14:00" });
  });
});

describe("recorrência", () => {
  const weekly = { intervalWeeks: 1, startsOn: "2026-12-01", endsOn: null, occurrences: null };
  it("gera semanal até a data limite", () => {
    expect(occurrenceDates(weekly, null, "2026-12-22")).toEqual([
      "2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22",
    ]);
  });
  it("continua de onde parou", () => {
    expect(occurrenceDates(weekly, "2026-12-15", "2026-12-29")).toEqual(["2026-12-22", "2026-12-29"]);
  });
  it("quinzenal respeitando quantidade de sessões", () => {
    expect(occurrenceDates({ ...weekly, intervalWeeks: 2, occurrences: 3 }, null, "2027-06-01")).toEqual([
      "2026-12-01", "2026-12-15", "2026-12-29",
    ]);
  });
  it("respeita data final", () => {
    expect(occurrenceDates({ ...weekly, endsOn: "2026-12-10" }, null, "2027-01-31")).toEqual([
      "2026-12-01", "2026-12-08",
    ]);
  });
});

describe("vencimento", () => {
  it("sem dia de pagamento vence na data da sessão", () => {
    expect(dueDateFor("2026-12-08", null)).toBe("2026-12-08");
  });
  it("vence no próximo dia de pagamento", () => {
    expect(dueDateFor("2026-12-08", 10)).toBe("2026-12-10");
    expect(dueDateFor("2026-12-15", 10)).toBe("2027-01-10");
    expect(dueDateFor("2027-02-10", 31)).toBe("2027-02-28");
  });
});

describe("formatos", () => {
  it("CPF", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });
  it("dinheiro", () => {
    expect(parseMoney("R$ 1.234,56")).toBe(123456);
    expect(parseMoney("150")).toBe(15000);
    expect(parseMoney("150,5")).toBe(15050);
    expect(parseMoney("abc")).toBeNull();
    expect(formatMoney(15000).replace(/\s/g, " ")).toBe("R$ 150,00");
  });
});
