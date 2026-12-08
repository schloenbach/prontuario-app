import { describe, expect, it } from "vitest";
import { concatFloat32, downsample, floatTo16BitPcm } from "./pcm";

describe("pcm", () => {
  it("reamostra 48 kHz → 16 kHz (1/3 das amostras)", () => {
    const out = downsample(new Float32Array(48000).fill(0.5), 48000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0.5);
  });
  it("converte para int16 little-endian com limite", () => {
    const view = new DataView(floatTo16BitPcm(new Float32Array([0, 1, -1, 2])));
    expect([view.getInt16(0, true), view.getInt16(2, true), view.getInt16(4, true), view.getInt16(6, true)]).toEqual([
      0, 32767, -32768, 32767,
    ]);
  });
  it("concatena", () => {
    expect(Array.from(concatFloat32([new Float32Array([1]), new Float32Array([2, 3])]))).toEqual([1, 2, 3]);
  });
});
