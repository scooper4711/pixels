"use strict";
var PixelsBLE = (() => {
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

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    DiceManager: () => DiceManager,
    EventEmitter: () => EventEmitter,
    Pixel: () => Pixel,
    attemptReconnection: () => attemptReconnection,
    convertFaceValue: () => convertFaceValue,
    getStrategy: () => getStrategy,
    resetStrategy: () => resetStrategy,
    startMonitoring: () => startMonitoring,
    stopMonitoring: () => stopMonitoring
  });

  // src/EventEmitter.ts
  var EventEmitter = class {
    constructor() {
      this.listeners = /* @__PURE__ */ new Map();
    }
    addEventListener(event, listener) {
      if (!this.listeners.has(event)) {
        this.listeners.set(event, /* @__PURE__ */ new Set());
      }
      this.listeners.get(event).add(listener);
    }
    removeEventListener(event, listener) {
      this.listeners.get(event)?.delete(listener);
    }
    emit(event, data) {
      this.listeners.get(event)?.forEach((listener) => listener(data));
    }
  };

  // src/ble/constants.ts
  var PIXELS_SERVICE_UUID = "a6b90001-7a5a-43f2-a962-350c8edc9b5b";
  var PIXELS_NOTIFY_CHARACTERISTIC = "a6b90002-7a5a-43f2-a962-350c8edc9b5b";
  var PIXELS_WRITE_CHARACTERISTIC = "a6b90003-7a5a-43f2-a962-350c8edc9b5b";
  var PIXELS_LEGACY_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
  var PIXELS_LEGACY_NOTIFY_CHARACTERISTIC = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
  var PIXELS_LEGACY_WRITE_CHARACTERISTIC = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
  var MESSAGE_TYPE_I_AM_A_DIE = 2;
  var MESSAGE_TYPE_ROLL_STATE = 3;
  var MESSAGE_TYPE_BATTERY_LEVEL = 34;
  var MESSAGE_TYPE_RSSI = 36;
  var MESSAGE_TYPE_WHO_ARE_YOU = 1;
  var MESSAGE_TYPE_REQUEST_BATTERY_LEVEL = 33;
  var MESSAGE_TYPE_BLINK = 29;
  var MESSAGE_TYPE_REQUEST_RSSI = 35;
  var FACE_MASK_ALL = 4294967295;
  var DIE_TYPE_FACES = {
    0: 0,
    // Unknown
    1: 4,
    // D4
    2: 6,
    // D6
    3: 8,
    // D8
    4: 10,
    // D10
    5: 100,
    // D00 (percentile)
    6: 12,
    // D12
    7: 20,
    // D20
    8: 6,
    // D6 Pipped
    9: 6
    // D6 Fudge
  };
  var ROLL_EVENT_SETTLED = 1;

  // src/ble/protocol.ts
  function parseIAmADie(data) {
    const dieTypeEnum = data.getUint8(3);
    const dieType = DIE_TYPE_FACES[dieTypeEnum] ?? 0;
    const batteryLevel = data.byteLength >= 21 ? data.getUint8(20) : null;
    return { dieType, batteryLevel };
  }
  function parseRollState(data) {
    const event = data.getUint8(1);
    const faceIndex = data.getUint8(2);
    return { event, faceIndex };
  }
  function parseBatteryLevel(data) {
    const level = data.getUint8(1);
    return { level };
  }
  function parseRssi(data) {
    const rssi = data.getInt8(1);
    return { rssi };
  }
  function parseMessage(data) {
    const messageType = data.getUint8(0);
    switch (messageType) {
      case MESSAGE_TYPE_I_AM_A_DIE: {
        const { dieType, batteryLevel } = parseIAmADie(data);
        return { type: "iAmADie", dieType, batteryLevel };
      }
      case MESSAGE_TYPE_ROLL_STATE: {
        const { event, faceIndex } = parseRollState(data);
        return { type: "rollState", event, faceIndex };
      }
      case MESSAGE_TYPE_BATTERY_LEVEL: {
        const { level } = parseBatteryLevel(data);
        return { type: "batteryLevel", level };
      }
      case MESSAGE_TYPE_RSSI: {
        const { rssi } = parseRssi(data);
        return { type: "rssi", rssi };
      }
      default:
        return { type: "unknown", messageType };
    }
  }
  function convertFaceValue(faceIndex, dieType) {
    if (dieType === 100) {
      return faceIndex === 0 ? 100 : faceIndex * 10;
    }
    if (dieType === 10) {
      return faceIndex === 0 ? 10 : faceIndex;
    }
    return faceIndex + 1;
  }
  function serializeWhoAreYou() {
    return new Uint8Array([MESSAGE_TYPE_WHO_ARE_YOU]);
  }
  function serializeRequestBatteryLevel() {
    return new Uint8Array([MESSAGE_TYPE_REQUEST_BATTERY_LEVEL]);
  }
  function serializeBlink(color, count, duration) {
    const buffer = new ArrayBuffer(14);
    const view = new DataView(buffer);
    view.setUint8(0, MESSAGE_TYPE_BLINK);
    view.setUint8(1, count);
    view.setUint16(2, duration, true);
    view.setUint32(4, color, true);
    view.setUint32(8, FACE_MASK_ALL, true);
    view.setUint8(12, 128);
    view.setUint8(13, 1);
    return new Uint8Array(buffer);
  }
  function serializeRequestRssi(enabled, intervalMs) {
    const buffer = new ArrayBuffer(4);
    const view = new DataView(buffer);
    view.setUint8(0, MESSAGE_TYPE_REQUEST_RSSI);
    view.setUint8(1, enabled ? 2 : 0);
    view.setUint16(2, intervalMs, true);
    return new Uint8Array(buffer);
  }

  // src/Pixel.ts
  var SERVICE_PAIRS = [
    {
      service: PIXELS_SERVICE_UUID,
      notify: PIXELS_NOTIFY_CHARACTERISTIC,
      write: PIXELS_WRITE_CHARACTERISTIC
    },
    {
      service: PIXELS_LEGACY_SERVICE_UUID,
      notify: PIXELS_LEGACY_NOTIFY_CHARACTERISTIC,
      write: PIXELS_LEGACY_WRITE_CHARACTERISTIC
    }
  ];
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  var MONITOR_INTERVAL_MS = 3e4;
  var BATTERY_POLL_INTERVAL = 10;
  var Pixel = class extends EventEmitter {
    constructor(device, knownInfo) {
      super();
      this.batteryLevel = null;
      this.rssi = null;
      this.isConnected = false;
      this.server = null;
      this.notifyCharacteristic = null;
      this.writeCharacteristic = null;
      this.monitorInterval = null;
      this.hasMoved = false;
      this.batteryPollCounter = 0;
      this.handleNotification = (event) => {
        const characteristic = event.target;
        const data = characteristic.value;
        if (!data) return;
        this.processNotification(data);
      };
      this._device = device;
      this.systemId = device.id;
      this.name = knownInfo?.name ?? device.name ?? "Unknown Pixel";
      this.dieType = knownInfo?.dieType ?? null;
    }
    get device() {
      return this._device;
    }
    async connect(timeoutMs) {
      const gatt = this._device.gatt;
      if (!gatt) {
        throw new Error("Device does not support GATT");
      }
      const connectPromise = gatt.connect();
      const server = timeoutMs ? await withTimeout(connectPromise, timeoutMs) : await connectPromise;
      this.server = server;
      await sleep(500);
      const { notifyChar, writeChar } = await this.discoverCharacteristics(server);
      this.notifyCharacteristic = notifyChar;
      this.writeCharacteristic = writeChar;
      await notifyChar.startNotifications();
      notifyChar.addEventListener("characteristicvaluechanged", this.handleNotification);
      const whoAreYou = serializeWhoAreYou();
      await this.writeCharacteristic.writeValueWithoutResponse(
        toArrayBuffer(whoAreYou)
      );
      this.isConnected = true;
      this.emit("status", { connected: true });
    }
    async disconnect() {
      if (this.notifyCharacteristic) {
        this.notifyCharacteristic.removeEventListener(
          "characteristicvaluechanged",
          this.handleNotification
        );
        this.notifyCharacteristic = null;
      }
      this.stopConnectionMonitoring();
      if (this._device.gatt?.connected) {
        this._device.gatt.disconnect();
      }
      this.server = null;
      this.writeCharacteristic = null;
      this.isConnected = false;
      this.emit("status", { connected: false });
    }
    async blink(color) {
      if (!this.writeCharacteristic) {
        throw new Error("Not connected \u2014 cannot send blink command");
      }
      const colorInt = color.r << 16 | color.g << 8 | color.b;
      const data = serializeBlink(colorInt, 1, 1e3);
      await this.writeCharacteristic.writeValueWithoutResponse(
        toArrayBuffer(data)
      );
    }
    async reportRssi(enabled, intervalMs = 5e3) {
      if (!this.writeCharacteristic) {
        throw new Error("Not connected \u2014 cannot send RSSI request");
      }
      const data = serializeRequestRssi(enabled, intervalMs);
      await this.writeCharacteristic.writeValueWithoutResponse(
        toArrayBuffer(data)
      );
    }
    startConnectionMonitoring() {
      if (this.monitorInterval) return;
      this.batteryPollCounter = 0;
      this.monitorInterval = setInterval(() => {
        this.checkConnection();
      }, MONITOR_INTERVAL_MS);
    }
    stopConnectionMonitoring() {
      if (this.monitorInterval) {
        clearInterval(this.monitorInterval);
        this.monitorInterval = null;
      }
    }
    checkConnection() {
      if (!this._device.gatt?.connected) {
        this.isConnected = false;
        this.emit("status", { connected: false });
        this.stopConnectionMonitoring();
        return;
      }
      this.batteryPollCounter++;
      if (this.batteryPollCounter >= BATTERY_POLL_INTERVAL) {
        this.batteryPollCounter = 0;
        this.requestBatteryLevel();
      }
    }
    requestBatteryLevel() {
      if (!this.writeCharacteristic) return;
      const batteryCmd = serializeRequestBatteryLevel();
      this.writeCharacteristic.writeValueWithoutResponse(toArrayBuffer(batteryCmd)).catch(() => {
      });
    }
    async discoverCharacteristics(server) {
      for (const pair of SERVICE_PAIRS) {
        try {
          const service = await server.getPrimaryService(pair.service);
          const notifyChar = await service.getCharacteristic(pair.notify);
          const writeChar = await service.getCharacteristic(pair.write);
          return { notifyChar, writeChar };
        } catch {
        }
      }
      for (const pair of SERVICE_PAIRS) {
        try {
          const service = await server.getPrimaryService(pair.service);
          const characteristics = await service.getCharacteristics();
          const notifyChar = characteristics.find(
            (c) => c.properties.notify
          );
          const writeChar = characteristics.find(
            (c) => c.properties.write || c.properties.writeWithoutResponse
          );
          if (notifyChar && writeChar) {
            return { notifyChar, writeChar };
          }
        } catch {
        }
      }
      throw new Error("No compatible Pixels service found on device");
    }
    processNotification(data) {
      const message = parseMessage(data);
      switch (message.type) {
        case "iAmADie":
          this.dieType = message.dieType;
          if (message.batteryLevel !== null) {
            this.batteryLevel = message.batteryLevel;
            this.emit("battery", { level: message.batteryLevel });
          }
          break;
        case "rollState":
          this.handleRollState(message.event, message.faceIndex);
          break;
        case "batteryLevel":
          this.batteryLevel = message.level;
          this.emit("battery", { level: message.level });
          break;
        case "rssi":
          this.rssi = message.rssi;
          this.emit("rssi", { rssi: message.rssi });
          break;
      }
    }
    handleRollState(event, faceIndex) {
      if (event !== ROLL_EVENT_SETTLED && !this.hasMoved) {
        this.hasMoved = true;
        return;
      }
      if (event === ROLL_EVENT_SETTLED && this.hasMoved) {
        this.hasMoved = false;
        const dieType = this.dieType ?? 0;
        const face = convertFaceValue(faceIndex, dieType);
        this.emit("roll", { face, dieType });
      }
    }
  };
  function withTimeout(promise, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Connection timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      promise.then((value) => {
        clearTimeout(timer);
        resolve(value);
      }).catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }
  function toArrayBuffer(bytes) {
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    return buffer;
  }

  // src/reconnection/strategy.ts
  var WATCH_TIMEOUT_MS = 1e4;
  var STALE_DISCONNECT_DELAY_MS = 1e3;
  var BACKOFF_DELAYS_MS = [5e3, 1e4, 2e4, 4e4, 6e4];
  var strategy = "unknown";
  var reconnectAttempts = /* @__PURE__ */ new WeakMap();
  function getStrategy() {
    return strategy;
  }
  function resetStrategy() {
    strategy = "unknown";
  }
  async function attemptReconnection(device, pixel) {
    if (strategy === "watch") {
      try {
        await attemptWatchReconnection(device, pixel);
      } catch {
        await attemptPollReconnection(device, pixel);
      }
      return;
    }
    if (strategy === "poll") {
      await attemptPollReconnection(device, pixel);
      return;
    }
    try {
      await attemptWatchReconnection(device, pixel);
      strategy = "watch";
    } catch {
      strategy = "poll";
      await attemptPollReconnection(device, pixel);
    }
  }
  async function attemptWatchReconnection(device, pixel) {
    const controller = new AbortController();
    const { signal } = controller;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        controller.abort();
        device.removeEventListener("advertisementreceived", onAdvertisement);
        reject(new Error("Watch reconnection timed out"));
      }, WATCH_TIMEOUT_MS);
      const onAdvertisement = () => {
        clearTimeout(timeout);
        controller.abort();
        device.removeEventListener("advertisementreceived", onAdvertisement);
        performGattReconnection(device, pixel).then(resolve).catch(reject);
      };
      device.addEventListener("advertisementreceived", onAdvertisement);
      device.watchAdvertisements({ signal }).catch((error) => {
        clearTimeout(timeout);
        device.removeEventListener("advertisementreceived", onAdvertisement);
        reject(error);
      });
    });
  }
  async function attemptPollReconnection(device, pixel) {
    const maxAttempts = BACKOFF_DELAYS_MS.length;
    let attempt = reconnectAttempts.get(device) ?? 0;
    while (attempt < maxAttempts) {
      try {
        await performGattReconnection(device, pixel);
        reconnectAttempts.set(device, 0);
        return;
      } catch {
        const delay = BACKOFF_DELAYS_MS[attempt] ?? BACKOFF_DELAYS_MS[maxAttempts - 1];
        attempt++;
        reconnectAttempts.set(device, attempt);
        await sleep2(delay);
      }
    }
    reconnectAttempts.set(device, 0);
    throw new Error(
      `Poll reconnection failed after ${maxAttempts} attempts`
    );
  }
  async function performGattReconnection(device, pixel) {
    if (device.gatt?.connected) {
      device.gatt.disconnect();
      await sleep2(STALE_DISCONNECT_DELAY_MS);
    }
    await pixel.connect();
    pixel.startConnectionMonitoring();
  }
  function sleep2(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // src/reconnection/monitor.ts
  var RECONNECT_DEBOUNCE_MS = 5e3;
  var listeners = /* @__PURE__ */ new WeakMap();
  function startMonitoring(pixel) {
    if (listeners.has(pixel)) return;
    const listener = ({ connected }) => {
      if (!connected && pixel.device.gatt) {
        setTimeout(() => {
          attemptReconnection(pixel.device, pixel).catch(() => {
          });
        }, RECONNECT_DEBOUNCE_MS);
      }
    };
    listeners.set(pixel, listener);
    pixel.addEventListener("status", listener);
    pixel.startConnectionMonitoring();
  }
  function stopMonitoring(pixel) {
    const listener = listeners.get(pixel);
    if (listener) {
      pixel.removeEventListener("status", listener);
      listeners.delete(pixel);
    }
    pixel.stopConnectionMonitoring();
  }

  // src/DiceManager.ts
  var DiceManager = class extends EventEmitter {
    constructor(storage) {
      super();
      this.diceMap = /* @__PURE__ */ new Map();
      this.storage = storage;
    }
    get dice() {
      return this.diceMap;
    }
    get connectedDice() {
      return [...this.diceMap.values()].filter((pixel) => pixel.isConnected);
    }
    getPixel(systemId) {
      return this.diceMap.get(systemId);
    }
    async requestPixel() {
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { services: [PIXELS_SERVICE_UUID] },
          { services: [PIXELS_LEGACY_SERVICE_UUID] },
          { namePrefix: "Pixel" }
        ],
        optionalServices: [PIXELS_SERVICE_UUID, PIXELS_LEGACY_SERVICE_UUID]
      });
      const existing = this.diceMap.get(device.id);
      if (existing) {
        if (!existing.isConnected) {
          await existing.connect();
          startMonitoring(existing);
        }
        return existing;
      }
      const pixel = new Pixel(device);
      await pixel.connect();
      startMonitoring(pixel);
      this.wirePixelEvents(pixel);
      this.diceMap.set(pixel.systemId, pixel);
      this.emit("dieAdded", pixel);
      await this.persistDice();
      return pixel;
    }
    async connectKnownDevices() {
      const devices = await navigator.bluetooth.getDevices();
      for (const device of devices) {
        if (this.diceMap.get(device.id)?.isConnected) {
          continue;
        }
        this.watchForAdvertisement(device);
      }
    }
    async reconnect(systemId) {
      const pixel = this.diceMap.get(systemId);
      if (!pixel) {
        throw new Error(`No known die with systemId: ${systemId}`);
      }
      await attemptReconnection(pixel.device, pixel);
    }
    async forget(systemId) {
      const pixel = this.diceMap.get(systemId);
      if (!pixel) {
        return;
      }
      if (pixel.isConnected) {
        await pixel.disconnect();
      }
      stopMonitoring(pixel);
      if (typeof pixel.device.forget === "function") {
        await pixel.device.forget();
      }
      this.diceMap.delete(systemId);
      this.emit("dieRemoved", pixel);
      const existing = await this.storage.load();
      const filtered = existing.filter((die) => die.systemId !== systemId);
      await this.storage.save(filtered);
    }
    wirePixelEvents(pixel) {
      pixel.addEventListener("battery", ({ level }) => {
        this.emit("dieBatteryUpdate", { pixel, level });
      });
      pixel.addEventListener("status", ({ connected }) => {
        if (connected) {
          this.emit("dieConnected", pixel);
        } else {
          this.emit("dieDisconnected", pixel);
        }
      });
    }
    watchForAdvertisement(device) {
      const controller = new AbortController();
      const onAdvertisement = () => {
        controller.abort();
        device.removeEventListener("advertisementreceived", onAdvertisement);
        this.connectDevice(device).catch(() => {
        });
      };
      device.addEventListener("advertisementreceived", onAdvertisement);
      device.watchAdvertisements({ signal: controller.signal }).catch(() => {
      });
    }
    async connectDevice(device) {
      let pixel = this.diceMap.get(device.id);
      const isNew = !pixel;
      if (!pixel) {
        pixel = new Pixel(device);
        this.wirePixelEvents(pixel);
        this.diceMap.set(pixel.systemId, pixel);
      }
      await pixel.connect();
      startMonitoring(pixel);
      if (isNew) {
        this.emit("dieAdded", pixel);
        await this.persistDice();
      }
    }
    async persistDice() {
      const existing = await this.storage.load();
      const mergedById = new Map(existing.map((die) => [die.systemId, die]));
      const mergedByName = new Map(existing.map((die) => [die.name, die]));
      for (const pixel of this.diceMap.values()) {
        const entry = {
          name: pixel.name,
          systemId: pixel.systemId,
          dieType: pixel.dieType,
          lastConnected: Date.now()
        };
        const existingByName = mergedByName.get(pixel.name);
        if (existingByName && existingByName.systemId !== pixel.systemId) {
          mergedById.delete(existingByName.systemId);
        }
        mergedById.set(pixel.systemId, entry);
        mergedByName.set(pixel.name, entry);
      }
      await this.storage.save([...mergedById.values()]);
    }
  };
  return __toCommonJS(index_exports);
})();
//# sourceMappingURL=index.global.js.map