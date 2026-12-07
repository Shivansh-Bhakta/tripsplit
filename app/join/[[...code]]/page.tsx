import { Start } from "@/components/identity";
export default async function Join({
  params,
}: {
  params: Promise<{ code?: string[] }>;
}) {
  return <Start mode="join" code={(await params).code?.[0]} />;
}
