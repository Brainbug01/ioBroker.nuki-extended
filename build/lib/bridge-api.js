"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var bridge_api_exports = {};
__export(bridge_api_exports, {
  BridgeApi: () => BridgeApi
});
module.exports = __toCommonJS(bridge_api_exports);
var import_express = __toESM(require("express"));
var import_node_os = require("node:os");
var import_nuki_bridge_api = require("nuki-bridge-api");
var import_library = require("./library");
var import_types = require("./types");
var import_web_api = require("./web-api");
const DEFAULT_BRIDGE_PORT = 8080;
const BRIDGE_CHECK_INTERVAL = 6e4;
const RETRY_DELAY = 1e4;
const MAX_CALLBACKS = 3;
function getOwnIp() {
  const addresses = Object.values((0, import_node_os.networkInterfaces)()).flatMap((list) => list || []);
  return addresses.find(({ family, internal }) => family === "IPv4" && !internal)?.address || "127.0.0.1";
}
class BridgeApi {
  /**
   * @param adapter instance of the adapter
   * @param library library to write the states
   * @param devices known devices
   * @param webApi Web API, which is refreshed after a callback
   */
  constructor(adapter, library, devices, webApi) {
    this.adapter = adapter;
    this.library = library;
    this.devices = devices;
    this.webApi = webApi;
  }
  adapter;
  library;
  devices;
  webApi;
  bridges = [];
  server = null;
  unloaded = false;
  /** Connect to all configured bridges and start to listen for the callbacks */
  async initialize() {
    for (const config of this.adapter.config.bridges) {
      if (!config.bridge_name || !config.bridge_ip || !config.bridge_token) {
        this.adapter.log.warn(
          `Name, IP or API token missing for bridge ${config.bridge_name}! Please go to settings and fill in IP and the API token first!`
        );
        continue;
      }
      if (!config.active) {
        this.adapter.log.info(
          `Bridge with name ${config.bridge_name} is disabled in adapter settings. Thus, ignored.`
        );
        continue;
      }
      const port = config.bridge_port || DEFAULT_BRIDGE_PORT;
      this.library.set(this.library.getNode("bridges"));
      try {
        this.bridges.push({
          id: config.bridge_id,
          name: config.bridge_name,
          ip: config.bridge_ip,
          port,
          path: `bridges.${this.library.clean(config.bridge_name, true, "_")}`,
          instance: new import_nuki_bridge_api.Bridge(config.bridge_ip, port, config.bridge_token, {
            forcePlainToken: this.adapter.config.hashedToken !== true
          }),
          callbacks: [],
          infoRead: false,
          infoFailed: false
        });
      } catch (err) {
        this.adapter.log.error(
          `Error while initializing bridge ${config.bridge_name} on ${config.bridge_ip}:${port}: ${(0, import_types.errorMessage)(err)}`
        );
      }
    }
    const callbacks = this.bridges.map((bridge) => {
      this.readDevices(bridge);
      this.readInfo(bridge);
      return this.initCallbacks(bridge);
    });
    this.library.set(import_library.Library.CONNECTION, true);
    const connected = (await Promise.all(callbacks)).includes(true);
    if (this.unloaded) {
      return;
    }
    if (!this.bridges.length) {
      this.adapter.log.info(
        "No bridges are sufficiently defined! Name, IP or token missing or all bridges deactivated!"
      );
    } else if (!connected) {
      this.adapter.log.info("Not listening for Nuki events.");
    } else {
      this.startServer();
    }
    this.library.set(import_library.Library.CONNECTION, true);
  }
  /** Stop listening and checking */
  unload() {
    this.unloaded = true;
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = null;
  }
  get callbackPort() {
    return Number(this.adapter.config.callbackPort);
  }
  startServer() {
    const app = (0, import_express.default)();
    app.use(import_express.default.json());
    app.use(import_express.default.urlencoded({ extended: false }));
    app.post("/nuki-api-bridge", (req, res) => this.onCallback(req, res));
    this.server = app.listen(this.callbackPort, (err) => {
      if (err) {
        this.adapter.log.error(`Can not start webserver: ${err.message}`);
      } else {
        this.adapter.log.info(`Listening for Nuki events on port ${this.callbackPort}.`);
      }
    });
  }
  /**
   * Process an event of a bridge.
   *
   * @param req request of the bridge
   * @param res response for the bridge
   */
  onCallback(req, res) {
    const body = req.body;
    if (!body) {
      this.adapter.log.warn(`main(): Unable to process callback request payload (${JSON.stringify(body)}).`);
      res.sendStatus(500);
      return;
    }
    const { nukiId, deviceType: _deviceType, ...state } = body;
    const payload = { nukiId, state: { ...state, timestamp: (0, import_web_api.getTimestamp)() } };
    this.adapter.log.debug(`Received payload via callback: ${JSON.stringify(payload)}`);
    this.library.set(this.library.getNode("bridgeApiLast"), (0, import_web_api.getTimestamp)());
    this.library.set(this.library.getNode("bridgeApiCallback"), true);
    this.devices.update(payload);
    res.sendStatus(200);
    if (this.adapter.config.additionalWebApiCall !== false) {
      this.adapter.setTimeout(
        () => this.webApi.refresh(),
        (parseInt(String(this.adapter.config.additionalWebApiTimeout), 10) || 3) * 1e3
      );
    }
  }
  /**
   * Read the callbacks of the bridge and add the own one, if it is missing.
   *
   * @param bridge the bridge
   * @returns true if the bridge will send the events to this adapter
   */
  async initCallbacks(bridge) {
    try {
      bridge.callbacks = await bridge.instance.getCallbacks();
    } catch (err) {
      this.adapter.log.debug(`Error retrieving callbacks (${(0, import_types.errorMessage)(err)})!`);
      return false;
    }
    this.adapter.log.debug(`Retrieved current callbacks from Nuki Bridge with name ${bridge.name}.`);
    if (this.adapter.config.refreshBridgeApiType !== "callback") {
      return false;
    }
    this.library.set(this.library.getNode("bridgeApiCallback"), true);
    const callbackIp = this.adapter.config.callbackIp || getOwnIp();
    const url = `http://${callbackIp}:${this.callbackPort}/nuki-api-bridge`;
    if (bridge.callbacks.some((cb) => cb.url === url)) {
      this.adapter.log.debug(
        `Callback (with URL ${url}) already attached to Nuki Bridge with name ${bridge.name}.`
      );
      void this.updateCallbackStates(bridge);
    } else {
      void this.addCallback(bridge, callbackIp, url);
    }
    return true;
  }
  async addCallback(bridge, callbackIp, url) {
    this.adapter.log.debug(`Adding callback with URL ${url} to Nuki Bridge with name ${bridge.name}.`);
    try {
      const callback = await bridge.instance.addCallback(callbackIp, this.callbackPort, false);
      if (!callback?.url) {
        throw new Error(JSON.stringify(callback));
      }
      this.adapter.log.info(
        `Callback (with URL ${callback.url}) attached to Nuki Bridge with name ${bridge.name}.`
      );
      bridge.callbacks.push(callback);
      await this.updateCallbackStates(bridge);
    } catch (err) {
      const message = (0, import_types.errorMessage)(err);
      if (message.includes("callback already added")) {
        this.adapter.log.debug(
          `Callback (with URL ${url}) already attached to Nuki Bridge with name ${bridge.name}.`
        );
      } else if (bridge.callbacks.length >= MAX_CALLBACKS) {
        this.adapter.log.warn(
          "Callback not attached because too many Callbacks attached to the Nuki Bridge already! Please delete a callback!"
        );
      } else {
        this.adapter.log.warn("Callback not attached due to error. See debug log for details.");
        this.adapter.log.debug(message);
      }
    }
  }
  /**
   * Synchronize the states of the callbacks with the callbacks of the bridge.
   *
   * @param bridge the bridge
   */
  async updateCallbackStates(bridge) {
    const path = `${bridge.path}.callbacks`;
    const oldUrls = /* @__PURE__ */ new Map();
    try {
      const states = await this.adapter.getStatesAsync(`${path}.*`);
      for (const [id, state] of Object.entries(states || {})) {
        if (id.endsWith(".url") && state?.val) {
          oldUrls.set(String(state.val), id.split(".").at(-2));
        }
      }
    } catch (err) {
      this.adapter.log.warn(`Cannot read callbacks of ${bridge.name}: ${(0, import_types.errorMessage)(err)}`);
    }
    for (const callback of bridge.callbacks) {
      if (oldUrls.delete(callback.url)) {
        continue;
      }
      const node = `${path}.${callback.callbackId}`;
      this.library.set({ ...this.library.getNode("callbacks.callback"), node });
      this.library.set(
        { ...this.library.getNode("callbacks.callback.id"), node: `${node}.id` },
        Number(callback.callbackId)
      );
      this.library.set({ ...this.library.getNode("callbacks.callback.url"), node: `${node}.url` }, callback.url);
      this.library.set({ ...this.library.getNode("callbacks.callback.delete"), node: `${node}._delete` });
    }
    this.library.set({ ...this.library.getNode("callbacks"), node: path });
    this.writeCallbackList(bridge);
    this.adapter.subscribeStates("*.callbacks.*._delete");
    for (const [url, id] of oldUrls) {
      this.library.del(
        `${path}.${id}`,
        () => this.adapter.log.debug(`Deleted states for callback with URL ${url}.`)
      );
    }
  }
  writeCallbackList(bridge) {
    this.library.set(
      { ...this.library.getNode("callbacks.list"), node: `${bridge.path}.callbacks.list` },
      JSON.stringify(bridge.callbacks.map((cb) => ({ id: cb.callbackId, url: cb.url })))
    );
  }
  /**
   * Delete a callback from the bridge.
   *
   * @param path ID of the channel of the callback, `bridges.<name>.callbacks.<id>`
   */
  async deleteCallback(path) {
    const bridge = this.bridges.find((b) => path.startsWith(`${b.path}.callbacks.`));
    const url = this.library.getDeviceState(`${path}.url`);
    if (!bridge || !url || url === "{}") {
      this.adapter.log.warn("Error deleting callback: No Bridge ID or URL given!");
      return;
    }
    const callback = bridge.callbacks.find((cb) => cb.url === url);
    if (!callback) {
      this.adapter.log.warn(`Error deleting callback with URL ${url}: callback entry could not be resolved.`);
      return;
    }
    try {
      await callback.remove();
    } catch (err) {
      this.adapter.log.debug(`Error removing callback (${(0, import_types.errorMessage)(err)})!`);
      return;
    }
    this.adapter.log.info(`Deleted callback with URL ${url}.`);
    this.library.del(`${bridge.path}.callbacks.${callback.getCallbackId()}`);
    bridge.callbacks = bridge.callbacks.filter((cb) => cb !== callback);
    this.writeCallbackList(bridge);
  }
  /**
   * Read the devices of a bridge with their states.
   *
   * @param bridge the bridge
   */
  readDevices(bridge) {
    this.library.set(this.library.getNode("bridgeApiSync"), true, { force: true });
    this.library.set(this.library.getNode("bridgeApiLast"), (0, import_web_api.getTimestamp)());
    this.adapter.log.silly(
      `Retrieving from Nuki Bridge API (Bridge ${bridge.ip}${this.adapter.config.hashedToken ? " using hashed token" : ""})..`
    );
    bridge.instance.list().then((nukis) => {
      this.adapter.log.debug(
        `getBridgeApi() [forcePlainToken: ${bridge.instance.forcePlainToken === true}]: ${JSON.stringify(nukis)}`
      );
      for (const { lastKnownState, ...nuki } of nukis) {
        this.devices.update({
          ...nuki,
          bridge: bridge.id !== "" ? bridge.id : void 0,
          state: lastKnownState,
          deviceType: nuki.deviceType || 0
        });
      }
    }).catch((err) => {
      const message = (0, import_types.errorMessage)(err);
      this.logRequestError(bridge, "list", message);
      if ((message.includes("503") || message.includes("socket hang up")) && !this.unloaded) {
        this.adapter.log.info("Trying again in 10s..");
        this.adapter.setTimeout(() => this.readDevices(bridge), RETRY_DELAY);
      }
    });
  }
  logRequestError(bridge, request, message, level = "warn") {
    this.adapter.log[level](
      `Failed retrieving /${request} from Nuki Bridge with name ${bridge.name} (forcePlainToken: ${bridge.instance.forcePlainToken === true})!`
    );
    this.adapter.log.debug(`/${request}: ${message}`);
  }
  /**
   * Read the info of the bridge and check periodically, whether the bridge is still reachable.
   *
   * The request goes through the queue of the bridge instance, so it never runs in parallel to an action.
   *
   * @param bridge the bridge
   */
  readInfo(bridge) {
    bridge.instance.info().then(
      (info) => {
        bridge.infoFailed = false;
        if (!this.unloaded) {
          this.processInfo(bridge, info);
        }
      },
      (err) => {
        if (this.unloaded) {
          return;
        }
        this.logRequestError(bridge, "info", (0, import_types.errorMessage)(err), bridge.infoFailed ? "debug" : "warn");
        bridge.infoFailed = true;
        if (!err?.response) {
          this.setConnected(bridge, false);
        }
      }
    ).catch(
      (err) => this.adapter.log.warn(`Cannot process info of the bridge ${bridge.name}: ${(0, import_types.errorMessage)(err)}`)
    ).finally(() => {
      if (!this.unloaded) {
        this.adapter.setTimeout(() => this.readInfo(bridge), BRIDGE_CHECK_INTERVAL);
      }
    });
  }
  setConnected(bridge, connected) {
    this.library.set({ ...this.library.getNode("serverConnected"), node: `${bridge.path}._connected` }, connected);
    this.library.set(
      { ...this.library.getNode("serverUnreachable"), node: `${bridge.path}.unreachable` },
      !connected
    );
  }
  processInfo(bridge, info) {
    if (info.serverConnected !== void 0) {
      this.setConnected(bridge, info.serverConnected === true);
    }
    if (bridge.infoRead) {
      return;
    }
    bridge.infoRead = true;
    if (!bridge.id && info.ids?.serverId) {
      this.adapter.log.debug(`Adding missing Bridge ID for bridge with IP ${bridge.ip}.`);
      bridge.id = info.ids.serverId;
      void this.storeBridgeId(bridge);
    }
    this.library.set({
      node: bridge.path,
      description: `Bridge ${bridge.name} (${bridge.ip})`,
      role: "channel"
    });
    this.library.readData(
      "",
      {
        ...info,
        name: bridge.name,
        ip: bridge.ip,
        port: String(bridge.port),
        actions: { ...info.actions, clearLog: false, firmwareUpdate: false, reboot: false }
      },
      bridge.path
    );
  }
  /**
   * Write the ID of the bridge to the configuration. The instance will be restarted.
   *
   * @param bridge the bridge
   */
  async storeBridgeId(bridge) {
    try {
      const id = `system.adapter.${this.adapter.namespace}`;
      const obj = await this.adapter.getForeignObjectAsync(id);
      const entry = obj?.native.bridges?.find(
        (b) => b.bridge_ip === bridge.ip
      );
      if (obj && entry) {
        entry.bridge_id = bridge.id;
        await this.adapter.setForeignObjectAsync(id, obj);
      }
    } catch (err) {
      this.adapter.log.warn(`Cannot store ID of the bridge ${bridge.name}: ${(0, import_types.errorMessage)(err)}`);
    }
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BridgeApi
});
//# sourceMappingURL=bridge-api.js.map
