"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var http_exports = {};
__export(http_exports, {
  requestJson: () => requestJson
});
module.exports = __toCommonJS(http_exports);
async function requestJson(url, options) {
  const { timeout, token, body, signal } = options;
  const headers = { Accept: "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  const signals = [AbortSignal.timeout(timeout)];
  if (signal) {
    signals.push(signal);
  }
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers,
    body: body && JSON.stringify(body),
    signal: AbortSignal.any(signals)
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${response.status} - ${text || response.statusText}`);
  }
  return text ? JSON.parse(text) : void 0;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  requestJson
});
//# sourceMappingURL=http.js.map
