import { MAX_TERAS_PER_ARENA } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { getTypeRgb } from "#data/type";
import { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import { FieldPosition } from "#enums/field-position";
import { getRepositionPositions } from "#utils/horde-battle";
import { PartyUiMode } from "#enums/party-ui-mode";
import { PokemonType } from "#enums/pokemon-type";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import { CommandPhase } from "#phases/command-phase";
import type { EnemyCommandPhase } from "#phases/enemy-command-phase";
import type { OptionSelectConfig, OptionSelectItem } from "#ui/abstract-option-select-ui-handler";
import { PartyUiHandler } from "#ui/party-ui-handler";
import { getBattleMenuPhase, type BattleMenuPhase } from "#ui/battle-menu-phase";
import { shouldRedactCombatInputOwner } from "#ui/private-input-display";
import { addTextObject, getTextColor } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { canTerastallize } from "#utils/pokemon-utils";
import { getZMoveForPokemonMove } from "#utils/z-move-utils";
import i18next from "i18next";

export class CommandUiHandler extends UiHandler {
  private commandsContainer: Phaser.GameObjects.Container;
  private commandTexts = new Map<Command, Phaser.GameObjects.Text>();
  private cursorObj: Phaser.GameObjects.Image | null;

  private teraButton: Phaser.GameObjects.Sprite;
  private zMoveButton: Phaser.GameObjects.Sprite;
  private zMoveButtonHighlight: Phaser.GameObjects.Sprite;

  protected fieldIndex = 0;
  protected cursor2 = 0;
  protected cursor3 = 0;

  constructor() {
    super(UiMode.COMMAND);
  }

  private getCommandPhase = getBattleMenuPhase;

  private isEnemyCommandPhase(commandPhase = this.getCommandPhase()): commandPhase is EnemyCommandPhase {
    return commandPhase.is("EnemyCommandPhase");
  }

  setup() {
    const ui = this.getUi();
    const commands = [
      i18next.t("commandUiHandler:fight"),
      i18next.t("commandUiHandler:bag"),
      i18next.t("commandUiHandler:pokemon"),
      i18next.t("commandUiHandler:run"),
    ];

    this.commandsContainer = globalScene.add.container(217, -38.7);
    this.commandsContainer.setName("commands");
    this.commandsContainer.setVisible(false);
    ui.add(this.commandsContainer);

    this.teraButton = globalScene.add.sprite(-32, 15, "button_tera");
    this.teraButton.setName("terastallize-button");
    this.teraButton.setScale(1.3);
    this.teraButton.setFrame("fire");
    this.teraButton.setPipeline(globalScene.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      ignoreTimeTint: true,
      teraColor: getTypeRgb(PokemonType.FIRE),
      isTerastallized: false,
    });
    this.commandsContainer.add(this.teraButton);

    this.zMoveButtonHighlight = globalScene.add.sprite(-52, 15, "items", "z_ring");
    this.zMoveButtonHighlight.setName("z-move-button-highlight");
    this.zMoveButtonHighlight.setScale(0.6);
    this.zMoveButtonHighlight.setTintFill(0xffffcc);
    this.zMoveButtonHighlight.setAlpha(0.55);
    this.zMoveButtonHighlight.setVisible(false);
    this.commandsContainer.add(this.zMoveButtonHighlight);

    this.zMoveButton = globalScene.add.sprite(-52, 15, "items", "z_ring");
    this.zMoveButton.setName("z-move-button");
    this.zMoveButton.setScale(0.45);
    this.commandsContainer.add(this.zMoveButton);

    for (let c = 0; c < commands.length; c++) {
      const commandText = addTextObject(
        c % 2 === 0 ? 0 : 55.8,
        c < 2 ? 0 : 16,
        commands[c],
        TextStyle.WINDOW_BATTLE_COMMAND,
      );
      commandText.setName(commands[c]);
      this.commandTexts.set(c as Command, commandText);
      this.commandsContainer.add(commandText);
    }
  }

  private getActivePokemon(): Pokemon | undefined {
    const commandPhase = this.getCommandPhase();
    if (this.isEnemyCommandPhase(commandPhase) || commandPhase.is("PrivateFightPhase")) {
      return commandPhase.getPokemon();
    }

    const fieldPokemon = globalScene.getPlayerPokemonForFieldSlot(this.fieldIndex);
    if (fieldPokemon) {
      return fieldPokemon;
    }

    const battlerPokemon = globalScene.getField()[this.fieldIndex];
    if (battlerPokemon?.isPlayer()) {
      return battlerPokemon as PlayerPokemon;
    }

    return undefined;
  }

  show(args: any[]): boolean {
    super.show(args);

    const commandPhase = this.getCommandPhase();
    this.fieldIndex = args.length > 0 ? (args[0] as number) : commandPhase.getFieldIndex();
    const activePokemon = this.getActivePokemon();
    if (activePokemon) {
      this.fieldIndex = activePokemon.getFieldIndex();
    }
    this.fieldIndex = commandPhase.getFieldIndex();

    this.commandsContainer.setVisible(true);

    const canTera = this.canTera();
    const canZMove = this.canZMove();
    this.refreshCommandTextStates(commandPhase);

    if (canTera) {
      this.teraButton.setVisible(true);
      this.teraButton.setFrame(PokemonType[this.getActivePokemon()!.getTeraType()].toLowerCase());
    } else {
      this.teraButton.setVisible(false);
      if (this.getCursor() === Command.TERA) {
        this.setCursor(Command.FIGHT);
      }
    }
    if (canZMove) {
      this.updateZMoveButtonFrame();
      this.zMoveButton.setVisible(true);
    } else {
      this.zMoveButton.setVisible(false);
      this.zMoveButtonHighlight.setVisible(false);
      if (this.getCursor() === Command.Z_MOVE) {
        this.setCursor(Command.FIGHT);
      }
    }
    this.toggleTeraButton();
    this.toggleZMoveButton();

    const pokemonName = (
      this.getActivePokemon()
      ?? commandPhase.getPokemon()
      ?? (!this.isEnemyCommandPhase(commandPhase)
        ? globalScene.getPlayerParty(globalScene.getPlayerIndexForFieldSlot(this.fieldIndex))[0]
        : undefined)
    )?.getNameToRender({ prependFormName: false }) ?? i18next.t("battle:pokemon");
    const messageHandler = this.getUi().getMessageHandler();
    messageHandler.bg.setVisible(true);
    messageHandler.commandWindow.setVisible(true);
    messageHandler.movesWindowContainer.setVisible(false);
    messageHandler.message.setWordWrapWidth(canTera || canZMove ? 910 : 1110);
    messageHandler.showText(i18next.t("commandUiHandler:actionMessage", { pokemonName }), 0);
    messageHandler.restoreBattleUiLayering();
    this.getUi().bringToTop(this.commandsContainer);

    if (this.getCursor() === Command.POKEMON) {
      this.setCursor(Command.FIGHT);
    } else {
      this.setCursor(this.getCursor());
    }

    return true;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    let success = false;

    const cursor = this.getCursor();

    if (button === Button.CANCEL || button === Button.ACTION) {
      if (button === Button.ACTION) {
        const commandPhase = this.getCommandPhase();
        if (!this.canUseCommand(commandPhase, cursor)) {
          ui.playError();
          return true;
        }
        if (commandPhase.is("PrivateFightPhase")) {
          if (cursor === Command.FIGHT) {
            commandPhase.chooseFight();
          } else if (cursor === Command.RUN && commandPhase.getPokemon().isPlayer()) {
            commandPhase.chooseRun();
          } else if ((cursor === Command.TERA || cursor === Command.Z_MOVE) && globalScene.uiInputs.privateSpecialMovesEnabled) {
            ui.setMode(UiMode.FIGHT, commandPhase.getFieldIndex(), cursor);
          } else if (cursor === Command.POKEMON) {
            this.openPokemonCommandMenu(commandPhase);
          } else if (cursor === Command.BALL) {
            ui.setModeWithoutClear(UiMode.BALL);
          } else {
            commandPhase.confirmNormalMenus(UiMode.COMMAND);
          }
          ui.playSelect();
          return true;
        }
        switch (cursor) {
          // Fight
          case Command.FIGHT:
            if (this.isEnemyCommandPhase(commandPhase) || !commandPhase.handleAutoSelectedFightCommand()) {
              ui.setMode(UiMode.FIGHT, commandPhase.getFieldIndex());
            }
            success = true;
            break;
          // Bag
          case Command.BALL:
            ui.setModeWithoutClear(UiMode.BALL);
            success = true;
            break;
          // Pokemon
          case Command.POKEMON:
            this.openPokemonCommandMenu(commandPhase);
            success = true;
            break;
          // Run
          case Command.RUN:
            commandPhase.handleCommand(Command.RUN, 0);
            success = true;
            break;
          case Command.TERA:
            ui.setMode(
              UiMode.FIGHT,
              commandPhase.getFieldIndex(),
              Command.TERA,
            );
            success = true;
            break;
          case Command.Z_MOVE:
            ui.setMode(
              UiMode.FIGHT,
              commandPhase.getFieldIndex(),
              Command.Z_MOVE,
            );
            success = true;
            break;
        }
      } else {
        const commandPhase = this.getCommandPhase();
        if (!this.isEnemyCommandPhase(commandPhase) && !commandPhase.is("PrivateFightPhase")) {
          commandPhase.cancel();
        }
      }
    } else {
      switch (button) {
        case Button.UP:
          if (cursor === Command.POKEMON || cursor === Command.RUN) {
            success = this.setCursor(cursor - 2);
          }
          break;
        case Button.DOWN:
          if (cursor === Command.FIGHT || cursor === Command.BALL) {
            success = this.setCursor(cursor + 2);
          }
          break;
        case Button.LEFT:
          if (cursor === Command.BALL || cursor === Command.RUN) {
            success = this.setCursor(cursor - 1);
          } else if ((cursor === Command.FIGHT || cursor === Command.POKEMON) && (this.canTera() || this.canZMove())) {
            success = this.setCursor(this.canTera() ? Command.TERA : Command.Z_MOVE);
          } else if (cursor === Command.TERA && this.canZMove()) {
            success = this.setCursor(Command.Z_MOVE);
          }
          break;
        case Button.RIGHT:
          if (cursor === Command.FIGHT || cursor === Command.POKEMON) {
            success = this.setCursor(cursor + 1);
          } else if (cursor === Command.Z_MOVE) {
            success = this.setCursor(this.canTera() ? Command.TERA : Command.FIGHT);
          } else if (cursor === Command.TERA) {
            success = this.setCursor(Command.FIGHT);
          }
          break;
      }
    }

    if (success && !shouldRedactCombatInputOwner()) {
      ui.playSelect();
    }

    return success;
  }

  private openPokemonCommandMenu(commandPhase: BattleMenuPhase): void {
    const enemy = commandPhase.getPokemon().isEnemy();
    if (!CommandPhase.hasFieldOptions(enemy)) {
      this.openPartySwitch(commandPhase);
      return;
    }

    const options: OptionSelectItem[] = [
      {
        label: "Pokemon",
        disabled: enemy && !globalScene.currentBattle.trainer,
        handler: () => {
          this.openPartySwitch(commandPhase);
          return true;
        },
      },
      {
        label: "Switch",
        keepOpen: true,
        handler: () => {
          this.openRepositionMenu(commandPhase);
          return true;
        },
      },
      {
        label: "Pass",
        handler: () => commandPhase.is("PrivateFightPhase")
          ? commandPhase.chooseFieldAction({ kind: "pass", actor: commandPhase.getPokemon().id }) : commandPhase.passTurn(),
      },
      {
        label: i18next.t("menu:cancel"),
        handler: () => {
          globalScene.ui.setMode(UiMode.COMMAND, commandPhase.getFieldIndex());
          return true;
        },
      },
    ];

    this.showCommandOptionSelect({ options });
  }

  private openPartySwitch(commandPhase: BattleMenuPhase): void {
    if (this.isEnemyCommandPhase(commandPhase)) {
      commandPhase.handleCommand(Command.POKEMON, 0);
      return;
    }
    if (commandPhase.is("PrivateFightPhase") && commandPhase.getPokemon().isEnemy()) {
      commandPhase.openEnemyParty();
      return;
    }
    globalScene.ui.setMode(
      UiMode.PARTY,
      PartyUiMode.SWITCH,
      commandPhase.getFieldIndex(),
      null,
      PartyUiHandler.FilterNonFainted,
    );
  }

  private openRepositionMenu(commandPhase: BattleMenuPhase): void {
    const pokemon = commandPhase.getPokemon();
    const positionOptions: Array<{ label: string; position: FieldPosition }> = [
      { label: "Switch to Far Left", position: FieldPosition.FAR_LEFT },
      { label: "Switch to Left", position: FieldPosition.LEFT },
      { label: "Switch to Center", position: FieldPosition.CENTER },
      { label: "Switch to Right", position: FieldPosition.RIGHT },
      { label: "Switch to Far Right", position: FieldPosition.FAR_RIGHT },
    ];
    const options: OptionSelectItem[] = positionOptions
      .filter(option => getRepositionPositions(pokemon).includes(option.position))
      .map(option => ({
        label: option.label,
        handler: () => commandPhase.is("PrivateFightPhase")
          ? commandPhase.chooseFieldAction({ kind: "reposition", actor: pokemon.id, position: option.position })
          : commandPhase.handleCommand(Command.REPOSITION, option.position),
        disabled: pokemon.fieldPosition === option.position,
      }));
    options.push({
      label: i18next.t("menu:cancel"),
      keepOpen: true,
      handler: () => {
        this.openPokemonCommandMenu(commandPhase);
        return true;
      },
    });

    this.showCommandOptionSelect({ options });
  }

  private showCommandOptionSelect(config: OptionSelectConfig): void {
    if (globalScene.ui.getMode() === UiMode.OPTION_SELECT) {
      globalScene.ui.handlers[UiMode.OPTION_SELECT].show([config]);
      return;
    }

    globalScene.ui.setModeWithoutClear(UiMode.OPTION_SELECT, config, null, true);
  }

  private refreshCommandTextStates(commandPhase: BattleMenuPhase): void {
    for (const command of [Command.FIGHT, Command.BALL, Command.POKEMON, Command.RUN]) {
      const commandText = this.commandTexts.get(command);
      if (!commandText) {
        continue;
      }

      const enabled = this.canUseCommand(commandPhase, command);
      commandText
        .setColor(enabled ? getTextColor(TextStyle.WINDOW_BATTLE_COMMAND, false) : "#808080")
        .setAlpha(enabled ? 1 : 0.6);
    }
  }

  private canUseCommand(commandPhase: BattleMenuPhase, command: Command): boolean {
    if (commandPhase.is("PrivateFightPhase") && commandPhase.getPokemon().isEnemy()) return commandPhase.canUseEnemyCommand(command);
    if (!this.isEnemyCommandPhase(commandPhase)) {
      return true;
    }

    return commandPhase.canUseCommand(command);
  }

  canTera(): boolean {
    if (this.isEnemyCommandPhase()) {
      return false;
    }

    const activePokemon = this.getActivePokemon();
    if (!activePokemon?.isPlayer()) {
      return false;
    }

    const playerIndex = globalScene.getPlayerIndexForPokemon(activePokemon) ?? globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    const currentTeras = globalScene.arena.getPlayerTerasUsed(playerIndex);
    const canTera = canTerastallize(activePokemon);
    const plannedTera = globalScene.getPlayerFieldOwners().reduce<number>((count, owner, fieldSlot) => {
      if (owner !== playerIndex || fieldSlot === this.fieldIndex) {
        return count;
      }

      const battlerIndex = globalScene.getPlayerBattlerIndex(fieldSlot);
      return count + +(globalScene.currentBattle.preTurnCommands[battlerIndex]?.command === Command.TERA);
    }, 0);
    const phase = this.getCommandPhase();
    return canTera && currentTeras + plannedTera < MAX_TERAS_PER_ARENA
      && (!phase.is("PrivateFightPhase") || phase.canReserveSpecial(activePokemon, "tera"));
  }

  canZMove(): boolean {
    if (this.isEnemyCommandPhase()) {
      return false;
    }

    const activePokemon = this.getActivePokemon();
    if (!activePokemon?.isPlayer()) {
      return false;
    }

    const playerIndex = globalScene.getPlayerIndexForPokemon(activePokemon) ?? globalScene.getPlayerIndexForFieldSlot(this.fieldIndex);
    const plannedZMoves = globalScene.getPlayerFieldOwners().reduce<number>((count, owner, fieldSlot) => {
      if (owner !== playerIndex || fieldSlot === this.fieldIndex) {
        return count;
      }

      const battlerIndex = globalScene.getPlayerBattlerIndex(fieldSlot);
      return count + +(globalScene.currentBattle.preTurnCommands[battlerIndex]?.command === Command.Z_MOVE);
    }, 0);

    const phase = this.getCommandPhase();
    return !!this.getUsableZMoveSelection(activePokemon) && globalScene.arena.isPlayerZMoveReady(playerIndex) && plannedZMoves === 0
      && (!phase.is("PrivateFightPhase") || phase.canReserveSpecial(activePokemon, "z"));
  }

  private getUsableZMoveSelection(activePokemon = this.getActivePokemon()) {
    if (!activePokemon) {
      return;
    }

    for (const move of activePokemon.getMoveset()) {
      const selection = getZMoveForPokemonMove(activePokemon, move, false, !this.getCommandPhase().is("PrivateFightPhase"));
      if (selection) {
        return selection;
      }
    }
  }

  private updateZMoveButtonFrame(): void {
    const selection = this.getUsableZMoveSelection();
    if (!selection) {
      return;
    }

    this.zMoveButton.setFrame(selection.zCrystal);
    this.zMoveButtonHighlight.setFrame(selection.zCrystal);
  }

  toggleTeraButton() {
    const activePokemon = this.getActivePokemon();
    if (!activePokemon) {
      return;
    }

    this.teraButton.setPipeline(globalScene.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      ignoreTimeTint: true,
      teraColor: getTypeRgb(activePokemon.getTeraType()),
      isTerastallized: !shouldRedactCombatInputOwner() && this.getCursor() === Command.TERA,
    });
  }

  toggleZMoveButton() {
    const selected = !shouldRedactCombatInputOwner() && this.getCursor() === Command.Z_MOVE;

    this.updateZMoveButtonFrame();
    this.zMoveButton?.setAlpha(selected ? 1 : 0.8);
    this.zMoveButtonHighlight?.setVisible(selected && this.zMoveButton.visible);
  }

  getCursor(): number {
    const phase = globalScene.phaseManager.getCurrentPhase();
    if (phase?.is("PrivateFightPhase")) return phase.cursors.command;
    return this.fieldIndex === 2 ? this.cursor3 : this.fieldIndex ? this.cursor2 : this.cursor;
  }

  setCursor(cursor: number): boolean {
    const changed = this.getCursor() !== cursor;
    if (changed) {
      const phase = globalScene.phaseManager.getCurrentPhase();
      if (phase?.is("PrivateFightPhase")) {
        phase.cursors.command = cursor;
      } else if (this.fieldIndex === 2) {
        this.cursor3 = cursor;
      } else if (this.fieldIndex) {
        this.cursor2 = cursor;
      } else {
        this.cursor = cursor;
      }
    }

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.commandsContainer.add(this.cursorObj);
    }

    this.toggleTeraButton();
    this.toggleZMoveButton();

    if (shouldRedactCombatInputOwner() || cursor === Command.TERA || cursor === Command.Z_MOVE) {
      this.cursorObj.setVisible(false);
    } else {
      this.cursorObj.setPosition(-5 + (cursor % 2 === 1 ? 56 : 0), 8 + (cursor >= 2 ? 16 : 0));
      this.cursorObj.setVisible(true);
    }

    return changed;
  }

  clear(): void {
    super.clear();
    this.hideCommandControls();
    this.getUi().getMessageHandler().clearText();
  }

  hideCommandControls(): void {
    this.getUi().getMessageHandler().commandWindow?.setVisible(false);
    this.commandsContainer?.setVisible(false);
    this.teraButton?.setVisible(false);
    this.zMoveButton?.setVisible(false);
    this.zMoveButtonHighlight?.setVisible(false);
    this.eraseCursor();
  }

  eraseCursor(): void {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}
