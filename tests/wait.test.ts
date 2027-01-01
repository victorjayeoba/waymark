import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForSettle } from "../src/lib/dom/wait";

afterEach(() => vi.useRealTimers());

async function settleTime(change: () => void): Promise<number> {
  vi.useFakeTimers();

  const start = Date.now();
  let took = 0;
  const settled = waitForSettle().then(() => {
    took = Date.now() - start;
  });
  const changing = setInterval(change, 100);

  await vi.advanceTimersByTimeAsync(10000);
  clearInterval(changing);
  await settled;

  return took;
}

describe("waitForSettle", () => {
  it("doesn't wait for a banner that only moves", async () => {
    document.body.innerHTML = `<div></div>`;
    let left = 0;

    const took = await settleTime(() => {
      document.querySelector("div")?.setAttribute("style", `left: ${(left += 1)}px`);
    });

    expect(took).toBeLessThan(700);
  });

  it("waits while content is still arriving, up to the limit", async () => {
    document.body.innerHTML = "";

    const took = await settleTime(() => document.body.append(document.createElement("p")));

    expect(took).toBe(4000);
  });
});
