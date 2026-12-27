/**
 * @jest-environment jsdom
 *
 * "Recipe saves" in Settings → Account, on the real options.html.
 */

import fs from "fs";
import path from "path";

jest.mock("../common/error-handler.js", () => ({ logError: jest.fn(), showMessage: jest.fn() }));

const html = fs.readFileSync(path.join(__dirname, "options.html"), "utf8");

const quota = {
  tier: "FREE",
  day: { available: 1, limit: 2, resetsAt: new Date(2026, 11, 26, 16, 0).toISOString() },
  month: { available: 6, limit: 10, resetsAt: new Date(2026, 11, 31, 16, 0).toISOString() },
  balance: { credits: 3, lastPurchasedAt: null },
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const element = (id) => document.getElementById(id);
const visiblePart = () =>
  ["quota-loading", "quota-lines", "quota-error"].filter((id) => !element(id).hidden);

let answers;

async function openSettings() {
  document.documentElement.innerHTML = html;
  // Run the page's own start handler: the document outlives each test, and so would its listeners
  const listen = jest.spyOn(document, "addEventListener").mockImplementation(() => {});
  jest.isolateModules(() => require("./options.js"));
  const [, start] = listen.mock.calls.find(([type]) => type === "DOMContentLoaded");
  listen.mockRestore();
  await start();
  await flush();
}

beforeEach(() => {
  answers = {
    AUTH_CHECK: { success: true, authenticated: true, email: "user@example.com" },
    GET_QUOTA: { success: true, quota },
  };
  global.chrome = {
    runtime: {
      getManifest: () => ({ version: "1.2.3" }),
      sendMessage: jest.fn((message, callback) => {
        if (answers[message.type]) callback(answers[message.type]);
      }),
    },
  };
});

const quotaRequests = () =>
  chrome.runtime.sendMessage.mock.calls.filter(([message]) => message.type === "GET_QUOTA").length;

it("shows the quota and balance of a signed-in user", async () => {
  await openSettings();

  expect(visiblePart()).toEqual(["quota-lines"]);
  const lines = [...element("quota-lines").children].map((line) =>
    [...line.children].map((child) => child.textContent),
  );
  expect(lines).toEqual([
    ["Today", "1 of 2 available", "Resets 12/26/2026 16:00"],
    ["This month", "6 of 10 available", "Resets 12/31/2026 16:00"],
    ["Balance", "3 credits"],
  ]);
});

it("shows the account while the quota is still loading", async () => {
  delete answers.GET_QUOTA;
  await openSettings();

  expect(visiblePart()).toEqual(["quota-loading"]);
  expect(element("user-email").textContent).toBe("user@example.com");
});

it.each([
  ["a failed request", { success: false, error: "The server encountered an error." }],
  ["an unexpected body", { success: true, quota: {} }],
])("offers Retry after %s, and Retry loads the quota", async (_label, answer) => {
  answers.GET_QUOTA = answer;
  await openSettings();
  expect(visiblePart()).toEqual(["quota-error"]);

  answers.GET_QUOTA = { success: true, quota };
  element("quota-retry").click();
  await flush();
  expect(visiblePart()).toEqual(["quota-lines"]);
  expect(element("quota-lines").children).toHaveLength(3);
  expect(quotaRequests()).toBe(2);
});

it("does not ask for a quota when signed out", async () => {
  answers.AUTH_CHECK = { success: true, authenticated: false };
  await openSettings();

  expect(quotaRequests()).toBe(0);
  expect(element("logged-in-view").style.display).toBe("none");
});
