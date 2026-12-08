import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, expect, it } from "vitest";

const db = new PGlite();
beforeAll(async () => {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  const schema = await readFile("supabase/schema.sql", "utf8");
  await db.exec(schema);
  await db.exec(schema);
});
afterAll(() => db.close());

it("enables row-level security on every application table", async () => {
  const {rows} = await db.query<{name:string;secured:boolean}>(`
    select relname as name, relrowsecurity as secured
    from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`);
  expect(rows.map(row=>row.name)).toContain("member_sessions");
  expect(rows.filter(row=>!row.secured)).toEqual([]);
});
it("restricts credential storage and recovery RPCs to server access", async () => {
  const {rows} = await db.query(`
    select rolname as role,
           has_function_privilege(rolname,'ts_recover(text,text)','EXECUTE') as recover,
           has_table_privilege(rolname,'members','SELECT') as members,
           has_table_privilege(rolname,'member_sessions','SELECT') as sessions
    from pg_roles where rolname in ('anon','authenticated','service_role') order by rolname`);
  expect(rows).toEqual([
    {role:"anon",recover:false,members:false,sessions:false},
    {role:"authenticated",recover:false,members:false,sessions:false},
    {role:"service_role",recover:true,members:true,sessions:true}
  ]);
});
