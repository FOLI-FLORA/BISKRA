import { db, customBouquetStemsTable } from "@workspace/db";

export const CUSTOM_BOUQUET_STEMS = [
  { id: "chrysanthemum-white", name: "Chrysanthème", variety: "Blanc pur", category: "chrysanthemum", unitPriceDzd: 500, color: "#f4f1ea" },
  { id: "chrysanthemum-magenta", name: "Chrysanthème", variety: "Magenta", category: "chrysanthemum", unitPriceDzd: 500, color: "#c2185b" },
  { id: "carnation-white-violet", name: "Œillet", variety: "Blanc nacré de violet", category: "carnation", unitPriceDzd: 500, color: "#d9cfe6" },
  { id: "carnation-white", name: "Œillet", variety: "Blanc pur", category: "carnation", unitPriceDzd: 500, color: "#fbf8f3" },
  { id: "carnation-fuchsia", name: "Œillet", variety: "Fuchsia (rose magenta)", category: "carnation", unitPriceDzd: 500, color: "#d81b72" },
  { id: "lisianthus-pink", name: "Lisianthus", variety: "Rose dragée", category: "other", unitPriceDzd: 500, color: "#f08cb4" },
  { id: "eucalyptus", name: "Eucalyptus", variety: "Eucalyptus", category: "other", unitPriceDzd: 500, color: "#9db99a" },
  { id: "spray-rose-pale", name: "Bébé rose", variety: "Rose pâle", category: "rose", unitPriceDzd: 400, color: "#f7c6cf" },
  { id: "spray-rose-dusty", name: "Bébé rose", variety: "Rose poudré", category: "rose", unitPriceDzd: 400, color: "#f0937f" },
  { id: "spray-rose-red", name: "Bébé rose", variety: "Rouge", category: "rose", unitPriceDzd: 400, color: "#b3122a" },
  { id: "rose-white", name: "Rose", variety: "Blanche", category: "rose", unitPriceDzd: 500, color: "#f3f1e0" },
  { id: "rose-pink", name: "Rose", variety: "Rose", category: "rose", unitPriceDzd: 500, color: "#ec4f86" },
  { id: "rose-pale", name: "Rose", variety: "Rose pâle", category: "rose", unitPriceDzd: 500, color: "#f8b7c9" },
  { id: "rose-red", name: "Rose", variety: "Rouge", category: "rose", unitPriceDzd: 500, color: "#a8102a" },
] as const;

export const CUSTOM_BOUQUET_SIZES = {
  small: { min: 5, max: 9, wrappingFeeDzd: 500 },
  medium: { min: 7, max: 13, wrappingFeeDzd: 700 },
  large: { min: 11, max: 21, wrappingFeeDzd: 1000 },
} as const;

export const FLORIST_MIX_STEMS = [
  "rose-red",
  "rose-white",
  "chrysanthemum-white",
  "lisianthus-pink",
  "rose-pale",
  "carnation-fuchsia",
  "eucalyptus",
] as const;

export const FLORIST_MIX_UNIT_PRICE_DZD = 450;

export async function ensureCustomBouquetStemRows(): Promise<void> {
  await db.insert(customBouquetStemsTable).values(CUSTOM_BOUQUET_STEMS.map((stem) => ({
    ...stem,
    stockOnHand: 0,
    reservedStock: 0,
  }))).onConflictDoNothing({ target: customBouquetStemsTable.id });
}
