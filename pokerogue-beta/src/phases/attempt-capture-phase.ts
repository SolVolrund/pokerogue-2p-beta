import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { audioManager } from "#app/global-audio-manager";
import type { PlayerIndex } from "#app/battle-scene";
import { globalScene } from "#app/global-scene";
import { getSoulLinkThreadColor, type ThreadColor } from "#utils/soul-bond";
import { getGreatHauntCaptureBlock } from "#utils/great-haunt-utils";
import { getPlayerMessageOptions } from "#utils/player-messages";
import { isRevealedPenPalMew } from "#utils/pen-pal-identity";
import { IS_TEST, isBeta, isDev } from "#constants/app-constants";
import { SubstituteTag } from "#data/battler-tags";
import { Gender } from "#data/gender";
import {
  doPokeballBounceAnim,
  getCriticalCaptureChance,
  getPokeballAtlasKey,
  getPokeballCatchRate,
  getPokeballTintColor,
} from "#data/pokeball";
import { BattleType } from "#enums/battle-type";
import { ChallengeType } from "#enums/challenge-type";
import type { FieldPosition } from "#enums/field-position";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, PlayerPokemon, Pokemon } from "#field/pokemon";
import { PokemonHeldItemModifier } from "#modifiers/modifier";
import { PokemonPhase } from "#phases/pokemon-phase";
import { achvs } from "#system/achv";
import type { PartyOption } from "#ui/party-ui-handler";
import { PartyUiMode } from "#ui/party-ui-handler";
import { SummaryUiMode } from "#ui/summary-ui-handler";
import { applyChallenges } from "#utils/challenge-utils";
import { isUnownCrystalGauntletWave } from "#utils/classic-final-boss-utils";
import { BooleanHolder } from "#utils/common";
import { getBestComputerPartnerReplacementSlot, getComputerPartnerProfile } from "#utils/computer-partner-profile";
import i18next from "i18next";

// TODO: Refactor and split up to allow for overriding capture chance
export class AttemptCapturePhase extends PokemonPhase {
  public readonly phaseName = "AttemptCapturePhase";
  private pokeballType: PokeballType;
  private playerIndex: PlayerIndex;
  private pokeball: Phaser.GameObjects.Sprite;
  private originalY: number;
  private readonly targetId: number | undefined;

  constructor(targetIndex: number, pokeballType: PokeballType, playerIndex: PlayerIndex = 0, private readonly thrower?: Pokemon) {
    super(globalScene.getEnemyBattlerIndex(targetIndex));

    this.pokeballType = pokeballType;
    this.playerIndex = playerIndex;
    // Keep queued throws attached to the selected Pokemon even if field slots change.
    this.targetId = globalScene.getEnemyField()[targetIndex]?.id;
  }

  override getPokemon(): EnemyPokemon {
    return globalScene.getEnemyField().find(pokemon => pokemon.id === this.targetId)!;
  }

  start() {
    super.start();

    const pokemon = this.getPokemon() as EnemyPokemon;

    if (!globalScene.canPlayerUsePokeballs(this.playerIndex, this.pokeballType) || !pokemon?.hp || !pokemon.isActive(true)) {
      return this.end();
    }

    this.battlerIndex = pokemon.getBattlerIndex();
    this.fieldIndex = pokemon.getFieldIndex();

    if ([SpeciesId.MISSFIT_TOY, SpeciesId.MECHA_TYRANITAR].includes(pokemon.species.speciesId) || getGreatHauntCaptureBlock(pokemon, this.pokeballType)) {
      return this.end();
    }
    // Preserve callers using the legacy enemy-field-index capture entry point.
    if (this.pokeballType === PokeballType.CLONE_BALL) {
      globalScene.phaseManager.unshiftNew("AttemptClonePhase", pokemon.id, this.playerIndex);
      return this.end();
    }

    if (globalScene.twoPlayerVsMode && pokemon.getFieldIndex() !== this.getCapturingPlayerFieldIndex()) {
      return this.end();
    }

    if (this.isCaptureBlockedInCurrentBattle()) {
      return this.end();
    }

    if (globalScene.currentBattle.capturedBattlerIndexesThisTurn.has(this.battlerIndex) || !this.canSpendPokeball()) {
      return this.end();
    }

    const substitute = pokemon.getTag(SubstituteTag);
    if (substitute) {
      substitute.sprite.setVisible(false);
    }

    globalScene.getPlayerPokeballCounts(this.playerIndex)[this.pokeballType]--;

    this.originalY = pokemon.y;

    const { catchRate, pokeballMultiplier, statusMultiplier, shinyMultiplier, modifiedCatchRate } =
      getPokeballCatchRate(this.pokeballType, pokemon, this.playerIndex, this.thrower);
    const shakeProbability = Math.round(65536 / Math.pow(255 / modifiedCatchRate, 0.1875)); // Formula taken from gen 6
    const criticalCaptureChance = getCriticalCaptureChance(modifiedCatchRate, this.playerIndex);

    if ((isBeta || isDev) && !IS_TEST) {
      console.log(
        "Base Catch Rate: %d\nBall Mult: %d\nStatus Mult: %d\nShiny Bonus: %d\nModified Catch Rate: %d\nShake Probability: %d\nCritical Catch Chance: %d",
        catchRate,
        pokeballMultiplier,
        statusMultiplier,
        shinyMultiplier,
        modifiedCatchRate,
        shakeProbability,
        criticalCaptureChance,
      );
    }

    const isCritical = pokemon.randBattleSeedInt(256) < criticalCaptureChance;
    const fpOffset = pokemon.getFieldPositionOffset();

    const pokeballAtlasKey = getPokeballAtlasKey(this.pokeballType, globalScene.getPlayerState(this.playerIndex).ballDesign);
    this.pokeball = globalScene.addFieldSprite(16, 80, "pb", pokeballAtlasKey);
    this.pokeball.setOrigin(0.5, 0.625);
    globalScene.field.add(this.pokeball);

    audioManager.playSound(isCritical ? "se/crit_throw" : "se/pb_throw");
    globalScene.time.delayedCall(300, () => {
      globalScene.field.moveBelow(this.pokeball as Phaser.GameObjects.GameObject, pokemon);
    });

    globalScene.tweens.add({
      // Throw animation
      targets: this.pokeball,
      x: { value: 236 + fpOffset[0], ease: "Linear" },
      y: { value: 16 + fpOffset[1], ease: "Cubic.easeOut" },
      duration: 500,
      onComplete: () => {
        // Ball opens
        this.pokeball.setTexture("pb", `${pokeballAtlasKey}_opening`);
        globalScene.time.delayedCall(17, () => this.pokeball.setTexture("pb", `${pokeballAtlasKey}_open`));
        audioManager.playSound("se/pb_rel");
        pokemon.tint(getPokeballTintColor(this.pokeballType));

        globalScene.animations.addPokeballOpenParticles(this.pokeball.x, this.pokeball.y, this.pokeballType);

        globalScene.tweens.add({
          // Mon enters ball
          targets: pokemon,
          duration: 500,
          ease: "Sine.easeIn",
          scale: 0.25,
          y: 20,
          onComplete: () => {
            // Ball closes
            this.pokeball.setTexture("pb", `${pokeballAtlasKey}_opening`);
            pokemon.setVisible(false);
            audioManager.playSound("se/pb_catch");
            globalScene.time.delayedCall(17, () => this.pokeball.setTexture("pb", `${pokeballAtlasKey}`));

            const doShake = () => {
              // After the overall catch rate check, the game does 3 shake checks before confirming the catch.
              let shakeCount = 0;
              const pbX = this.pokeball.x;
              const shakeCounter = globalScene.tweens.addCounter({
                from: 0,
                to: 1,
                repeat: isCritical ? 2 : 4, // Critical captures only perform 1 shake check
                yoyo: true,
                ease: "Cubic.easeOut",
                duration: 250,
                repeatDelay: 500,
                onUpdate: t => {
                  if (shakeCount && shakeCount < (isCritical ? 2 : 4)) {
                    const value = t.getValue() ?? 0;
                    const directionMultiplier = shakeCount % 2 === 1 ? 1 : -1;
                    this.pokeball.setX(pbX + value * 4 * directionMultiplier);
                    this.pokeball.setAngle(value * 27.5 * directionMultiplier);
                  }
                },
                onRepeat: () => {
                  if (shakeCount++ < (isCritical ? 1 : 3)) {
                    // Shake check (skip check for critical or guaranteed captures, but still play the sound)
                    if (
                      pokeballMultiplier === -1
                      || isCritical
                      || modifiedCatchRate >= 255
                      || pokemon.randBattleSeedInt(65536) < shakeProbability
                    ) {
                      audioManager.playSound("se/pb_move");
                    } else {
                      shakeCounter.stop();
                      this.failCatch(shakeCount);
                    }
                  } else if (isCritical && pokemon.randBattleSeedInt(65536) >= shakeProbability) {
                    // Above, perform the one shake check for critical captures after the ball shakes once
                    shakeCounter.stop();
                    this.failCatch(shakeCount);
                  } else {
                    audioManager.playSound("se/pb_lock");
                    globalScene.animations.addPokeballCaptureStars(this.pokeball);

                    const pbTint = globalScene.add.sprite(this.pokeball.x, this.pokeball.y, "pb", "pb");
                    pbTint.setOrigin(this.pokeball.originX, this.pokeball.originY);
                    pbTint.setTintFill(0);
                    pbTint.setAlpha(0);
                    globalScene.field.add(pbTint);
                    globalScene.tweens.add({
                      targets: pbTint,
                      alpha: 0.375,
                      duration: 200,
                      easing: "Sine.easeOut",
                      onComplete: () => {
                        globalScene.tweens.add({
                          targets: pbTint,
                          alpha: 0,
                          duration: 200,
                          easing: "Sine.easeIn",
                          onComplete: () => pbTint.destroy(),
                        });
                      },
                    });
                  }
                },
                onComplete: () => {
                  this.catch();
                },
              });
            };

            // Ball bounces (handled in pokemon.ts)
            globalScene.time.delayedCall(250, () =>
              doPokeballBounceAnim(this.pokeball, 16, 72, 350, doShake, isCritical),
            );
          },
        });
      },
    });
  }

  private canSpendPokeball(): boolean {
    return !!globalScene.getPlayerPokeballCounts(this.playerIndex)[this.pokeballType];
  }

  private isCaptureBlockedInCurrentBattle(): boolean {
    const battle = globalScene.currentBattle;
    return (
      battle.isClassicFinalBoss
      || isUnownCrystalGauntletWave(battle.waveIndex, globalScene.gameMode.modeId)
    );
  }

  private getCapturingPlayerFieldIndex(): number {
    const fieldIndex = globalScene.getPlayerFieldOwners().indexOf(this.playerIndex);
    return fieldIndex > -1 ? fieldIndex : this.playerIndex;
  }

  failCatch(_shakeCount: number) {
    const pokemon = this.getPokemon();

    audioManager.playSound("se/pb_rel");
    pokemon.setY(this.originalY);
    if (pokemon.status?.effect !== StatusEffect.SLEEP) {
      pokemon.cry(pokemon.getHpRatio() > 0.25 ? undefined : { rate: 0.85 });
    }
    pokemon.tint(getPokeballTintColor(this.pokeballType));
    pokemon.setVisible(true);
    pokemon.untint(250, "Sine.easeOut");

    const substitute = pokemon.getTag(SubstituteTag);
    if (substitute) {
      substitute.sprite.setVisible(true);
    }

    const pokeballAtlasKey = getPokeballAtlasKey(this.pokeballType, globalScene.getPlayerState(this.playerIndex).ballDesign);
    this.pokeball.setTexture("pb", `${pokeballAtlasKey}_opening`);
    globalScene.time.delayedCall(17, () => this.pokeball.setTexture("pb", `${pokeballAtlasKey}_open`));

    globalScene.tweens.add({
      targets: pokemon,
      duration: 250,
      ease: "Sine.easeOut",
      scale: 1,
    });

    globalScene.currentBattle.lastUsedPokeball = this.pokeballType;
    this.removePb();
    this.end();
  }


  catch() {
    const pokemon = this.getPokemon() as EnemyPokemon;
    globalScene.currentBattle.capturedBattlerIndexesThisTurn.add(this.battlerIndex);
    if (globalScene.twoPlayerMode) {
      globalScene.waitForPlayerInput(this.playerIndex);
    }

    const speciesForm = pokemon.fusionSpecies ? pokemon.getFusionSpeciesForm() : pokemon.getSpeciesForm();

    const isComputerPartnerCapture = globalScene.isComputerPartnerPlayer(this.playerIndex);
    if (!isComputerPartnerCapture) {
      if (
        speciesForm.abilityHidden
        && (pokemon.fusionSpecies ? pokemon.fusionAbilityIndex : pokemon.abilityIndex)
          === speciesForm.getAbilityCount() - 1
      ) {
        globalScene.validateAchvForPlayer(achvs.HIDDEN_ABILITY, this.playerIndex);
      }

      if (pokemon.species.subLegendary) {
        globalScene.validateAchvForPlayer(achvs.CATCH_SUB_LEGENDARY, this.playerIndex);
      }

      if (pokemon.species.legendary) {
        globalScene.validateAchvForPlayer(achvs.CATCH_LEGENDARY, this.playerIndex);
      }

      if (pokemon.species.mythical) {
        globalScene.validateAchvForPlayer(achvs.CATCH_MYTHICAL, this.playerIndex);
      }
    }

    globalScene.pokemonInfoContainer.show(pokemon, true);

    if (!isComputerPartnerCapture && !isRevealedPenPalMew(pokemon)) {
      const capturingPlayerGameData = globalScene.getPlayerGameData(this.playerIndex);
      capturingPlayerGameData.updateSpeciesDexIvs(pokemon.species.getRootSpeciesId(true), pokemon.ivs, this.playerIndex);
    }
    const recordComputerPartnerCatch = () => {
      if (!isComputerPartnerCapture || globalScene.isCpuPlayersVsEnemyPlayerMode()) {
        return;
      }

      const partnerKey = globalScene.getComputerPartnerKey(this.playerIndex);
      const hostGameData = globalScene.getPlayerGameData(0);
      hostGameData.recordComputerPartnerPokemonCaught(partnerKey, pokemon);
      globalScene.savePlayerSystemSaveLocal(0);
    };

    const addStatus = new BooleanHolder(true);
    applyChallenges(ChallengeType.POKEMON_ADD_TO_PARTY, pokemon, addStatus);

    globalScene.ui.showText(
      i18next.t(addStatus.value ? "battle:pokemonCaught" : "battle:pokemonCaughtButChallenge", {
        ...getPlayerMessageOptions(this.playerIndex),
        pokemonName: pokemon.name,
      }),
      null,
      () => {
        let releasedLane: { index: number; position: FieldPosition } | undefined;
        const end = () => {
          globalScene.phaseManager.unshiftNew("VictoryPhase", this.battlerIndex);
          if (releasedLane) {
            this.fillReleasedLane(releasedLane.index, releasedLane.position);
          }
          globalScene.pokemonInfoContainer.hide();
          this.removePb();
          this.end();
        };
        const removePokemon = () => {
          globalScene.addFaintedEnemyScore(pokemon);
          pokemon.hp = 0;
          pokemon.doSetStatus(StatusEffect.FAINT);
          globalScene.clearEnemyHeldItemModifiers(pokemon);
          pokemon.leaveField(true, true, true);
        };
        const addToParty = (slotIndex?: number, inheritedThread?: ThreadColor) => {
          const newPokemon = pokemon.addToParty(this.pokeballType, slotIndex, this.playerIndex, inheritedThread);
          const modifiers = globalScene.findModifiers(
            m => m instanceof PokemonHeldItemModifier && m.pokemonId === pokemon.id,
            false,
          );
          if (
            !globalScene.isComputerPartnerPlayer(this.playerIndex)
            && globalScene.getPlayerParty(this.playerIndex).filter(p => p.isShiny()).length === PLAYER_PARTY_MAX_SIZE
          ) {
            globalScene.validateAchvForPlayer(achvs.SHINY_PARTY, this.playerIndex);
          }
          Promise.all(
            modifiers.map(m => globalScene.addModifier(m, true, undefined, undefined, undefined, undefined, this.playerIndex)),
          ).then(() => {
            globalScene.updateModifiers(true, undefined, this.playerIndex);
            removePokemon();
            if (newPokemon) {
              newPokemon.leaveField(true, true, false);
              newPokemon.loadAssets().then(end);
            } else {
              end();
            }
          });
        };
        const replacePartnerPokemon = async (released: PlayerPokemon, replacementIndex: number) => {
          const inheritedThread = getSoulLinkThreadColor(released);
          if (released.isOnField()) {
            releasedLane = { index: released.getFieldIndex(), position: released.fieldPosition };
            released.leaveField(true, false);
          }
          await globalScene.removePartyMemberModifiers(replacementIndex, this.playerIndex, true);
          globalScene.getPlayerParty(this.playerIndex).splice(replacementIndex, 1);
          released.destroy();
          addToParty(replacementIndex, inheritedThread);
        };
        const resolveComputerPartnerCapture = () => {
          const profile = getComputerPartnerProfile(globalScene.getComputerPartnerKey(this.playerIndex));
          const replacementScore = getBestComputerPartnerReplacementSlot(
            profile,
            globalScene.getPlayerParty(this.playerIndex),
            pokemon,
            globalScene.getPlayerPartyLimit(this.playerIndex),
          );
          const replacedPokemonIndex = replacementScore?.replacedPokemonIndex;
          const replacedPokemon = replacedPokemonIndex === undefined
            ? undefined
            : globalScene.getPlayerParty(this.playerIndex)[replacedPokemonIndex];

          if (!replacementScore || replacedPokemon?.computerPartnerAce
            || (!replacedPokemon && globalScene.isPlayerPartyFull(this.playerIndex))) {
            globalScene.ui.showText(
              `${profile.name} decided not to keep ${pokemon.getNameToRender()}.`,
              null,
              () => {
                removePokemon();
                end();
              },
              0,
              true,
            );
            return;
          }

          if (replacedPokemonIndex === undefined || !replacedPokemon) {
            addToParty();
            return;
          }

          globalScene.ui.showText(
            `${profile.name} added ${pokemon.getNameToRender()} to their team and released ${replacedPokemon.getNameToRender()}.`,
            null,
            () => { void replacePartnerPokemon(replacedPokemon, replacedPokemonIndex); },
            0,
            true,
          );
        };
        const recordCatchPromise = isComputerPartnerCapture
          ? Promise.resolve(false)
          : globalScene.getPlayerGameData(this.playerIndex).setPokemonCaught(pokemon);
        Promise.all([pokemon.hideInfo(), recordCatchPromise]).then(() => {
          recordComputerPartnerCatch();
          if (!isComputerPartnerCapture) {
            void globalScene.savePlayerSystemSave(this.playerIndex);
          }
          if (!addStatus.value) {
            removePokemon();
            end();
            return;
          }
          if (
            isComputerPartnerCapture
            && (globalScene.currentBattle.battleType === BattleType.WILD || globalScene.isPlayerPartyFull(this.playerIndex))
          ) {
            resolveComputerPartnerCapture();
            return;
          }
          if (globalScene.isPlayerPartyFull(this.playerIndex)) {
            const promptRelease = () => {
              if (globalScene.twoPlayerMode) {
                globalScene.waitForPlayerInput(this.playerIndex);
              }
              globalScene.ui.showText(
                i18next.t("battle:partyFull", {
                  ...getPlayerMessageOptions(this.playerIndex),
                  pokemonName: pokemon.getNameToRender(),
                }),
                null,
                () => {
                  globalScene.pokemonInfoContainer.makeRoomForConfirmUi(1, true);
                  globalScene.ui.setMode(
                    UiMode.CONFIRM,
                    () => {
                      const newPokemon = globalScene.addPlayerPokemon(
                        pokemon.species,
                        pokemon.level,
                        pokemon.abilityIndex,
                        pokemon.formIndex,
                        pokemon.gender,
                        pokemon.shiny,
                        pokemon.variant,
                        pokemon.ivs,
                        pokemon.nature,
                        pokemon,
                      );
                      globalScene.ui.setMode(
                        UiMode.SUMMARY,
                        newPokemon,
                        0,
                        SummaryUiMode.DEFAULT,
                        () => {
                          globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
                            promptRelease();
                          });
                        },
                        false,
                      );
                    },
                    () => {
                      const attributes = {
                        shiny: pokemon.shiny,
                        variant: pokemon.variant,
                        form: pokemon.formIndex,
                        female: pokemon.gender === Gender.FEMALE,
                      };
                      globalScene.ui.setOverlayMode(
                        UiMode.POKEDEX_PAGE,
                        pokemon.species,
                        attributes,
                        null,
                        null,
                        () => {
                          globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
                            promptRelease();
                          });
                        },
                      );
                    },
                    () => {
                      globalScene.ui.setMode(
                        UiMode.PARTY,
                        PartyUiMode.RELEASE,
                        this.getCapturingPlayerFieldIndex(),
                        (slotIndex: number, _option: PartyOption, inheritedThread?: ThreadColor) => {
                          globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
                            if (slotIndex < 6) {
                              addToParty(slotIndex, inheritedThread);
                            } else {
                              promptRelease();
                            }
                          });
                        },
                        undefined, undefined, undefined, undefined, undefined,
                        { playerIndex: this.playerIndex },
                      );
                    },
                    () => {
                      globalScene.ui.setMode(UiMode.MESSAGE).then(() => {
                        removePokemon();
                        end();
                      });
                    },
                    "fullParty",
                  );
                },
              );
            };
            promptRelease();
          } else {
            addToParty();
          }
        });
      },
      0,
      true,
    );
  }

  private fillReleasedLane(fieldIndex: number, position: FieldPosition): void {
    if (fieldIndex < 0 || !globalScene.getEnemyField(true).some(enemy => enemy.isOnField())) {
      return;
    }
    const party = globalScene.getPlayerParty(this.playerIndex);
    const slot = globalScene.getPlayerPartyIndexForFieldSlot(fieldIndex);
    if (globalScene.getPlayerPokemonForFieldSlot(fieldIndex)?.isOnField()) {
      return;
    }
    if (!party[slot]?.isAllowedInBattle()) {
      const reserve = party.findIndex((p, i) => i >= globalScene.getPlayerActiveSlotCount(this.playerIndex)
        && p.isAllowedInBattle() && !p.isOnField() && !globalScene.isPlayerSwitchReserved(this.playerIndex, i, fieldIndex));
      if (reserve < 0) {
        return;
      }
      [party[slot], party[reserve]] = [party[reserve], party[slot]];
    }
    globalScene.phaseManager.unshiftNew("SummonMissingPhase", fieldIndex, position);
    globalScene.phaseManager.unshiftNew("PostSummonPhase", globalScene.getPlayerBattlerIndex(fieldIndex));
  }

  removePb() {
    globalScene.tweens.add({
      targets: this.pokeball,
      duration: 250,
      delay: 250,
      ease: "Sine.easeIn",
      alpha: 0,
      onComplete: () => this.pokeball.destroy(),
    });
  }
}
