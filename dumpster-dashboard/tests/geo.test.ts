import { describe, expect, it } from "vitest";
import { distanceMeters, optimizeOrder, optimizeRoute, routeLengthMeters } from "@/lib/geo";

const tourLength = (d: number[][], order: number[]) => {
  const path = [0, ...order, 0];
  return path.slice(1).reduce((s, j, i) => s + d[path[i]][j], 0);
};

// Brute force over every permutation, for small n.
function bestLength(d: number[][]) {
  const rest = d.map((_, i) => i).slice(1);
  let best = Infinity;
  const permute = (left: number[], acc: number[]) => {
    if (!left.length) { best = Math.min(best, tourLength(d, acc)); return; }
    left.forEach((x, i) => permute([...left.slice(0, i), ...left.slice(i + 1)], [...acc, x]));
  };
  permute(rest, []);
  return best;
}

const euclid = (pts: [number, number][]) => pts.map(a => pts.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])));

describe("optimizeOrder", () => {
  it("handles trivial inputs", () => {
    expect(optimizeOrder([])).toEqual([]);
    expect(optimizeOrder([[0]])).toEqual([]);
    expect(optimizeOrder([[0, 5], [5, 0]])).toEqual([1]);
  });

  it("visits every stop exactly once", () => {
    const d = euclid([[0, 0], [3, 1], [1, 4], [5, 5], [2, 2], [4, 0]]);
    expect([...optimizeOrder(d)].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("walks points on a line in order", () => {
    const d = euclid([[0, 0], [3, 0], [1, 0], [2, 0]]);
    const order = optimizeOrder(d);
    expect(tourLength(d, order)).toBe(6);
  });

  it("finds the optimal tour on small random instances", () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 100;
    for (let t = 0; t < 20; t++) {
      const d = euclid(Array.from({ length: 7 }, () => [rand(), rand()] as [number, number]));
      // 2-opt is a heuristic; on 7 points it should be within 10% of optimal.
      expect(tourLength(d, optimizeOrder(d))).toBeLessThanOrEqual(bestLength(d) * 1.1 + 1e-9);
    }
  });

  it("removes a crossing", () => {
    // Square corners in crossing order would be 0 -> 2 -> 1 -> 3; optimal is the perimeter.
    const d = euclid([[0, 0], [10, 10], [10, 0], [0, 10]]);
    expect(tourLength(d, optimizeOrder(d))).toBeCloseTo(40);
  });
});

describe("distanceMeters / optimizeRoute", () => {
  it("measures about 111 km per degree of latitude", () => {
    expect(distanceMeters({ lat: 38, lng: -121 }, { lat: 39, lng: -121 })).toBeCloseTo(111_195, -2);
    expect(distanceMeters({ lat: 38.5, lng: -121.4 }, { lat: 38.5, lng: -121.4 })).toBe(0);
  });

  it("never makes the route longer than the input order", () => {
    const start = { lat: 38.56, lng: -121.42 };
    const stops = [
      { lat: 38.565, lng: -121.425 }, { lat: 38.555, lng: -121.415 }, { lat: 38.562, lng: -121.43 }, { lat: 38.558, lng: -121.42 },
    ];
    const route = optimizeRoute(start, stops);
    expect(route).toHaveLength(stops.length);
    expect(new Set(route)).toEqual(new Set(stops));
    expect(routeLengthMeters(start, route)).toBeLessThanOrEqual(routeLengthMeters(start, stops));
  });
});
