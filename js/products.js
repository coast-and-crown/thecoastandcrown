// SAMPLE PRODUCTS: placeholders until the real products, photos and prices
// are added (these will move to the Supabase database).
// To show a photo, add  image: "images/your-photo.jpg"  to a product.
const PRODUCTS = [
  { id: "shea-butter", name: "Raw Shea Butter", category: "beauty", price: 18,
    desc: "Unrefined, hand-whipped shea from Côte d'Ivoire.", sample: true },
  { id: "black-soap", name: "African Black Soap", category: "beauty", price: 12,
    desc: "Traditional soap for face and body.", sample: true },
  { id: "body-oil", name: "Botanical Body Oil", category: "beauty", price: 24,
    desc: "A rich blend of natural oils for skin and hair.", sample: true },
  { id: "wax-dress", name: "Wax Print Dress", category: "fashion", price: 85,
    desc: "Bold printed cotton, tailored in Grand-Bassam.", sample: true },
  { id: "linen-shirt", name: "Men's Print Shirt", category: "fashion", price: 65,
    desc: "Relaxed fit in African wax print.", sample: true },
  { id: "head-wrap", name: "Silk Head Wrap", category: "fashion", price: 32,
    desc: "Generous wrap, tied any way you like.", sample: true },
  { id: "tablecloth", name: "Printed Tablecloth", category: "home", price: 58,
    desc: "Statement tablecloth for six to eight guests.", sample: true },
  { id: "napkins", name: "Napkin Set of Six", category: "home", price: 30,
    desc: "Matching cotton napkins.", sample: true },
  { id: "basket", name: "Woven Basket", category: "home", price: 45,
    desc: "Handwoven by local artisans.", sample: true },
];

const CATEGORY_LABELS = { beauty: "Natural beauty", hair: "Hair care", fashion: "Fashion", home: "Home" };
