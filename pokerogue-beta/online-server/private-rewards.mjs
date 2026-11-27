// One ordered transaction at a time; browsing and unfinished players never block a purchase.
export class PrivateRewardRoom {
  constructor(key, seats, publish, fail, actionSeats = seats) {
    this.key = key;
    this.seats = seats;
    this.actionSeats = actionSeats;
    this.publish = publish;
    this.fail = fail;
    this.opened = new Set();
    this.pending = new Set();
    this.queue = [];
    this.sequence = 0;
    this.closed = false;
  }

  receive(seat, message) {
    if (this.closed || message.key !== this.key || !this.seats.includes(seat)) return;
    if (message.type === "reward-open") {
      this.opened.add(seat);
      if (this.opened.size === this.seats.length && !this.ready) {
        this.ready = true;
        this.send("reward-ready");
        this.next();
      }
      return;
    }
    if (!this.opened.has(seat)) return;
    if (message.type === "reward-action") {
      if (this.pending.has(seat)) return;
      if (!validRewardAction(message.action)) return this.fail("Invalid reward action.");
      const playerIndex = this.actionSeats.indexOf(seat);
      // Observers participate in every state check, but can only request the shared pause menu.
      if (playerIndex < 0 && (message.action.kind !== "pause" || message.action.revision !== 0)) {
        return this.fail("Observers cannot choose player rewards.");
      }
      this.pending.add(seat);
      this.queue.push({ playerIndex, seat, action: message.action });
      this.next();
      return;
    }
    const transaction = this.transaction;
    if (!transaction || message.sequence !== transaction.sequence) return;
    if (message.type === "reward-review" && !transaction.committed) {
      if (transaction.reviews.has(seat)) return;
      if (typeof message.accepted !== "boolean" || typeof message.digest !== "string" || message.digest.length > 128) {
        return this.fail("Invalid reward review.");
      }
      transaction.reviews.set(seat, { accepted: message.accepted, digest: message.digest });
      if (transaction.reviews.size !== this.seats.length) return;
      const reviews = [...transaction.reviews.values()];
      if (reviews.some(r => r.accepted !== reviews[0].accepted || r.digest !== reviews[0].digest)) {
        this.closed = true;
        return this.fail("Reward states disagree. Resume together from the last save.");
      }
      if (!reviews[0].accepted) return this.finish(false, false);
      transaction.committed = true;
      this.send("reward-commit", { sequence: transaction.sequence });
    } else if (message.type === "reward-applied" && transaction.committed) {
      if (typeof message.terminal !== "boolean" || typeof message.digest !== "string" || message.digest.length > 128)
        return;
      if (transaction.applied.has(seat)) return;
      transaction.applied.set(seat, { terminal: message.terminal, digest: message.digest });
      if (transaction.applied.size !== this.seats.length) return;
      const results = [...transaction.applied.values()];
      if (results.some(r => r.digest !== results[0].digest || r.terminal !== results[0].terminal)) {
        this.closed = true;
        return this.fail("Reward application disagreed. Resume together from the last save.");
      }
      this.finish(true, results[0].terminal);
    }
  }

  send(type, fields = {}) {
    this.publish({ type, key: this.key, ...fields });
  }

  next() {
    if (!this.ready || this.closed || this.transaction || !this.queue.length) return;
    const entry = this.queue.shift();
    this.transaction = {
      ...entry,
      sequence: ++this.sequence,
      reviews: new Map(),
      applied: new Map(),
      committed: false,
    };
    this.send("reward-propose", { sequence: this.sequence, playerIndex: entry.playerIndex, action: entry.action });
  }

  finish(accepted, terminal) {
    const transaction = this.transaction;
    this.pending.delete(transaction.seat);
    this.transaction = undefined;
    if (terminal) this.closed = true;
    this.send("reward-result", {
      sequence: transaction.sequence,
      playerIndex: transaction.playerIndex,
      accepted,
      terminal,
    });
    this.next();
  }
}

export function validRewardAction(action) {
  if (!action || typeof action !== "object" || Array.isArray(action)) return false;
  if (!Number.isSafeInteger(action.revision) || action.revision < 0 || action.revision > 100000) return false;
  if (action.kind === "trade-offer") {
    return Number.isInteger(action.targetOwner) && action.targetOwner >= 0 && action.targetOwner <= 2
      && Number.isSafeInteger(action.pokemonId) && action.pokemonId >= 0
      && Number.isSafeInteger(action.targetId) && action.targetId >= 0 && action.targetId !== action.pokemonId
      && [action.pokemonKey, action.targetKey].every(k => typeof k === "string" && /^\d{1,10}:\d{1,10}$/.test(k))
      && Object.keys(action).every(k => ["kind", "revision", "targetOwner", "pokemonId", "targetId", "pokemonKey", "targetKey"].includes(k));
  }
  if (action.kind === "trade-answer" || action.kind === "trade-cancel") {
    return typeof action.offerId === "string" && /^[0-2]:\d{1,6}$/.test(action.offerId)
      && (action.kind !== "trade-answer" || typeof action.accept === "boolean")
      && Object.keys(action).every(k => ["kind", "revision", "offerId", ...(action.kind === "trade-answer" ? ["accept"] : [])].includes(k));
  }
  if (["skip", "reroll", "lock", "handoff", "pause"].includes(action.kind)) {
    return Object.keys(action).every(k => ["kind", "revision"].includes(k));
  }
  if (["unsplice", "release"].includes(action.kind)) {
    return Number.isSafeInteger(action.pokemonId) && action.pokemonId >= 0
      && Object.keys(action).every(k => ["kind", "revision", "pokemonId"].includes(k));
  }
  if (action.kind === "alph-tile") {
    return Number.isSafeInteger(action.option) && action.option >= 0 && action.option < 64
      && Object.keys(action).every(k => ["kind", "revision", "option"].includes(k));
  }
  if (action.kind === "alph-spell") {
    return Array.isArray(action.characters) && action.characters.length > 0 && action.characters.length <= 48
      && action.characters.every(c => typeof c === "string" && /^(?:[A-Z]|QuestionMark|Exclamation|hyphen|blank)$/.test(c))
      && (action.passive === undefined || typeof action.passive === "boolean")
      && Object.keys(action).every(k => ["kind", "revision", "characters", "passive"].includes(k));
  }
  if (action.kind === "dowsing") {
    return ["EVOLUTION_ITEM", "RARE_EVOLUTION_ITEM", "RARE_FORM_CHANGE_ITEM", "FORM_CHANGE_ITEM", "Z_CRYSTAL"].includes(action.group)
      && (action.item === undefined || (Number.isSafeInteger(action.item) && action.item >= 0 && action.item <= 65535)
        || (typeof action.item === "string" && /^[a-z_]{1,64}$/.test(action.item)))
      && Object.keys(action).every(k => ["kind", "revision", "group", "item"].includes(k));
  }
  if (["manage-item", "bag-medicine", "bag-tm"].includes(action.kind)) {
    if (!Number.isSafeInteger(action.pokemonId) || action.pokemonId < 0) return false;
    const keys = ["kind", "revision", "pokemonId"];
    if (action.kind === "bag-tm") {
      if (!Number.isInteger(action.moveId) || action.moveId < 1 || action.moveId > 65535) return false;
      keys.push("moveId");
    } else if (action.kind === "bag-medicine") {
      if (typeof action.typeId !== "string" || !/^[A-Z0-9_]{1,64}$/.test(action.typeId)
        || (action.moveIndex !== undefined && (!Number.isInteger(action.moveIndex) || action.moveIndex < 0 || action.moveIndex > 3))) return false;
      keys.push("typeId", "moveIndex");
    } else {
      if (!["transfer", "discard", "deposit", "withdraw"].includes(action.operation)
        || !Array.isArray(action.items) || !action.items.length || action.items.length > 128) return false;
      if (action.operation === "transfer") {
        if (!Number.isSafeInteger(action.targetId) || action.targetId < 0 || action.targetId === action.pokemonId) return false;
      } else if (action.targetId !== undefined) return false;
      if (["deposit", "withdraw"].includes(action.operation) && action.items.length !== 1) return false;
      if (new Set(action.items.map(item => item?.index)).size !== action.items.length) return false;
      if (action.items.some(item => !item || typeof item !== "object" || Array.isArray(item)
        || !Number.isSafeInteger(item.index) || item.index < 0 || item.index > 10000
        || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000
        || typeof item.key !== "string" || !/^\d{1,10}:\d{1,10}$/.test(item.key)
        || Object.keys(item).some(key => !["index", "key", "quantity"].includes(key)))) return false;
      keys.push("operation", "items", "targetId");
    }
    return Object.keys(action).every(key => keys.includes(key));
  }
  if (action.kind === "pen-pal-form") {
    return Number.isSafeInteger(action.pokemonId) && action.pokemonId >= 0 && typeof action.reveal === "boolean"
      && Object.keys(action).every(key => ["kind", "revision", "pokemonId", "reveal"].includes(key));
  }
  if (["set-form-item", "select-form", "select-z-crystal"].includes(action.kind)) {
    if (!Number.isSafeInteger(action.pokemonId) || action.pokemonId < 0) return false;
    const keys = ["kind", "revision", "pokemonId"];
    if (action.kind === "select-z-crystal") {
      if (typeof action.crystal !== "string" || !/^[a-z_]{1,64}$/.test(action.crystal)) return false;
      keys.push("crystal");
    } else {
      if (!Number.isSafeInteger(action.item) || action.item < 0 || action.item > 65535) return false;
      keys.push("item");
      if (action.kind === "select-form") {
        if (!Number.isSafeInteger(action.formIndex) || action.formIndex < 0 || action.formIndex > 255) return false;
        keys.push("formIndex");
      } else {
        if (typeof action.active !== "boolean") return false;
        keys.push("active");
      }
    }
    return Object.keys(action).every(k => keys.includes(k));
  }
  if (action.kind === "release-fainted") {
    return Number.isSafeInteger(action.pokemonId) && action.pokemonId >= 0
      && Object.keys(action).every(k => ["kind", "revision", "pokemonId"].includes(k));
  }
  if (["swap-moves", "delete-move"].includes(action.kind)) {
    if (!Number.isSafeInteger(action.pokemonId) || action.pokemonId < 0
      || typeof action.movesKey !== "string" || !/^\d{1,10}:\d{1,10}$/.test(action.movesKey)
      || !Number.isInteger(action.from) || action.from < 0 || action.from > 3) return false;
    const keys = ["kind", "revision", "pokemonId", "movesKey", "from"];
    if (action.kind === "swap-moves") {
      if (!Number.isInteger(action.to) || action.to < 0 || action.to > 3 || action.to === action.from) return false;
      keys.push("to");
    }
    return Object.keys(action).every(k => keys.includes(k));
  }
  if (["rename", "set-evolution-paused"].includes(action.kind)) {
    if (!Number.isSafeInteger(action.pokemonId) || action.pokemonId < 0) return false;
    const keys = ["kind", "revision", "pokemonId"];
    if (action.kind === "rename") {
      if (typeof action.nickname !== "string" || action.nickname.length > 80) return false;
      const text = Buffer.from(action.nickname, "base64").toString("utf8");
      if (text.length > 20 || text.trim() !== text || /[\x00-\x1f\x7f]/.test(text)
        || Buffer.from(text, "utf8").toString("base64") !== action.nickname) return false;
      keys.push("nickname");
    } else {
      if (typeof action.paused !== "boolean") return false;
      keys.push("paused");
    }
    return Object.keys(action).every(k => keys.includes(k));
  }
  if (["progress", "learn", "evolve"].includes(action.kind)) {
    if (!Number.isSafeInteger(action.pokemonId) || action.pokemonId < 0) return false;
    const keys = ["kind", "revision", "pokemonId"];
    if (action.kind === "learn") {
      if (!Number.isInteger(action.moveIndex) || action.moveIndex < 0 || action.moveIndex > 4) return false;
      keys.push("moveIndex");
    } else if (action.kind === "evolve") {
      if (typeof action.evolve !== "boolean" || typeof action.pause !== "boolean" || (action.evolve && action.pause)) return false;
      keys.push("evolve", "pause");
    }
    return Object.keys(action).every(k => keys.includes(k));
  }
  return (
    ["pick", "buy"].includes(action.kind)
    && Number.isSafeInteger(action.option)
    && action.option >= 0
    && action.option < 100
    && (action.pokemonId === undefined || (Number.isSafeInteger(action.pokemonId) && action.pokemonId >= 0))
    && (action.moveIndex === undefined
      || (Number.isSafeInteger(action.moveIndex) && action.moveIndex >= 0 && action.moveIndex < 4))
    && (action.bag === undefined || action.bag === true)
    && (action.targetOwner === undefined || (Number.isInteger(action.targetOwner) && action.targetOwner >= 0
      && action.targetOwner <= 2 && action.pokemonId !== undefined && action.bag === undefined
      && action.moveIndex === undefined && action.rememberMoveId === undefined && action.fusion === undefined))
    && (action.rememberMoveId === undefined
      || (Number.isSafeInteger(action.rememberMoveId) && action.rememberMoveId > 0 && action.rememberMoveId <= 65535
        && action.pokemonId !== undefined && action.moveIndex === undefined && action.bag === undefined))
    && (action.fusion === undefined || (validFusionPayload(action.fusion) && action.pokemonId !== undefined
      && action.fusion.donorId !== action.pokemonId && action.bag === undefined
      && action.moveIndex === undefined && action.rememberMoveId === undefined))
    && Object.keys(action).every(k => ["kind", "revision", "option", "pokemonId", "moveIndex", "rememberMoveId", "bag", "fusion", "targetOwner"].includes(k))
  );
}

function validFusionPayload(fusion) {
  if (!fusion || typeof fusion !== "object" || Array.isArray(fusion)
    || Object.keys(fusion).length !== 2 || !Number.isSafeInteger(fusion.donorId) || fusion.donorId < 0) return false;
  const c = fusion.choices;
  return !!c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).length === 8
    && Object.keys(c).every(k => ["statPrimary", "bodyTypeSlot", "donorTypeSlot", "teraSource", "abilitySource", "natureMode", "passiveSource", "moves"].includes(k))
    && [c.statPrimary, c.teraSource, c.abilitySource, c.passiveSource].every(v => v === "body" || v === "donor")
    && [c.bodyTypeSlot, c.donorTypeSlot].every(v => v === 0 || v === 1)
    && ["body", "donor", "mixed"].includes(c.natureMode)
    && Array.isArray(c.moves) && c.moves.length <= 4
    && c.moves.every(v => v === null || (Number.isSafeInteger(v) && v > 0 && v <= 65535));
}
