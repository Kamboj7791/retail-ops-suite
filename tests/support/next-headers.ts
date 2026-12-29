/** Stands in for `next/headers`, which only works inside a running Next.js server. */
let current = new Headers();

export const setRequestHeaders = (headers: HeadersInit) => {
  current = new Headers(headers);
};
export const headers = async () => current;
export const cookies = async () => {
  throw new Error("cookies() is not used outside server actions");
};
