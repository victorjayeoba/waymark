import { describe, expect, it } from "vitest";
import { pageTotal } from "../src/lib/dom/act";

function total(html: string): string | null {
  document.body.innerHTML = html;

  return pageTotal();
}

describe("pageTotal", () => {
  it("finds the amount next to the word total, in either currency order", () => {
    expect(total("<div>TOTAL PRICE <b>125,100.00 NGN</b></div>")).toBe("125,100.00 NGN");
    expect(total("<p>Order total: $48.20</p>")).toBe("$48.20");
    expect(total("<span>Total</span> <span>₦ 126,976.46</span>")).toBe("₦ 126,976.46");
  });

  it("returns nothing when the page shows no total", () => {
    expect(total("<p>Pay ₦ 5,000 now</p>")).toBeNull();
    expect(total("<p>Total of 3 items</p>")).toBeNull();
  });
});
