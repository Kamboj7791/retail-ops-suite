import type { Role } from "@/server/auth/permissions";

type SeedCompany = { slug: string; name: string; users: { name: string; email: string; role: Role }[] };

/** Fictional. The .example domain is reserved and can never receive mail. */
export const COMPANIES: SeedCompany[] = [
  {
    slug: "meridian",
    name: "Meridian Homeware Supply",
    users: [
      { name: "Anita Rao", email: "admin@meridian.example", role: "ADMIN" },
      { name: "Sameer Joshi", email: "sales@meridian.example", role: "SALES" },
      { name: "Farah Khan", email: "warehouse@meridian.example", role: "WAREHOUSE" },
    ],
  },
  {
    slug: "kaveri",
    name: "Kaveri Pantry Traders",
    users: [
      { name: "Vikram Nair", email: "admin@kaveri.example", role: "ADMIN" },
      { name: "Leela Thomas", email: "sales@kaveri.example", role: "SALES" },
      { name: "Imran Sheikh", email: "warehouse@kaveri.example", role: "WAREHOUSE" },
    ],
  },
];
