export const PEN_PAL_CATEGORIES = ["berry", "vitamin", "equipment", "premium"] as const;

export type PenPalCategory = (typeof PEN_PAL_CATEGORIES)[number];

/** Saved choices contain only modifier identifiers and generator arguments, never live modifiers. */
export interface PenPalDelivery {
  category: PenPalCategory;
  typeId: string;
  pregenArgs?: number[];
  victories: number;
}

export type PenPalGift = Pick<PenPalDelivery, "typeId" | "pregenArgs">;

export const PEN_PAL_DELIVERY_VICTORIES: Readonly<Record<PenPalCategory, number>> = {
  berry: 4,
  vitamin: 12,
  equipment: 20,
  premium: 28,
};

/** Weights follow PEN_PAL_CATEGORIES: berries, vitamins/boosters, equipment, premium. */
export const PEN_PAL_STUDENT_WEIGHTS = {
  Oliver: [50, 20, 20, 10],
  Leo: [20, 50, 20, 10],
  Sophie: [20, 20, 50, 10],
  Mia: [10, 40, 40, 10],
  Elliot: [40, 10, 40, 10],
  Nora: [40, 40, 10, 10],
  Emma: [30, 30, 30, 10],
  Danny: [30, 30, 30, 10],
  Aaron: [30, 30, 30, 10],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const PEN_PAL_EQUIPMENT = [
  "LUCKY_EGG",
  "SOOTHE_BELL",
  "WIDE_LENS",
  "SCOPE_LENS",
  "LIGHT_CLAY",
  "MYSTICAL_ROCK",
  "LOADED_DICE",
  "BUDDY_BALL",
  "FOCUS_BAND",
  "QUICK_CLAW",
] as const;

export const PEN_PAL_PREMIUM = ["LEFTOVERS", "SHELL_BELL", "GOLDEN_PUNCH", "KINGS_ROCK"] as const;

export function getPenPalStudentWeights(student: string): readonly [number, number, number, number] {
  const name = Object.keys(PEN_PAL_STUDENT_WEIGHTS).find(name => name.toLowerCase() === student.toLowerCase());
  return PEN_PAL_STUDENT_WEIGHTS[name as keyof typeof PEN_PAL_STUDENT_WEIGHTS] ?? PEN_PAL_STUDENT_WEIGHTS.Emma;
}
