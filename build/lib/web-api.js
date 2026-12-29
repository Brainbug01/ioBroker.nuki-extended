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
var web_api_exports = {};
__export(web_api_exports, {
  WebApi: () => WebApi,
  getTimestamp: () => getTimestamp
});
module.exports = __toCommonJS(web_api_exports);
var import_library = require("./library");
var import_nuki_tools = require("./nuki-tools");
var import_nuki_web_client = require("./nuki-web-client");
var import_types = require("./types");
const MIN_REFRESH_INTERVAL = 5;
const REFRESH_DELAY_AFTER_CHANGE = 3e3;
class WebApi {
  /**
   * @param adapter instance of the adapter
   * @param library library to write the states
   * @param devices known devices
   */
  constructor(adapter, library, devices) {
    this.adapter = adapter;
    this.library = library;
    this.devices = devices;
  }
  adapter;
  library;
  devices;
  /** Set only if a token is configured */
  api = null;
  refreshInterval;
  refreshing = false;
  /** Refresh again, as something has changed during the running refresh */
  refreshAgain = false;
  /** Connect to the Web API and start polling */
  initialize() {
    const config = this.adapter.config;
    if (!config.api_token) {
      this.adapter.log.info("No Nuki Web API token provided.");
      return;
    }
    this.api = new import_nuki_web_client.NukiWebClient(config.api_token);
    let refresh = Number(config.refreshWebApi) || 0;
    if (refresh > 0) {
      if (refresh < MIN_REFRESH_INTERVAL) {
        this.adapter.log.warn(
          "Due to performance reasons, the refresh rate can not be set to less than 5 seconds. Using 5 seconds now for Nuki Web API."
        );
        refresh = MIN_REFRESH_INTERVAL;
      }
      this.adapter.log.info(`Polling Nuki Web API with a frequency of ${refresh}s.`);
      this.refreshInterval = this.adapter.setInterval(() => this.refresh(), Math.round(refresh * 1e3));
      this.library.set(this.library.getNode("webApiSync"), true, { force: true });
    } else {
      this.adapter.log.info("Polling Nuki Web API deactivated. The devices are only read once at the start.");
    }
    this.refresh();
    this.library.set(import_library.Library.CONNECTION, true);
  }
  /** Stop polling */
  unload() {
    this.adapter.clearInterval(this.refreshInterval);
    this.refreshInterval = void 0;
    this.api?.close();
    this.api = null;
  }
  /** Read all devices and notifications */
  refresh() {
    if (!this.api) {
      return;
    }
    if (this.refreshing) {
      this.refreshAgain = true;
      return;
    }
    this.refreshing = true;
    void this.readAll().finally(() => {
      this.refreshing = false;
      if (this.refreshAgain) {
        this.refreshAgain = false;
        this.refresh();
      }
    });
  }
  /** All requests are executed one after another, so they reuse the connections and need fewer DNS requests (#270) */
  async readAll() {
    this.library.set(this.library.getNode("webApiLast"), getTimestamp());
    this.adapter.log.silly("getWebApi(): Retrieving from Nuki Web API..");
    await this.request("smartlocks", async (api) => {
      const smartlocks = await api.getSmartlocks();
      this.adapter.log.debug(`getWebApi(): ${JSON.stringify(smartlocks)}`);
      const paths = smartlocks.map((smartlock) => this.processSmartlock(smartlock));
      for (const [i, path] of paths.entries()) {
        if (path) {
          await this.readDetails(smartlocks[i].smartlockId, path);
        }
      }
    });
    await this.request(
      "notifications",
      async (api) => this.library.readData("notifications", await api.getNotifications(), "info")
    );
  }
  /**
   * Execute a request and log its error.
   *
   * @param name name of the requested data for the log
   * @param handler function that requests and processes the data
   */
  async request(name, handler) {
    if (!this.api) {
      return;
    }
    try {
      await handler(this.api);
    } catch (err) {
      if (this.api) {
        this.adapter.log.warn(`getWebApi(): Error retrieving ${name}: ${(0, import_types.errorMessage)(err)}`);
      }
    }
  }
  /**
   * Write the states of a device.
   *
   * @param smartlock device of the Web API
   * @returns ID of the channel of the device
   */
  processSmartlock(smartlock) {
    const config = this.adapter.config;
    const nukiHexId = (0, import_nuki_tools.getNukiHex)(smartlock.smartlockId);
    const payload = { ...smartlock, nukiHexId, deviceType: smartlock.type };
    if (payload.state) {
      payload.state.timestamp = getTimestamp();
    }
    if (config.bridges?.length) {
      delete payload.type;
      if (payload.state && this.devices.get(nukiHexId)?.instance) {
        delete payload.state.state;
        delete payload.state.mode;
      }
      if (config.syncConfig !== true) {
        delete payload.config;
        delete payload.advancedConfig;
        delete payload.openerAdvancedConfig;
        delete payload.webConfig;
      }
    }
    this.devices.update(payload);
    return this.devices.get(nukiHexId)?.path;
  }
  /**
   * Read the logs and users of a device.
   *
   * @param smartlockId ID of the device
   * @param path ID of the channel of the device
   */
  async readDetails(smartlockId, path) {
    await this.request("logs", async (api) => {
      const log = await api.getLogs(smartlockId, 1e3);
      this.library.set(
        { node: `${path}.logs`, description: "Logs / History of Nuki", role: "history" },
        JSON.stringify(log.slice(0, 250))
      );
    });
    if (this.adapter.config.syncUsers) {
      await this.request("users", async (api) => {
        const users = await api.getUsers(smartlockId);
        this.library.set({ ...this.library.getNode("users"), node: `${path}.users` });
        for (const user of users) {
          user.name = user.name || "unknown";
          const node = `${path}.users.${this.library.clean(user.name, true, "_")}`;
          this.library.set({ node, description: `User ${user.name}`, role: "channel" });
          this.library.readData("", user, node);
        }
      });
    }
  }
  /** Read the devices after a change, as the servers of Nuki need some time to process it */
  refreshAfterChange() {
    this.adapter.setTimeout(() => this.refresh(), REFRESH_DELAY_AFTER_CHANGE);
  }
  /**
   * Change the configuration of a device.
   *
   * @param type which configuration to change. The advanced configuration of an opener is changed with `advancedConfig`, too
   * @param smartlockId ID of the device
   * @param configuration complete new configuration
   * @param attribute changed attribute
   */
  setConfig(type, smartlockId, configuration, attribute) {
    if (!this.api) {
      return;
    }
    const request = type === "config" ? this.api.setConfig(smartlockId, configuration) : this.api.setAdvancedConfig(smartlockId, configuration);
    request.then(() => {
      this.refreshAfterChange();
      this.adapter.log.info(
        `Set ${type === "config" ? "" : "advanced "}configuration ${attribute} to ${configuration[attribute]}.`
      );
    }).catch((err) => this.adapter.log.warn((0, import_types.errorMessage)(err)));
  }
}
function getTimestamp() {
  return `${(/* @__PURE__ */ new Date()).toISOString().substring(0, 19)}+00:00`;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  WebApi,
  getTimestamp
});
//# sourceMappingURL=web-api.js.map
