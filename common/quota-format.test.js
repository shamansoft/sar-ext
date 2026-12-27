import { formatQuota, quotaExceededMessage } from "./quota-format.js";

// Local times, so the expected text does not depend on the machine's time zone
const local = (...parts) => new Date(...parts).toISOString();

const free = (overrides = {}) => ({
  tier: "FREE",
  day: { available: 1, limit: 2, resetsAt: local(2026, 11, 26, 16, 0) },
  month: { available: 6, limit: 10, resetsAt: local(2026, 11, 31, 9, 5) },
  balance: { credits: 3, lastPurchasedAt: local(2026, 11, 5, 18, 4) },
  ...overrides,
});

describe("formatQuota", () => {
  it("shows both windows and the balance on the free plan", () => {
    expect(formatQuota(free())).toEqual([
      { label: "Today", value: "1 of 2 available", detail: "Resets 12/26/2026 16:00" },
      { label: "This month", value: "6 of 10 available", detail: "Resets 12/31/2026 09:05" },
      { label: "Balance", value: "3 credits", detail: "Last purchase 12/05/2026" },
    ]);
  });

  it.each([
    [0, "0 credits"],
    [1, "1 credit"],
  ])("shows a free balance of %s without a purchase date", (credits, value) => {
    const lines = formatQuota(free({ balance: { credits, lastPurchasedAt: null } }));
    expect(lines[2]).toEqual({ label: "Balance", value, detail: null });
  });

  it.each([
    ["PRO", "Pro, unlimited saves"],
    ["ENTERPRISE", "Enterprise, unlimited saves"],
    ["SOMETHING_NEW", "Unlimited saves"],
  ])("names the %s plan and hides an empty balance", (tier, value) => {
    const quota = { tier, day: null, month: null, balance: { credits: 0, lastPurchasedAt: null } };
    expect(formatQuota(quota)).toEqual([{ label: "Your plan", value, detail: null }]);
  });

  it("keeps a remaining balance on an unlimited plan", () => {
    const lines = formatQuota(free({ tier: "PRO", day: null, month: null }));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toEqual({
      label: "Balance",
      value: "3 credits, not used on this plan",
      detail: "Last purchase 12/05/2026",
    });
  });

  it("rejects a body without a balance or with an unreadable reset time", () => {
    expect(() => formatQuota({ tier: "FREE" })).toThrow();
    expect(() => formatQuota(free({ day: { available: 1, limit: 2, resetsAt: "soon" } }))).toThrow(
      "Invalid quota time",
    );
  });
});

describe("quotaExceededMessage", () => {
  it("tells when saves return, in the user's time zone", () => {
    expect(quotaExceededMessage({ resetsAt: local(2026, 11, 31, 16, 0) })).toBe(
      "You've used your free recipe saves. You get more on 12/31/2026 16:00.",
    );
  });

  it.each([[undefined], [null], [{}], [{ resetsAt: null }], [{ resetsAt: "soon" }]])(
    "promises no time when the backend sends none (%p)",
    (errorData) => {
      expect(quotaExceededMessage(errorData)).toBe(
        "You've used your free recipe saves. Please try again later.",
      );
    },
  );
});
