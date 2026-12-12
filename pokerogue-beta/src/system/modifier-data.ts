import { globalScene } from "#app/global-scene";
import { isLegacyCooldownHeldItem } from "#data/cooldown-held-items";
import { PersistentModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import type { GeneratedPersistentModifierType, ModifierType } from "#modifiers/modifier-type";
import { getModifierTypeFuncById, ModifierTypeGenerator } from "#modifiers/modifier-type";

export class ModifierData {
  public player: boolean;
  public typeId: string;
  public typePregenArgs: any[];
  public args: any[];
  public stackCount: number;

  public className: string;
  public penPalGift: string | undefined;
  public recoverableBattleTransfer: { pokemonId: number; playerIndex: number } | undefined;

  constructor(source: PersistentModifier | any, player: boolean) {
    const sourceModifier = source instanceof PersistentModifier ? (source as PersistentModifier) : null;
    this.player = player;
    this.typeId = sourceModifier ? sourceModifier.type.id : source.typeId;
    if (sourceModifier) {
      if ("getPregenArgs" in source.type) {
        this.typePregenArgs = (source.type as GeneratedPersistentModifierType).getPregenArgs();
      }
    } else if (source.typePregenArgs) {
      this.typePregenArgs = source.typePregenArgs;
    }
    this.args = sourceModifier ? sourceModifier.getArgs() : source.args || [];
    this.stackCount = source.stackCount;
    this.className = sourceModifier ? sourceModifier.constructor.name : source.className;
    this.penPalGift = typeof source.penPalGift === "string" ? source.penPalGift : undefined;
    // The old berry generator overwrote Mirror Herb's type ID when it rolled one.
    if (this.className === "MirrorHerbModifier" && this.typeId === "BERRY") {
      this.typeId = "MIRROR_HERB";
    }
    this.recoverableBattleTransfer = source.recoverableBattleTransfer
      ? { ...source.recoverableBattleTransfer }
      : undefined;
    if (this.className === "ZCrystalModifier" && this.typeId === "Z_CRYSTAL" && this.args?.[1] !== undefined) {
      this.typePregenArgs = [this.args[1]];
    }
  }

  toModifier(_constructor: any, clampStack = true): PersistentModifier | null {
    const typeFunc = getModifierTypeFuncById(this.typeId);
    if (!typeFunc) {
      return null;
    }

    try {
      let type: ModifierType | null = typeFunc();
      type.id = this.typeId;

      const typePregenArgs =
        this.className === "ZCrystalModifier" && this.typeId === "Z_CRYSTAL" && this.args?.[1] !== undefined
          ? [this.args[1]]
          : this.typePregenArgs;

      if (type instanceof ModifierTypeGenerator) {
        type = (type as ModifierTypeGenerator).generateType(
          this.player ? globalScene.getPlayerParty() : globalScene.getEnemyField(),
          typePregenArgs,
        );
      }

      if (!type) {
        console.warn("Saved modifier type could not be restored", {
          typeId: this.typeId, className: this.className, typePregenArgs,
        });
        return null;
      }

      const ret = Reflect.construct(
        _constructor,
        ([type] as any[]).concat(this.args).concat(this.stackCount),
      ) as PersistentModifier;

      if (ret instanceof PokemonHeldItemModifier) {
        ret.penPalGift = this.penPalGift;
        if (ret.penPalGift) {
          ret.isTransferable = false;
        }
        ret.recoverableBattleTransfer = this.recoverableBattleTransfer
          ? { ...this.recoverableBattleTransfer }
          : undefined;
      }

      if (clampStack && !isLegacyCooldownHeldItem(ret) && ret.stackCount > ret.getMaxStackCount()) {
        ret.stackCount = ret.getMaxStackCount();
      }

      return ret;
    } catch (err) {
      console.error(err);
      return null;
    }
  }
}
