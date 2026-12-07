import { handle } from "@/lib/server/dispatch";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
export async function GET(req: Request, ctx: Context) {
  return handle(req, (await ctx.params).path);
}
export const POST = GET;
