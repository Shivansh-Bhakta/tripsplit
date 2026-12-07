import Workspace from "@/components/workspace";
export default async function Trip({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Workspace id={(await params).id} />;
}
