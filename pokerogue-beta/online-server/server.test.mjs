import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { WebSocket } from "ws";
import { createOnlineServer } from "./server.mjs";

const protocol = "pokerogue-online-v1";
const buildId = "test-build";

for (const [capability, prefix] of [["privateEpTrainerEncounterV1", "encounter"], ["privateEpWildEncounterV1", "wild-encounter"]])
for (const count of [2, 3]) for (const legacy of [undefined, "p2", "ep"]) {
  test(`EP ${prefix} synchronize absent players (${count} players, legacy=${legacy ?? "none"})`, async t => {
    const f = await fixture(t);
    const cap = { privateEpFightV1: true, privateDeferredMoveV1: true, [capability]: true };
    const { member, client: host } = await f.host(count, true, cap);
    const peers = [host];
    for (const seat of [...Array.from({ length: count - 1 }, (_, i) => `p${i + 2}`), "ep"]) {
      const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }),
        { ...cap, [capability]: seat !== legacy });
      peer.title(); peers.push(peer);
    }
    const status = await host.next(m => m.type === "status" && m.ready);
    assert.equal(status[capability], !legacy);
    assert.equal(status.privateEpSeats, count + 1);
    host.send("input-accepted", { authoritySequence: 1 });
    await peers.at(-1).next(m => m.kind === "input-accepted");
    const key = `ep:${prefix}:1:1:["seed",20,1,100,200,0]`;
    if (legacy) {
      const closed = once(host.socket, "close");
      host.control("private-draft", { key });
      assert.equal((await closed)[0], 1008);
      return;
    }
    for (const peer of peers) peer.control("private-draft", { key });
    const picks = peers.map((_, i) => i === 1 ? [{ actor: 100, slot: 0, move: 33, target: 3 }]
      : i === count ? [{ actor: 200, slot: 0, move: 33, target: 1 }, { actor: 201, kind: "medicine", typeId: "POTION", targetId: 201 }]
      : [{ actor: -i - 1, kind: "autoFight" }]);
    for (const round of [key, key + ":review"]) {
      // P1 sits out, but its acknowledgement is still required before replay.
      for (let i = 1; i < peers.length; i++) peers[i].control("private-fight", { key: round, pick: picks[i] });
      await delay(25);
      assert.ok(!host.messages.some(m => m.type === "private-fight-result" && m.key === round));
      host.control("private-fight", { key: round, pick: picks[0] });
      for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === round)).picks, picks);
    }
    const nextKey = key + ":next";
    for (const peer of peers) peer.control("private-draft", { key: nextKey });
    peers.at(-1).control("private-pause", { key: nextKey });
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, "ep");
  });
}

for (const count of [2, 3]) for (const legacy of [undefined, "p2", "ep"]) {
  test(`EP opening switches negotiate every seat (${count} players, legacy=${legacy ?? "none"})`, async t => {
    const f = await fixture(t);
    const cap = { privateContestV1: true, privateMenuObserversV1: true,
      privateOpeningSwitchV1: true, privateEpOpeningSwitchV1: true };
    const { member, client: host } = await f.host(count, true, cap);
    const peers = [host];
    for (const seat of [...Array.from({ length: count - 1 }, (_, i) => `p${i + 2}`), "ep"]) {
      const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }),
        { ...cap, privateEpOpeningSwitchV1: seat !== legacy });
      peer.title(); peers.push(peer);
    }
    const status = await host.next(m => m.type === "status" && m.ready);
    assert.equal(status.privateOpeningSwitchV1, !legacy);
    assert.equal(status.privateContestSeats, count);
    if (legacy) return;
    const observer = peers.at(-1), players = peers.slice(0, count);
    host.send("input-accepted", { authoritySequence: 1 });
    await observer.next(m => m.kind === "input-accepted");
    const key = 'contest:["seed",2,"opening-switch",0]';
    for (const peer of peers) peer.control("private-draft", { key });
    const picks = players.map((_, i) => i ? 100 + i : -1);
    for (const round of [key, key + ":review"]) {
      for (let i = 0; i < players.length; i++) players[i].control("private-fight", { key: round, pick: picks[i] });
      await delay(25);
      assert.ok(!host.messages.some(m => m.type === "private-fight-result" && m.key === round));
      observer.control("private-fight", { key: round, pick: -1 });
      for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === round)).picks, picks);
    }
    const retry = 'contest:["seed",3,"opening-switch",0]';
    for (const peer of peers) peer.control("private-draft", { key: retry });
    observer.control("private-pause", { key: retry });
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, "ep");
  });
}

for (const count of [2, 3]) test(`EP observes ${count}-player rewards and ballots without becoming a chooser`, async t => {
  const f = await fixture(t);
  const cap = { privateMenuObserversV1: true, privateRewardV1: true, privateContestV1: true,
    privateEventVotesV1: true, privateEventVotesV2: true, privateOpeningSwitchV1: true };
  const { member, client: host } = await f.host(count, true, cap);
  const peers = [host];
  for (const seat of [...Array.from({ length: count - 1 }, (_, i) => `p${i + 2}`), "ep"]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title(); peers.push(peer);
  }
  const observer = peers.at(-1), players = peers.slice(0, count);
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateMenuObserversV1, true);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateContestSeats, count);
  assert.equal(status.privateEventVotesV2, true);
  assert.equal(status.privateOpeningSwitchV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await observer.next(m => m.kind === "input-accepted");
  const key = "reward:ep-reuse";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  players.at(-1).control("reward-action", { key, playerIndex: 0, action: { kind: "skip", revision: 0 } });
  for (const peer of peers) {
    const proposal = await peer.next(m => m.type === "reward-propose");
    assert.equal(proposal.playerIndex, count - 1);
    if (peer !== observer) peer.control("reward-review", { key, sequence: 1, accepted: true, digest: "before" });
  }
  await delay(30);
  assert.ok(!host.messages.some(m => m.type === "reward-commit"));
  observer.control("reward-review", { key, sequence: 1, accepted: true, digest: "before" });
  for (const peer of peers) {
    await peer.next(m => m.type === "reward-commit");
    peer.control("reward-applied", { key, sequence: 1, terminal: true, digest: "after" });
  }
  for (const peer of peers) await peer.next(m => m.type === "reward-result");

  const ballot = "contest:ep-reuse";
  for (const peer of peers) peer.control("private-draft", { key: ballot });
  const choices = players.map((_, i) => i + 3);
  for (const round of [ballot, ballot + ":review"]) {
    for (let i = 0; i < players.length; i++) players[i].control("private-fight", { key: round, pick: choices[i] });
    await delay(30);
    assert.ok(!host.messages.some(m => m.type === "private-fight-result" && m.key === round));
    observer.control("private-fight", { key: round, pick: -1 });
    for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === round)).picks, choices);
  }
  const paused = ballot + ":pause";
  for (const peer of peers) peer.control("private-draft", { key: paused });
  observer.control("private-pause", { key: paused });
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, "ep");
});

test("EP menu reuse stays disabled when any member lacks observer support", async t => {
  const f = await fixture(t);
  const cap = { privateMenuObserversV1: true, privateRewardV1: true, privateContestV1: true };
  const { member, client: host } = await f.host(2, true, cap);
  for (const seat of ["p2", "ep"]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }),
      { ...cap, privateMenuObserversV1: seat !== "ep" });
    peer.title();
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateMenuObserversV1, false);
  assert.equal(status.privateRewardV1, false);
  assert.equal(status.privateContestSeats, 0);
});

for (const kind of ["reward", "vote"]) test(`EP cannot inject a ${kind} choice into player menus`, async t => {
  const f = await fixture(t);
  const cap = { privateMenuObserversV1: true, privateRewardV1: true, privateContestV1: true, privateEventVotesV1: true };
  const { member, client: host } = await f.host(2, true, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), cap);
  const ep = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "ep" }), cap);
  guest.title(); ep.title();
  await host.next(m => m.type === "status" && m.ready);
  host.send("input-accepted", { authoritySequence: 1 });
  await ep.next(m => m.kind === "input-accepted");
  const closed = once(ep.socket, "close");
  if (kind === "vote") {
    ep.control("private-fight", { key: "contest:unanimous:ep", pick: 1 });
  } else {
    const key = "reward:ep-inject";
    for (const peer of [host, guest, ep]) peer.control("reward-open", { key });
    await ep.next(m => m.type === "reward-ready");
    ep.control("reward-action", { key, action: { kind: "skip", revision: 0 } });
  }
  await closed;
  assert.ok(!host.messages.some(m => m.type === "private-vetoed" || m.type === "reward-propose"));
});

for (const [count, ep, swap, release] of [[2, false, false], [3, false, false], [3, true, false], [2, false, true], [3, false, true], [3, true, true], [2, false, false, true], [3, false, false, true], [3, true, false, true]]) test(`battle team edits hold turn/pause barriers (${count} players, EP=${ep}, swap=${swap}, release=${!!release})`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTripleFightV1: true, privateEpFightV1: true, privateBattleTeamEditV1: true, privateMoveEditV1: true, privateBattleHardcoreReleaseV1: true };
  const { member, client: host } = await f.host(count, ep, cap);
  const peers = [host];
  for (const seat of [...Array.from({ length: count - 1 }, (_, i) => `p${i + 2}`), ...(ep ? ["ep"] : [])]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title(); peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateBattleTeamEditV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const begin = async key => {
    for (const peer of peers) {
      peer.control("private-draft", { key });
      peer.control("battle-team-open", { key });
    }
    for (const peer of peers) await peer.next(m => m.type === "battle-team-ready" && m.key === key);
  };
  const reviewEdit = async key => {
    for (const peer of peers) {
      const p = await peer.next(m => m.type === "battle-team-propose" && m.key === key);
      assert.equal(p.playerIndex, count - 1);
      peer.control("battle-team-review", { key, sequence: p.sequence, accepted: true, digest: "before" });
    }
    for (const peer of peers) await peer.next(m => m.type === "battle-team-commit" && m.key === key);
  };
  const finishEdit = async key => {
    for (const peer of peers) peer.control("battle-team-applied", { key, sequence: 1, terminal: false, digest: "after" });
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "battle-team-result" && m.key === key)).accepted, true);
  };
  const key = ep ? "ep:team-turn" : "team-turn";
  await begin(key);
  const picks = peers.map((_, i) => ({ actor: i + 1, slot: 0, move: 33, target: 1 }));
  // P1 locks first, but the last human still edits before committing their action.
  host.control("private-fight", { key, pick: ep ? [picks[0]] : picks[0] });
  peers[count - 1].control("battle-team-action", { key, playerIndex: 0,
    action: release ? { kind: "release-fainted", revision: 0, pokemonId: 12 }
      : swap ? { kind: "swap-moves", revision: 0, pokemonId: 12, movesKey: "100:123", from: 0, to: 1 }
      : { kind: "rename", revision: 0, pokemonId: 12, nickname: "U3Byb3V0" } });
  await reviewEdit(key);
  for (let i = 1; i < peers.length; i++) peers[i].control("private-fight", { key, pick: ep ? [picks[i]] : picks[i] });
  await delay(30);
  for (const peer of peers) assert.ok(!peer.messages.some(m => m.type === "private-fight-result"));
  await finishEdit(key);
  for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result")).picks, ep ? picks.map(p => [p]) : picks);
  for (let i = 0; i < peers.length; i++) peers[i].control("private-fight", { key: key + ":review", pick: ep ? [picks[i]] : picks[i] });
  for (const peer of peers) await peer.next(m => m.type === "private-fight-result" && m.key.endsWith(":review"));
  const pausedKey = key + ":pause";
  await begin(pausedKey);
  peers[count - 1].control("battle-team-action", { key: pausedKey,
    action: { kind: "set-evolution-paused", revision: 0, pokemonId: 12, paused: true } });
  await reviewEdit(pausedKey);
  host.control("private-pause", { key: pausedKey });
  await delay(30);
  for (const peer of peers) assert.ok(!peer.messages.some(m => m.type === "private-paused"));
  await finishEdit(pausedKey);
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, 0);
  peers[count - 1].control("battle-team-action", { key: pausedKey,
    action: { kind: "rename", revision: 1, pokemonId: 12, nickname: "" } });
  await begin(key + ":retry");
  for (const peer of peers) assert.ok(!peer.messages.some(m => m.type === "battle-team-propose"));
});

test("battle editing remains unavailable in mixed-capability lobbies", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateTurnV7: true, privateBattleTeamEditV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { privateTurnV7: true });
  guest.title();
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateBattleTeamEditV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("battle-team-open", { key: "test" });
  assert.equal((await closed)[0], 1008);
});

for (const mode of ["mixed", "reward", "ep"]) test(`Hardcore battle release rejects ${mode} actions`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateEpFightV1: true, privateBattleTeamEditV1: true,
    privateRewardV1: true, privateBattleHardcoreReleaseV1: true };
  const { member, client: host } = await f.host(2, mode === "ep", cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { ...cap, privateBattleHardcoreReleaseV1: mode !== "mixed" });
  guest.title();
  const peers = [host, guest];
  if (mode === "ep") {
    const ep = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "ep" }), cap);
    ep.title(); peers.push(ep);
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateBattleHardcoreReleaseV1, mode !== "mixed");
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const key = mode === "ep" ? "ep:release" : "reward:release:test";
  const reward = mode === "reward";
  for (const peer of peers) {
    if (!reward) peer.control("private-draft", { key });
    peer.control(reward ? "reward-open" : "battle-team-open", { key });
  }
  for (const peer of peers) await peer.next(m => m.type === (reward ? "reward-ready" : "battle-team-ready"));
  const sender = mode === "ep" ? peers[2] : host;
  const closed = once(sender.socket, "close");
  sender.control(reward ? "reward-action" : "battle-team-action", { key,
    action: { kind: "release-fainted", revision: 0, pokemonId: 12 } });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate team editing and serialize edits with shopping`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardTeamEditV1: true, privateMoveEditV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title(); peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardTeamEditV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:team";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  const actions = [
    { kind: "rename", revision: 0, pokemonId: 123, nickname: Buffer.from("Sprout").toString("base64") },
    { kind: "set-evolution-paused", revision: 1, pokemonId: 123, paused: true },
    { kind: "buy", revision: 0, option: 0, bag: true },
    { kind: "swap-moves", revision: 2, pokemonId: 123, movesKey: "100:123", from: 0, to: 3 },
    { kind: "delete-move", revision: 3, pokemonId: 123, movesKey: "100:456", from: 1 },
  ];
  for (const [index, action] of actions.entries()) {
    const sender = index === 2 ? 0 : count - 1;
    peers[sender].control("reward-action", { key, playerIndex: 0, action });
    for (const peer of peers) {
      const proposal = await peer.next(m => m.type === "reward-propose");
      assert.equal(proposal.playerIndex, sender);
      assert.deepEqual(proposal.action, action);
      peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: `before${index}` });
    }
    for (const peer of peers) {
      const commit = await peer.next(m => m.type === "reward-commit");
      peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: `after${index}` });
    }
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  }
});

for (const battle of [false, true]) test(`mixed rooms reject move edits without disabling existing team edits (battle=${battle})`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateBattleTeamEditV1: true, privateRewardV1: true, privateRewardTeamEditV1: true };
  const { member, client: host } = await f.host(2, false, { ...cap, privateMoveEditV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), cap);
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateMoveEditV1, false);
  assert.equal(status.privateBattleTeamEditV1, true);
  assert.equal(status.privateRewardTeamEditV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const key = "reward:move-edit:mixed";
  for (const peer of [host, guest]) {
    if (battle) peer.control("private-draft", { key });
    peer.control(battle ? "battle-team-open" : "reward-open", { key });
  }
  for (const peer of [host, guest]) await peer.next(m => m.type === (battle ? "battle-team-ready" : "reward-ready"));
  const closed = once(host.socket, "close");
  host.control(battle ? "battle-team-action" : "reward-action", { key,
    action: { kind: "swap-moves", revision: 0, pokemonId: 123, movesKey: "100:123", from: 0, to: 1 } });
  assert.equal((await closed)[0], 1008);
});

test("a mixed room keeps private rewards but rejects unnegotiated team edits", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateRewardV1: true, privateRewardTeamEditV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { privateRewardV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardTeamEditV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:team", action: { kind: "rename", revision: 0, pokemonId: 123, nickname: "" } });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate private reward items and commit seat-owned transactions`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardItemsV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title();
    peers.push(peer);
  }
  const status = await host.next(m => m.type === "status" && m.ready && m.privateRewardV1);
  assert.equal(status.privateRewardProgressionV1, true);
  assert.equal(status.privateRewardItemsV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:wave1";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  peers.at(-1).control("reward-action", { key, playerIndex: 0, action: { kind: "pick", option: 0, revision: 0, pokemonId: 123, rememberMoveId: 500 } });
  for (const peer of peers) {
    const proposal = await peer.next(m => m.type === "reward-propose");
    assert.equal(proposal.playerIndex, count - 1);
    peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: "before" });
  }
  for (const peer of peers) {
    const commit = await peer.next(m => m.type === "reward-commit");
    peer.control("reward-applied", { key, sequence: commit.sequence, terminal: true, digest: "after" });
  }
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  for (const peer of peers) peer.control("reward-open", { key: "reward:wave2" });
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-ready")).key, "reward:wave2");
});

for (const count of [2, 3]) test(`${count} players negotiate private reward forms and select their own forms`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFormsV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title();
    peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardFormsV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:forms";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  peers.at(-1).control("reward-action", { key, playerIndex: 0,
    action: { kind: "select-form", revision: 0, pokemonId: 123, item: 40, formIndex: 2 } });
  for (const peer of peers) {
    const proposal = await peer.next(m => m.type === "reward-propose");
    assert.equal(proposal.playerIndex, count - 1);
    peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: "before" });
  }
  for (const peer of peers) {
    const commit = await peer.next(m => m.type === "reward-commit");
    peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: "after" });
  }
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
});

for (const count of [2, 3]) test(`${count} players negotiate and commit pen-pal switches`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFormsV1: true, privateRewardPenPalFormsV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title();
    peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardPenPalFormsV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:pen-pal";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  peers.at(-1).control("reward-action", { key, playerIndex: 0,
    action: { kind: "pen-pal-form", revision: 0, pokemonId: 123, reveal: true } });
  for (const peer of peers) {
    const proposal = await peer.next(m => m.type === "reward-propose");
    assert.equal(proposal.playerIndex, count - 1);
    peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: "before" });
  }
  for (const peer of peers) {
    const commit = await peer.next(m => m.type === "reward-commit");
    peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: "after" });
  }
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
});

test("mixed pen-pal capabilities retain ordinary forms but reject pen-pal switches", async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFormsV1: true, privateRewardPenPalFormsV1: true };
  const { member, client: host } = await f.host(2, false, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { ...cap, privateRewardPenPalFormsV1: false });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardFormsV1, true);
  assert.equal(status.privateRewardPenPalFormsV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:pen-pal", action: { kind: "pen-pal-form", revision: 0, pokemonId: 123, reveal: true } });
  assert.equal((await closed)[0], 1008);
});

test("mixed form capabilities retain private rewards but reject form edits", async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFormsV1: true };
  const { member, client: host } = await f.host(2, false, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardFormsV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:forms",
    action: { kind: "set-form-item", revision: 0, pokemonId: 123, item: 40, active: false } });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate DNA Splicers and commit owned fusion choices`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFusionV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title();
    peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardFusionV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:fusion";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  const choices = { statPrimary: "body", bodyTypeSlot: 0, donorTypeSlot: 0, teraSource: "body",
    abilitySource: "donor", natureMode: "mixed", passiveSource: "donor", moves: [33, 45] };
  peers.at(-1).control("reward-action", { key, playerIndex: 0,
    action: { kind: "pick", revision: 0, option: 0, pokemonId: 123, fusion: { donorId: 456, choices } } });
  for (const peer of peers) {
    const proposal = await peer.next(m => m.type === "reward-propose");
    assert.equal(proposal.playerIndex, count - 1);
    assert.deepEqual(proposal.action.fusion.choices, choices);
    peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: "before" });
  }
  for (const peer of peers) {
    const commit = await peer.next(m => m.type === "reward-commit");
    peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: "after" });
  }
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
});

for (const count of [2, 3]) test(`${count} players negotiate unsplice and release and authenticate the owner`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardPartyActionsV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title();
    peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardPartyActionsV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:party-actions";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  for (const [revision, kind] of ["unsplice", "release"].entries()) {
    const action = { kind, revision, pokemonId: 123 };
    peers.at(-1).control("reward-action", { key, playerIndex: 0, action });
    for (const peer of peers) {
      const proposal = await peer.next(m => m.type === "reward-propose");
      assert.equal(proposal.playerIndex, count - 1);
      assert.deepEqual(proposal.action, action);
      peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: `before-${revision}` });
    }
    for (const peer of peers) {
      const commit = await peer.next(m => m.type === "reward-commit");
      peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: `after-${revision}` });
    }
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  }
});

for (const kind of ["unsplice", "release"]) test(`mixed party-action rooms reject ${kind}`, async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false,
    { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardPartyActionsV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardPartyActionsV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:party-actions", action: { kind, revision: 0, pokemonId: 123 } });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate trades independently of inventory support`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardTradeV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title(); peers.push(peer);
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardTradeV1, true);
  assert.equal(status.privateRewardInventoryV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:trade";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  for (const [sender, action] of [
    [count - 1, { kind: "trade-offer", revision: 0, targetOwner: 0, pokemonId: 123, targetId: 456,
      pokemonKey: "100:1234", targetKey: "100:5678" }],
    [0, { kind: "trade-answer", revision: 0, offerId: `${count - 1}:0`, accept: true }],
    [count - 1, { kind: "trade-cancel", revision: 2, offerId: `${count - 1}:1` }],
  ]) {
    peers[sender].control("reward-action", { key, playerIndex: (sender + 1) % count, action });
    for (const peer of peers) {
      const proposal = await peer.next(m => m.type === "reward-propose");
      assert.equal(proposal.playerIndex, sender);
      assert.deepEqual(proposal.action, action);
      peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: `before-${action.kind}` });
    }
    for (const peer of peers) {
      const commit = await peer.next(m => m.type === "reward-commit");
      peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: `after-${action.kind}` });
    }
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  }
});

for (const action of [
  { kind: "trade-offer", revision: 0, targetOwner: 1, pokemonId: 1, targetId: 2, pokemonKey: "1:2", targetKey: "1:3" },
  { kind: "trade-answer", revision: 0, offerId: "0:0", accept: true },
  { kind: "trade-cancel", revision: 0, offerId: "0:0" },
]) test(`mixed trade rooms reject ${action.kind}`, async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false,
    { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardTradeV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardTradeV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:trade", action });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate Alph and Dowsing transactions`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardAlphDowsingV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title(); peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardAlphDowsingV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:alph-dowsing";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  for (const action of [
    { kind: "alph-tile", revision: 0, option: 1 },
    { kind: "alph-spell", revision: 1, characters: ["H", "E", "A", "L", "T", "H"] },
    { kind: "dowsing", revision: 2, group: "EVOLUTION_ITEM", item: 3 },
  ]) {
    peers.at(-1).control("reward-action", { key, playerIndex: 0, action });
    for (const peer of peers) {
      const proposal = await peer.next(m => m.type === "reward-propose");
      assert.equal(proposal.playerIndex, count - 1);
      assert.deepEqual(proposal.action, action);
      peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: `before-${action.revision}` });
    }
    for (const peer of peers) {
      const commit = await peer.next(m => m.type === "reward-commit");
      peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: `after-${action.revision}` });
    }
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  }
});

for (const action of [
  { kind: "alph-tile", revision: 0, option: 0 },
  { kind: "alph-spell", revision: 0, characters: ["A"] },
  { kind: "dowsing", revision: 0, group: "EVOLUTION_ITEM" },
]) test(`mixed Alph/Dowsing rooms reject ${action.kind}`, async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false,
    { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardAlphDowsingV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardAlphDowsingV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:alph-dowsing", action });
  assert.equal((await closed)[0], 1008);
});

for (const count of [2, 3]) test(`${count} players negotiate inventory and partner revival transactions`, async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardInventoryV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (let seat = 2; seat <= count; seat++) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: `p${seat}` }), cap);
    peer.title(); peers.push(peer);
  }
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardInventoryV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "reward:inventory";
  for (const peer of peers) peer.control("reward-open", { key });
  for (const peer of peers) await peer.next(m => m.type === "reward-ready");
  for (const action of [
    { kind: "manage-item", revision: 0, operation: "deposit", pokemonId: 123, items: [{ index: 0, key: "30:123", quantity: 1 }] },
    { kind: "bag-medicine", revision: 1, pokemonId: 123, typeId: "POTION" },
    { kind: "bag-tm", revision: 2, pokemonId: 123, moveId: 92 },
    { kind: "buy", revision: 3, option: 0, targetOwner: 0, pokemonId: 456 },
  ]) {
    peers.at(-1).control("reward-action", { key, playerIndex: 0, action });
    for (const peer of peers) {
      const proposal = await peer.next(m => m.type === "reward-propose");
      assert.equal(proposal.playerIndex, count - 1);
      assert.deepEqual(proposal.action, action);
      peer.control("reward-review", { key, sequence: proposal.sequence, accepted: true, digest: `before-${action.revision}` });
    }
    for (const peer of peers) {
      const commit = await peer.next(m => m.type === "reward-commit");
      peer.control("reward-applied", { key, sequence: commit.sequence, terminal: false, digest: `after-${action.revision}` });
    }
    for (const peer of peers) assert.equal((await peer.next(m => m.type === "reward-result")).accepted, true);
  }
});

for (const action of [
  { kind: "manage-item", revision: 0, operation: "discard", pokemonId: 123, items: [{ index: 0, key: "30:123", quantity: 1 }] },
  { kind: "buy", revision: 0, option: 0, targetOwner: 1, pokemonId: 456 },
]) test(`mixed inventory rooms reject ${action.kind}`, async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false,
    { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardInventoryV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardInventoryV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:inventory", action });
  assert.equal((await closed)[0], 1008);
});

test("mixed fusion rooms retain ordinary rewards and reject fusion payloads", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false,
    { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardFusionV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardFusionV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:fusion", action: { kind: "pick", revision: 0, option: 0,
    pokemonId: 123, fusion: { donorId: 456, choices: {} } } });
  assert.equal((await closed)[0], 1008);
});

test("private rewards stay disabled when a peer lacks the capability", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateRewardV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }));
  guest.title();
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateRewardV1, false);
});

test("mixed item capabilities retain ordinary private rewards but reject remembered-move payloads", async t => {
  const f = await fixture(t);
  const cap = { privateRewardV1: true, privateRewardProgressionV1: true, privateRewardItemsV1: true };
  const { member, client: host } = await f.host(2, false, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { privateRewardV1: true, privateRewardProgressionV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardItemsV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:items", action: { kind: "pick", option: 0, revision: 0, pokemonId: 123, rememberMoveId: 500 } });
  assert.equal((await closed)[0], 1008);
});

test("older reward clients can shop but cannot start private progression", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateRewardV1: true, privateRewardProgressionV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { privateRewardV1: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateRewardV1, true);
  assert.equal(status.privateRewardProgressionV1, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const closed = once(host.socket, "close");
  host.control("reward-action", { key: "reward:test", action: { kind: "progress", revision: 1, pokemonId: 123 } });
  const [code] = await closed;
  assert.equal(code, 1008);
});

test("EP can share its Player Card but cannot send a progression profile", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(1, true);
  const epMember = await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "ep" });
  const ep = await f.connect(epMember);
  await ep.next(m => m.type === "authenticated");
  const identity = { name: "Opponent", characterId: "sabrina_back" };
  ep.send("profile-snapshot", { profileSnapshot: { playerIndex: "ep", identity } });
  const message = await host.next(m => m.kind === "profile-snapshot");
  assert.deepEqual(message.profileSnapshot, { playerIndex: "ep", identity });
  const closed = once(ep.socket, "close");
  ep.send("profile-snapshot", { profileSnapshot: { playerIndex: "ep", identity, systemSave: "not-an-EP-profile" } });
  const [code] = await closed;
  assert.equal(code, 1008);
});
async function fixture(t, options = {}) {
  const app = createOnlineServer({ buildId, onDisconnect: () => {}, ...options });
  const address = await app.listen(0);
  const base = `http://127.0.0.1:${address.port}`;
  t.after(() => app.close());
  const request = async (path, body, extra = {}) => {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify({ buildId, displayName: "Tester", ...body }) } : {}),
      ...extra,
    });
    return { status: response.status, ...(await response.json()) };
  };
  const create = (playerCount = 2, enemyPlayer = false) =>
    request("/lobbies", { setup: { playerCount, enemyPlayer }, partySize: 6 });
  const connect = async (member, overrides = {}) => {
    const socket = new WebSocket(base.replace("http:", "ws:") + "/relay");
    const messages = [];
    const waiters = new Set();
    socket.on("error", () => {});
    socket.on("message", raw => {
      const value = JSON.parse(raw);
      messages.push(value);
      for (const waiter of waiters) waiter();
    });
    const next = (predicate, timeout = 1500) =>
      new Promise((resolve, reject) => {
        const check = () => {
          const index = messages.findIndex(predicate);
          if (index >= 0) {
            clearTimeout(timer);
            waiters.delete(check);
            resolve(messages.splice(index, 1)[0]);
          }
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(new Error("Expected socket message was not received"));
        }, timeout);
        waiters.add(check);
        check();
      });
    await once(socket, "open");
    socket.send(JSON.stringify({ protocol, type: "authenticate", token: member.token, buildId, ...overrides }));
    let sequence = 0;
    const send = (kind, extra = {}) =>
      socket.send(
        JSON.stringify({
          protocol: "pokerogue-2p-local-input",
          version: 1,
          sessionId: member.lobby.id,
          senderId: "untrusted-client-id",
          senderRole: "host",
          sequence: ++sequence,
          playerIndex: member.seat === "ep" ? "ep" : Number(member.seat.slice(1)) - 1,
          kind,
          button: 0,
          pressed: true,
          ...extra,
        }),
      );
    const title = () =>
      send("state-checkpoint", {
        checkpoint: { fingerprint: "title", summary: { phase: "TitlePhase", uiModeName: "TITLE" } },
      });
    const control = (type, extra = {}) => socket.send(JSON.stringify({ protocol, type, ...extra }));
    return { socket, messages, next, send, title, control };
  };
  const host = async (count = 2, ep = false, capabilities = {}) => {
    const member = await create(count, ep);
    assert.equal(member.status, 201);
    const client = await connect(member, capabilities);
    await client.next(m => m.type === "authenticated");
    client.title();
    await client.next(m => m.type === "status" && m.lobby.hostAtMainMenu);
    return { member, client };
  };
  return { request, create, connect, host };
}

for (const count of [2, 3]) test(`encounter spectators acknowledge P2's private turn (${count} seats)`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTripleFightV1: true, privateTrainerFightV1: true, privateDeferredMoveV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (const seat of ["p2", "p3"].slice(0, count - 1)) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title();
    peers.push(peer);
  }
  await host.next(m => m.type === "status" && m.ready && m.privateTrainerFightV1);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "encounter:17:1:test-turn";
  const picks = peers.map((_, i) => i === 1 ? { actor: 123, slot: 0, move: 74, target: 0 }
    : { kind: "autoFight", actor: -i - 1 });
  for (const peer of peers) peer.control("private-draft", { key });
  for (const turnKey of [key, key + ":review"]) {
    for (let i = 0; i < peers.length; i++) {
      if (i !== 1) peers[i].control("private-fight", { key: turnKey, pick: picks[i] });
    }
    await delay(30);
    for (const peer of peers) assert.ok(!peer.messages.some(m => m.type === "private-fight-result" && m.key === turnKey));
    peers[1].control("private-fight", { key: turnKey, pick: picks[1] });
    for (const peer of peers) {
      assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === turnKey)).picks, picks);
    }
  }
});

for (const count of [2, 3]) test(`final-boss clients reuse profile forwarding and private turns (${count} seats)`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTripleFightV1: true, privateDeferredMoveV1: true };
  const { member, client: host } = await f.host(count, false, cap);
  const peers = [host];
  for (const seat of ["p2", "p3"].slice(0, count - 1)) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title();
    peers.push(peer);
  }
  await host.next(m => m.type === "status" && m.ready);
  for (let index = 0; index < peers.length; index++) {
    const profileSnapshot = { playerIndex: index, playerCardVersion: 1, systemSave: "test-profile", privateFinalBossTurns: true };
    peers[index].send("profile-snapshot", { profileSnapshot });
    for (const peer of peers.filter((_, i) => i !== index)) {
      assert.deepEqual((await peer.next(m => m.kind === "profile-snapshot" && m.profileSnapshot.playerIndex === index)).profileSnapshot, profileSnapshot);
    }
  }
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = JSON.stringify(["seed", 200, 1, ...peers.map((_, i) => 100 + i), 0]);
  const picks = peers.map((_, i) => ({ actor: 100 + i, slot: 0, move: 33, target: 2 }));
  for (const peer of peers) peer.control("private-draft", { key });
  for (const turnKey of [key, key + ":review"]) {
    peers.forEach((peer, i) => peer.control("private-fight", { key: turnKey, pick: picks[i] }));
    for (const peer of peers) {
      assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === turnKey)).picks, picks);
    }
  }
});

test("private fights wait for both seats and publish one ordered batch without revealing drafts", async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTrainerFightV1: true, privateSpecialMoveV1: true, privateDeferredMoveV1: true };
  const { member, client: host } = await f.host(2, false, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), cap);
  guest.title();
  assert.equal((await host.next(m => m.type === "status" && m.ready && m.privateTurnV7)).privateTrainerFightV1, true);
  host.send("input-accepted", { authoritySequence: 1 });
  await guest.next(m => m.kind === "input-accepted");
  const a = { actor: 12, slot: 0, move: 4, target: 1, special: "z" };
  const b = { kind: "switch", actor: 34, reserve: 78, baton: false };
  const result = m => m.type === "private-fight-result";
  const begin = key => { for (const client of [host, guest]) client.control("private-draft", { key }); };
  begin("turn1");
  guest.control("private-fight", { key: "turn1", pick: b });
  guest.control("private-fight", { key: "turn1", pick: a });
  guest.send("state-checkpoint", { checkpoint: { fingerprint: "locked", summary: {} } });
  await host.next(m => m.kind === "state-checkpoint" && m.checkpoint?.fingerprint === "locked");
  assert.ok(!host.messages.some(m => result(m) || m.type === "private-fight"));
  host.control("private-fight", { key: "turn1", pick: a });
  assert.deepEqual((await host.next(result)).picks, [a, b]);
  assert.deepEqual((await guest.next(result)).picks, [a, b]);
  for (const [client, pick] of [[host, a], [guest, b]]) client.control("private-fight", { key: "turn1:review", pick });
  for (const client of [host, guest]) assert.deepEqual((await client.next(result)).picks, [a, b]);
  const auto = { kind: "autoFight", actor: 34 };
  begin("forced");
  for (const key of ["forced", "forced:review"]) {
    host.control("private-fight", { key, pick: a });
    guest.control("private-fight", { key, pick: auto });
    for (const client of [host, guest]) assert.deepEqual((await client.next(result)).picks, [a, auto]);
  }
  guest.control("private-pause", { key: "turn1" }); // Already committed.
  host.control("private-fight", { key: "turn1", pick: a });
  begin("turn2");
  host.control("private-fight", { key: "turn2", pick: null });
  guest.control("private-fight", { key: "turn2", pick: b });
  for (const client of [host, guest]) {
    assert.deepEqual(await client.next(result), { protocol, type: "private-fight-result", key: "turn2", picks: null });
  }
  const medicine = { kind: "medicine", actor: 12, typeId: "ETHER", targetId: 15, moveIndex: 0 };
  const ball = { kind: "ball", actor: 34, ball: 7, targetId: 12 };
  begin("turn3");
  host.control("private-fight", { key: "turn3", pick: medicine });
  guest.control("private-fight", { key: "turn3", pick: ball });
  for (const client of [host, guest]) assert.deepEqual((await client.next(result)).picks, [medicine, ball]);
  host.control("private-fight", { key: "turn3:review", pick: medicine });
  guest.control("private-pause", { key: "turn3" });
  const paused = m => m.type === "private-paused";
  const firstPause = await host.next(paused);
  assert.ok(Number.isSafeInteger(firstPause.openedAt));
  assert.deepEqual(firstPause, { protocol, type: "private-paused", openedAt: firstPause.openedAt, key: "turn3", owner: 1 });
  assert.deepEqual(await guest.next(paused), firstPause);
  host.control("private-pause", { key: "turn3" });
  guest.control("private-fight", { key: "turn3:review", pick: ball });
  host.control("private-draft", { key: "retry" });
  host.control("private-pause", { key: "retry" }); // Other client is still entering its draft.
  guest.control("private-draft", { key: "retry" });
  guest.control("private-pause", { key: "retry" });
  for (const client of [host, guest]) {
    const { openedAt, ...rest } = await client.next(paused);
    assert.ok(Number.isSafeInteger(openedAt));
    assert.deepEqual(rest, { protocol, type: "private-paused", key: "retry", owner: 0 });
    assert.ok(!client.messages.some(m => result(m) || paused(m)));
  }
});

for (const count of [1, 2, 3]) test(`EP and ${count} player seats exchange grouped commands and EP owns its pause`, async t => {
  const f = await fixture(t);
  const cap = { privateEpFightV1: true, privateHordeFightV1: true, privateTowerFightV1: true };
  const { member, client: host } = await f.host(count, true, cap);
  const peers = [host];
  for (const seat of [...["p2", "p3"].slice(0, count - 1), "ep"]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title();
    peers.push(peer);
  }
  const ep = peers.at(-1);
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateEpSeats, peers.length);
  assert.equal(status.privateTowerFightV1, true);
  assert.equal(status.privateHordeFightV1, true);
  assert.equal(status.privateTurnV7, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await ep.next(m => m.kind === "input-accepted");
  const picks = peers.map((_, i) => [{ actor: i, move: 1, slot: 0, target: 0 }]);
  picks.at(-1).push({ actor: 41, kind: "medicine", targetId: 41, typeId: "POTION" });
  for (const peer of peers) peer.control("private-draft", { key: "ep:1" });
  for (const key of ["ep:1", "ep:1:review"]) {
    for (let i = peers.length - 1; i >= 0; i--) peers[i].control("private-fight", { key, pick: picks[i] });
    for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === key)).picks, picks);
  }
  picks.at(-1).push(...[42, 43, 44].map(actor => ({ actor, kind: "pass" })));
  for (const peer of peers) peer.control("private-draft", { key: "ep:horde:1" });
  for (const key of ["ep:horde:1", "ep:horde:1:review"]) {
    for (const [i, peer] of peers.entries()) peer.control("private-fight", { key, pick: picks[i] });
    for (const peer of peers) assert.deepEqual((await peer.next(m => m.type === "private-fight-result" && m.key === key)).picks, picks);
  }
  for (const peer of peers) peer.control("private-draft", { key: "ep:2" });
  ep.control("private-pause", { key: "ep:2" });
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, "ep");
});

for (const supported of [false, true]) test(`2P horde and Tower capabilities are independent, horde guest support=${supported}`, async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateFieldActionsV1: true, privateHordeFightV1: true, privateTowerFightV1: true };
  const { member, client: host } = await f.host(2, false, cap);
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }),
    { ...cap, privateHordeFightV1: supported, privateTowerFightV1: !supported });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateTurnV7, true);
  assert.equal(status.privateHordeFightV1, supported);
  assert.equal(status.privateTowerFightV1, !supported);
  assert.equal(status.privateFieldActionsV1, supported);
});

test("three private battle picks stay hidden until complete and a P3 rejection discards the turn", async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTripleFightV1: true, privateTrainerFightV1: true, privateFieldActionsV1: true };
  const { member, client: host } = await f.host(3, false, cap);
  const peers = [host];
  for (const seat of ["p2", "p3"]) {
    const client = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    client.title();
    peers.push(client);
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateTripleFightV1, true);
  assert.equal(status.privateFieldActionsV1, true);
  assert.equal(status.privateTrainerFightV1, true);
  assert.equal(status.privateTurnV7, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[2].next(m => m.kind === "input-accepted");
  const picks = [
    { actor: 1, move: 33, slot: 0, target: 2 },
    { kind: "ball", actor: 2, ball: 0, targetId: 20 },
    { kind: "switch", actor: 3, reserve: 13, baton: false },
  ];
  for (const key of ["first", "second"]) {
    if (key === "second") {
      picks[1] = { kind: "pass", actor: 2 };
      picks[2] = { kind: "reposition", actor: 3, position: 0 };
    }
    for (const peer of peers) peer.control("private-draft", { key });
    for (const i of [2, 1]) peers[i].control("private-fight", { key, pick: picks[i] });
    peers[1].send("state-checkpoint", { checkpoint: { fingerprint: key, summary: {} } });
    await host.next(m => m.kind === "state-checkpoint" && m.checkpoint?.fingerprint === key);
    assert.ok(!host.messages.some(m => m.type === "private-fight-result"));
    host.control("private-fight", { key, pick: picks[0] });
    for (const peer of peers) assert.deepEqual((await peer.next(m => m.key === key)).picks, picks);
    const review = key + ":review";
    for (const i of [1, 0, 2]) peers[i].control("private-fight", { key: review, pick: i === 2 && key === "second" ? null : picks[i] });
    for (const peer of peers) assert.deepEqual((await peer.next(m => m.key === review)).picks, key === "second" ? null : picks);
  }
  const key = "third";
  for (const peer of peers) peer.control("private-draft", { key });
  for (const i of [0, 1]) peers[i].control("private-fight", { key, pick: picks[i] });
  peers[2].control("private-pause", { key });
  for (const peer of peers) {
    assert.equal((await peer.next(m => m.type === "private-paused" && m.key === key)).owner, 2);
    assert.ok(!peer.messages.some(m => m.type === "private-fight-result" && m.key === key));
  }
});

test("three contest seats reveal only complete ordered ballots; P3 can interrupt the next ballot", async t => {
  const f = await fixture(t);
  const cap = { privateContestV1: true, privateOpeningSwitchV1: true, privateEventVotesV1: true, privateEventVotesV2: true };
  const { member, client: host } = await f.host(3, false, cap);
  const peers = [host];
  for (const seat of ["p2", "p3"]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title();
    peers.push(peer);
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateContestSeats, 3);
  assert.equal(status.privateOpeningSwitchV1, true);
  assert.equal(status.privateEventVotesV2, true);
  assert.equal(status.privateTripleFightV1, false);
  assert.equal(status.privateTurnV7, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[2].next(m => m.kind === "input-accepted");
  const key = "contest:category";
  for (const peer of peers) peer.control("private-draft", { key });
  for (const i of [2, 1]) peers[i].control("private-fight", { key, pick: i });
  peers[1].send("state-checkpoint", { checkpoint: { fingerprint: "waiting", summary: {} } });
  await host.next(m => m.kind === "state-checkpoint" && m.checkpoint?.fingerprint === "waiting");
  assert.ok(!host.messages.some(m => m.type === "private-fight-result"));
  host.control("private-fight", { key, pick: 0 });
  for (const peer of peers) assert.deepEqual((await peer.next(m => m.key === key)).picks, [0, 1, 2]);
  for (const [i, peer] of peers.entries()) peer.control("private-fight", { key: key + ":review", pick: i });
  for (const peer of peers) assert.deepEqual((await peer.next(m => m.key === key + ":review")).picks, [0, 1, 2]);
  const next = "contest:entrant";
  for (const peer of peers) peer.control("private-draft", { key: next });
  host.control("private-fight", { key: next, pick: -1 });
  peers[2].control("private-pause", { key: next });
  for (const peer of peers) assert.equal((await peer.next(m => m.type === "private-paused")).owner, 2);
});

test("one invitation veto ends the ballot once every menu is open, without waiting for other votes", async t => {
  const f = await fixture(t);
  const cap = { privateContestV1: true, privateEventVotesV1: true };
  const { member, client: host } = await f.host(3, false, { ...cap, privateEventVotesV2: true });
  const peers = [host];
  for (const seat of ["p2", "p3"]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), cap);
    peer.title();
    peers.push(peer);
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateEventVotesV1, true);
  assert.equal(status.privateEventVotesV2, false);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = "contest:unanimous:invitation";
  host.control("private-draft", { key });
  peers[1].control("private-draft", { key });
  peers[1].control("private-fight", { key, pick: 1 });
  peers[1].send("state-checkpoint", { checkpoint: { fingerprint: "voted", summary: {} } });
  await host.next(m => m.kind === "state-checkpoint" && m.checkpoint?.fingerprint === "voted");
  assert.ok(!host.messages.some(m => m.type === "private-vetoed"));
  peers[2].control("private-draft", { key });
  for (const peer of peers) assert.deepEqual(await peer.next(m => m.type === "private-vetoed"), {
    protocol, type: "private-vetoed", key,
  });
});

test("one experimental client cannot enable private fights in a mixed room", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateTurnV7: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { privateTurnV6: true });
  guest.title();
  assert.equal((await host.next(m => m.type === "status" && m.ready)).privateTurnV7, false);
});

test("a wild-only guest keeps trainer turns sequential without disabling private wild turns", async t => {
  const f = await fixture(t);
  const { member, client: host } = await f.host(2, false, { privateTurnV7: true, privateTrainerFightV1: true, privateSpecialMoveV1: true, privateDeferredMoveV1: true });
  const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat: "p2" }), { privateTurnV7: true });
  guest.title();
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateTurnV7, true);
  assert.equal(status.privateTrainerFightV1, false);
  assert.equal(status.privateSpecialMoveV1, false);
  assert.equal(status.privateDeferredMoveV1, false);
});

test("a three-human room with a doubles-only guest cannot enable private battles", async t => {
  const f = await fixture(t);
  const cap = { privateTurnV7: true, privateTripleFightV1: true, privateContestV1: true, privateOpeningSwitchV1: true };
  const { member, client: host } = await f.host(3, false, cap);
  for (const seat of ["p2", "p3"]) {
    const guest = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), seat === "p2" ? cap : { privateTurnV7: true, privateContestV1: true });
    guest.title();
  }
  const status = await host.next(m => m.type === "status" && m.ready);
  assert.equal(status.privateContestSeats, 3);
  assert.equal(status.privateOpeningSwitchV1, false);
  assert.equal(status.privateTripleFightV1, false);
  assert.equal(status.privateTurnV7, false);
});

test("health, build compatibility, modes, sanitized names, and private membership tickets", async t => {
  const f = await fixture(t);
  assert.equal((await f.request("/health")).ok, true);
  assert.equal((await f.request("/lobbies", { buildId: "wrong" })).status, 409);
  assert.equal(
    (
      await f.request("/lobbies", {
        setup: { playerCount: 3, enemyPlayer: false, computerPartner: true },
        partySize: 6,
      })
    ).status,
    400,
  );
  assert.equal((await f.create(1, false)).status, 400);
  for (const [count, ep] of [
    [2, false],
    [3, false],
    [1, true],
    [2, true],
    [3, true],
  ]) {
    assert.equal((await f.create(count, ep)).status, 201);
  }
  const member = await f.request("/lobbies", {
    displayName: "<Daniel>\n",
    setup: { playerCount: 2, enemyPlayer: false },
    partySize: 3,
  });
  assert.equal(member.lobby.hostDisplayName, "Daniel");
  assert.equal(member.lobby.partySize, 3);
  const listing = await f.request("/lobbies");
  assert.equal(JSON.stringify(listing).includes(member.token), false);
  assert.equal(
    (await f.request("/lobbies", undefined, { headers: { Origin: "https://unrelated.example" } })).status,
    403,
  );
});

test("joining waits for the host's initial menu and reservations are atomic", async t => {
  const f = await fixture(t);
  const cold = await f.create();
  assert.equal((await f.request(`/lobbies/${cold.lobby.id}/join`, { seat: "p2" })).status, 409);
  const { member } = await f.host();
  const path = `/lobbies/${member.lobby.id}/join`;
  for (const seat of ["p1", "p3", "ep", "unknown"]) assert.equal((await f.request(path, { seat })).status, 400);
  const race = await Promise.all([f.request(path, { seat: "p2" }), f.request(path, { seat: "p2" })]);
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
});

test("rooms isolate traffic, overwrite guest identity, and wait for every seat before gameplay", async t => {
  const f = await fixture(t);
  const a = await f.host(2, true);
  const b = await f.host();
  const guestMember = await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "p2" });
  const guest = await f.connect(guestMember);
  await guest.next(m => m.type === "authenticated");
  guest.title();
  await a.client.next(m => m.kind === "state-checkpoint" && m.playerIndex === 1);
  assert.equal((await a.client.next(m => m.type === "status" && m.lobby.seats.p2)).ready, false);
  a.client.send("input-accepted", { authoritySequence: 1 });
  const epMember = await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "ep" });
  const ep = await f.connect(epMember);
  await ep.next(m => m.type === "authenticated");
  ep.title();
  await a.client.next(m => m.type === "status" && m.ready);
  assert.equal(
    guest.messages.some(m => m.kind === "input-accepted"),
    false,
  );
  guest.send("input-request");
  const input = await a.client.next(m => m.kind === "input-request");
  assert.equal(input.senderRole, "guest");
  assert.notEqual(input.senderId, "untrusted-client-id");
  a.client.send("input-accepted", { authoritySequence: 2 });
  await guest.next(m => m.kind === "input-accepted");
  assert.equal(
    b.client.messages.some(m => m.protocol === "pokerogue-2p-local-input"),
    false,
  );
  assert.equal((await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "p2" })).status, 409);
  a.client.send("state-checkpoint", { checkpoint: { fingerprint: "run", summary: { phase: "CommandPhase" } } });
  await a.client.next(m => m.type === "status" && m.lobby.status === "in-progress");
});

test("invalid, reused, and forged memberships cannot take over a seat", async t => {
  const f = await fixture(t);
  const a = await f.host();
  const duplicate = await f.connect(a.member);
  assert.equal((await once(duplicate.socket, "close"))[0], 4001);
  const invalid = await f.connect(a.member, { token: "not-a-ticket" });
  assert.equal((await once(invalid.socket, "close"))[0], 4001);
  const guestMember = await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "p2" });
  const guest = await f.connect(guestMember);
  await guest.next(m => m.type === "authenticated");
  guest.send("profile-snapshot", { profileSnapshot: { playerIndex: 0, systemSave: "stolen-seat" } });
  assert.equal((await once(guest.socket, "close"))[0], 1008);
  assert.equal((await f.request("/lobbies")).lobbies.length, 0);
});

test("host and guest disconnects remove the lobby and close peers", async t => {
  for (const who of ["host", "guest"]) {
    const f = await fixture(t);
    const a = await f.host();
    const member = await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "p2" });
    const guest = await f.connect(member);
    await guest.next(m => m.type === "authenticated");
    const closed = once((who === "host" ? guest : a.client).socket, "close");
    (who === "host" ? a.client : guest).socket.close();
    await closed;
    assert.deepEqual((await f.request("/lobbies")).lobbies, []);
  }
});

test("abandoned reservations expire, freeing guest seats and removing absent hosts", async t => {
  const f = await fixture(t, { reservationMs: 100, heartbeatMs: 25 });
  const a = await f.host();
  await f.request(`/lobbies/${a.member.lobby.id}/join`, { seat: "p2" });
  await f.create();
  await delay(200);
  const listing = (await f.request("/lobbies")).lobbies;
  assert.equal(listing.length, 1);
  assert.equal(listing[0].seats.p2, undefined);
});

async function disconnectFixture(t, ep, options = {}) {
  const reports = [];
  const f = await fixture(t, { onDisconnect: details => reports.push(details), ...options });
  const capabilities = { privateTurnV7: true, privateTripleFightV1: true, privateEpFightV1: true, privateBattleTeamEditV1: true };
  const { member, client: host } = await f.host(3, ep, capabilities);
  const peers = [host];
  for (const seat of ["p2", "p3", ...(ep ? ["ep"] : [])]) {
    const peer = await f.connect(await f.request(`/lobbies/${member.lobby.id}/join`, { seat }), capabilities);
    peer.title(); peers.push(peer);
  }
  await host.next(m => m.type === "status" && m.ready);
  host.send("input-accepted", { authoritySequence: 1 });
  await peers[1].next(m => m.kind === "input-accepted");
  const key = ep ? "ep:disconnect-test" : "disconnect-test";
  for (const peer of peers) {
    peer.control("private-draft", { key });
    peer.control("battle-team-open", { key });
  }
  for (const peer of peers) await peer.next(m => m.type === "battle-team-ready");
  const pick = i => ep ? [{ actor: i + 1, slot: 0, move: 33, target: null }] : { actor: i + 1, slot: 0, move: 33, target: null };
  host.control("private-fight", { key, pick: pick(0) });
  return { ...f, reports, peers, host, key, pick, member };
}

for (const ep of [false, true]) {
  test(`heartbeat grace tolerates delayed pongs without releasing an incomplete turn (EP=${ep})`, async t => {
    const f = await disconnectFixture(t, ep, { heartbeatMs: 25, heartbeatTimeoutMs: 400 });
    const slow = f.peers.at(-1);
    slow.socket._autoPong = false;
    for (let i = 0; i < 3; i++) await once(slow.socket, "ping");
    assert.equal(slow.socket.readyState, WebSocket.OPEN);
    assert.equal(f.reports.length, 0);
    assert.ok(f.peers.every(p => !p.messages.some(m => m.type === "private-fight-result")));
    slow.socket._autoPong = true;
    await once(slow.socket, "ping");
    await delay(450);
    assert.equal(slow.socket.readyState, WebSocket.OPEN);
    assert.equal(f.reports.length, 0);
    for (let i = 1; i < f.peers.length; i++) f.peers[i].control("private-fight", { key: f.key, pick: f.pick(i) });
    for (const peer of f.peers) assert.equal((await peer.next(m => m.type === "private-fight-result")).picks.length, f.peers.length);
  });

  for (const failure of ["heartbeat", "socket-close", "invalid-pick", "message-burst"]) {
    test(`disconnect diagnostics preserve first seat and cause: ${failure} (EP=${ep})`, async t => {
      const f = await disconnectFixture(t, ep, { heartbeatMs: 25, heartbeatTimeoutMs: 250 });
      const offender = f.peers.at(-1);
      const closed = once(offender.socket, "close");
      if (failure === "heartbeat") {
        offender.socket._autoPong = false;
        const traffic = setInterval(() => {
          if (offender.socket.readyState === WebSocket.OPEN) offender.send("state-checkpoint");
        }, 30);
        t.after(() => clearInterval(traffic));
      } else if (failure === "socket-close") offender.socket.close(1000, "private-client-text-not-for-logs");
      else if (failure === "invalid-pick") offender.control("private-fight", { key: f.key, pick: { actor: 2, slot: 9, move: 33, target: null } });
      else for (let i = 0; i < 125; i++) offender.send("state-checkpoint", { secret: "private-profile-not-for-logs" });
      await closed;
      const notice = await f.host.next(m => m.type === "closed");
      const reason = { heartbeat: "Heartbeat timeout", "socket-close": "Connection closed",
        "invalid-pick": "Invalid private turn", "message-burst": "Message limit exceeded" }[failure];
      assert.equal(notice.message, `${ep ? "EP" : "P3"} disconnected: ${reason}.`);
      assert.equal(notice.disconnect.seat, ep ? "ep" : "p3");
      assert.equal(notice.disconnect.reason, reason);
      assert.equal(f.reports.length, 1);
      assert.deepEqual(notice.disconnect, f.reports[0]);
      assert.ok(notice.disconnect.lastPongAgoMs >= 0);
      assert.ok(notice.disconnect.lastMessageAgoMs >= 0);
      if (failure === "heartbeat") assert.ok(notice.disconnect.pendingPingMs >= 250);
      if (failure === "invalid-pick") {
        assert.equal(notice.disconnect.messageType, "private-fight");
        assert.equal(notice.disconnect.code, 1008);
      }
      if (failure === "message-burst") assert.ok(notice.disconnect.framesInWindow > 120);
      assert.ok(!JSON.stringify(f.reports).includes("private-profile-not-for-logs"));
      assert.ok(!JSON.stringify(f.reports).includes("private-client-text-not-for-logs"));
      assert.ok(!JSON.stringify(f.reports).includes(f.member.token));
      assert.ok(f.peers.every(p => !p.messages.some(m => m.type === "private-fight-result")));
      assert.deepEqual((await f.request("/lobbies")).lobbies, []);
    });
  }
}

function savedRun(count = 2, ep = false) {
  return {
    twoPlayerMode: true,
    multiplayerPlayerCount: count,
    twoPlayerPartySize: 6,
    twoPlayerEnemyPlayerMode: ep,
    seed: "saved-seed",
    waveIndex: 23,
    arena: { biome: 0 },
    enemyParty: [],
    players: Array.from({ length: count }, () => ({ party: [{ species: 1 }] })),
  };
}

async function readyLobby(f, count = 2, ep = false) {
  const { member, client } = await f.host(count, ep);
  const clients = [client];
  const seats = [...Array.from({ length: count - 1 }, (_, i) => `p${i + 2}`), ...(ep ? ["ep"] : [])];
  for (const seat of seats) {
    const ticket = await f.request(`/lobbies/${member.lobby.id}/join`, { seat });
    const guest = await f.connect(ticket);
    await guest.next(m => m.type === "authenticated");
    guest.title();
    clients.push(guest);
  }
  await client.next(m => m.type === "status" && m.ready);
  return { clients, member };
}

async function startSelection(clients, count = 2, ep = false, seed = "new-run-seed") {
  clients[0].send("title-start", { titleStart: {
    action: "new-run", playerCount: count, partySize: 6, vsMode: false,
    enemyPlayerMode: ep, computerPartnerPlayerIndexes: [], seed,
  } });
  await clients[1].next(m => m.kind === "title-start");
  for (const client of clients) client.control("start-wait", { seed });
  const prepares = await Promise.all(clients.map(c => c.next(m => m.type === "start-prepare")));
  assert.ok(prepares.every(m => m.startId === prepares[0].startId));
  return prepares[0].startId;
}

test("new runs wait for host slot confirmation and every guest including EP, once per transaction", async t => {
  for (const last of [0, 3]) {
    const f = await fixture(t);
    const { clients } = await readyLobby(f, 3, true);
    const startId = await startSelection(clients, 3, true);
    clients[last].control("start-ready", { startId: "stale" });
    for (const [index, client] of clients.entries()) {
      if (index !== last) {
        client.control("start-ready", { startId });
        client.control("start-ready", { startId });
      }
    }
    clients[0].send("input-accepted", { authoritySequence: 1 });
    await delay(30);
    assert.ok(clients.every(c => !c.messages.some(m => m.type === "start-commit" || m.kind === "input-accepted")));
    clients[last].control("start-ready", { startId });
    await Promise.all(clients.map(c => c.next(m => m.type === "start-commit" && m.startId === startId)));
    clients[last].control("start-ready", { startId });
    await delay(20);
    assert.ok(clients.every(c => !c.messages.some(m => m.type === "start-commit")));
    clients[0].send("input-accepted", { authoritySequence: 2 });
    await clients[1].next(m => m.kind === "input-accepted" && m.authoritySequence === 2);
  }
});

test("host startup cancellation resets everyone and stale acknowledgements cannot start the next run", async t => {
  const f = await fixture(t);
  const { clients } = await readyLobby(f);
  const startId = await startSelection(clients);
  clients[1].control("start-ready", { startId });
  clients[0].control("start-cancel", { startId });
  await Promise.all(clients.map(c => c.next(m => m.type === "start-cancel" && m.seed === "new-run-seed")));
  for (const client of clients) {
    client.messages.length = 0;
    client.title();
  }
  await clients[0].next(m => m.type === "status" && m.ready);
  const nextId = await startSelection(clients, 2, false, "next-run-seed");
  assert.notEqual(startId, nextId);
  clients[0].control("start-ready", { startId });
  clients[1].control("start-ready", { startId: nextId });
  await delay(20);
  assert.ok(clients.every(c => !c.messages.some(m => m.type === "start-commit")));
  clients[0].control("start-ready", { startId: nextId });
  await Promise.all(clients.map(c => c.next(m => m.type === "start-commit" && m.startId === nextId)));
});

test("startup timeout, disconnect, or a guest cancellation never releases the run", async t => {
  for (const failure of ["timeout", "disconnect", "guest-cancel"]) {
    const f = await fixture(t, { loadTimeoutMs: failure === "timeout" ? 100 : 3000 });
    const { clients } = await readyLobby(f);
    const startId = await startSelection(clients);
    clients[0].control("start-ready", { startId });
    if (failure === "disconnect") clients[1].socket.close();
    if (failure === "guest-cancel") clients[1].control("start-cancel", { startId });
    await clients[0].next(m => m.type === "closed");
    assert.ok(clients.every(c => !c.messages.some(m => m.type === "start-commit")));
    assert.equal((await f.request("/lobbies")).lobbies.length, 0);
  }
});

test("saved runs transfer identically and wait for every seat, including EP, before resuming", async t => {
  const f = await fixture(t);
  const { clients } = await readyLobby(f, 3, true);
  const other = await f.host();
  const snapshot = JSON.stringify(savedRun(3, true));
  clients[0].control("load-request", { snapshot });
  const prepare = await Promise.all(clients.map(c => c.next(m => m.type === "load-prepare")));
  assert.ok(prepare.every(m => m.snapshot === snapshot && m.loadId === prepare[0].loadId));
  assert.equal(
    other.client.messages.some(m => m.type === "load-prepare"),
    false,
  );
  const ack = { loadId: prepare[0].loadId, snapshotHash: prepare[0].snapshotHash, stateHash: "a".repeat(64) };
  clients[0].control("load-ready", { ...ack, loadId: "stale" });
  for (const c of clients.slice(0, -1)) c.control("load-ready", ack);
  clients[0].control("load-ready", ack); // Duplicate must not count as another seat.
  clients[0].send("input-accepted", { authoritySequence: 1 });
  clients[0].title(); // Presence cannot reopen the readiness gate during restoration.
  await clients[0].next(m => m.type === "status" && !m.ready && m.lobby.status === "starting");
  await delay(30);
  assert.ok(clients.every(c => !c.messages.some(m => m.type === "load-commit" || m.kind === "input-accepted")));
  clients.at(-1).control("load-ready", ack);
  await Promise.all(clients.map(c => c.next(m => m.type === "load-commit" && m.loadId === ack.loadId)));
  await clients[0].next(m => m.type === "status" && m.ready && m.lobby.status === "in-progress");
  clients[0].send("input-accepted", { authoritySequence: 2 });
  await clients[1].next(m => m.kind === "input-accepted" && m.authoritySequence === 2);
});

test("incompatible saves are rejected without closing the ready lobby", async t => {
  const f = await fixture(t);
  const { clients } = await readyLobby(f);
  for (const mismatch of [
    { multiplayerPlayerCount: 3 },
    { twoPlayerEnemyPlayerMode: true },
    { twoPlayerPartySize: 3 },
    { twoPlayerComputerPartner: true },
    { computerPartnerKeys: { 1: "alex" } },
    { computerPartnerPlayerIndexes: [1] },
    { players: [{ party: [{}] }, { party: [{ computerPartnerAce: true }] }] },
    { waveIndex: 0 },
    { players: [] },
  ]) {
    clients[0].control("load-request", { snapshot: JSON.stringify({ ...savedRun(), ...mismatch }) });
    await clients[0].next(m => m.type === "load-error");
  }
  clients[0].control("title-reset");
  await Promise.all(clients.map(c => c.next(m => m.type === "title-reset")));
  assert.equal((await f.request("/lobbies")).lobbies.length, 1);
  assert.ok(clients.every(c => !c.messages.some(m => m.type === "load-prepare")));
});

test("failed restoration, corrupt acknowledgement, divergent state, and timeout never commit", async t => {
  for (const failure of ["client", "snapshot", "state", "timeout"]) {
    const f = await fixture(t, { loadTimeoutMs: failure === "timeout" ? 100 : 3000 });
    const { clients } = await readyLobby(f);
    clients[0].control("load-request", { snapshot: JSON.stringify(savedRun()) });
    const prepare = await clients[0].next(m => m.type === "load-prepare");
    const ack = { loadId: prepare.loadId, snapshotHash: prepare.snapshotHash, stateHash: "a".repeat(64) };
    clients[0].control("load-ready", ack);
    if (failure === "client") clients[1].control("load-failed", { loadId: ack.loadId, message: "No empty save slot" });
    if (failure === "snapshot") clients[1].control("load-ready", { ...ack, snapshotHash: "wrong" });
    if (failure === "state") clients[1].control("load-ready", { ...ack, stateHash: "b".repeat(64) });
    const closed = await clients[0].next(m => m.type === "closed");
    assert.ok(closed.message);
    assert.ok(clients.every(c => !c.messages.some(m => m.type === "load-commit")));
    assert.equal((await f.request("/lobbies")).lobbies.length, 0);
  }
});

test("guests cannot initiate loading and the old slot-number load cannot bypass verification", async t => {
  for (const legacy of [false, true]) {
    const f = await fixture(t);
    const { clients } = await readyLobby(f);
    const socket = clients[legacy ? 0 : 1].socket;
    const closed = once(socket, "close");
    if (legacy) clients[0].send("title-start", { titleStart: { action: "load-session", slotId: 0 } });
    else clients[1].control("load-request", { snapshot: JSON.stringify(savedRun()) });
    assert.equal((await closed)[0], 1008);
  }
});

test("hosts select compatible Co-op, Vs, or EP modes and repeated announcements preserve that choice", async t => {
  for (const [count, ep, vs] of [
    [2, false, false],
    [2, false, true],
    [3, false, false],
    [3, false, true],
    [1, true, false],
    [2, true, false],
    [3, true, false],
  ]) {
    const f = await fixture(t);
    const { clients, member } = await readyLobby(f, count, ep);
    const titleStart = {
      action: "new-run",
      playerCount: count,
      partySize: 6,
      vsMode: vs,
      enemyPlayerMode: ep,
      computerPartnerPlayerIndexes: [],
    };
    clients[0].send("title-start", { titleStart });
    const received = await clients[1].next(m => m.kind === "title-start");
    assert.deepEqual(received.titleStart, titleStart);
    const runMode = ep ? "ep" : vs ? "vs" : "coop";
    const lobby = (await f.request("/lobbies")).lobbies.find(l => l.id === member.lobby.id);
    assert.equal(lobby.runMode, runMode);
    assert.equal(lobby.hostAtMainMenu, false);
    clients[0].send("title-start", { titleStart });
    await clients[1].next(m => m.kind === "title-start");
  }
});

test("run starts cannot change reserved seats, add CPUs, or combine Vs with EP", async t => {
  for (const [count, ep, extra] of [
    [2, false, { playerCount: 3 }],
    [3, false, { playerCount: 2 }],
    [2, false, { enemyPlayerMode: true }],
    [1, true, { vsMode: true }],
    [3, true, { vsMode: true }],
    [2, false, { computerPartnerPlayerIndexes: [1] }],
    [2, false, { computerPartnerKeys: { 1: "alex" } }],
    [2, false, { partySize: 3 }],
  ]) {
    const f = await fixture(t);
    const { clients } = await readyLobby(f, count, ep);
    const closed = once(clients[0].socket, "close");
    clients[0].send("title-start", {
      titleStart: {
        action: "new-run",
        playerCount: count,
        partySize: 6,
        vsMode: false,
        enemyPlayerMode: ep,
        computerPartnerPlayerIndexes: [],
        ...extra,
      },
    });
    assert.equal((await closed)[0], 1008);
    assert.equal(
      clients[1].messages.some(m => m.kind === "title-start"),
      false,
    );
  }
});

test("Vs saves resume in matching human lobbies, but EP lobbies reject them", async t => {
  for (const count of [2, 3]) {
    const f = await fixture(t);
    const { clients } = await readyLobby(f, count);
    const snapshot = JSON.stringify({ ...savedRun(count), twoPlayerVsMode: true });
    clients[0].control("load-request", { snapshot });
    const prepare = await Promise.all(clients.map(c => c.next(m => m.type === "load-prepare")));
    assert.ok(prepare.every(m => JSON.parse(m.snapshot).twoPlayerVsMode));
    for (const client of clients)
      client.control("load-ready", {
        loadId: prepare[0].loadId,
        snapshotHash: prepare[0].snapshotHash,
        stateHash: "a".repeat(64),
      });
    await Promise.all(clients.map(c => c.next(m => m.type === "load-commit")));
    assert.equal((await f.request("/lobbies")).lobbies[0].runMode, "vs");
  }
  const f = await fixture(t);
  const { clients } = await readyLobby(f, 1, true);
  clients[0].control("load-request", { snapshot: JSON.stringify({ ...savedRun(1, true), twoPlayerVsMode: true }) });
  await clients[0].next(m => m.type === "load-error");
  assert.equal(
    clients[1].messages.some(m => m.type === "load-prepare"),
    false,
  );
});
