import { describe, expect, it } from "vitest";
import { readAllPages } from "./read-pages";

describe("readAllPages", () => {
  it("lit toutes les pages au-delà de la limite de 1000 lignes", async () => {
    const source = Array.from({ length: 2350 }, (_, index) => index);
    const calls: Array<[number, number]> = [];
    const result = await readAllPages<number>(async (from, to) => {
      calls.push([from, to]);
      return { data: source.slice(from, to + 1), error: null };
    });
    expect(result.error).toBeNull();
    expect(result.data).toEqual(source);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("fait une requête de plus quand le total est un multiple exact", async () => {
    const source = Array.from({ length: 1000 }, (_, index) => index);
    let requests = 0;
    const result = await readAllPages<number>(async (from, to) => {
      requests += 1;
      return { data: source.slice(from, to + 1), error: null };
    });
    expect(result.data).toHaveLength(1000);
    expect(requests).toBe(2);
  });

  it("s'arrête et renvoie l'erreur", async () => {
    const result = await readAllPages<number>(async (from) =>
      from === 0
        ? { data: Array.from({ length: 1000 }, (_, index) => index), error: null }
        : { data: null, error: { message: "statement timeout" } },
    );
    expect(result).toEqual({ data: null, error: { message: "statement timeout" } });
  });
});
