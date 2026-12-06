import Link from "next/link";

const screens = [
  { href: "/t/eo7-t5-hd54", name: "Guest — Table 5", desc: "What a guest sees after scanning the table QR. Staff must open Table 5's session first (Staff screen) before ordering works." },
  { href: "/staff", name: "Staff tablet", desc: "Floor view, sessions, order approvals, waiter calls. PIN sign-in." },
  { href: "/kitchen", name: "Kitchen display", desc: "Orders by station, timers, bump. PIN sign-in." },
  { href: "/pos", name: "POS counter", desc: "Staff-built orders for the counter or a table. PIN sign-in." },
  { href: "/owner", name: "Owner", desc: "Menu editor, tables & QR codes, branding, delivery, reports, setup checklist." },
  { href: "/order", name: "Website ordering", desc: "Pickup and delivery ordering for the restaurant's own website." },
  { href: "/pair", name: "Add a screen", desc: "Pair a new display with the code from Owner → Screens." },
];
export default function Home() {
  return (
    <main className="max-w-3xl mx-auto p-6">
      <h1 className="font-display text-3xl mb-1">TableTap</h1>
      <p className="text-stone-500 mb-6">Ember &amp; Oak — demo restaurant. Pick a screen to open it. All screens run off the same live system.</p>
      <div className="grid gap-3">
        {screens.map((s) => (
          <Link key={s.href} href={s.href} className="block bg-white border border-stone-200 rounded-xl p-4 hover:border-stone-400">
            <div className="font-medium">{s.name}</div>
            <div className="text-sm text-stone-500 mt-0.5">{s.desc}</div>
          </Link>
        ))}
      </div>
    </main>
  );
}
