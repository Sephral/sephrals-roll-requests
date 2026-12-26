import {getAdapter, rollGroups} from "./adapters/index.mjs";
import {HOOKS, MODULE_ID, TESTED_VERSIONS, isShown, setting, t} from "./config.mjs";
import {registerDebug} from "./debug.mjs";
import {onRenderBehaviorConfig, planned, createPlanned, editPlanned, deletePlanned, sendPlanned, registerBehavior} from "./planned.mjs";
import {onActorContextOptions, onRenderTokenHUD} from "./entry-points.mjs";
import {saveDebugFile} from "./debug-file.mjs";
import {registerHubModule} from "./hub.mjs";
import {registerTools} from "./menu.mjs";
import {registerTips} from "./tips.mjs";
import {registerEnricher, registerLinkClicks} from "./links.mjs";
import {applyDamage, undoDamage} from "./damage.mjs";
import {buildLink, parseLink} from "./link-model.mjs";
import {renderCard} from "./card.mjs";
import {applyModuleLanguage} from "./language.mjs";
import {noticeRefused, openPrompt, refreshPrompt} from "./prompt-app.mjs";
import {openRequestWindow} from "./request-app.mjs";
import {publicResult, setDcMin} from "./request-model.mjs";
import {createRequest, createSecretRequest, onCreateChatMessage, onUpdateAnswer, onUpdateChatMessage, openCards, rememberCard, requestOf,
  recentRequests, repeatRequest, resetEntry, scheduleCatchUp} from "./requests.mjs";
import {onDeleteChatMessage, onPreCreateChatMessage, rollEntry, rollRemaining} from "./rolling.mjs";
import {noticeNewVersions, runSelfTest} from "./selftest.mjs";
import {changeLanguage, registerGmSettings, registerSettings} from "./settings.mjs";
import {registerUsage} from "./usage.mjs";
import {sampleWindows} from "./sample-windows.mjs";

/** The name of the tool in the token controls. */
const TOOL = "srrRequest";

Hooks.once("init", () => {
  registerHubModule({moduleId: MODULE_ID, tested: TESTED_VERSIONS});
  registerTools(MODULE_ID, {tools: [{control: TOOL, category: "table", order: 40, pin: "gm"}]});
  setDcMin(getAdapter().dcMin ?? 0);
  // "Did you know?" tips in the request window, for features that are easy to miss (the GM only)
  registerTips(MODULE_ID, [
    {key: "groupCheck", text: "SRR.Tips.group", player: false, highlight: ".srr-option:has([data-option='group'])"},
    {key: "silent", text: "SRR.Tips.silent", player: false, highlight: "[data-action='srrOption'][data-option='mode'][data-value='silent']"},
    {key: "choice", text: "SRR.Tips.choice", player: false, highlight: ".srr-rq-hint"},
    {key: "preset", text: "SRR.Tips.preset", player: false, highlight: ".srr-preset-save"},
    {key: "plannedRegion", text: "SRR.Tips.region", player: false, highlight: ".srr-planned-save"},
    {key: "requestFromDirectory", text: "SRR.Tips.directory", player: false}
  ]);
  registerEnricher();
  registerSettings({
    language: value => changeLanguage(value, redraw),
    redraw,
    controls: () => ui.controls?.render?.({reset: true})?.catch?.(() => {})
  });
  // Counted only on the active GM's client, like every Sephral module
  registerUsage(MODULE_ID, {
    features: ["request", "groupCheck", "formula", "gmRoll", "silent", "passive", "choice", "preset", "gmRollAll", "requestRepeated", "requestFromHud", "requestFromDirectory", "plannedCreated", "plannedSent", "plannedRegion", "addPlayerPicked", "reactionRequest", "experienceRequest", "contest", "contestDc", "saveDamage", "damageApplied", "damageAppliedAll", "damageUndone", "linkSent", "linkWindow", "linkRolled", "linkCopied"],
    settings: ["theme", "promptWindow", "promptSound", "gmFastForward", "playerLinks"]
  });
  game.keybindings.register(MODULE_ID, "openRequest", {
    name: "SRR.Keys.openRequest",
    hint: "SRR.Keys.openRequestHint",
    editable: [{key: "KeyR", modifiers: ["Alt"]}],
    restricted: true,
    onDown: () => {
      openRequestWindow();
      return true;
    }
  });
  game.keybindings.register(MODULE_ID, "openPrompt", {
    name: "SRR.Keys.openPrompt",
    editable: [],
    onDown: () => {
      openPrompt();
      return true;
    }
  });
  registerDebug({adapter: () => getAdapter(), requestOf, openCards});
  registerBehavior();
  Hooks.on("renderRegionBehaviorConfig", onRenderBehaviorConfig);
  Hooks.on("updateScene", (scene, changes) => {
    if ( foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.planned`) || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.-=planned`) ) {
      foundry.applications.instances.get("srr-request")?.drawPlanned?.();
    }
  });
  Hooks.on("canvasReady", () => foundry.applications.instances.get("srr-request")?.drawPlanned?.());
  Hooks.on("getSceneControlButtons", onGetSceneControlButtons);
  Hooks.on("renderTokenHUD", onRenderTokenHUD);
  Hooks.on("getActorContextOptions", onActorContextOptions);
  Hooks.on("renderChatMessageHTML", renderCard);
  Hooks.on("preCreateChatMessage", onPreCreateChatMessage);
  Hooks.on("createChatMessage", onCreate);
  Hooks.on("updateChatMessage", onUpdate);
  // A GM who becomes the active GM (the one before left) writes the answers that came meanwhile
  Hooks.on("userConnected", () => scheduleCatchUp());
  Hooks.on("deleteChatMessage", (message, options, userId) => {
    onDeleteChatMessage(message, options, userId);
    if ( requestOf(message) ) refreshPrompt();
  });
  registerLinkClicks();
  game.modules.get(MODULE_ID).api = {
    /** Ask for rolls (GM): {actors, type, key, choices, formula, label, dc, showDc, mode, advantage, group, groupRule, autoRollNpcs, note}. */
    request: createRequest,
    /** Roll secretly for everyone at once (GM): like `request` with mode "silent", the card is whispered to the GMs. */
    rollSecretly: createSecretRequest,
    /** Send a recent request again (GM): 0 is the last one, up to 7. Returns its card or null. */
    repeat: index => repeatRequest(index ?? 0),
    /** The requests of this GM to send again, newest first: {name, rolls, values, actors}. */
    recentRequests: () => recentRequests().map(r => foundry.utils.deepClone(r)),
    /** Checks planned for a scene (GM): list, create, edit, delete and send. A check is {rolls, values, label, who, after}. */
    planned: {
      list: scene => planned(scene).map(r => foundry.utils.deepClone(r)),
      create: (scene, input) => createPlanned(scene, input),
      update: (scene, id, patch) => editPlanned(scene, id, patch),
      remove: (scene, id) => deletePlanned(scene, id),
      send: (scene, id, options) => sendPlanned(scene, id, options)
    },
    /** Open the request window (GM), optionally with values and actors to start with. */
    openDialog: openRequestWindow,
    /** Open the roll window of this player. */
    openPrompt,
    /** The roll choices of the running system. */
    rollTypes: rollGroups,
    /** The request of a card, in the form the hooks hand out, or null. */
    getRequest: messageOrId => {
      const message = typeof messageOrId === "string" ? game.messages.get(messageOrId) : messageOrId;
      const request = requestOf(message);
      return request ? publicResult(request, message.id) : null;
    },
    /** The open requests of the chat log. */
    openRequests: () => openCards().map(m => publicResult(requestOf(m), m.id)),
    /** Roll for one character of a card: the GM for anyone, a player for own characters. */
    roll: (messageId, actorUuid, options={}) => {
      const card = game.messages.get(messageId);
      const entry = requestOf(card)?.entries.find(e => (e.actorUuid === actorUuid) || (e.tokenUuid === actorUuid));
      return entry ? rollEntry(card, entry, options) : Promise.resolve(false);
    },
    /** Roll every open entry of a card (GM). */
    rollRemaining: (messageId, options) => rollRemaining(game.messages.get(messageId), options),
    /** Apply the damage of a save card (GM): to one character by its actor or token uuid, or to everyone with a result. Returns how many took damage. */
    applyDamage: (messageId, actorUuid=null) => {
      const card = game.messages.get(messageId);
      const entry = actorUuid ? requestOf(card)?.entries.find(e => (e.actorUuid === actorUuid) || (e.tokenUuid === actorUuid)) : null;
      return (actorUuid && !entry) ? Promise.resolve(0) : applyDamage(card, entry?.id ?? null);
    },
    /** Take the damage back from one character of a save card (GM). */
    undoDamage: (messageId, actorUuid) => {
      const card = game.messages.get(messageId);
      const entry = requestOf(card)?.entries.find(e => (e.actorUuid === actorUuid) || (e.tokenUuid === actorUuid));
      return entry ? undoDamage(card, entry.id) : Promise.resolve(false);
    },
    /** Read the text of a journal link, `@Request[...]`, into a request: {spec, error}. */
    parseLink: text => parseLink(text),
    /** Write a request as a journal link: {rolls: ["save:dex"], values: {dc: 14}, contest, damage}. */
    buildLink: input => buildLink(input),
    /** Take a result back so it can be rolled again (GM). */
    reset: (messageId, actorUuid) => {
      const card = game.messages.get(messageId);
      const entry = requestOf(card)?.entries.find(e => (e.actorUuid === actorUuid) || (e.tokenUuid === actorUuid));
      return entry ? resetEntry(card, entry.id) : Promise.resolve();
    },
    /** The names of the hooks this module calls. */
    hooks: {...HOOKS},
    /** Check the module (GM). */
    runSelfTest,
    /** The windows and cards filled with made-up requests, nothing saved (translators, testing; see samples.mjs). */
    samples: () => sampleWindows(),
    /** Save the debug file of Sephral's modules (GM): about one chat message, or without an id the recent state. */
    saveDebugFile: messageId => saveDebugFile(messageId ?? null, {moduleId: MODULE_ID})
  };
});

/** Applying a fixed module language loads its file; the rest of "ready" waits for it. */
let languageReady = Promise.resolve();

Hooks.once("i18nInit", () => {
  languageReady = applyModuleLanguage(setting("uiLanguage"));
});

Hooks.once("setup", () => registerGmSettings());

Hooks.once("ready", async () => {
  await languageReady;
  for ( const message of game.messages ) rememberCard(message);
  // The chat log was drawn before "ready" and before the module strings were final
  redraw();
  refreshPrompt();
  noticeNewVersions();
  scheduleCatchUp();
});

/**
 * Hook "createChatMessage": cards reach the players, answers reach the active GM.
 * @param {ChatMessage} message
 */
function onCreate(message) {
  onCreateChatMessage(message);
  if ( !requestOf(message) ) return;
  rememberCard(message);
  noticeRefused(message);
  refreshPrompt({sound: true});
}

/**
 * Hook "updateChatMessage": results came in, or a roll that answers a card changed.
 * @param {ChatMessage} message
 */
function onUpdate(message) {
  onUpdateAnswer(message);
  if ( !requestOf(message) ) return;
  onUpdateChatMessage(message);
  refreshPrompt({sound: true});
}

/** Draw the cards and the windows again (language or look changed). */
function redraw() {
  for ( const element of document.querySelectorAll(".chat-message[data-message-id]") ) {
    const message = game.messages.get(element.dataset.messageId);
    if ( requestOf(message) ) renderCard(message, element);
  }
  for ( const id of ["srr-request", "srr-prompt"] ) {
    const app = foundry.applications.instances.get(id);
    if ( isShown(app) ) app.render();
  }
}

/**
 * Hook "getSceneControlButtons": the request window in the token controls (GM).
 * @param {Record<string, object>|object[]} controls
 */
function onGetSceneControlButtons(controls) {
  if ( !game.user?.isGM ) return;
  try {
    if ( !setting("sceneControl") ) return;
  } catch {}
  const tokens = controls?.tokens ?? (Array.isArray(controls) ? controls.find(c => c.name === "token") : null);
  if ( !tokens ) return;
  const tool = {
    name: TOOL,
    title: t("SRR.Request.title"),
    icon: "fa-solid fa-dice-d20",
    button: true,
    visible: true,
    onChange: () => openRequestWindow()
  };
  if ( Array.isArray(tokens.tools) ) tokens.tools.push({...tool, onClick: tool.onChange});
  else {
    tool.order = Object.keys(tokens.tools ?? {}).length;
    tokens.tools[TOOL] = tool;
  }
}
