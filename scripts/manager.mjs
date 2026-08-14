import { handleStatus, pendingRoll } from "./handlers.mjs";
import FoundrySettingsAdapter from "./FoundrySettingsAdapter.mjs";

const { DiceManager } = PixelsBLE;

/**
 * Convert a numeric die type to a denomination string for Foundry.
 * @param {number|null} dieType
 * @returns {string}
 */
function toDenomination(dieType) {
  if (dieType === null || dieType === 0) return "unknown";
  if (dieType === 100) return "d00";
  return `d${dieType}`;
}

/**
 * Convert the library's face value for d00 dice to Foundry's expected format.
 * Library emits 100 for face 0, but Foundry expects 0 for the "00" face.
 * @param {number} face
 * @param {number} dieType
 * @returns {number}
 */
function convertD00Face(face, dieType) {
  if (dieType === 100 && face === 100) return 0;
  return face;
}

// Track dice that have already shown a low battery warning this session
const lowBatteryWarned = new Set();

/**
 * A custom Map which contains information about the currently connected Pixels devices.
 * Wraps the @scooper4711/pixels-ble DiceManager internally.
 */
export default class PixelsManager extends Map {

  /** @type {DiceManager} */
  #diceManager;

  constructor() {
    super();
    const adapter = new FoundrySettingsAdapter();
    this.#diceManager = new DiceManager(adapter);
    this.#wireManagerEvents();
  }

  /* -------------------------------------------- */
  /*  Map Interface                               */
  /* -------------------------------------------- */

  get(k) {
    return super.get(String(k));
  }

  set(k, v) {
    super.set(String(k), v);
    return this;
  }

  delete(k) {
    return super.delete(String(k));
  }

  /* -------------------------------------------- */
  /*  Internal Event Wiring                       */
  /* -------------------------------------------- */

  #wireManagerEvents() {
    this.#diceManager.addEventListener("dieConnected", (pixel) => {
      this.#onPixelConnected(pixel);
    });

    this.#diceManager.addEventListener("dieDisconnected", (pixel) => {
      this.#onPixelDisconnected(pixel);
    });

    this.#diceManager.addEventListener("dieAdded", (pixel) => {
      this.#wirePixelRollEvent(pixel);
    });
  }

  #wirePixelRollEvent(pixel) {
    pixel.addEventListener("roll", ({ face, dieType }) => {
      const config = this.#findConfigBySystemId(pixel.systemId);
      if (!config) return;
      const denomination = toDenomination(dieType);
      const result = convertD00Face(face, dieType);
      pendingRoll({ denomination, name: pixel.name, pixelId: config.pixelId }, result);
    });

    // Update denomination when die type is identified and re-render to show current battery level
    pixel.addEventListener("battery", () => {
      const config = this.#findConfigBySystemId(pixel.systemId);
      if (!config) return;
      if (pixel.dieType) {
        const newDenomination = toDenomination(pixel.dieType);
        if (config.denomination !== newDenomination) {
          config.denomination = newDenomination;
        }
      }
      // Low battery warning (≤20%, once per die per session)
      if (pixel.batteryLevel !== null && pixel.batteryLevel <= 20 && !lowBatteryWarned.has(pixel.systemId)) {
        lowBatteryWarned.add(pixel.systemId);
        ui.notifications.error(game.i18n.format("PIXELS.ERRORS.LowBattery", { name: pixel.name, level: pixel.batteryLevel }));
      }
      pixelsDice.config?.render();
    });

    // Update signal strength on RSSI reports and re-render
    pixel.addEventListener("rssi", () => {
      pixelsDice.config?.render();
    });

    // Start periodic RSSI reporting (every 5 seconds)
    pixel.reportRssi(true, 5000).catch(() => {
      // Silently ignore — die may not support RSSI reporting
    });
  }

  #onPixelConnected(pixel) {
    const config = this.#findConfigBySystemId(pixel.systemId) || {};
    const denomination = toDenomination(pixel.dieType);

    // For brand-new connections, skip truly unsupported dice.
    // For reconnections (config already has a denomination), always proceed.
    if (!config.denomination && (denomination === "unknown" || denomination === "d6fudge")) return;

    Object.assign(config, {
      denomination: denomination !== "unknown" ? denomination : (config.denomination || "unknown"),
      name: pixel.name,
      pixelId: config.pixelId || pixel.systemId,
      systemId: pixel.systemId,
      pixel,
      active: true
    });
    this.set(config.pixelId, config);
    pixelsDice.config?.render();
  }

  #onPixelDisconnected(pixel) {
    const config = this.#findConfigBySystemId(pixel.systemId);
    if (config) {
      config.active = false;
      handleStatus(config, { connected: false });
    }
    pixelsDice.config?.render();
  }

  #findConfigBySystemId(systemId) {
    for (const config of this.values()) {
      if (config.systemId === systemId) return config;
    }
    return null;
  }

  /* -------------------------------------------- */
  /*  Pixels Management                           */
  /* -------------------------------------------- */

  /**
   * Reconnect all disconnected dice after system sleep by clearing stale GATT handles.
   * Follows the Chrome Web Bluetooth recommendation: disconnect() to clear dead state,
   * then connect() to re-establish fresh connections.
   * @returns {Promise<boolean>} Whether at least one die reconnected successfully.
   */
  async reconnectAfterSleep() {
    const disconnected = [...this.values()].filter(c => c.pixel && !c.active);
    if (!disconnected.length) return false;

    console.log(`Pixels | Attempting post-sleep reconnection for ${disconnected.length} dice`);

    const results = await Promise.allSettled(disconnected.map(async (config) => {
      const pixel = config.pixel;
      try {
        // Clear stale GATT state (Chrome recommendation for post-sleep recovery)
        if (pixel.device.gatt?.connected) {
          pixel.device.gatt.disconnect();
        }
        // Small delay to let the adapter reset
        await new Promise(r => setTimeout(r, 500));
        // Fresh connect (gatt.connect → service discovery → notifications)
        await pixel.connect();
        config.active = true;
        return true;
      } catch (err) {
        console.warn(`Pixels | Post-sleep reconnect failed for ${config.name}:`, err.message);
        return false;
      }
    }));

    pixelsDice.config?.render();
    return results.some(r => r.status === "fulfilled" && r.value === true);
  }

  /**
   * Try reconnecting to previously known Pixels devices.
   * @returns {Promise<boolean>}
   */
  async tryReconnect() {
    if (!this.size) return true;
    console.log("Pixels | Reconnecting to Pixels devices");
    try {
      await this.#diceManager.connectKnownDevices();
      return true;
    } catch (err) {
      console.warn("Pixels | Silent reconnection failed:", err.message);
      return false;
    }
  }

  /* -------------------------------------------- */

  /**
   * Request connection to a new Pixel device.
   * @returns {Promise<void>}
   */
  async request() {
    const pixel = await this.#diceManager.requestPixel();

    // Explicitly add to the Map — don't rely on dieConnected event
    // which may fire before dieType is available
    const existingConfig = this.#findConfigBySystemId(pixel.systemId);
    const config = existingConfig || {};
    Object.assign(config, {
      denomination: toDenomination(pixel.dieType) !== "unknown" ? toDenomination(pixel.dieType) : (config.denomination || "unknown"),
      name: pixel.name,
      pixelId: config.pixelId || pixel.systemId,
      systemId: pixel.systemId,
      pixel,
      active: true
    });
    this.set(config.pixelId, config);
    pixelsDice.config?.render();

    await pixel.blink({ r: 0xcc, g: 0x66, b: 0x00 });
  }

  /* -------------------------------------------- */

  /**
   * Reconnect to a specific known die by its pixel ID.
   * @param {string} id   The pixel ID of the die to reconnect.
   * @returns {Promise<void>}
   */
  async reconnectById(id) {
    const config = this.get(id);
    if (!config) throw new Error(`No known die with pixel ID: ${id}`);
    await this.#diceManager.reconnect(config.systemId);
  }

  /* -------------------------------------------- */

  /**
   * Disconnect a Pixel by its ID.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async disconnect(id) {
    const config = this.get(id);
    if (!config?.active || !config?.pixel) {
      this.delete(id);
      return;
    }
    await config.pixel.disconnect();
    config.active = false;
  }

  /* -------------------------------------------- */

  /**
   * Forget a Pixel entirely — disconnect, revoke Bluetooth permission, and remove.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async forget(id) {
    const config = this.get(id);
    if (!config) return;
    await this.#diceManager.forget(config.systemId);
    this.delete(id);
  }

  /* -------------------------------------------- */
  /*  Saving and Loading                          */
  /* -------------------------------------------- */

  /**
   * Convert the Map to an object for storage as a client setting.
   * @returns {object}
   */
  toObject() {
    const obj = {};
    for (const [k, { name, systemId, pixelId, denomination }] of this.entries()) {
      obj[k] = { name, systemId, pixelId, denomination };
    }
    return obj;
  }

  /* -------------------------------------------- */

  /**
   * Load and construct the PixelsManager from saved devices.
   * @returns {PixelsManager}
   */
  static fromSetting() {
    const devices = game.settings.get("pixels", "devices");
    const manager = new this();
    for (const [k, v] of Object.entries(devices)) {
      v.active = false;
      if (v.pixelId) manager.set(k, v);
    }
    return manager;
  }
}
