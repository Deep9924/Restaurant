import { pinHash, passwordHash } from "./core/crypto";
import { now } from "./core/time";
import * as s from "./db/schema";

const IMG = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&q=60`;

type DB = ReturnType<typeof import("./db/client").getDb>;

export async function seed(db: DB) {
  const t = now();
  const [r] = await db.insert(s.restaurants).values({
    name: "Ember & Oak", slug: "ember-oak", tagline: "Wood-fired kitchen · Regina",
    address: "2130 Albert St, Regina, SK", coverUrl: IMG("1517248135467-4c7edcad34c4"),
    reviewUrl: "https://www.google.com/maps/search/Ember+%26+Oak+Regina",
    perimeterLat: "50.4452", perimeterLng: "-104.6189", perimeterRadiusM: 100,
    deliveryJson: JSON.stringify({ providers: { drive: { on: true, feeCents: 850 }, uber: { on: true }, skip: { on: true, feeCents: 795 } }, routingMode: "cheapest", feePayer: "guest", radiusKm: 8, prepPaddingMin: 10 }),
    splitJson: JSON.stringify({ allowed: true }),
    setupJson: JSON.stringify({}),
    createdAt: t,
  }).returning();

  const staffData = [
    { name: "Olivia Owner", role: "owner", pin: "1001", email: "deep.patel23@outlook.com", pw: "ember2026" },
    { name: "Manny Manager", role: "manager", pin: "2002", email: null, pw: null },
    { name: "Sam Server", role: "server", pin: "3003", email: null, pw: null },
    { name: "Kira Kitchen", role: "kitchen", pin: "4004", email: null, pw: null },
  ];
  for (const st of staffData) {
    await db.insert(s.staffUsers).values({
      restaurantId: r.id, name: st.name, role: st.role, pinHash: pinHash(st.pin),
      email: st.email, passwordHash: st.pw ? passwordHash(st.pw) : null, active: 1,
    });
  }

  const stationNames = ["Grill", "Fryer", "Cold", "Drinks"];
  const stationIds: Record<string, number> = {};
  for (let i = 0; i < stationNames.length; i++) {
    const [st] = await db.insert(s.stations).values({ restaurantId: r.id, name: stationNames[i], sortOrder: i }).returning();
    stationIds[stationNames[i]] = st.id;
  }

  const cats = ["Starters", "Mains", "Wood-Fired Pizza", "Drinks", "Desserts"];
  const catIds: Record<string, number> = {};
  for (let i = 0; i < cats.length; i++) {
    const [c] = await db.insert(s.menuCategories).values({ restaurantId: r.id, name: cats[i], sortOrder: i }).returning();
    catIds[cats[i]] = c.id;
  }

  type Item = { cat: string; name: string; desc: string; price: number; img: string; station: string; allergens?: string[]; spice?: number; alcohol?: boolean; tags?: string[]; mods?: { group: string; required?: boolean; max?: number; options: [string, number][] }[] };
  const items: Item[] = [
    { cat: "Starters", name: "Tomato Basil Soup", desc: "Slow-roasted tomatoes, basil oil, grilled sourdough.", price: 950, img: IMG("1547592166-23ac45744acd"), station: "Cold", tags: ["vegetarian"] },
    { cat: "Starters", name: "Garden Salad", desc: "Mixed greens, cucumber, radish, herb vinaigrette.", price: 1100, img: IMG("1512621776951-a57141f2eefd"), station: "Cold", allergens: [], tags: ["vegan", "gluten-free"] },
    { cat: "Starters", name: "Crispy Fries", desc: "Hand-cut, sea salt, house aioli.", price: 800, img: IMG("1541592106381-b31e9677c0e5"), station: "Fryer", tags: ["vegetarian"],
      mods: [{ group: "Add a dip", max: 2, options: [["Extra aioli", 150], ["Truffle mayo", 200], ["Ketchup", 0]] }] },
    { cat: "Starters", name: "Street Tacos (3)", desc: "Corn tortillas, slaw, lime crema, pickled onion.", price: 1300, img: IMG("1551504734-5ee1c4a1479b"), station: "Grill", spice: 1,
      mods: [{ group: "Protein", required: true, options: [["Chicken", 0], ["Beef", 100], ["Mushroom", 0]] }] },
    { cat: "Mains", name: "Ember Burger", desc: "Wood-grilled beef, aged cheddar, brioche, fries.", price: 1900, img: IMG("1568901346375-23c9450c58cd"), station: "Grill", allergens: ["gluten", "dairy"],
      mods: [{ group: "Cook", required: true, options: [["Medium rare", 0], ["Medium", 0], ["Well done", 0]] }, { group: "Extras", max: 3, options: [["Bacon", 300], ["Extra cheddar", 200], ["Fried egg", 250]] }] },
    { cat: "Mains", name: "Grilled Ribeye", desc: "10 oz ribeye, ember butter, seasonal vegetables.", price: 3400, img: IMG("1546833999-b9f581a1996d"), station: "Grill", allergens: ["dairy"],
      mods: [{ group: "Cook", required: true, options: [["Rare", 0], ["Medium rare", 0], ["Medium", 0], ["Well done", 0]] }] },
    { cat: "Mains", name: "Cedar Salmon", desc: "Cedar-plank salmon, lemon, charred greens.", price: 2700, img: IMG("1467003909585-2f8a72700288"), station: "Grill", allergens: ["fish"], tags: ["gluten-free"] },
    { cat: "Mains", name: "Garden Pasta", desc: "Hand-cut pasta, roasted vegetables, parmesan.", price: 1750, img: IMG("1473093295043-cdd812d0e601"), station: "Cold", allergens: ["gluten", "dairy"], tags: ["vegetarian"] },
    { cat: "Mains", name: "Smoked Ribs", desc: "Half rack, house rub, slaw, cornbread.", price: 2600, img: IMG("1544025162-d76694265947"), station: "Grill", spice: 1 },
    { cat: "Mains", name: "Butter Chicken", desc: "Tomato-fenugreek sauce, basmati, naan.", price: 2100, img: IMG("1565557623262-b51c2513a641"), station: "Grill", allergens: ["dairy"], spice: 2 },
    { cat: "Mains", name: "Club Sandwich", desc: "Triple-stacked chicken, bacon, tomato, fries.", price: 1650, img: IMG("1528735602780-2552fd46c7af"), station: "Cold", allergens: ["gluten"] },
    { cat: "Wood-Fired Pizza", name: "Margherita Pizza", desc: "San Marzano tomato, fior di latte, basil.", price: 1600, img: IMG("1513104890138-7c749659a591"), station: "Grill", allergens: ["gluten", "dairy"], tags: ["vegetarian"],
      mods: [{ group: "Size", required: true, options: [["10 inch", 0], ["14 inch", 500]] }, { group: "Extras", max: 3, options: [["Extra mozzarella", 250], ["Mushrooms", 200], ["Spicy salami", 350]] }] },
    { cat: "Drinks", name: "House Red Wine", desc: "Glass, 6 oz pour.", price: 1200, img: IMG("1510812431401-41d2bd2722f3"), station: "Drinks", alcohol: true },
    { cat: "Drinks", name: "Flat White", desc: "Double shot, steamed milk.", price: 550, img: IMG("1509042239860-f550ce710b93"), station: "Drinks", allergens: ["dairy"] },
    { cat: "Desserts", name: "Chocolate Layer Cake", desc: "Dark chocolate, sea salt, whipped cream.", price: 950, img: IMG("1551024506-0bccd828d307"), station: "Cold", allergens: ["gluten", "dairy", "egg"] },
    { cat: "Desserts", name: "Prairie Breakfast Plate", desc: "Eggs any style, bacon, sourdough, hash. (Weekend brunch)", price: 1550, img: IMG("1525351484163-7529414344d8"), station: "Grill", allergens: ["gluten", "egg"] },
  ];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const [mi] = await db.insert(s.menuItems).values({
      restaurantId: r.id, categoryId: catIds[it.cat], name: it.name, description: it.desc,
      priceCents: it.price, photoUrl: it.img, allergens: JSON.stringify(it.allergens ?? []),
      spiceLevel: it.spice ?? 0, stationId: stationIds[it.station], isAlcohol: it.alcohol ? 1 : 0,
      tags: JSON.stringify(it.tags ?? []), sortOrder: i,
    }).returning();
    for (const g of it.mods ?? []) {
      const [grp] = await db.insert(s.modifierGroups).values({
        itemId: mi.id, name: g.group, required: g.required ? 1 : 0,
        minPicks: g.required ? 1 : 0, maxPicks: g.max ?? 1,
      }).returning();
      for (let j = 0; j < g.options.length; j++) {
        await db.insert(s.modifiers).values({ groupId: grp.id, name: g.options[j][0], priceDeltaCents: g.options[j][1], sortOrder: j });
      }
    }
  }

  const tableDefs: [string, number, string][] = [
    ["1", 2, "Dining room"], ["2", 2, "Dining room"], ["3", 4, "Dining room"], ["4", 4, "Dining room"],
    ["5", 6, "Dining room"], ["6", 4, "Dining room"], ["7", 4, "Patio"], ["8", 8, "Patio"],
  ];
  const toks = ["eo7-t1-kx42", "eo7-t2-mp98", "eo7-t3-qw31", "eo7-t4-zr76", "eo7-t5-hd54", "eo7-t6-bn20", "eo7-t7-vc87", "eo7-t8-fj65"];
  for (let i = 0; i < tableDefs.length; i++) {
    await db.insert(s.diningTables).values({
      restaurantId: r.id, label: tableDefs[i][0], seats: tableDefs[i][1], section: tableDefs[i][2], qrToken: toks[i],
    });
  }
  await db.insert(s.screens).values([
    { restaurantId: r.id, name: "Front tablet", role: "staff", code: "482913", status: "paired", createdAt: t, lastSeenAt: t },
    { restaurantId: r.id, name: "Kitchen screen", role: "kitchen", code: "730246", status: "paired", createdAt: t, lastSeenAt: t },
  ]);
}
