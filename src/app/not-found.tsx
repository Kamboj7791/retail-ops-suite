import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <StatusPage
      title="Page not found"
      message="The address may be mistyped, or the page may have moved."
      action={<Link href="/" className={buttonVariants()}>Go to the home page</Link>}
    />
  );
}
