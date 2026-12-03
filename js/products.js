// SAMPLE PRODUCTS — placeholders until real products, photos and prices
// are added (these will later come from the Supabase database).
const PRODUCTS = [
  { id: "shea-butter", name: "Raw Shea Butter", category: "beauty", price: 18,
    desc: "Unrefined, hand-whipped shea from northern Côte d'Ivoire.", color: "#C98F2A", sample: true },
  { id: "black-soap", name: "African Black Soap", category: "beauty", price: 12,
    desc: "Traditional plantain-ash soap for face and body.", color: "#4A3A2A", sample: true },
  { id: "hair-oil", name: "Botanical Hair Oil", category: "beauty", price: 22,
    desc: "A rich blend of natural oils for growth and shine.", color: "#B5651D", sample: true },
  { id: "wax-dress", name: "Wax Print Maxi Dress", category: "fashion", price: 78,
    desc: "Bold wax-print cotton, tailored in Grand-Bassam.", color: "#D2601A", sample: true },
  { id: "kente-scarf", name: "Kente-Style Head Wrap", category: "fashion", price: 28,
    desc: "Woven-look wrap in green, gold and orange.", color: "#E3A82B", sample: true },
  { id: "tablecloth", name: "Wax Print Tablecloth", category: "home", price: 55,
    desc: "Statement tablecloth for 6–8 guests.", color: "#1F4D3A", sample: true },
  { id: "napkins", name: "Napkin Set of 6", category: "home", price: 30,
    desc: "Matching cotton napkins in African prints.", color: "#2B6A50", sample: true },
  { id: "basket", name: "Woven Storage Basket", category: "home", price: 42,
    desc: "Handwoven by local artisans.", color: "#8F5B2E", sample: true },
];

const CATEGORY_LABELS = { beauty: "Beauty", fashion: "Fashion", home: "Home Décor" };
