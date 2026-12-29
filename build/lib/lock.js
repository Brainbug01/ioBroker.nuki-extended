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
var lock_exports = {};
__export(lock_exports, {
  LOCK: () => LOCK
});
module.exports = __toCommonJS(lock_exports);
const LOCK = {
  STATES: {
    0: "UNCALIBRATED",
    1: "LOCKED",
    2: "UNLOCKING",
    3: "UNLOCKED",
    4: "LOCKING",
    5: "UNLATCHED",
    6: "UNLOCKED_LOCK_N_GO",
    7: "UNLATCHING",
    254: "MOTOR_BLOCKED",
    255: "UNDEFINED"
  },
  ACTIONS: {
    0: "NO_ACTION",
    1: "UNLOCK",
    2: "LOCK",
    3: "UNLATCH",
    4: "LOCK_N_GO",
    5: "LOCK_N_GO_WITH_UNLATCH"
  },
  DOOR: {
    0: "UNAVAILABLE",
    1: "DEACTIVATED",
    2: "DOOR_CLOSED",
    3: "DOOR_OPENED",
    4: "DOOR_STATE_UNKNOWN",
    5: "CALIBRATING"
  },
  BUTTON: {
    0: "NO_ACTION",
    1: "INTELLIGENT",
    2: "UNLOCK",
    3: "LOCK",
    4: "UNLATCH",
    5: "LOCK_N_GO",
    6: "SHOW_STATUS"
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  LOCK
});
//# sourceMappingURL=lock.js.map
