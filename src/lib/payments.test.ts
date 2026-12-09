import { describe, expect, it } from "vitest";
import { allocatePayment } from "./payments";

const open = [
  { id: "a", amountCents: 20000 },
  { id: "b", amountCents: 20000 },
  { id: "c", amountCents: 20000 },
  { id: "d", amountCents: 20000 },
];

describe("allocatePayment", () => {
  it("quita todas as sessões quando o valor é o total", () => {
    expect(allocatePayment(open, 80000)).toEqual({ full: ["a", "b", "c", "d"], partial: null, excessCents: 0 });
  });
  it("quita as mais antigas primeiro", () => {
    expect(allocatePayment(open, 40000)).toEqual({ full: ["a", "b"], partial: null, excessCents: 0 });
  });
  it("transforma a sobra em pagamento parcial da próxima", () => {
    expect(allocatePayment(open, 50000)).toEqual({
      full: ["a", "b"],
      partial: { id: "c", paidCents: 10000, remainingCents: 10000 },
      excessCents: 0,
    });
  });
  it("aponta o excedente", () => {
    expect(allocatePayment(open, 90000).excessCents).toBe(10000);
  });
  it("ignora cobranças sem valor", () => {
    expect(allocatePayment([{ id: "z", amountCents: 0 }, ...open], 20000).full).toEqual(["a"]);
  });
});
