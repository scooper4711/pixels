/**
 * Bridges Foundry VTT's game.settings storage with the StorageAdapter interface
 * expected by @scooper4711/pixels-ble's DiceManager.
 */
export default class FoundrySettingsAdapter {

  /**
   * Convert a denomination string to a numeric die type.
   * @param {string} denomination  e.g. "d20", "d6", "d00"
   * @returns {number|null}
   */
  static denominationToNumber(denomination) {
    if (!denomination) return null;
    if (denomination === "d00") return 100;
    const num = parseInt(denomination.replace("d", ""), 10);
    return isNaN(num) ? null : num;
  }

  /**
   * Convert a numeric die type to a denomination string.
   * @param {number|null} dieType
   * @returns {string}
   */
  static numberToDenomination(dieType) {
    if (dieType === null || dieType === 0) return "unknown";
    if (dieType === 100) return "d00";
    return `d${dieType}`;
  }

  /** @returns {Promise<KnownDie[]>} */
  async load() {
    const devices = game.settings.get("pixels", "devices");
    return Object.values(devices).map(entry => ({
      name: entry.name,
      systemId: entry.systemId || entry.pixelId,
      dieType: FoundrySettingsAdapter.denominationToNumber(entry.denomination),
      lastConnected: Date.now()
    }));
  }

  /** @param {KnownDie[]} dice */
  async save(dice) {
    const obj = {};
    for (const die of dice) {
      obj[die.systemId] = {
        name: die.name,
        systemId: die.systemId,
        pixelId: die.systemId,
        denomination: FoundrySettingsAdapter.numberToDenomination(die.dieType)
      };
    }
    await game.settings.set("pixels", "devices", obj);
  }
}
