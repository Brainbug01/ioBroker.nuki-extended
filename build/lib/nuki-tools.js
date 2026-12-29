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
var nuki_tools_exports = {};
__export(nuki_tools_exports, {
  NukiDevices: () => NukiDevices,
  getActionId: () => getActionId,
  getActionStateName: () => getActionStateName,
  getNukiHex: () => getNukiHex
});
module.exports = __toCommonJS(nuki_tools_exports);
var import_library = require("./library");
var import_lock = require("./lock");
var import_opener = require("./opener");
const DEVICE_TYPES = {
  0: { type: "Smartlock", channel: "smartlocks", actions: import_lock.LOCK.ACTIONS },
  1: { type: "Box", channel: "boxes", actions: null },
  2: { type: "Opener", channel: "openers", actions: import_opener.OPENER.ACTIONS },
  3: { type: "Smart Door", channel: "smartlocks", actions: import_lock.LOCK.ACTIONS },
  // Smart Lock 3.0
  4: { type: "Smartlock", channel: "smartlocks", actions: import_lock.LOCK.ACTIONS },
  // Smart Lock 4.x, Pro and Ultra
  5: { type: "Smartlock", channel: "smartlocks", actions: import_lock.LOCK.ACTIONS }
};
function getActionStateName(action) {
  return action.replace(/ /g, "_");
}
function getActionId(actions, stateName) {
  const id = Object.keys(actions).find((key) => getActionStateName(actions[Number(key)]) === stateName);
  return id === void 0 ? -1 : parseInt(id, 10);
}
function getNukiHex(nukiId) {
  return nukiId.toString(16).slice(-8);
}
class NukiDevices {
  /**
   * @param adapter instance of the adapter
   * @param library library to write the states
   */
  constructor(adapter, library) {
    this.adapter = adapter;
    this.library = library;
  }
  adapter;
  library;
  devices = {};
  /**
   * Get a device by its hex ID.
   *
   * @param nukiHexId hex ID of the device
   */
  get(nukiHexId) {
    return this.devices[nukiHexId];
  }
  /**
   * Create the device with its actions.
   *
   * @param payload payload of one of the APIs
   * @param nukiId ID of the device
   * @param nukiHexId hex ID of the device
   */
  add(payload, nukiId, nukiHexId) {
    if (!payload.name || payload.deviceType === void 0) {
      this.adapter.log.debug(`Error updating device due to missing data (${JSON.stringify(payload)}).`);
      return null;
    }
    const deviceType = DEVICE_TYPES[payload.deviceType || 0];
    if (deviceType) {
      this.library.set(this.library.getNode(deviceType.channel));
    }
    const type = deviceType?.type;
    const path = `${(type || "Smartlock").toLowerCase()}s.${this.library.clean(payload.name, true, "_")}`;
    const device = {
      id: nukiId,
      hex: nukiHexId,
      smartlockId: parseInt(`${payload.deviceType}${nukiHexId}`, 16),
      name: payload.name,
      type,
      path,
      bridge: null
    };
    this.devices[nukiHexId] = device;
    if (deviceType?.actions) {
      this.addActions(`${path}._ACTION`, deviceType.actions);
    }
    return device;
  }
  addActions(actionPath, actions) {
    this.library.set(
      { ...this.library.getNode("action"), node: actionPath, common: { write: true, states: actions } },
      0
    );
    this.adapter.subscribeStates(actionPath);
    for (const [id, action] of Object.entries(actions)) {
      if (id === "0") {
        continue;
      }
      const node = `${actionPath}.${getActionStateName(action)}`;
      this.library.set(
        {
          description: `Trigger ${action} action`,
          type: "boolean",
          role: "button",
          node,
          common: { write: true }
        },
        false
      );
      this.adapter.subscribeStates(node);
    }
  }
  /**
   * Ensure that every ring is written.
   *
   * A ring is an event: the API reports `true` again for every ring, only the timestamp advances. As unchanged
   * values are not written, the cached value must be reset for a new ring.
   *
   * @param device the device
   * @param state state of the payload
   */
  checkRing(device, state) {
    const time = new Date(state.ringactionTimestamp).getTime();
    if (!time) {
      return;
    }
    const ringState = `${device.path}.state.ringState`;
    const lastRing = device.lastRing ?? (new Date(this.library.getDeviceState(`${device.path}.state.ringStateUpdate`)).getTime() || 0);
    if (time > lastRing && this.library.getDeviceState(ringState)) {
      this.library.setDeviceState(ringState, null);
    }
    device.lastRing = Math.max(time, lastRing);
  }
  /**
   * Update the states of a device based on the payload of an API.
   *
   * @param payload payload of one of the APIs
   */
  update(payload) {
    this.library.set(import_library.Library.CONNECTION, true);
    if (payload.nukiId && !payload.nukiHexId) {
      payload.nukiHexId = getNukiHex(payload.nukiId);
    } else if (!payload.nukiId && payload.nukiHexId) {
      payload.nukiId = parseInt(payload.nukiHexId, 16);
    } else {
      return;
    }
    const device = this.devices[payload.nukiHexId] || this.add(payload, payload.nukiId, payload.nukiHexId);
    if (!device) {
      return;
    }
    const state = payload.state;
    if (payload.deviceType === 2 && state?.state === 1 && payload.mode === 3) {
      state.state = 3;
    }
    if (payload.bridge !== void 0) {
      device.bridge = payload.bridge;
    }
    if (payload.nuki !== void 0) {
      device.instance = payload.nuki;
      delete payload.nuki;
    }
    if (payload.config !== void 0) {
      device.config = payload.config;
    }
    if (payload.advancedConfig !== void 0) {
      device.advancedConfig = payload.advancedConfig;
    }
    if (payload.openerAdvancedConfig !== void 0) {
      device.openerAdvancedConfig = payload.openerAdvancedConfig;
    }
    if (state) {
      if (device.type === "Smartlock" || device.type === "Smart Door") {
        if (state.doorState) {
          state.closed = state.doorState;
        } else if (state.doorsensorState > 1) {
          state.closed = state.doorsensorState;
        }
        if (state.state) {
          state.locked = state.state;
        }
      }
      if (state.state && state.state !== this.library.getDeviceState(`${device.path}.state.lockState`)) {
        state.lastStateUpdate = Date.now();
      }
      this.checkRing(device, state);
      delete state.stateName;
      delete state.deviceType;
    }
    this.adapter.log.debug(`Updating device ${device.path} with payload: ${JSON.stringify(payload)}`);
    this.library.set({ node: device.path, description: device.name, role: "channel" });
    this.library.readData("", payload, device.path);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  NukiDevices,
  getActionId,
  getActionStateName,
  getNukiHex
});
//# sourceMappingURL=nuki-tools.js.map
