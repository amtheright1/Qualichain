import { redirect } from "next/navigation";
import { getRequestContext } from "@/server/session";

export default async function IndexPage() {
  const context = await getRequestContext();
  redirect(context ? "/dashboard" : "/login");
}
