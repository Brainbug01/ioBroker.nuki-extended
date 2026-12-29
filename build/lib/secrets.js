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
var secrets_exports = {};
__export(secrets_exports, {
  migrateTokens: () => migrateTokens
});
module.exports = __toCommonJS(secrets_exports);
var import_types = require("./types");
const ENCRYPTED_PREFIX = "$/aes-192-cbc:";
const ENCRYPTED_ATTRIBUTES = ["api_token", "bridges.bridge_token"];
async function migrateTokens(adapter) {
  try {
    const instance = await adapter.getForeignObjectAsync(`system.adapter.${adapter.namespace}`);
    if (!ENCRYPTED_ATTRIBUTES.every((attr) => instance?.encryptedNative?.includes(attr))) {
      return;
    }
    const systemConfig = await adapter.getForeignObjectAsync("system.config");
    const native = instance?.native || {};
    const hasPrefix = /^[0-9a-f]{48}$/.test(String(systemConfig?.native?.secret));
    const isPlainText = (value) => typeof value === "string" && !!value && !value.startsWith(ENCRYPTED_PREFIX) && (hasPrefix || /^[\w-]+$/.test(value));
    let found = false;
    if (isPlainText(native.api_token)) {
      adapter.config.api_token = native.api_token;
      found = true;
    }
    native.bridges?.forEach(({ bridge_token: token }, i) => {
      if (isPlainText(token) && adapter.config.bridges[i]) {
        adapter.config.bridges[i].bridge_token = token;
        found = true;
      }
    });
    if (found && hasPrefix) {
      adapter.log.info("Tokens are now stored encrypted. The instance will be restarted.");
      const { api_token, bridges } = adapter.config;
      await adapter.updateConfig(structuredClone({ api_token, bridges }));
    }
  } catch (err) {
    adapter.log.warn(`Cannot check whether the tokens are stored encrypted: ${(0, import_types.errorMessage)(err)}`);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  migrateTokens
});
//# sourceMappingURL=secrets.js.map
