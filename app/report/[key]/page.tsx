import { notFound } from "next/navigation";
import { report } from "@/lib/server/settle";
import { money } from "@/lib/money";
import { Brand } from "@/components/identity";
import { z } from "zod";
export const dynamic = "force-dynamic";
export default async function Report({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  if (!z.uuid().safeParse(key).success) notFound();
  const d = await report(key).catch(() => null);
  if (!d) notFound();
  return (
    <main className="narrow">
      <Brand />
      <section className="panel">
        <small>Closed trip · read-only report</small>
        <h1>{d.name}</h1>
        <h2>Total {money(d.total, d.currency)}</h2>
        {d.members.map((m, i) => (
          <p key={i}>
            {m.name} · paid {money(m.paid, d.currency)} · consumed{" "}
            {money(m.used, d.currency)}
          </p>
        ))}
        <h2>Settlement plan</h2>
        {d.plan.map((p, i) => (
          <p key={i}>
            {p.from} → {p.to} · {money(p.amount, d.currency)}
          </p>
        ))}
        {!d.plan.length && <p>Everyone is settled.</p>}
      </section>
    </main>
  );
}
