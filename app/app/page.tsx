import Link from "next/link";
import { cardCls } from "@/components/shared/primitives";
import { IconChevronRight } from "@/components/shared/icons";

const screens = [
  { href: "/t/t5-xJzdy7441OZt39iVQ7jx4Q", name: "Guest — Table 5", desc: "What a guest sees after scanning the table QR. Staff must open Table 5's session first (Staff screen) before ordering works." },
  { href: "/staff", name: "Staff tablet", desc: "Floor view, sessions, order approvals, waiter calls. PIN sign-in." },
  { href: "/kitchen", name: "Kitchen display", desc: "Orders by station, timers, bump. PIN sign-in." },
  { href: "/pos", name: "POS counter", desc: "Staff-built orders for the counter or a table. PIN sign-in." },
  { href: "/owner", name: "Owner", desc: "Menu editor, tables & QR codes, branding, delivery, reports, setup checklist." },
  { href: "/order", name: "Website ordering", desc: "Pickup and delivery ordering for the restaurant's own website." },
  { href: "/pair", name: "Add a screen", desc: "Pair a new display with the code from Owner → Screens." },
];
export default function Home() {
  return (
    <main className="max-w-3xl mx-auto p-6 sm:p-8">
      <div className="flex items-center gap-3 mb-1.5">
        <div className="w-11 h-11 rounded-2xl bg-[#b3401e] text-white flex items-center justify-center font-display text-xl">E</div>
        <h1 className="font-display text-[32px] leading-none">TableTap</h1>
      </div>
      <p className="text-stone-500 mb-7">Ember &amp; Oak — demo restaurant. Pick a screen to open it. All screens run off the same live system.</p>
      <div className="grid gap-3">
        {screens.map((s) => (
          <Link key={s.href} href={s.href} className={`${cardCls} group flex items-center gap-3 p-4 sm:p-5 transition duration-150 hover:border-stone-400 active:scale-[0.99]`}>
            <span className="flex-1 min-w-0">
              <span className="block font-semibold text-[15px]">{s.name}</span>
              <span className="block text-sm text-stone-500 mt-0.5 leading-relaxed">{s.desc}</span>
            </span>
            <IconChevronRight className="w-5 h-5 text-stone-300 transition duration-150 group-hover:text-stone-500" />
          </Link>
        ))}
      </div>
    </main>
  );
}
