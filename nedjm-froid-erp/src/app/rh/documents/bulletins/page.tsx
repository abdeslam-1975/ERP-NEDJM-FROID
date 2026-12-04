import { BulletinsRegister } from "@/components/rh/bulletins-register";

export const dynamic = "force-dynamic";

/** The register starts at once. Card counts live in the documents layout. */
export default function BulletinsPage() {
  return <BulletinsRegister />;
}
