import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { buttonVariants } from "@/components/ui/button";

export default function HomePage() {
  return (
    <StatusPage
      title="Godown"
      message="Inventory and orders for companies that supply retail stores."
      action={
        <Link href="/login" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
      }
    />
  );
}
