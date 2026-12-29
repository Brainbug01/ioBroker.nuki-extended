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
var discovery_exports = {};
__export(discovery_exports, {
  discoverBridges: () => discoverBridges,
  requestBridgeToken: () => requestBridgeToken,
  searchBridges: () => searchBridges
});
module.exports = __toCommonJS(discovery_exports);
var import_http = require("./http");
var import_types = require("./types");
const DISCOVERY_URL = "https://api.nuki.io/discover/bridges";
const DISCOVERY_TIMEOUT = 1e4;
const AUTH_TIMEOUT = 35e3;
const DEFAULT_BRIDGE_PORT = 8080;
async function discoverBridges() {
  const answer = await (0, import_http.requestJson)(DISCOVERY_URL, { timeout: DISCOVERY_TIMEOUT });
  return answer?.bridges || [];
}
async function requestBridgeToken(ip, port) {
  const answer = await (0, import_http.requestJson)(`http://${ip}:${port}/auth`, { timeout: AUTH_TIMEOUT });
  return answer?.token;
}
async function searchBridges(configured, log) {
  const bridges = (Array.isArray(configured) ? configured : []).map((bridge) => ({ ...bridge }));
  let found;
  try {
    found = await discoverBridges();
  } catch (err) {
    log.warn(`Error while discovering bridges: ${(0, import_types.errorMessage)(err)}`);
    return { error: "discoveryFailed" };
  }
  log.info(`Bridges discovered: ${found.length}`);
  if (!found.length) {
    return { error: "noBridges" };
  }
  for (const { bridgeId, ip, port } of found) {
    if (!bridges.some((bridge) => Number(bridge.bridge_id) === bridgeId)) {
      bridges.push({
        bridge_id: bridgeId,
        bridge_name: `Bridge ${bridgeId}`,
        bridge_ip: ip || "",
        bridge_port: port || DEFAULT_BRIDGE_PORT,
        bridge_token: "",
        active: true
      });
    }
  }
  const foundIds = found.map(({ bridgeId }) => bridgeId);
  await Promise.all(
    bridges.filter((bridge) => !bridge.bridge_token && bridge.bridge_ip && foundIds.includes(Number(bridge.bridge_id))).map(async (bridge) => {
      try {
        bridge.bridge_token = await requestBridgeToken(bridge.bridge_ip, bridge.bridge_port || DEFAULT_BRIDGE_PORT) || "";
      } catch (err) {
        log.warn(`Error while authenticating bridge ${bridge.bridge_id}: ${(0, import_types.errorMessage)(err)}`);
      }
    })
  );
  const complete = bridges.every((bridge) => bridge.bridge_token);
  return { result: complete ? "bridgesFound" : "tokenMissing", native: { bridges } };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  discoverBridges,
  requestBridgeToken,
  searchBridges
});
//# sourceMappingURL=discovery.js.map
