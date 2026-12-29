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
var opener_exports = {};
__export(opener_exports, {
  OPENER: () => OPENER
});
module.exports = __toCommonJS(opener_exports);
const OPENER = {
  STATES: {
    0: "UNTRAINED",
    1: "ONLINE",
    3: "RING_TO_OPEN",
    5: "OPEN",
    7: "OPENING",
    253: "BOOT_RUN",
    255: "UNDEFINED"
  },
  ACTIONS: {
    0: "NO_ACTION",
    1: "ACTIVE RTO",
    2: "DEACTIVATE RTO",
    3: "ELECTRIC STRIKE ACTUATION",
    4: "ACTIVATE CM",
    5: "DEACTIVATE CM"
  },
  BUTTON: {
    0: "NO_ACTION",
    1: "TOGGLE RTO",
    2: "ACTIVATE RTO",
    3: "DEACTIVATE RTO",
    4: "TOGGLE CM",
    5: "ACTIVATE CM",
    6: "DEACTIVATE CM",
    7: "OPEN"
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  OPENER
});
//# sourceMappingURL=opener.js.map
