import { ensureSeeded, getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getRestaurant } from "@/lib/services/restaurants";

export const dynamic = "force-dynamic";
export default async function QrPrint() {
  await ensureSeeded();
  const r = await getRestaurant();
  const db = getDb();
  const tables = await db.select().from(T.diningTables).where(eq(T.diningTables.restaurantId, r.id));
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "";
  return (
    <main className="p-8 bg-white text-stone-900">
      <h1 className="font-display text-2xl mb-1">{r.name} — table QR stands</h1>
      <p className="text-sm text-stone-500 mb-6">Print this sheet, cut out one stand per table. The codes do not change — print once. (QR images render from the link text in this phase; point any QR generator at the link to produce the scannable code.)</p>
      <div className="grid grid-cols-2 gap-6">
        {tables.filter((t) => t.active === 1).map((t) => (
          <div key={t.id} className="border-2 border-stone-900 rounded-2xl p-6 text-center break-inside-avoid">
            <div className="font-display text-xl">{r.name}</div>
            <div className="text-sm text-stone-500 mt-1">Scan to see the menu and order</div>
            <div className="my-4 mx-auto w-40 h-40 border border-stone-300 rounded-lg flex items-center justify-center text-xs text-stone-400 break-all p-2">{base}/t/{t.qrToken}</div>
            <div className="font-medium">Table {t.label}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
