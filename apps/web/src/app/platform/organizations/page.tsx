import { OrganizationDirectory, type Search } from "../platform-view";

export default function OrganizationsPage({ searchParams }: { searchParams: Search }) {
  return <OrganizationDirectory searchParams={searchParams} />;
}
