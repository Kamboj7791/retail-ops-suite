/** Customer vocabulary shared by the server and the interface. */

export const CUSTOMER_STATUSES = ["ACTIVE", "ARCHIVED"] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export type Address = { line1: string; line2: string; city: string; state: string; pincode: string };

export const formatAddress = ({ line1, line2, city, state, pincode }: Address): string =>
  [line1, line2, `${city} ${pincode}`, state].filter(Boolean).join(", ");
