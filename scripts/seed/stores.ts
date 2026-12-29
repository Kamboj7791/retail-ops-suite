/** Fictional stores. The .example domain and phone numbers starting with zeros reach nobody. */
export const STORES: Record<string, { names: string[]; kinds: string[] }> = {
  meridian: {
    names: [
      "Lakeview", "Sunrise", "Banyan", "Marigold", "Silver Oak", "Monsoon", "Terrace", "Coral", "Peepal", "Hilltop",
      "Indigo", "Courtyard", "Lantern", "Riverside", "Saffron", "Maple", "Verandah", "Jasmine", "Granite", "Harbour",
    ],
    kinds: ["Home Store", "Living"],
  },
  kaveri: {
    names: [
      "Annam", "Temple Road", "Green Leaf", "Daily Basket", "Palmyra", "Nila", "Market Square", "Fresh Corner", "Tamarind", "Old Town",
      "Sangam", "Neem Tree", "Beachside", "Golden Grain", "Village", "Station Road", "Lotus", "Morning Star", "Pepper Vine", "Delta",
    ],
    kinds: ["Provisions", "Super Mart"],
  },
};

export const PLACES: Record<string, [city: string, state: string, pincode: string][]> = {
  meridian: [
    ["Bengaluru", "Karnataka", "560001"],
    ["Mysuru", "Karnataka", "570001"],
    ["Hyderabad", "Telangana", "500001"],
    ["Pune", "Maharashtra", "411001"],
    ["Nashik", "Maharashtra", "422001"],
    ["Goa", "Goa", "403001"],
  ],
  kaveri: [
    ["Chennai", "Tamil Nadu", "600001"],
    ["Coimbatore", "Tamil Nadu", "641001"],
    ["Madurai", "Tamil Nadu", "625001"],
    ["Tiruchirappalli", "Tamil Nadu", "620001"],
    ["Kochi", "Kerala", "682001"],
    ["Puducherry", "Puducherry", "605001"],
  ],
};
