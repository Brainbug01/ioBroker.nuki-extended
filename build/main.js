"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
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
var utils = __toESM(require("@iobroker/adapter-core"));
var import_bridge_api = require("./lib/bridge-api");
var import_discovery = require("./lib/discovery");
var import_library = require("./lib/library");
var import_lock = require("./lib/lock");
var import_nodes = require("./lib/nodes");
var import_nuki_tools = require("./lib/nuki-tools");
var import_opener = require("./lib/opener");
var import_secrets = require("./lib/secrets");
var import_types = require("./lib/types");
var import_web_api = require("./lib/web-api");
const MAX_RETRY_ACTIONS = 3;
const RETRY_DELAY = 1e4;
const DEFAULT_CALLBACK_PORT = 51989;
class NukiExtended extends utils.Adapter {
  // these are created in onReady, before any event can arrive
  library;
  devices;
  webApi;
  bridgeApi = null;
  constructor(options = {}) {
    super({ ...options, name: "nuki-extended" });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("message", this.onMessage.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    await (0, import_secrets.migrateTokens)(this);
    this.library = new import_library.Library(this, { nodes: import_nodes.NODES });
    this.devices = new import_nuki_tools.NukiDevices(this, this.library);
    this.webApi = new import_web_api.WebApi(this, this.library, this.devices);
    const port = Number(this.config.callbackPort) || DEFAULT_CALLBACK_PORT;
    if (port < 1e4 || port > 65535) {
      this.log.warn(
        `The callback port (${port}) is incorrect. Provide a port between 10.000 and 65.535! Using port ${DEFAULT_CALLBACK_PORT} now.`
      );
      this.config.callbackPort = DEFAULT_CALLBACK_PORT;
    } else {
      this.config.callbackPort = port;
    }
    await this.library.initialize();
    this.library.set(import_library.Library.CONNECTION, true);
    await this.initNukiAPIs();
  }
  async initNukiAPIs() {
    this.library.set(this.library.getNode("bridgeApiCallback"), false);
    this.library.set(this.library.getNode("bridgeApiSync"), false);
    this.library.set(this.library.getNode("webApiSync"), false);
    const hasBridge = !!this.config.bridges?.length;
    if (!hasBridge && !this.config.api_token) {
      this.library.terminate("You either need a bridge or WebApi.");
      return;
    }
    this.webApi.initialize();
    if (hasBridge) {
      this.bridgeApi = new import_bridge_api.BridgeApi(this, this.library, this.devices, this.webApi);
      await this.bridgeApi.initialize();
    }
  }
  onUnload(callback) {
    try {
      this.log.info("Adapter stopped und unloaded.");
      this.webApi?.unload();
      this.bridgeApi?.unload();
    } catch {
    }
    callback();
  }
  onStateChange(id, state) {
    this.log.debug(`State of ${id} has changed ${JSON.stringify(state)}.`);
    if (!state || state.ack || !this.library) {
      return;
    }
    const node = id.replace(`${this.namespace}.`, "");
    const pos = node.lastIndexOf(".");
    const path = node.substring(0, pos);
    const name = node.substring(pos + 1);
    if (name === "_delete") {
      void this.bridgeApi?.deleteCallback(path);
    } else if (name === "_ACTION") {
      this.onAction(node, path, state.val);
    } else if (path.endsWith("._ACTION")) {
      const isOpener = path.startsWith("openers.");
      const action = (0, import_nuki_tools.getActionId)(isOpener ? import_opener.OPENER.ACTIONS : import_lock.LOCK.ACTIONS, name);
      this.onAction(node, path.substring(0, path.lastIndexOf(".")), action);
    } else {
      this.onConfigChange(node, path, name, state.val);
    }
  }
  /**
   * Find the device for an ID.
   *
   * @param path ID of the channel of the device
   * @param api used API for the log
   */
  getDevice(path, api) {
    const device = this.devices.get(String(this.library.getDeviceState(`${path}.hex`)));
    if (!device) {
      this.log.warn(`Error triggering action via Nuki ${api} API: No Nuki Hex ID given!`);
    }
    return device;
  }
  /**
   * An action was triggered by the user.
   *
   * @param node ID of the changed state
   * @param path ID of the channel of the device
   * @param action ID of the action
   */
  onAction(node, path, action) {
    if (typeof action !== "number" || !Number.isInteger(action) || action <= 0) {
      return;
    }
    this.library.setValue(node, node.endsWith("._ACTION") ? 0 : false, { force: true });
    const device = this.getDevice(path, "Bridge");
    if (!device) {
      return;
    }
    let actions;
    if (device.type === "Opener") {
      actions = import_opener.OPENER.ACTIONS;
    } else if (device.type === "Smartlock" || device.type === "Smart Door") {
      actions = import_lock.LOCK.ACTIONS;
    } else {
      this.log.warn("Error triggering action via Nuki Bridge API: Wrong Nuki type given!");
      return;
    }
    void this.triggerAction(device, { id: action, name: actions[action] }, device.instance ? "bridge" : "web");
  }
  /**
   * The configuration of a device was changed by the user.
   *
   * @param node ID of the changed state
   * @param path ID of the channel of the configuration
   * @param attribute changed attribute
   * @param value new value
   */
  onConfigChange(node, path, attribute, value) {
    if (!this.webApi.api) {
      this.log.info("Nuki Web API needs to be configured to change configuration!");
      return;
    }
    const pos = path.lastIndexOf(".");
    const type = path.substring(pos + 1);
    if (type !== "config" && type !== "advancedConfig" && type !== "openerAdvancedConfig") {
      return;
    }
    this.library.set({ node }, value);
    const device = this.getDevice(path.substring(0, pos), "Web");
    if (device) {
      this.webApi.setConfig(
        type === "config" ? "config" : "advancedConfig",
        device.smartlockId,
        { ...device[type], [attribute]: value },
        attribute
      );
    }
  }
  /**
   * Apply an action either via Nuki Bridge API or via Nuki Web API.
   *
   * @param device device to control
   * @param action action to trigger
   * @param api API to use
   * @param retry number of the failed attempts
   */
  async triggerAction(device, action, api, retry = 0) {
    const apiName = this.library.ucFirst(api);
    const target = `-${action.name}- on Nuki ${device.type} ${device.name} (via ${apiName} API).`;
    this.log.info(`Trigger action ${target}`);
    try {
      if (api === "bridge" && device.instance) {
        this.log.debug("Action applied on Bridge API.");
        await device.instance.lockAction(action.id);
      } else if (api === "web" && this.webApi.api) {
        this.log.debug("Action applied on Web API.");
        await this.webApi.api.setAction(device.smartlockId, action.id);
        if (!device.instance) {
          this.webApi.refreshAfterChange();
        }
      } else {
        this.log.warn("Neither Bridge API or Web API initialized!");
        this.log.debug(`api: ${api}, device: ${device.path}, known by a bridge: ${!!device.instance}`);
        return;
      }
      this.log.info(`Successfully triggered action ${target}`);
    } catch (err) {
      this.log.warn(`Error triggering action ${target} See debug log for details.`);
      this.log.debug((0, import_types.errorMessage)(err));
      retry++;
      if (retry >= MAX_RETRY_ACTIONS || err instanceof Error && err.name === "TimeoutError") {
        return;
      }
      if (api === "bridge") {
        if (this.webApi.api) {
          this.log.info(`Try again (${retry}x) with Nuki Web API..`);
          await this.triggerAction(device, action, "web", retry);
        }
      } else if (device.instance) {
        this.log.info(`Try again (${retry}x) in 10s with Nuki Bridge API..`);
        this.setTimeout(() => void this.triggerAction(device, action, "bridge", retry), RETRY_DELAY);
      }
    }
  }
  async onMessage(msg) {
    this.log.debug(`Message: ${msg.command} from ${msg.from}`);
    const message = msg.message;
    switch (msg.command) {
      // used by the button in the configuration
      case "searchBridges":
        this.log.info("Discovering bridges..");
        this.library.respond(msg, await (0, import_discovery.searchBridges)(message?.bridges, this.log));
        break;
      case "discover":
        this.log.info("Discovering bridges..");
        try {
          const bridges = await (0, import_discovery.discoverBridges)();
          this.log.info(`Bridges discovered: ${bridges.length}`);
          this.log.debug(JSON.stringify(bridges));
          this.library.respond(msg, { result: true, bridges });
        } catch (err) {
          this.log.warn(`Error while discovering bridges: ${(0, import_types.errorMessage)(err)}`);
          this.library.respond(msg, { result: false, error: (0, import_types.errorMessage)(err) });
        }
        break;
      case "auth":
        this.log.info("Authenticate bridge..");
        try {
          const token = await (0, import_discovery.requestBridgeToken)(message?.bridgeIp, message?.bridgePort);
          this.library.respond(msg, { result: true, token });
        } catch (err) {
          this.log.warn(`Error while authenticating bridge: ${(0, import_types.errorMessage)(err)}`);
          this.library.respond(msg, { result: false, error: (0, import_types.errorMessage)(err) });
        }
        break;
    }
  }
}
if (require.main !== module) {
  module.exports = (options) => new NukiExtended(options);
} else {
  (() => new NukiExtended())();
}
//# sourceMappingURL=main.js.map
