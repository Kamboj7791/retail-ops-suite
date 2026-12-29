type Variant = [code: string, label: string, priceFactor: number];
type Item = [code: string, name: string, rupees: number, description: string];
export type Category = { name: string; code: string; variants: Variant[]; items: Item[] };

export type SeedWarehouse = { code: string; name: string; city: string; address: string };
export type SeedInventory = { warehouses: SeedWarehouse[]; categories: Category[] };

/** Fictional products and addresses. Every item is sold in every variant of its category. */
export const INVENTORY: Record<string, SeedInventory> = {
  meridian: {
    warehouses: [
      { code: "BLR-01", name: "Peenya Central", city: "Bengaluru", address: "Shed 14, Example Industrial Estate, Peenya" },
      { code: "HYD-01", name: "Medchal Depot", city: "Hyderabad", address: "Plot 9, Example Logistics Park, Medchal" },
      { code: "PUN-01", name: "Chakan Hub", city: "Pune", address: "Unit 3, Example Warehousing Zone, Chakan" },
    ],
    categories: [
      {
        name: "Cookware",
        code: "CKW",
        variants: [["18", "18 cm", 0.8], ["22", "22 cm", 1], ["26", "26 cm", 1.3], ["30", "30 cm", 1.7]],
        items: [
          ["KDH", "Hammered Kadhai", 1150, "Carbon steel kadhai with riveted handles."],
          ["TWA", "Cast Iron Tawa", 980, "Pre-seasoned flat tawa for gas and induction."],
          ["SCP", "Steel Saucepan", 860, "Tri-ply saucepan with a pouring lip."],
          ["FRY", "Ceramic Fry Pan", 1240, "Ceramic-coated pan with a stay-cool handle."],
          ["HND", "Copper-base Handi", 1690, "Steel handi with a copper base and lid."],
          ["STP", "Family Stock Pot", 1980, "Deep stock pot with a vented glass lid."],
        ],
      },
      {
        name: "Storage",
        code: "STG",
        variants: [["S", "Small", 0.7], ["M", "Medium", 1], ["L", "Large", 1.4], ["SET", "Set of 3", 2.6]],
        items: [
          ["JAR", "Glass Pantry Jar", 320, "Airtight jar with an acacia lid."],
          ["DBA", "Steel Masala Dabba", 640, "Spice box with inner cups and spoon."],
          ["BSK", "Woven Cane Basket", 540, "Hand-woven basket with cotton lining."],
          ["BIN", "Stackable Grain Bin", 780, "Food-safe bin with a measuring cup."],
          ["TIN", "Enamel Bread Tin", 890, "Enamelled steel tin with a wooden lid."],
          ["BOX", "Bento Lunch Box", 450, "Leak-proof box with two compartments."],
        ],
      },
      {
        name: "Tableware",
        code: "TBL",
        variants: [["IVR", "Ivory", 1], ["IND", "Indigo", 1.1], ["TER", "Terracotta", 1.05], ["OLV", "Olive", 1.1]],
        items: [
          ["DNP", "Stoneware Dinner Plate", 460, "Reactive-glaze plate, dishwasher safe."],
          ["BWL", "Stoneware Bowl", 340, "Deep bowl for dal, soup or cereal."],
          ["MUG", "Stoneware Mug", 290, "350 ml mug with a wide handle."],
          ["SRV", "Oval Serving Platter", 920, "Large platter for shared meals."],
          ["NPK", "Linen Napkin Pair", 380, "Pre-washed linen with mitred corners."],
          ["RUN", "Handloom Table Runner", 760, "Handloom cotton, 180 cm long."],
        ],
      },
      {
        name: "Cleaning",
        code: "CLN",
        variants: [["1", "Single", 1], ["3", "Pack of 3", 2.7], ["6", "Pack of 6", 5], ["12", "Case of 12", 9.4]],
        items: [
          ["CLT", "Cellulose Dish Cloth", 90, "Compostable cloth, holds ten times its weight."],
          ["BRS", "Coir Bottle Brush", 120, "Natural coir bristles on a beech handle."],
          ["MOP", "Cotton Mop Refill", 210, "Machine-washable refill."],
          ["SCR", "Copper Scrubber", 60, "Woven copper that will not rust."],
          ["DST", "Feather-soft Duster", 180, "Microfibre head, washable."],
          ["GLV", "Household Gloves", 140, "Flock-lined natural rubber."],
        ],
      },
      {
        name: "Lighting",
        code: "LGT",
        variants: [["WRM", "Warm White", 1], ["NTL", "Neutral White", 1], ["BRS", "Brass", 1.35], ["BLK", "Matte Black", 1.2]],
        items: [
          ["PND", "Dome Pendant Lamp", 2450, "Spun-metal pendant with a fabric cord."],
          ["DSK", "Folding Desk Lamp", 1890, "Three brightness levels, USB powered."],
          ["LNT", "Festival Lantern", 720, "Cut-metal lantern for candles or LEDs."],
          ["STR", "String Light Reel", 560, "Ten metres of weatherproof lights."],
          ["WAL", "Swivel Wall Light", 1640, "Adjustable reading light."],
          ["FLR", "Tripod Floor Lamp", 4200, "Mango-wood tripod with a linen shade."],
        ],
      },
    ],
  },
  kaveri: {
    warehouses: [
      { code: "CHN-01", name: "Ambattur Stores", city: "Chennai", address: "Block C, Example Industrial Estate, Ambattur" },
      { code: "CJB-01", name: "Podanur Depot", city: "Coimbatore", address: "Survey 41, Example Trade Park, Podanur" },
    ],
    categories: [
      {
        name: "Grains & Flours",
        code: "GRN",
        variants: [["500", "500 g", 0.55], ["1K", "1 kg", 1], ["5K", "5 kg", 4.7], ["25K", "25 kg sack", 22]],
        items: [
          ["PON", "Ponni Boiled Rice", 78, "Aged twelve months."],
          ["SNA", "Seeraga Samba Rice", 165, "Short-grain aromatic rice."],
          ["RGI", "Sprouted Ragi Flour", 120, "Stone-ground from sprouted finger millet."],
          ["ATT", "Whole Wheat Atta", 62, "Chakki-ground sharbati wheat."],
          ["FOX", "Foxtail Millet", 110, "Cleaned, unpolished grain."],
          ["RVA", "Roasted Rava", 70, "Fine semolina, dry roasted."],
        ],
      },
      {
        name: "Spices",
        code: "SPC",
        variants: [["50", "50 g", 0.6], ["100", "100 g", 1], ["250", "250 g", 2.3], ["1K", "1 kg", 8.4]],
        items: [
          ["TRM", "Erode Turmeric Powder", 58, "High-curcumin turmeric."],
          ["PEP", "Tellicherry Black Pepper", 145, "Bold, hand-picked berries."],
          ["CHL", "Byadgi Chilli Powder", 96, "Deep colour with mild heat."],
          ["CRD", "Green Cardamom", 390, "Eight-millimetre pods."],
          ["SMB", "Temple Sambar Masala", 72, "Roasted in small batches."],
          ["CMN", "Cumin Seeds", 88, "Machine-cleaned, whole."],
        ],
      },
      {
        name: "Oils",
        code: "OIL",
        variants: [["500", "500 ml", 0.55], ["1L", "1 litre", 1], ["5L", "5 litre can", 4.7], ["15L", "15 litre tin", 13.6]],
        items: [
          ["GNG", "Cold-pressed Sesame Oil", 420, "Wood-pressed with palm jaggery."],
          ["GNT", "Cold-pressed Groundnut Oil", 310, "Wood-pressed, filtered once."],
          ["CCN", "Virgin Coconut Oil", 520, "Pressed from fresh coconut milk."],
          ["MST", "Kachi Ghani Mustard Oil", 260, "First-press mustard oil."],
          ["RBN", "Rice Bran Oil", 190, "Light oil for deep frying."],
          ["GHE", "Slow-churned Cow Ghee", 780, "Curd-churned, granular ghee."],
        ],
      },
      {
        name: "Snacks",
        code: "SNK",
        variants: [["150", "150 g", 0.8], ["200", "200 g", 1], ["400", "400 g", 1.9], ["CTN", "Carton of 24", 22]],
        items: [
          ["MRK", "Butter Murukku", 85, "Crisp rice-flour spirals."],
          ["BNC", "Nendran Banana Chips", 110, "Fried in coconut oil."],
          ["MIX", "Madras Mixture", 90, "Boondi, sev, peanuts and curry leaf."],
          ["PNT", "Pepper Peanuts", 75, "Roasted, not fried."],
          ["THT", "Garlic Thattai", 88, "Flat crackers with roasted garlic."],
          ["CKK", "Peanut Chikki", 70, "Jaggery brittle squares."],
        ],
      },
      {
        name: "Beverages",
        code: "BVG",
        variants: [["100", "100 g", 0.6], ["200", "200 g", 1], ["500", "500 g", 2.3], ["1K", "1 kg", 4.4]],
        items: [
          ["FLT", "Kumbakonam Filter Coffee", 180, "Eighty percent coffee, twenty percent chicory."],
          ["ARB", "Chikmagalur Arabica Beans", 340, "Medium roast, whole bean."],
          ["NLG", "Nilgiri Orange Pekoe", 260, "High-grown whole leaf tea."],
          ["MSL", "Masala Chai Blend", 210, "Assam tea with five spices."],
          ["SKK", "Sukku Malli Mix", 150, "Dry ginger and coriander, caffeine free."],
          ["RGM", "Ragi Malt", 170, "Lightly sweetened with jaggery."],
        ],
      },
    ],
  },
};
