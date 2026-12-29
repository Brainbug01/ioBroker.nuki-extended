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
var nuki_web_client_exports = {};
__export(nuki_web_client_exports, {
  NukiWebClient: () => NukiWebClient
});
module.exports = __toCommonJS(nuki_web_client_exports);
var import_http = require("./http");
const API_URL = "https://api.nuki.io";
const TIMEOUT = 3e4;
const TYPE_OPENER = 2;
class NukiWebClient {
  /**
   * @param token API token
   * @param url URL of the API
   */
  constructor(token, url = API_URL) {
    this.token = token;
    this.url = url;
  }
  token;
  url;
  abortController = new AbortController();
  /** Cancel all running requests */
  close() {
    this.abortController.abort();
  }
  /** Get all devices */
  getSmartlocks() {
    return this.getList("smartlock");
  }
  /** Get the configured notifications */
  getNotifications() {
    return this.getList("notification");
  }
  /**
   * Get the last log entries of a device.
   *
   * @param smartlockId ID of the device
   * @param limit maximal number of entries
   */
  getLogs(smartlockId, limit) {
    return this.getList(`smartlock/${smartlockId}/log?limit=${limit}`);
  }
  /**
   * Get the authorized users of a device.
   *
   * @param smartlockId ID of the device
   */
  getUsers(smartlockId) {
    return this.getList(`smartlock/${smartlockId}/auth`);
  }
  /**
   * Trigger an action.
   *
   * @param smartlockId ID of the device
   * @param action ID of the action
   */
  async setAction(smartlockId, action) {
    await this.request(`smartlock/${smartlockId}/action`, { action });
  }
  /**
   * Change the configuration of a device.
   *
   * @param smartlockId ID of the device
   * @param config complete new configuration
   */
  async setConfig(smartlockId, config) {
    await this.request(`smartlock/${smartlockId}/config`, config);
  }
  /**
   * Change the advanced configuration of a device.
   *
   * @param smartlockId ID of the device
   * @param config complete new configuration
   */
  async setAdvancedConfig(smartlockId, config) {
    const isOpener = Math.floor(smartlockId / 2 ** 32) === TYPE_OPENER;
    await this.request(`smartlock/${smartlockId}/advanced/${isOpener ? "openerconfig" : "config"}`, config);
  }
  async getList(path) {
    const list = await this.request(path);
    if (!Array.isArray(list)) {
      throw new Error(`Unexpected answer for ${path}: ${JSON.stringify(list)}`);
    }
    return list;
  }
  request(path, body) {
    return (0, import_http.requestJson)(`${this.url}/${path}`, {
      token: this.token,
      body,
      timeout: TIMEOUT,
      signal: this.abortController.signal
    });
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  NukiWebClient
});
//# sourceMappingURL=nuki-web-client.js.map
