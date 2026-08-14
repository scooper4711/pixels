const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Determine the number of signal bars based on RSSI dBm value.
 * @param {number|null} rssi  RSSI value in dBm or null if unavailable.
 * @returns {number}  Number of active bars (1-4).
 */
function getSignalBars(rssi) {
  if (rssi === null || rssi === undefined) return 0;
  if (rssi >= -65) return 4;
  if (rssi >= -75) return 3;
  if (rssi >= -85) return 2;
  return 1;
}

/**
 * Determine the CSS class for signal strength color coding.
 * @param {number|null} rssi  RSSI value in dBm or null if unavailable.
 * @returns {string}  CSS class name.
 */
function getSignalClass(rssi) {
  if (rssi === null || rssi === undefined) return "";
  if (rssi >= -75) return "signal-good";
  if (rssi >= -85) return "signal-fair";
  return "signal-poor";
}

/**
 * Determine the CSS class for battery color coding.
 * @param {number|null} level  Battery percentage (0-100) or null if unavailable.
 * @returns {string}  CSS class name.
 */
function getBatteryClass(level) {
  if (level === null || level === undefined) return "";
  if (level > 50) return "battery-high";
  if (level > 20) return "battery-medium";
  return "battery-low";
}

/**
 * Determine the Font Awesome battery icon based on level.
 * @param {number|null} level  Battery percentage (0-100) or null if unavailable.
 * @returns {string}  Font Awesome icon class.
 */
function getBatteryIcon(level) {
  if (level === null || level === undefined) return "fa-battery-full";
  if (level > 75) return "fa-battery-full";
  if (level > 50) return "fa-battery-three-quarters";
  if (level > 25) return "fa-battery-half";
  if (level > 10) return "fa-battery-quarter";
  return "fa-battery-empty";
}

/**
 * An application used for configuration of Pixels dice.
 * Displays a unified list of known dice with connection status indicators,
 * per-die reconnect buttons, and forget functionality.
 */
export default class PixelsConfiguration extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options) {
    super(options);
    pixelsDice.config = this;
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "pixels-configuration",
    classes: ["pixels"],
    tag: "form",
    window: {
      title: "PIXELS.CONFIG.Title"
    },
    position: {
      width: 360,
      height: "auto"
    },
    actions: {
      forgetPixel: PixelsConfiguration.#onForgetPixel,
      reconnectPixel: PixelsConfiguration.#onReconnectPixel,
      requestPixel: PixelsConfiguration.#onRequestPixel,
      blinkPixel: PixelsConfiguration.#onBlinkPixel
    }
  };

  /** @override */
  static PARTS = {
    config: {
      template: "modules/pixels/templates/pixels-config.hbs"
    }
  };

  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const devices = [];
    for ( const config of pixelsDice.PIXELS.values() ) {
      const icon = config.denomination === "d00" ? "fa-percent" : `fa-dice-${config.denomination}`;
      const battery = config.active ? config.pixel?.batteryLevel : null;
      const rssi = config.active ? config.pixel?.rssi : null;
      devices.push({
        cssClass: config.active ? "active" : "inactive",
        disconnectTooltip: config.active ? "Disconnect" : "Forget",
        name: config.name,
        pixelId: config.pixelId,
        denomination: config.denomination,
        denominationIcon: `fa-solid ${icon}`,
        active: config.active,
        battery: battery,
        batteryClass: getBatteryClass(battery),
        batteryIcon: getBatteryIcon(battery),
        rssi: rssi,
        signalBars: getSignalBars(rssi),
        signalClass: getSignalClass(rssi)
      });
    }
    const denomOrder = { d4: 0, d6: 1, d8: 2, d10: 3, d00: 3, d12: 4, d20: 5 };
    devices.sort((a, b) => {
      if ( a.active !== b.active ) return a.active ? -1 : 1;
      const aOrder = denomOrder[a.denomination] ?? 99;
      const bOrder = denomOrder[b.denomination] ?? 99;
      if ( aOrder !== bOrder ) return aOrder - bOrder;
      return a.name.localeCompare(b.name);
    });
    return {
      devices,
      hasDevices: devices.length > 0,
      connectedCount: devices.filter(d => d.active).length,
      totalCount: devices.length
    };
  }

  /* -------------------------------------------- */

  /**
   * Forget a Pixels die, removing it from the known set entirely.
   * @param {PointerEvent} event    The originating click event.
   * @param {HTMLElement} target    The action target.
   */
  static async #onForgetPixel(event, target) {
    const { pixelId } = target.closest(".pixel").dataset;
    const config = pixelsDice.PIXELS.get(pixelId);

    if ( config?.active ) {
      // Connected: just disconnect but keep in the known list
      await pixelsDice.PIXELS.disconnect(pixelId);
    } else {
      // Disconnected: forget entirely (un-pair and remove)
      await pixelsDice.PIXELS.forget(pixelId);
    }
    this.render();
  }

  /* -------------------------------------------- */

  /**
   * Reconnect to a specific known die using a filtered Bluetooth dialog.
   * The browser's device chooser will only show the die matching this name.
   * @param {PointerEvent} event    The originating click event.
   * @param {HTMLElement} target    The action target.
   */
  static async #onReconnectPixel(event, target) {
    const pixelElement = target.closest(".pixel");
    const { pixelId } = pixelElement.dataset;
    target.disabled = true;
    const icon = target.querySelector("i");
    icon.className = "fa-solid fa-spinner fa-spin";
    try {
      await pixelsDice.PIXELS.reconnectById(pixelId);
    } catch(err) {
      if ( err.name !== "NotFoundError" ) {
        ui.notifications.error("PIXELS.ERRORS.ReconnectFailed", { localize: true });
        console.error(err);
      }
    }
    this.render();
  }

  /* -------------------------------------------- */

  /**
   * Request connection to a brand new Pixel die.
   * @param {PointerEvent} event    The originating click event.
   * @param {HTMLElement} target    The action target.
   */
  static async #onRequestPixel(event, target) {
    target.disabled = true;
    const icon = target.querySelector("i");
    icon.className = "fa-solid fa-spinner fa-spin";
    try {
      await pixelsDice.PIXELS.request();
    } catch(err) {
      if ( err.name !== "NotFoundError" ) {
        ui.notifications.error("PIXELS.ERRORS.ConnectFailed", { localize: true });
        console.error(err);
      }
    }
    this.render();
  }

  /* -------------------------------------------- */

  /**
   * Blink a connected Pixel die to identify it physically.
   * @param {PointerEvent} event    The originating click event.
   * @param {HTMLElement} target    The action target.
   */
  static async #onBlinkPixel(event, target) {
    const { pixelId } = target.closest(".pixel").dataset;
    const config = pixelsDice.PIXELS.get(pixelId);
    if ( config?.active && config?.pixel ) {
      await config.pixel.blink({r: 0xcc, g: 0x66, b: 0x00});
    }
  }
}
