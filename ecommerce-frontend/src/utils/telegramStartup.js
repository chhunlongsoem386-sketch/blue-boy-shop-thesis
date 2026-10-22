// Presentation-only markers: no identity, storage or request data is inspected.
// Only the entry runtime writes this marker. No persistence or telemetry.
const runtimeCodes = {
  RUNTIME_INIT: "BBS-RUNTIME-INIT",
  RUNTIME_THEME: "BBS-RUNTIME-THEME",
  RUNTIME_ROUTER: "BBS-RUNTIME-ROUTER",
  RUNTIME_ENTRY: "BBS-RUNTIME-ENTRY",
  RUNTIME_READY: "BBS-RUNTIME-ENTRY",
};
let runtimeStage = "RUNTIME_INIT";
export function markTelegramEntryRuntime(stage) {
  if (Object.prototype.hasOwnProperty.call(runtimeCodes, stage)) runtimeStage = stage;
}
export function telegramEntryRuntimeCode() {
  return runtimeCodes[runtimeStage];
}

const entryCodes = {
  ENTRY_INIT: "BBS-ENTRY-INIT",
  ENTRY_SESSION: "BBS-ENTRY-SESSION",
  ENTRY_TELEGRAM: "BBS-ENTRY-TELEGRAM",
  ENTRY_TRANSLATIONS: "BBS-ENTRY-TEXT",
  ENTRY_ACCOUNT_STATE: "BBS-ENTRY-ACCOUNT",
  ENTRY_RENDER: "BBS-ENTRY-INTERNAL",
};
let entryStage = "ENTRY_INIT";
export function markTelegramEntryInternal(stage) {
  if (Object.prototype.hasOwnProperty.call(entryCodes, stage)) entryStage = stage;
}
export function telegramEntryInternalCode() {
  return entryCodes[entryStage];
}

export function markTelegramStartup(stage) {
  window.__BBS_STARTUP_DIAGNOSTICS__?.mark(stage);
}

export function observeTelegramSetup(setup) {
  markTelegramStartup("TELEGRAM_SETUP");
  try {
    const result = setup();
    markTelegramStartup("REACT_MOUNTED");
    return result;
  } catch (error) {
    // Pin the stage before React runs other effects; rethrow without inspecting it.
    window.__BBS_STARTUP_DIAGNOSTICS__?.telegramFailure();
    throw error;
  }
}
