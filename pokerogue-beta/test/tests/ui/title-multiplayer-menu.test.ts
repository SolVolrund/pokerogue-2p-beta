import type { TwoPlayerTitleStart } from "#app/two-player-input-transport";
import { GameModes } from "#enums/game-modes";
import { PlayerGender } from "#enums/player-gender";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { CommandPhase } from "#phases/command-phase";
import { EncounterPhase } from "#phases/encounter-phase";
import { TitlePhase } from "#phases/title-phase";
import { GameData } from "#system/game-data";
import { GameManager } from "#test/framework/game-manager";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import type { ModalConfig } from "#ui/modal-ui-handler";
import * as PartnerProfiles from "#utils/computer-partner-profile";
import {
  getOnlineLobbyLabel,
  getOnlineLobbySeats,
  isOnlineLobbyJoinable,
  ONLINE_LOBBY_SETUPS,
  type OnlineLobbySummary,
} from "#utils/online-lobby";
import { normalizePlayerDisplayName } from "#utils/player-display-name";
import i18next from "i18next";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Multiplayer menu preparation", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let title: TitlePhase;
  let menu: ReturnType<
    typeof vi.fn<(text: string, options: OptionSelectItem[], config?: Partial<OptionSelectConfig>) => void>
  >;

  const initialUrl = window.location.href;
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState({}, "", initialUrl);
    sessionStorage.removeItem("pokerogue-online-membership-v1");
  });

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.runToTitle();
    game.scene.configureTwoPlayerMode(false);
    title = new TitlePhase();
    menu = vi.fn();
    title["showOptionSelectWithText"] = menu;
  });

  function options(): OptionSelectItem[] {
    return menu.mock.calls.at(-1)![1];
  }

  function select(label: string): void {
    const option = options().find(item => item.label === label);
    expect(option).toBeDefined();
    expect(option!.disabled).not.toBe(true);
    expect(option!.handler()).toBe(true);
  }

  it.each(["ally", "opponent", "ep"] as const)("shows the seven-column trainer preview in the %s picker", picker => {
    vi.spyOn(game.scene, "getTrainerGender").mockReturnValue(PlayerGender.MALE);
    vi.spyOn(game.scene.gameData, "isComputerPartnerUnlocked").mockReturnValue(true);
    if (picker === "ep") {
      title["showEnemyPlayerCpuProfileSelect"](GameModes.CLASSIC, 1);
    } else {
      title["showComputerPartnerSelect"](GameModes.CLASSIC, 2, undefined, undefined, undefined, picker === "opponent");
    }
    const entries = options();
    const rows = Array.from({ length: 6 }, (_, row) =>
      Array.from({ length: 7 }, (_, column) => entries[column * 6 + row].label),
    );
    expect(rows).toEqual([
      ["Amber", "Dawn?", "Burgh", "Blaine", "Whitney", "Red", "Elio"],
      ["Cheryl", "Bianca?", "Nanu", "Winona", "Roxie", "Kris", "Gloria"],
      ["Riley", "Duplica?", "Raihan", "Acerola", "Sabrina", "May", "Florian"],
      ["Mira", "Molly", "Iono", "Gardenia", "Brock", "Dawn", "-"],
      ["Buck", "AmberTwo", "Valerie", "Clay", "Jasmine", "Rosa", "-"],
      ["Marley", "Joy", "Korrina", "Grusha", "Nessa", "Calem", "-"],
    ]);
    expect(entries).toHaveLength(43);
    expect(entries.at(-1)!.label).toBe(i18next.t("menu:cancel"));
    expect(menu.mock.calls.at(-1)![2]?.gridLayout).toMatchObject({
      rows: 6,
      columns: 7,
      slotCount: 42,
      columnGap: 6,
      centerLastOption: true,
    });
    for (const entry of entries.slice(10, 42).filter(entry =>
      !["Winona", "AmberTwo", "Joy", "Whitney", "Sabrina", "Gardenia", "Blaine", "Jasmine", "Brock", "Acerola", "Valerie", "Kris", "Red", "May", "Dawn", "Rosa", "Calem", "Elio"].includes(entry.label),
    )) {
      expect(entry.disabled).toBe(true);
      expect(entry.style).toBe(TextStyle.SETTINGS_LOCKED);
      expect(entry.handler()).toBe(false);
    }
    expect(menu).toHaveBeenCalledOnce();
    expect(entries[0].disabled).toBe(picker === "ep" ? true : undefined);
    expect(entries[1].disabled).not.toBe(true);
    expect(entries[10].disabled).not.toBe(true);
    expect(entries[11].disabled).not.toBe(true);
    expect(entries[16].disabled).not.toBe(true);
    expect(entries[18].disabled).not.toBe(true);
    expect(entries[20].disabled).not.toBe(true);
    expect(entries[21].disabled).not.toBe(true);
    expect(entries[24].disabled).not.toBe(true);
    expect(entries[26].disabled).not.toBe(true);
    expect(entries[27].disabled).not.toBe(true);
    expect(entries[28].disabled).not.toBe(true);
    expect(entries[31].disabled).not.toBe(true);
    expect(entries[30].disabled).not.toBe(true);
    expect(entries[32].disabled).not.toBe(true);
    expect(entries[33].disabled).not.toBe(true);
    expect(entries[34].disabled).not.toBe(true);
    expect(entries[35].disabled).not.toBe(true);
    expect(entries[36].disabled).not.toBe(true);
  });

  it("unlocks Elio in his existing slot only after a Gen 7 Monogen clear", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_SIX_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[36].label).toBe("Elio");
    expect(options()[36].disabled).toBe(true);
    expect(options()[36].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_SEVEN_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Elio");
    expect(game.scene.getComputerPartnerKey(1)).toBe("elio");
  });

  it("unlocks Calem in his existing slot only after a Gen 6 Monogen clear", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_FIVE_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[35].label).toBe("Calem");
    expect(options()[35].disabled).toBe(true);
    expect(options()[35].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_SIX_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Calem");
    expect(game.scene.getComputerPartnerKey(1)).toBe("calem");
  });

  it("unlocks Rosa in her existing slot only after a Gen 5 Monogen clear", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_FOUR_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[34].label).toBe("Rosa");
    expect(options()[34].disabled).toBe(true);
    expect(options()[34].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_FIVE_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Rosa");
    expect(game.scene.getComputerPartnerKey(1)).toBe("rosa");
  });

  it("unlocks Gen 4 Dawn separately from Dawn? in her existing slot", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_THREE_VICTORY = 1;
    game.scene.gameData.computerPartnerUnlocks.dawn_zorua = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[6].label).toBe("Dawn?");
    expect(options()[33].label).toBe("Dawn");
    expect(options()[33].disabled).toBe(true);
    expect(options()[33].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_FOUR_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Dawn");
    expect(game.scene.getComputerPartnerKey(1)).toBe("dawn");
  });

  it("unlocks May in her existing slot only after a Gen 3 Monogen clear", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_TWO_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[32].label).toBe("May");
    expect(options()[32].disabled).toBe(true);
    expect(options()[32].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_THREE_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("May");
    expect(game.scene.getComputerPartnerKey(1)).toBe("may");
  });

  it("unlocks Red in his existing slot only after a Gen 1 Monogen clear", () => {
    game.scene.gameData.achvUnlocks.MONO_GEN_TWO_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[30].label).toBe("Red");
    expect(options()[30].disabled).toBe(true);
    expect(options()[30].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_ONE_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Red");
    expect(game.scene.getComputerPartnerKey(1)).toBe("red");
  });

  it("unlocks Kris in her existing slot only after a Gen 2 Monogen clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[31].label).toBe("Kris");
    expect(options()[31].disabled).toBe(true);
    expect(options()[31].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GEN_TWO_VICTORY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Kris");
    expect(game.scene.getComputerPartnerKey(1)).toBe("kris");
  });

  it("makes Joy immediately selectable in her existing slot", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[11].label).toBe("Joy");
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Joy");
    expect(game.scene.getComputerPartnerKey(1)).toBe("joy");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables AmberTwo in her existing slot after her trainer unlock when the requirement is enabled", () => {
    const isLocked = PartnerProfiles.isComputerPartnerLockedByDefault;
    vi.spyOn(PartnerProfiles, "isComputerPartnerLockedByDefault")
      .mockImplementation(key => key === "amber_two" || isLocked(key));
    game.scene.gameData.computerPartnerUnlocks = {};
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[10].label).toBe("AmberTwo");
    expect(options()[10].disabled).toBe(true);
    game.scene.gameData.unlockComputerPartner("amber_two");
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("AmberTwo");
    expect(game.scene.getComputerPartnerKey(1)).toBe("amber_two");
  });

  it("cycles between locked partners and lets an independently unlocked Ash be selected", () => {
    game.scene.gameData.computerPartnerUnlocks = {};
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const slot = options()[10];
    expect(slot.label).toBe("AmberTwo");
    expect(slot.disabled).toBe(true);
    expect(slot.onCycle?.()).toBe(true);
    expect(slot.label).toBe("Ash Ketchum");
    expect(slot.disabled).toBe(true);
    expect(slot.handler()).toBe(false);
    game.scene.gameData.unlockComputerPartner("ash_ketchum");
    slot.onCycle!();
    expect(slot.label).toBe("AmberTwo");
    expect(slot.handler()).toBe(false);
    slot.onCycle!();
    vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Ash Ketchum");
    expect(game.scene.getComputerPartnerKey(1)).toBe("ash_ketchum");
    expect(Object.keys(game.scene.gameData.computerPartnerUnlocks)).toEqual(["ash_ketchum"]);
  });

  it.each(["ally", "opponent", "ep"] as const)("cycles Roxie's placeholder to Janine with the Poison unlock in the %s picker", picker => {
    const show = () => picker === "ep"
      ? title["showEnemyPlayerCpuProfileSelect"](GameModes.CLASSIC, 1)
      : title["showComputerPartnerSelect"](GameModes.CLASSIC, 2, undefined, undefined, undefined, picker === "opponent");
    show();
    let slot = options()[25];
    expect(slot.label).toBe("Roxie");
    expect(slot.disabled).toBe(true);
    expect(slot.onCycle?.()).toBe(true);
    expect(slot.label).toBe("Janine");
    expect(slot.disabled).toBe(true);
    expect(slot.handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_POISON = 1;
    show();
    slot = options()[25];
    expect(slot.label).toBe("Janine");
    expect(slot.disabled).not.toBe(true);
    slot.onCycle!();
    expect(slot.label).toBe("Roxie");
    expect(slot.disabled).toBe(true);
    expect(slot.handler()).toBe(false);
    slot.onCycle!();
    expect(slot.label).toBe("Janine");
    expect(slot.disabled).not.toBe(true);
  });

  it("selects Janine from Roxie's slot and disallows selecting her twice", () => {
    game.scene.gameData.achvUnlocks.MONO_POISON = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 3);
    options()[25].onCycle!();
    select("Janine");
    expect(options()[25].label).toBe("Janine");
    expect(options()[25].disabled).toBe(true);
    expect(options()[25].handler()).toBe(false);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Cheryl");
    expect(game.scene.getComputerPartnerKey(1)).toBe("janine");
    expect(game.scene.getComputerPartnerKey(2)).toBe("cheryl");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 3, [1, 2]);
  });

  it.each(["ally", "opponent", "ep"] as const)("cycles Nessa's placeholder to Misty with the Water unlock in the %s picker", picker => {
    const show = () => picker === "ep"
      ? title["showEnemyPlayerCpuProfileSelect"](GameModes.CLASSIC, 1)
      : title["showComputerPartnerSelect"](GameModes.CLASSIC, 2, undefined, undefined, undefined, picker === "opponent");
    show();
    let slot = options()[29];
    expect(slot.label).toBe("Nessa");
    expect(slot.disabled).toBe(true);
    expect(slot.onCycle?.()).toBe(true);
    expect(slot.label).toBe("Misty");
    expect(slot.disabled).toBe(true);
    expect(slot.handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_WATER = 1;
    show();
    slot = options()[29];
    expect(slot.label).toBe("Misty");
    expect(slot.disabled).not.toBe(true);
    slot.onCycle!();
    expect(slot.label).toBe("Nessa");
    expect(slot.disabled).toBe(true);
    expect(slot.handler()).toBe(false);
    slot.onCycle!();
    expect(slot.label).toBe("Misty");
    expect(slot.disabled).not.toBe(true);
  });

  it("selects Misty from Nessa's slot and disallows selecting her twice", () => {
    game.scene.gameData.achvUnlocks.MONO_WATER = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 3);
    options()[29].onCycle!();
    select("Misty");
    expect(options()[29].label).toBe("Misty");
    expect(options()[29].disabled).toBe(true);
    expect(options()[29].handler()).toBe(false);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Cheryl");
    expect(game.scene.getComputerPartnerKey(1)).toBe("misty");
    expect(game.scene.getComputerPartnerKey(2)).toBe("cheryl");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 3, [1, 2]);
  });

  it("enables Whitney in her existing slot only after a Normal monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[24].label).toBe("Whitney");
    expect(options()[24].disabled).toBe(true);
    expect(options()[24].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_NORMAL = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Whitney");
    expect(game.scene.getComputerPartnerKey(1)).toBe("whitney");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Sabrina in her existing slot only after a Psychic monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[26].label).toBe("Sabrina");
    expect(options()[26].disabled).toBe(true);
    expect(options()[26].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_PSYCHIC = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Sabrina");
    expect(game.scene.getComputerPartnerKey(1)).toBe("sabrina");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Gardenia in her existing slot only after a Grass monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[21].label).toBe("Gardenia");
    expect(options()[21].disabled).toBe(true);
    expect(options()[21].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GRASS = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Gardenia");
    expect(game.scene.getComputerPartnerKey(1)).toBe("gardenia");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Blaine in his existing slot only after a Fire monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[18].label).toBe("Blaine");
    expect(options()[18].disabled).toBe(true);
    expect(options()[18].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_FIRE = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Blaine");
    expect(game.scene.getComputerPartnerKey(1)).toBe("blaine");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Jasmine in her existing slot only after a Steel monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[28].label).toBe("Jasmine");
    expect(options()[28].disabled).toBe(true);
    expect(options()[28].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_STEEL = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Jasmine");
    expect(game.scene.getComputerPartnerKey(1)).toBe("jasmine");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Brock in his existing slot only after a Rock monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[27].label).toBe("Brock");
    expect(options()[27].disabled).toBe(true);
    expect(options()[27].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_ROCK = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Brock");
    expect(game.scene.getComputerPartnerKey(1)).toBe("brock");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Acerola in her existing slot only after a Ghost monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[20].label).toBe("Acerola");
    expect(options()[20].disabled).toBe(true);
    expect(options()[20].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_GHOST = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Acerola");
    expect(game.scene.getComputerPartnerKey(1)).toBe("acerola");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Valerie in her existing slot only after a Fairy monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[16].label).toBe("Valerie");
    expect(options()[16].disabled).toBe(true);
    expect(options()[16].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_FAIRY = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Valerie");
    expect(game.scene.getComputerPartnerKey(1)).toBe("valerie");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("enables Winona in her existing slot only after a Flying monotype clear", () => {
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    expect(options()[19].label).toBe("Winona");
    expect(options()[19].disabled).toBe(true);
    expect(options()[19].handler()).toBe(false);
    game.scene.gameData.achvUnlocks.MONO_FLYING = 1;
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 2);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Winona");
    expect(game.scene.getComputerPartnerKey(1)).toBe("winona");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 2, [1]);
  });

  it("preserves unlock, duplicate-partner, selection and cancel behavior with the preview entries", () => {
    vi.spyOn(game.scene.gameData, "isComputerPartnerUnlocked").mockImplementation(key => key !== "dawn_zorua");
    title["showComputerPartnerSelect"](GameModes.CLASSIC, 3);
    select("Cheryl");
    for (const label of ["Cheryl", "Dawn?"]) {
      const entry = options().find(option => option.label === label)!;
      expect(entry.disabled).toBe(true);
      expect(entry.handler()).toBe(false);
    }
    select(i18next.t("menu:cancel"));
    expect(options().find(option => option.label === "Cheryl")!.disabled).not.toBe(true);
    const nextMenu = vi.spyOn(title as any, "showTwoPlayerModeSelect").mockImplementation(() => {});
    select("Cheryl");
    select("Riley");
    expect(nextMenu).toHaveBeenCalledWith(GameModes.CLASSIC, 3, [1, 2]);
  });

  it.each([
    [2, false, ["2P", "P.Vs.P"]],
    [3, false, ["3P", "P.Vs.P.Vs.P"]],
    [1, true, ["P.Vs.EP"]],
    [2, true, ["2P.Vs.EP"]],
    [3, true, ["3P.Vs.EP"]],
  ] as const)("limits a %i-player EP=%s Online lobby to its compatible run modes", (count, ep, labels) => {
    window.history.replaceState({}, "", "?onlineLobby=1&twoPlayerSession=mode-test");
    sessionStorage.setItem(
      "pokerogue-online-membership-v1",
      JSON.stringify({
        lobby: { id: "mode-test", setup: { label: "Test", playerCount: count, enemyPlayer: ep }, partySize: 6 },
        seat: "p1",
      }),
    );
    const start = vi.spyOn(title as any, "startMultiplayerRun").mockImplementation(() => {});
    title["showPlayerCountSelect"](GameModes.CLASSIC);
    expect(options().map(option => option.label)).toEqual([...labels, i18next.t("menu:cancel")]);
    labels.forEach((label, index) => {
      select(label);
      expect(start).toHaveBeenLastCalledWith(GameModes.CLASSIC, count, 6, [], !ep && index === 1, ep);
    });
    title["showPlayerCountSelect"](GameModes.DAILY);
    for (const option of options().slice(0, -1)) {
      expect(option.disabled).toBe(true);
      expect(option.handler()).toBe(false);
    }
  });

  it.each([2, 3] as const)("sends the host's %i-player Vs choice to a guest without assigning CPUs", count => {
    vi.spyOn(title as any, "validateChallengePlayers").mockReturnValue(true);
    vi.spyOn(title as any, "announceTwoPlayerProfileForStartup").mockImplementation(() => {});
    vi.spyOn(title as any, "waitForTwoPlayerProfilesBeforeRun").mockImplementation(() => {});
    const broadcast = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerTitleStart").mockReturnValue(true);
    title["startMultiplayerRun"](GameModes.CLASSIC, count, 6, [], true);
    const message = broadcast.mock.calls[0][0];
    expect(message).toMatchObject({
      playerCount: count,
      vsMode: true,
      enemyPlayerMode: false,
      computerPartnerPlayerIndexes: [],
    });
    game.scene.configureTwoPlayerMode(true, 6, false, count);
    game.scene.twoPlayerLocalInputSeat = 1;
    expect(title["applyRemoteTwoPlayerTitleStart"](JSON.parse(JSON.stringify(message)))).toBe(true);
    expect(game.scene.twoPlayerVsMode).toBe(true);
    expect(game.scene.multiplayerPlayerCount).toBe(count);
    expect(game.scene.twoPlayerComputerPartner).toBe(false);
  });

  it.each([
    [2, false],
    [3, false],
    [1, true],
    [2, true],
    [3, true],
  ] as const)("keeps human seats human when receiving a %i-player EP=%s run start without CPU metadata", (count, ep) => {
    game.scene.configureTwoPlayerMode(true, 6, false, count, [], false, ep);
    game.scene.twoPlayerLocalInputSeat = ep ? "ep" : 1;
    vi.spyOn(title as any, "announceTwoPlayerProfileForStartup").mockImplementation(() => {});
    vi.spyOn(title as any, "waitForTwoPlayerProfilesBeforeRun").mockImplementation(() => {});
    expect(
      title["applyRemoteTwoPlayerTitleStart"]({
        action: "new-run",
        gameMode: GameModes.CLASSIC,
        playerCount: count,
        partySize: 6,
        enemyPlayerMode: ep,
      }),
    ).toBe(true);
    expect(game.scene.twoPlayerComputerPartner).toBe(false);
    expect(game.scene.getComputerPartnerPlayerIndexes()).toEqual([]);
    for (const player of game.scene.getActivePlayerIndexes()) {
      expect(game.scene.isComputerPartnerPlayer(player)).toBe(false);
    }
  });

  it("broadcasts an explicit empty CPU-seat list and reproduces the host configuration on the guest", () => {
    vi.spyOn(title as any, "validateChallengePlayers").mockReturnValue(true);
    vi.spyOn(title as any, "announceTwoPlayerProfileForStartup").mockImplementation(() => {});
    vi.spyOn(title as any, "waitForTwoPlayerProfilesBeforeRun").mockImplementation(() => {});
    const broadcast = vi.spyOn(game.scene.uiInputs, "broadcastTwoPlayerTitleStart").mockReturnValue(true);
    title["startMultiplayerRun"](GameModes.CLASSIC, 2, 6);
    const message = broadcast.mock.calls[0][0];
    expect(message.computerPartnerPlayerIndexes).toEqual([]);
    const hostSeats = game.scene.getComputerPartnerPlayerIndexes();
    // A stale local CPU selection must also be cleared by the host's explicit configuration.
    game.scene.configureTwoPlayerMode(true, 6, true, 2, [1]);
    game.scene.twoPlayerLocalInputSeat = 1;
    title["applyRemoteTwoPlayerTitleStart"](JSON.parse(JSON.stringify(message)));
    expect(game.scene.getComputerPartnerPlayerIndexes()).toEqual(hostSeats);
    expect(game.scene.twoPlayerComputerPartner).toBe(false);
    expect(new EncounterPhase(false).getComputerPartnerCaptureAnnouncement()).toBeUndefined();
    const command = new CommandPhase(1);
    expect(command["isComputerPartnerCommand"]()).toBe(false);
    const wait = vi.spyOn(game.scene, "waitForPlayerInput");
    command["setActiveCommandPlayer"]();
    expect(wait).toHaveBeenCalledWith(1);
    expect(game.scene.inputOwner).toBe(1);
  });

  it("preserves explicit CPU seats and older keyed CPU starts without inventing extra partners", () => {
    const base: TwoPlayerTitleStart = { action: "new-run", gameMode: GameModes.CLASSIC, playerCount: 3 };
    const seats = (extra: Partial<TwoPlayerTitleStart>) =>
      title["getTitleStartComputerPartnerPlayerIndexes"]({ ...base, ...extra }, 3);
    expect(seats({ computerPartnerPlayerIndexes: [2], computerPartnerKeys: { 2: "alex" } })).toEqual([2]);
    expect(seats({ computerPartnerKeys: { 1: "cheryl" } })).toEqual([1]);
    expect(seats({ computerPartnerPlayerIndexes: [0] })).toEqual([]);
    expect(seats({ computerPartnerPlayerIndexes: [2, 2] })).toEqual([2]);
    expect(seats({ enemyPlayerMode: true, computerPartnerPlayerIndexes: [0, 2] })).toEqual([0, 2]);
    expect(seats({ computerPartnerPlayerIndexes: [], computerPartnerKeys: { 1: "alex" } })).toEqual([]);
  });

  it("preserves LAN host routes and returns to the right parent menus", () => {
    const host = vi.spyOn(title as any, "hostMultiplayerLobby").mockImplementation(() => {});
    title["showMultiplayerSelect"]();
    expect(options().map(option => option.label)).toEqual(["Online", "LAN", "Back"]);
    select("LAN");
    select("Host 2P");
    select(i18next.t("menu:cancel"));
    expect(menu.mock.calls.at(-1)![0]).toBe("LAN / Hamachi");
    select("Host 1P.Vs.EP");
    expect(host).toHaveBeenCalledWith(1, 6, [], true);
    title["showLanMultiplayerSelect"]();
    const cpu = options().find(option => option.label.includes("CPU"))!;
    expect(cpu.disabled).toBe(true);
    expect(cpu.handler()).toBe(false);
    select("Back");
    expect(options().map(option => option.label)).toEqual(["Online", "LAN", "Back"]);
  });

  it("lets users explore Online without opening sockets or navigating to LAN", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_ONLINE_SERVICE_URL", "");
    const socket = vi.spyOn(window, "WebSocket");
    const host = vi.spyOn(title as any, "hostMultiplayerLobby");
    title["showMultiplayerSelect"]();
    select("Online");
    select("Host Game");
    expect(options().map(option => option.label)).toContain("1P + EP");
    expect(options().find(option => option.label.includes("CPU"))?.disabled).toBe(true);
    select("1P + EP");
    expect(options().find(option => option.label === "EP - Open")).toBeDefined();
    expect(
      options()
        .find(option => option.label === "Create Lobby (Unavailable)")
        ?.handler(),
    ).toBe(false);
    select("Back");
    select("Back");
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    select("Join Game");
    expect(mode).toHaveBeenLastCalledWith(
      UiMode.ONLINE_LOBBY,
      expect.objectContaining({
        demo: true,
        lobbies: [expect.objectContaining({ id: "demo-lobby" })],
      }),
    );
    expect(socket).not.toHaveBeenCalled();
    expect(host).not.toHaveBeenCalled();
  });

  it("uses the live directory when a service is configured", () => {
    vi.stubEnv("VITE_ONLINE_SERVICE_URL", "http://127.0.0.1:8788");
    title["showOnlineMultiplayerSelect"]();
    select("Host Game");
    select("3P + EP");
    expect(options().find(option => option.label === "Create Lobby")?.disabled).not.toBe(true);
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    title["showOnlineLobbyBrowser"]();
    expect(mode).toHaveBeenLastCalledWith(
      UiMode.ONLINE_LOBBY,
      expect.objectContaining({
        demo: false,
        lobbies: [],
        loadLobbies: expect.any(Function),
        onJoin: expect.any(Function),
      }),
    );
  });

  it("disables underway listings and identifies occupied or unavailable seats", () => {
    const waiting: OnlineLobbySummary = {
      id: "waiting",
      setup: ONLINE_LOBBY_SETUPS.find(setup => setup.label === "3P + EP")!,
      hostAtMainMenu: true,
      status: "waiting",
      seats: { p1: { displayName: "Daniel" }, p3: { displayName: "Alex" } },
    };
    expect(
      getOnlineLobbySeats(waiting)
        .filter(seat => seat.available)
        .map(seat => seat.seat),
    ).toEqual(["p2", "ep"]);
    expect(getOnlineLobbyLabel(waiting)).toBe("Daniel | 2/3 + 0/1 EP | Waiting");
    const underway: OnlineLobbySummary = { ...waiting, id: "underway", status: "in-progress" };
    expect(isOnlineLobbyJoinable(underway)).toBe(false);
    expect(getOnlineLobbySeats(waiting).map(seat => seat.label)).toContain("P3 - Alex (Occupied)");
    expect(isOnlineLobbyJoinable({ ...waiting, hostAtMainMenu: false })).toBe(false);
    expect(isOnlineLobbyJoinable({ ...waiting, status: "starting" })).toBe(false);
    const full = { ...waiting, seats: { ...waiting.seats, p2: { displayName: "Sam" }, ep: { displayName: "Eve" } } };
    expect(isOnlineLobbyJoinable(full)).toBe(false);
    expect(getOnlineLobbyLabel(full)).toContain("Full");
  });

  it.each(ONLINE_LOBBY_SETUPS)("only offers valid seats for $label", setup => {
    const lobby: OnlineLobbySummary = {
      id: "test",
      setup,
      hostAtMainMenu: true,
      status: "waiting",
      seats: { p1: { displayName: "Host" } },
    };
    const seats = getOnlineLobbySeats(lobby);
    expect(seats.find(seat => seat.seat === "p1")!.available).toBe(false);
    expect(seats.find(seat => seat.seat === "p2")!.available).toBe(setup.playerCount >= 2 && !setup.computerPartner);
    expect(seats.find(seat => seat.seat === "p3")!.available).toBe(setup.playerCount >= 3 && !setup.computerPartner);
    expect(seats.find(seat => seat.seat === "ep")!.available).toBe(setup.enemyPlayer && !setup.computerPartner);
  });

  it("saves only the local display name and preserves it through profile serialization", () => {
    const profile = game.scene.getLocalPlayerGameData();
    const save = vi.spyOn(profile, "saveSystemLocal").mockImplementation(() => {});
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    const back = vi.spyOn(title as any, "showOptions").mockResolvedValue(undefined);
    title["showPlayerNameForm"](-1);
    expect(mode.mock.calls.at(-1)![0]).toBe(UiMode.PLAYER_NAME_FORM);
    const config = mode.mock.calls.at(-1)![1] as ModalConfig;
    config.buttonActions[0]("  Zoë   李  ");
    expect(profile.playerDisplayName).toBe("Zoë 李");
    expect(save).toHaveBeenCalledOnce();
    expect(back).toHaveBeenCalledWith(-1);
    const restored = GameData.fromRawSystem(profile.getSystemSaveDataString(), false);
    expect(restored.getPlayerDisplayName(2)).toBe("Zoë 李");
    const legacy = profile.getSystemSaveData();
    delete legacy.playerDisplayName;
    const legacyRestored = GameData.fromRawSystem(
      JSON.stringify(legacy, (_key, value) => (typeof value === "bigint" ? value.toString() : value)),
      false,
    );
    expect(legacyRestored.getPlayerDisplayName(2)).toBe("Player 3");
  });

  it("keeps the previous name when cancelling or local storage fails", () => {
    const profile = game.scene.getLocalPlayerGameData();
    profile.playerDisplayName = "Before";
    const save = vi.spyOn(profile, "saveSystemLocal").mockImplementation(() => {
      throw new Error("Storage full");
    });
    const mode = vi.spyOn(game.scene.ui, "setMode").mockResolvedValue(undefined);
    vi.spyOn(title as any, "showOptions").mockResolvedValue(undefined);
    title["showPlayerNameForm"](-1);
    const config = mode.mock.calls.at(-1)![1] as ModalConfig;
    config.buttonActions[1]();
    expect(save).not.toHaveBeenCalled();
    config.buttonActions[0]("After");
    expect(profile.playerDisplayName).toBe("Before");
  });

  it("bounds names and removes markup before it reaches menus or dialogue", () => {
    expect(normalizePlayerDisplayName("[{}]$\\<>\n")).toBe("");
    expect(normalizePlayerDisplayName("A".repeat(40))).toHaveLength(20);
    expect(normalizePlayerDisplayName(null)).toBe("");
  });
});
