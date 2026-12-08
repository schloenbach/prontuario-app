import { describe, expect, it } from "vitest";
import { AsyncQueue, joinText } from "./types";

describe("AsyncQueue", () => {
  it("entrega na ordem, inclusive itens que chegam depois do consumidor", async () => {
    const q = new AsyncQueue<number>();
    q.push(1);
    const out: number[] = [];
    const consumer = (async () => {
      for await (const n of q) out.push(n);
    })();
    q.push(2);
    await new Promise((r) => setTimeout(r, 5));
    q.push(3);
    q.end();
    await consumer;
    expect(out).toEqual([1, 2, 3]);
  });
  it("ignora itens após o fim", async () => {
    const q = new AsyncQueue<number>();
    q.end();
    q.push(1);
    const out: number[] = [];
    for await (const n of q) out.push(n);
    expect(out).toEqual([]);
  });
});

describe("joinText", () => {
  it("normaliza espaços", () => expect(joinText([" a ", "b", ""])).toBe("a b"));
});
