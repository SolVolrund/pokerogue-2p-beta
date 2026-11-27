import assert from "node:assert/strict";
import { test } from "node:test";
import { PrivateRewardRoom, validRewardAction } from "./private-rewards.mjs";

for (const players of [["p1", "p2"], ["p1", "p2", "p3"]]) test(`EP observes ${players.length}-player rewards and holds both barriers`, () => {
  const messages = [], failures = [];
  const seats = [...players, "ep"], key = "reward:observer";
  const room = new PrivateRewardRoom(key, seats, m => messages.push(m), m => failures.push(m), players);
  const send = (seat, type, fields = {}) => room.receive(seat, { type, key, ...fields });
  for (const seat of players) send(seat, "reward-open");
  assert.equal(messages.length, 0);
  send("ep", "reward-open");
  assert.equal(messages.at(-1).type, "reward-ready");
  send(players.at(-1), "reward-action", { action: { kind: "skip", revision: 0 } });
  assert.equal(messages.at(-1).playerIndex, players.length - 1);
  for (const seat of players) send(seat, "reward-review", { sequence: 1, accepted: true, digest: "before" });
  assert.equal(messages.at(-1).type, "reward-propose");
  send("ep", "reward-review", { sequence: 1, accepted: true, digest: "before" });
  assert.equal(messages.at(-1).type, "reward-commit");
  for (const seat of players) send(seat, "reward-applied", { sequence: 1, terminal: false, digest: "after" });
  assert.equal(messages.at(-1).type, "reward-commit");
  send("ep", "reward-applied", { sequence: 1, terminal: false, digest: "after" });
  assert.equal(messages.at(-1).type, "reward-result");
  send("ep", "reward-action", { action: { kind: "pause", revision: 0 } });
  assert.equal(messages.at(-1).playerIndex, -1);
  assert.equal(messages.at(-1).action.kind, "pause");
  assert.deepEqual(failures, []);
});

test("EP cannot submit a player reward or hide a divergent reward state", () => {
  for (const mode of ["action", "review", "applied"]) {
    const messages = [], failures = [], seats = ["p1", "p2", "ep"], key = "reward:observer";
    const room = new PrivateRewardRoom(key, seats, m => messages.push(m), m => failures.push(m), seats.slice(0, 2));
    const send = (seat, type, fields = {}) => room.receive(seat, { type, key, ...fields });
    for (const seat of seats) send(seat, "reward-open");
    if (mode === "action") {
      send("ep", "reward-action", { action: { kind: "skip", revision: 0 } });
      assert.equal(failures.length, 1);
      assert.equal(messages.at(-1).type, "reward-ready");
      continue;
    }
    send("p2", "reward-action", { action: { kind: "skip", revision: 0 } });
    for (const seat of seats) send(seat, "reward-review", { sequence: 1, accepted: true,
      digest: mode === "review" && seat === "ep" ? "wrong" : "before" });
    if (mode === "applied") for (const seat of seats) send(seat, "reward-applied", {
      sequence: 1, terminal: false, digest: seat === "ep" ? "wrong" : "after" });
    assert.equal(failures.length, 1);
    assert.equal(room.closed, true);
  }
});

test("pen-pal form changes contain only an owned Pokemon ID and a direction", () => {
  const action = { kind: "pen-pal-form", revision: 0, pokemonId: 123, reveal: true };
  assert.equal(validRewardAction(action), true);
  assert.equal(validRewardAction({ ...action, reveal: false }), true);
  for (const fields of [{ pokemonId: -1 }, { reveal: "yes" }, { speciesId: 151 }, { playerIndex: 1 }, { disguise: {} }]) {
    assert.equal(validRewardAction({ ...action, ...fields }), false);
  }
});

test("move edits accept only bounded slots and a moveset fingerprint", () => {
  const swap = { kind: "swap-moves", revision: 0, pokemonId: 123, movesKey: "100:123", from: 0, to: 3 };
  const remove = { kind: "delete-move", revision: 0, pokemonId: 123, movesKey: "100:123", from: 1 };
  for (const action of [swap, remove]) {
    assert.equal(validRewardAction(action), true);
    for (const fields of [{ pokemonId: -1 }, { from: -1 }, { from: 4 }, { from: 0.5 }, { movesKey: "" },
      { playerIndex: 2 }, { moveId: 33 }, { moves: [33, 45] }]) assert.equal(validRewardAction({ ...action, ...fields }), false);
  }
  for (const fields of [{ to: 0 }, { to: -1 }, { to: 4 }, { to: 0.5 }]) assert.equal(validRewardAction({ ...swap, ...fields }), false);
  assert.equal(validRewardAction({ ...remove, to: 2 }), false);
});

test("trade proposals use bounded Pokemon IDs/fingerprints, never party slots or injected source owners", () => {
  const offer = { kind: "trade-offer", revision: 0, targetOwner: 1, pokemonId: 123, targetId: 456,
    pokemonKey: "100:1234", targetKey: "100:5678" };
  const answer = { kind: "trade-answer", revision: 0, offerId: "0:12", accept: true };
  const cancel = { kind: "trade-cancel", revision: 0, offerId: "0:12" };
  for (const action of [offer, answer, { ...answer, accept: false }, cancel]) {
    assert.equal(validRewardAction(action), true);
    for (const extra of [{ source: 2 }, { slot: 0 }, { targetSlot: 1 }, { pokemon: {} }])
      assert.equal(validRewardAction({ ...action, ...extra }), false);
  }
  for (const action of [
    { ...offer, targetOwner: 3 }, { ...offer, targetOwner: 1.5 }, { ...offer, pokemonId: -1 },
    { ...offer, targetId: offer.pokemonId }, { ...offer, pokemonKey: "anything" }, { ...offer, targetKey: "" },
    { ...answer, offerId: "3:0" }, { ...answer, offerId: "0:1234567" }, { ...answer, accept: "yes" },
    { ...cancel, accept: true },
  ]) assert.equal(validRewardAction(action), false);
});

test("bounds Alph and Dowsing payloads without accepting client-defined effects", () => {
  const valid = [
    { kind: "alph-tile", revision: 0, option: 2 },
    { kind: "alph-spell", revision: 0, characters: ["H", "E", "A", "L", "T", "H"] },
    { kind: "alph-spell", revision: 0, characters: ["A", "hyphen", "blank", "Exclamation", "QuestionMark"], passive: false },
    { kind: "dowsing", revision: 0, group: "EVOLUTION_ITEM", item: 3 },
    { kind: "dowsing", revision: 0, group: "Z_CRYSTAL", item: "normalium_z" },
    { kind: "dowsing", revision: 0, group: "FORM_CHANGE_ITEM" },
  ];
  for (const action of valid) {
    assert.equal(validRewardAction(action), true);
    for (const extra of [{ playerIndex: 1 }, { remainingCounts: {} }, { effect: "anything" }])
      assert.equal(validRewardAction({ ...action, ...extra }), false);
  }
  for (const action of [
    { ...valid[0], option: -1 }, { ...valid[0], option: 64 },
    { ...valid[1], characters: [] }, { ...valid[1], characters: Array(49).fill("A") },
    { ...valid[1], characters: ["__proto__"] }, { ...valid[1], characters: [5] },
    { ...valid[1], passive: "yes" }, { ...valid[3], group: "OTHER" },
    { ...valid[3], item: -1 }, { ...valid[3], item: 1.5 }, { ...valid[3], item: {} },
    { ...valid[4], item: "x".repeat(65) },
  ]) assert.equal(validRewardAction(action), false);
});

test("bounds inventory transactions and partner targets without trusting item definitions", () => {
  const item = { index: 1, key: "35:12345", quantity: 2 };
  const base = { revision: 0, pokemonId: 123 };
  const valid = [
    { ...base, kind: "manage-item", operation: "transfer", targetId: 456, items: [item] },
    { ...base, kind: "manage-item", operation: "discard", items: [item] },
    { ...base, kind: "manage-item", operation: "deposit", items: [item] },
    { ...base, kind: "manage-item", operation: "withdraw", items: [item] },
    { ...base, kind: "bag-medicine", typeId: "POTION" },
    { ...base, kind: "bag-medicine", typeId: "ETHER", moveIndex: 0 },
    { ...base, kind: "bag-tm", moveId: 92 },
    { ...base, kind: "buy", option: 0, targetOwner: 2 },
  ];
  for (const action of valid) {
    assert.equal(validRewardAction(action), true);
    assert.equal(validRewardAction({ ...action, playerIndex: 2 }), false);
    assert.equal(validRewardAction({ ...action, pokemonId: -1 }), false);
  }
  for (const extra of [{ items: [] }, { items: [item, item] }, { targetId: 123 }, { operation: "steal" },
    { items: [{ ...item, quantity: -1 }] }, { items: [{ ...item, quantity: 1.5 }] },
    { items: [{ ...item, index: -1 }] }, { items: [{ ...item, key: "x".repeat(1000) }] },
    { items: [{ ...item, typeId: "MASTER_BALL" }] }]) assert.equal(validRewardAction({ ...valid[0], ...extra }), false);
  assert.equal(validRewardAction({ ...valid[2], targetId: 456 }), false);
  assert.equal(validRewardAction({ ...valid[4], typeId: "__proto__" }), false);
  assert.equal(validRewardAction({ ...valid[5], moveIndex: 4 }), false);
  assert.equal(validRewardAction({ ...valid[6], moveId: 0 }), false);
  for (const extra of [{ targetOwner: 3 }, { targetOwner: 0.5 }, { bag: true }, { moveIndex: 0 }, { fusion: {} }])
    assert.equal(validRewardAction({ ...valid[7], ...extra }), false);
});

test("bounds unsplice and release to a Pokemon ID and reward revision", () => {
  for (const kind of ["unsplice", "release", "release-fainted"]) {
    const action = { kind, revision: 3, pokemonId: 123 };
    assert.equal(validRewardAction(action), true);
    for (const extra of [{ pokemonId: -1 }, { pokemonId: 1.5 }, { pokemonId: "123" }, { pokemonId: undefined },
      { playerIndex: 0 }, { option: 0 }, { bag: true }, { fusion: {} }, { revision: -1 }]) {
      assert.equal(validRewardAction({ ...action, ...extra }), false);
    }
  }
});

test("bounds fusion choices and rejects derived traits, injected ownership and mixed actions", () => {
  const choices = { statPrimary: "body", bodyTypeSlot: 0, donorTypeSlot: 1, teraSource: "donor",
    abilitySource: "body", natureMode: "mixed", passiveSource: "donor", moves: [33, null, 45, null] };
  const action = { kind: "pick", revision: 0, option: 0, pokemonId: 100, fusion: { donorId: 200, choices } };
  assert.equal(validRewardAction(action), true);
  assert.equal(validRewardAction({ ...action, kind: "buy" }), true);
  for (const extra of [{ bag: true }, { moveIndex: 0 }, { rememberMoveId: 33 }, { playerIndex: 2 }, { pokemonId: 200 }, { pokemonId: undefined }])
    assert.equal(validRewardAction({ ...action, ...extra }), false);
  for (const extra of [{ donorPassive: true }, { donorNature: 0 }, { statPrimary: "enemy" }, { bodyTypeSlot: 2 },
    { moves: [0] }, { moves: [65536] }, { moves: [1, 2, 3, 4, 5] }, { moves: "33" }, { natureMode: 0 }])
    assert.equal(validRewardAction({ ...action, fusion: { donorId: 200, choices: { ...choices, ...extra } } }), false);
  for (const donorId of [-1, 1.5, "200"])
    assert.equal(validRewardAction({ ...action, fusion: { donorId, choices } }), false);
});

test("validates bounded form choices without accepting ownership or arbitrary changes", () => {
  const base = { revision: 0, pokemonId: 123 };
  for (const action of [
    { ...base, kind: "set-form-item", item: 40, active: false },
    { ...base, kind: "select-form", item: 40, formIndex: 0 },
    { ...base, kind: "select-z-crystal", crystal: "normaliumz" },
  ]) {
    assert.equal(validRewardAction(action), true);
    assert.equal(validRewardAction({ ...action, playerIndex: 0 }), false);
    assert.equal(validRewardAction({ ...action, pokemonId: -1 }), false);
  }
  for (const fields of [{ item: -1 }, { item: 65536 }, { item: "40" }, { formIndex: -1 }, { formIndex: 256 }, { formIndex: 0.5 }]) {
    assert.equal(validRewardAction({ ...base, kind: "select-form", item: 40, formIndex: 0, ...fields }), false);
  }
  assert.equal(validRewardAction({ ...base, kind: "set-form-item", item: 40, active: "false" }), false);
  for (const crystal of ["", "x".repeat(65), "normaliumz\n", 1, null]) {
    assert.equal(validRewardAction({ ...base, kind: "select-z-crystal", crystal }), false);
  }
});

for (const count of [2, 3]) {
  test(`serializes ${count} players' form changes and assigns authenticated owners`, () => {
    const f = fixture(count);
    f.open();
    f.seats.forEach((seat, index) => f.send(seat, "reward-action", {
      playerIndex: 99,
      action: { kind: "select-form", revision: 0, pokemonId: 100 + index, item: 40, formIndex: 2 },
    }));
    for (let index = 0; index < count; index++) {
      const proposal = f.messages.at(-1);
      assert.equal(proposal.type, "reward-propose");
      assert.equal(proposal.playerIndex, index);
      f.review();
      f.apply();
    }
    assert.deepEqual(f.errors, []);
  });
}

test("validates remembered moves separately from the four moveset slots", () => {
  const base = { kind: "pick", revision: 0, option: 1, pokemonId: 123, rememberMoveId: 500 };
  assert.equal(validRewardAction(base), true);
  for (const rememberMoveId of [-1, 0, 65536, 1.5, "500", null]) {
    assert.equal(validRewardAction({ ...base, rememberMoveId }), false);
  }
  for (const extra of [{ bag: true }, { moveIndex: 0 }, { playerIndex: 2 }, { pokemonId: undefined }]) {
    assert.equal(validRewardAction({ ...base, ...extra }), false);
  }
  assert.equal(validRewardAction({ kind: "pick", revision: 0, option: 1, pokemonId: 123, moveIndex: 4 }), false);
});

test("validates team edit payloads without allowing ownership injection", () => {
  const base = { revision: 0, pokemonId: 123 };
  for (const name of ["", "Sprout", "\u00c9clair", "x".repeat(20)]) {
    assert.equal(validRewardAction({ ...base, kind: "rename", nickname: Buffer.from(name).toString("base64") }), true);
  }
  for (const nickname of ["!!!!", "wA==", "YQ", Buffer.from("x".repeat(21)).toString("base64"), Buffer.from("bad\nname").toString("base64")]) {
    assert.equal(validRewardAction({ ...base, kind: "rename", nickname }), false);
  }
  assert.equal(validRewardAction({ ...base, kind: "set-evolution-paused", paused: false }), true);
  assert.equal(validRewardAction({ ...base, kind: "set-evolution-paused", paused: "false" }), false);
  assert.equal(validRewardAction({ ...base, kind: "rename", nickname: "", playerIndex: 0 }), false);
  assert.equal(validRewardAction({ ...base, kind: "rename", nickname: "", pokemonId: -1 }), false);
});

function fixture(count = 3) {
  const messages = [];
  const errors = [];
  const seats = ["p1", "p2", "p3"].slice(0, count);
  const room = new PrivateRewardRoom(
    "reward:test",
    seats,
    m => messages.push(m),
    e => errors.push(e),
  );
  const send = (seat, type, fields = {}) => room.receive(seat, { key: room.key, type, ...fields });
  const open = () => seats.forEach(s => send(s, "reward-open"));
  const review = (accepted = true, digest = "before") =>
    seats.forEach(s => send(s, "reward-review", { sequence: room.sequence, accepted, digest }));
  const apply = (terminal = false) =>
    seats.forEach(s => send(s, "reward-applied", { sequence: room.sequence, terminal, digest: "after" }));
  return { room, messages, errors, seats, send, open, review, apply };
}

test("waits for every reward screen, then serializes simultaneous choices", () => {
  const f = fixture();
  f.send("p2", "reward-open");
  f.send("p2", "reward-action", { action: { kind: "buy", option: 0, bag: true, revision: 0 } });
  assert.equal(f.messages.length, 0);
  f.open();
  f.send("p1", "reward-action", { action: { kind: "skip", revision: 0 } });
  assert.deepEqual(
    f.messages.map(m => m.type),
    ["reward-ready", "reward-propose"],
  );
  assert.equal(f.messages[1].playerIndex, 1);
  f.review();
  assert.equal(f.messages.at(-1).type, "reward-commit");
  f.send("p1", "reward-applied", { sequence: 1, terminal: false, digest: "after" });
  assert.equal(f.room.sequence, 1);
  f.apply();
  assert.equal(f.room.sequence, 2);
  assert.equal(f.messages.at(-1).playerIndex, 0);
});

test("derives owner from authenticated seat and ignores duplicate submissions/acknowledgements", () => {
  const f = fixture(2);
  f.open();
  f.send("p2", "reward-action", { playerIndex: 0, action: { kind: "skip", revision: 0 } });
  f.send("p2", "reward-action", { action: { kind: "skip", revision: 0 } });
  f.send("ep", "reward-action", { action: { kind: "skip", revision: 0 } });
  f.send("p1", "reward-review", { sequence: 1, accepted: true, digest: "before" });
  f.send("p1", "reward-review", { sequence: 1, accepted: false, digest: "wrong" });
  f.review();
  f.apply();
  f.review();
  f.apply();
  assert.equal(f.messages.filter(m => m.type === "reward-propose").length, 1);
  assert.equal(f.messages.find(m => m.type === "reward-propose").playerIndex, 1);
  assert.equal(f.messages.filter(m => m.type === "reward-result").length, 1);
  assert.deepEqual(f.errors, []);
});

test("agreed invalid or stale actions are rejected without applying", () => {
  const f = fixture();
  f.open();
  f.send("p1", "reward-action", { action: { kind: "reroll", revision: 2 } });
  f.review(false);
  assert.equal(f.messages.at(-1).accepted, false);
  assert.equal(
    f.messages.some(m => m.type === "reward-commit"),
    false,
  );
  assert.equal(f.room.pending.size, 0);
});

for (const mismatch of ["accepted", "digest", "application"]) {
  test(`fails closed on ${mismatch} disagreement`, () => {
    const f = fixture(2);
    f.open();
    f.send("p1", "reward-action", { action: { kind: "skip", revision: 0 } });
    if (mismatch === "application") {
      f.review();
      f.send("p1", "reward-applied", { sequence: 1, terminal: false, digest: "a" });
      f.send("p2", "reward-applied", { sequence: 1, terminal: false, digest: "b" });
    } else {
      f.send("p1", "reward-review", { sequence: 1, accepted: true, digest: "a" });
      f.send("p2", "reward-review", {
        sequence: 1,
        accepted: mismatch !== "accepted",
        digest: mismatch === "digest" ? "b" : "a",
      });
    }
    assert.equal(f.room.closed, true);
    assert.equal(f.errors.length, 1);
    assert.equal(
      f.messages.some(m => m.type === "reward-result"),
      false,
    );
  });
}

test("terminal handoff closes the transaction stream without applying queued picks", () => {
  const f = fixture();
  f.open();
  f.send("p2", "reward-action", { action: { kind: "handoff", revision: 0 } });
  f.send("p3", "reward-action", { action: { kind: "pick", option: 0, revision: 0 } });
  f.review();
  f.apply(true);
  f.send("p1", "reward-action", { action: { kind: "skip", revision: 0 } });
  assert.equal(f.room.closed, true);
  assert.equal(f.messages.filter(m => m.type === "reward-propose").length, 1);
});

test("validates action shape and rejects injected ownership or arbitrary data", () => {
  for (const kind of ["skip", "reroll", "lock", "handoff", "pause"])
    assert.equal(validRewardAction({ kind, revision: 0 }), true);
  assert.equal(validRewardAction({ kind: "pick", revision: 0, option: 3, pokemonId: 4294967295, moveIndex: 3 }), true);
  for (const action of [
    null,
    [],
    { kind: "skip", revision: -1 },
    { kind: "skip", revision: 0, playerIndex: 2 },
    { kind: "pick", revision: 0, option: 100 },
    { kind: "buy", revision: 0, option: 0, bag: false },
    { kind: "pick", revision: 0, option: 0, moveIndex: 4 },
  ])
    assert.equal(validRewardAction(action), false);
});

test("validates progression decisions without accepting species or move IDs supplied by clients", () => {
  const base = { revision: 3, pokemonId: 123 };
  for (const action of [
    { kind: "progress", ...base },
    { kind: "learn", ...base, moveIndex: 0 },
    { kind: "learn", ...base, moveIndex: 4 },
    { kind: "evolve", ...base, evolve: true, pause: false },
    { kind: "evolve", ...base, evolve: false, pause: true },
  ]) assert.equal(validRewardAction(action), true);
  for (const action of [
    { kind: "learn", ...base, moveIndex: -1 },
    { kind: "learn", ...base, moveIndex: 5 },
    { kind: "learn", ...base, moveIndex: 1.5 },
    { kind: "learn", ...base, moveIndex: 0, moveId: 123 },
    { kind: "progress", revision: 0 },
    { kind: "progress", ...base, playerIndex: 0 },
    { kind: "evolve", ...base, evolve: true, pause: true },
    { kind: "evolve", ...base, evolve: true, pause: false, speciesId: 150 },
  ]) assert.equal(validRewardAction(action), false);
});

test("a pending move choice does not stop another seat's shopping transaction", () => {
  const f = fixture(3);
  f.open();
  f.send("p2", "reward-action", { action: { kind: "pick", revision: 0, option: 0, pokemonId: 123 } });
  f.review(); f.apply();
  f.send("p1", "reward-action", { action: { kind: "buy", revision: 0, option: 0, bag: true } });
  f.review(); f.apply();
  f.send("p2", "reward-action", { action: { kind: "learn", revision: 1, pokemonId: 123, moveIndex: 2 } });
  f.review(); f.apply();
  assert.deepEqual(f.messages.filter(m => m.type === "reward-propose").map(m => m.playerIndex), [1, 0, 1]);
  assert.deepEqual(f.errors, []);
});
