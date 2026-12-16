import { OrganizationDirectory, type Search } from "../platform-view";

export default function RequestsPage({ searchParams }: { searchParams: Search }) {
  return <OrganizationDirectory searchParams={searchParams} requests />;
}
