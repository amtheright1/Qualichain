import Image from "next/image";
import { initials } from "@/lib/format";

export function CompanyMark({ name, logo }: { name: string; logo?: string | null }) {
  return logo ? (
    <Image className="company-mark" src={logo} alt={name} width={48} height={48} unoptimized />
  ) : (
    <span className="company-mark company-initials" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
