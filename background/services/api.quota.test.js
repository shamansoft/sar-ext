/**
 * @jest-environment jsdom
 *
 * GET_QUOTA in api.js. Uses the real error-utils.js so the tests check the message the user sees.
 */

jest.mock("../../common/error-handler.js", () => ({ logError: jest.fn() }));
jest.mock("./transformation.js", () => ({
  transformContent: jest.fn().mockResolvedValue({ transformed: "compressed" }),
}));
jest.mock("./auth/auth-manager.js", () => ({ authManager: { getIdToken: jest.fn() } }));
jest.mock(
  "../../common/env-config.js",
  () => ({ ENV: { API_BASE_URL: "https://api.example.com", EXTENSION_ID: "mock-extension-id" } }),
  { virtual: true },
);

import { setupApi } from "./api";
import { authManager } from "./auth/auth-manager.js";

const answer = (status, body) => ({
  ok: status < 300,
  status,
  statusText: "",
  json: jest.fn().mockResolvedValue(body),
});

let listener;
const dispatch = (message) => new Promise((resolve) => listener(message, {}, resolve));

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  authManager.getIdToken.mockResolvedValue("token");
  global.fetch = jest.fn();
  global.chrome = {
    storage: { local: { get: jest.fn().mockResolvedValue({ pageUploadConsentV1: true }) } },
    runtime: { onMessage: { addListener: jest.fn() } },
  };
  setupApi();
  listener = chrome.runtime.onMessage.addListener.mock.calls[0][0];
});

afterEach(() => {
  jest.restoreAllMocks();
  delete global.fetch;
  delete global.chrome;
});

it("reads the quota with a GET without a body", async () => {
  const quota = { tier: "PRO", day: null, month: null, balance: { credits: 0 } };
  global.fetch.mockResolvedValueOnce(answer(200, quota));

  expect(await dispatch({ type: "GET_QUOTA" })).toEqual({ success: true, quota });

  expect(global.fetch).toHaveBeenCalledWith("https://api.example.com/v1/user/quota", {
    method: "GET",
    headers: { Authorization: "Bearer token", "X-Extension-ID": "mock-extension-id" },
  });
});

it("reports a quota that cannot be read", async () => {
  global.fetch.mockResolvedValueOnce(answer(503, { error: "unavailable" }));

  expect(await dispatch({ type: "GET_QUOTA" })).toEqual(
    expect.objectContaining({ success: false, errorCode: "server_error" }),
  );
});

it("reports a missing session", async () => {
  authManager.getIdToken.mockRejectedValueOnce(new Error("Not authenticated"));

  expect(await dispatch({ type: "GET_QUOTA" })).toEqual(
    expect.objectContaining({ success: false, errorCode: "auth_required" }),
  );
  expect(global.fetch).not.toHaveBeenCalled();
});

it("tells when saves return after a save refused with 429", async () => {
  const resetsAt = new Date(2026, 11, 31, 16, 0).toISOString();
  global.fetch.mockResolvedValueOnce(answer(429, { error: "QUOTA_EXCEEDED", resetsAt }));

  const response = await dispatch({
    type: "SAVE_RECIPE",
    pageContent: "<div>recipe</div>",
    pageUrl: "https://example.com",
    title: "Pasta",
  });

  expect(response.errorCode).toBe("quota_exceeded");
  expect(response.error).toBe(
    "You've used your free recipe saves. You get more on 12/31/2026 16:00.",
  );
});
