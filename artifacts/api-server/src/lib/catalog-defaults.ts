import { eq } from "drizzle-orm";
import { db, categoriesTable } from "@workspace/db";

export const BOUQUET_DU_JOUR_NAME = "Bouquet du jour";
export const BOUQUET_DU_JOUR_SLUG = "bouquet-du-jour";

export async function ensureBouquetDuJourCategory(): Promise<void> {
  const [byName] = await db.select().from(categoriesTable)
    .where(eq(categoriesTable.name, BOUQUET_DU_JOUR_NAME))
    .limit(1);

  if (byName) {
    if (!byName.isActive) {
      await db.update(categoriesTable)
        .set({ isActive: true })
        .where(eq(categoriesTable.id, byName.id));
    }
    return;
  }

  const [bySlug] = await db.select().from(categoriesTable)
    .where(eq(categoriesTable.slug, BOUQUET_DU_JOUR_SLUG))
    .limit(1);

  if (bySlug) {
    await db.update(categoriesTable)
      .set({ name: BOUQUET_DU_JOUR_NAME, isActive: true })
      .where(eq(categoriesTable.id, bySlug.id));
    return;
  }

  await db.insert(categoriesTable).values({
    name: BOUQUET_DU_JOUR_NAME,
    slug: BOUQUET_DU_JOUR_SLUG,
    description: "Ready-made bouquets from the daily selection.",
    isActive: true,
  }).onConflictDoNothing();

  const [created] = await db.select({ id: categoriesTable.id }).from(categoriesTable)
    .where(eq(categoriesTable.name, BOUQUET_DU_JOUR_NAME))
    .limit(1);

  if (!created) {
    throw new Error("Could not initialize the Bouquet du jour category.");
  }
}
