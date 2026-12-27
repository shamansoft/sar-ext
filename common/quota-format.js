/**
 * Quota and credits as text. The wording of formatQuota matches the app's "Recipe saves" card
 * (sar-kmp).
 * Windows reset at 00:00 UTC; times are shown in the user's time zone.
 */

const PLANS = {
  PRO: "Pro, unlimited saves",
  ENTERPRISE: "Enterprise, unlimited saves",
};

const padded = (number) => String(number).padStart(2, "0");

function parseTime(value) {
  const at = new Date(value);
  if (!value || Number.isNaN(at.getTime())) {
    throw new Error("Invalid quota time");
  }
  return at;
}

/** MM/dd/yyyy */
const date = (at) => `${padded(at.getMonth() + 1)}/${padded(at.getDate())}/${at.getFullYear()}`;

/** MM/dd/yyyy HH:mm */
const dateTime = (at) => `${date(at)} ${padded(at.getHours())}:${padded(at.getMinutes())}`;

const windowLine = (label, { available, limit, resetsAt }) => ({
  label,
  value: `${available} of ${limit} available`,
  detail: `Resets ${dateTime(parseTime(resetsAt))}`,
});

/**
 * @param {Object} quota - Body of GET /v1/user/quota. `day` and `month` are null on unlimited
 *   plans.
 * @returns {Array<{label: string, value: string, detail: string|null}>} Lines to show, in order
 * @throws {Error} When the body does not have the expected shape
 */
export function formatQuota({ tier, day, month, balance }) {
  const unlimited = !day && !month;
  const lines = [];
  if (unlimited) {
    lines.push({ label: "Your plan", value: PLANS[tier] || "Unlimited saves", detail: null });
  }
  if (day) lines.push(windowLine("Today", day));
  if (month) lines.push(windowLine("This month", month));

  // Unlimited plans never spend credits: an empty balance says nothing, a remaining one is kept
  if (!unlimited || balance.credits > 0) {
    const credits = balance.credits === 1 ? "1 credit" : `${balance.credits} credits`;
    lines.push({
      label: "Balance",
      value: unlimited ? `${credits}, not used on this plan` : credits,
      detail: balance.lastPurchasedAt
        ? `Last purchase ${date(parseTime(balance.lastPurchasedAt))}`
        : null,
    });
  }
  return lines;
}

/**
 * Message for a save refused with HTTP 429. It does not name the limit, because the backend sends only
 * the reset time: on the last day of a month both limits reset at the same moment.
 *
 * @param {Object} errorData - Parsed error body, `{"error": "QUOTA_EXCEEDED", "resetsAt": "..."}`
 * @returns {string}
 */
export function quotaExceededMessage(errorData) {
  try {
    const resetsAt = dateTime(parseTime(errorData?.resetsAt));
    return `You've used your free recipe saves. You get more on ${resetsAt}.`;
  } catch {
    return "You've used your free recipe saves. Please try again later.";
  }
}
