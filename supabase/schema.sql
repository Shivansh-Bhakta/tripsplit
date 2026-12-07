begin;
create table if not exists trips (
 id uuid primary key default gen_random_uuid(), name text not null, origin_name text not null, destination_name text not null,
 start_date date not null, end_date date not null check(end_date>=start_date), base_currency text not null,
 join_code text not null unique, timezone text not null default 'Asia/Kolkata', status text not null default 'active' check(status in ('active','closed')),
 closed_at timestamptz, revision bigint not null default 0, budget_minor bigint check(budget_minor>=0), category_budgets jsonb not null default '{}',
 report_key uuid not null unique default gen_random_uuid(),created_at timestamptz not null default now()
);
create table if not exists members (
 id uuid primary key default gen_random_uuid(),trip_id uuid not null references trips on delete cascade,name text not null,
 role text not null check(role in ('admin','member')),recovery_hash text not null unique,joined_at timestamptz not null default now(),
 left_at timestamptz,upi_id text,color text not null default '#595599',created_at timestamptz not null default now(),
 unique(trip_id,id),check(left_at is null or left_at>=joined_at)
);
create table if not exists member_sessions(token_hash text primary key,member_id uuid not null references members on delete cascade,created_at timestamptz not null default now());
create index if not exists sessions_by_member on member_sessions(member_id);
create table if not exists stops(
 id uuid primary key default gen_random_uuid(),trip_id uuid not null references trips on delete cascade,kind text not null check(kind in ('origin','stop','destination')),
 name text not null,lat double precision check(lat between -90 and 90),lng double precision check(lng between -180 and 180),
 position double precision not null,arrival_at timestamptz,departure_at timestamptz,stay_minutes int check(stay_minutes>=0),notes text not null default '',
 mode_to_next text check(mode_to_next in ('car','bus','train','flight','bike','walk')),version int not null default 1,
 updated_at timestamptz not null default now(),updated_by uuid references members,check((lat is null)=(lng is null))
);
create table if not exists expenses(
 id uuid primary key,trip_id uuid not null references trips on delete cascade,title text not null,amount_minor bigint not null check(amount_minor>0),
 category text not null check(category in ('stay','food','transport','activities','shopping','other')),expense_date date not null,
 payer_id uuid not null,split_type text not null check(split_type in ('equal','exact')),is_fixed_cost boolean not null default false,notes text not null default '',
 receipt_url text,created_by uuid not null,version int not null default 1,deleted_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(trip_id,payer_id) references members(trip_id,id),foreign key(trip_id,created_by) references members(trip_id,id)
);
create table if not exists expense_shares(expense_id uuid not null references expenses on delete cascade,member_id uuid not null references members,share_minor bigint not null check(share_minor>=0),admin_override boolean not null default false,primary key(expense_id,member_id));
create table if not exists settlement_payments(id uuid primary key default gen_random_uuid(),trip_id uuid not null references trips,from_member uuid not null,to_member uuid not null,amount_minor bigint not null check(amount_minor>0),marked_paid_at timestamptz not null default now(),check(from_member<>to_member),foreign key(trip_id,from_member) references members(trip_id,id),foreign key(trip_id,to_member) references members(trip_id,id));
create table if not exists activity_log(id bigint generated always as identity primary key,trip_id uuid not null references trips,member_id uuid references members,action text not null,summary text not null,payload jsonb not null default '{}',created_at timestamptz not null default now());
create table if not exists stop_suggestions(stop_id uuid primary key references stops on delete cascade,content jsonb not null,created_at timestamptz not null default now());
create index if not exists stops_trip on stops(trip_id,position);
create index if not exists expenses_trip on expenses(trip_id,expense_date);
create index if not exists activity_trip on activity_log(trip_id,id desc);
create table if not exists request_limits(bucket text primary key,until_at timestamptz not null,hits int not null);
create or replace function ts_limit(b text,cap int,seconds int) returns boolean language plpgsql as $$
declare n int;
begin
 delete from request_limits where until_at<now();
 insert into request_limits values(b,now()+make_interval(secs=>seconds),1)
 on conflict(bucket) do update set hits=request_limits.hits+1 returning hits into n;
 return n<=cap;
end $$;
create or replace function ts_log(t uuid,m uuid,a text,s text) returns void language plpgsql as $$
begin update trips set revision=revision+1 where id=t; insert into activity_log(trip_id,member_id,action,summary) values(t,m,a,s);end $$;
create or replace function ts_actor(t uuid,h text) returns members language plpgsql as $$
declare a members;
begin
 select m.* into a from members m join member_sessions ss on ss.member_id=m.id where m.trip_id=t and ss.token_hash=h;
 if a.id is null then raise exception 'UNAUTHORIZED';end if;return a;
end $$;
create or replace function ts_lock(t uuid,h text) returns members language plpgsql as $$
begin perform 1 from trips where id=t for update;return ts_actor(t,h);end $$;
create or replace function ts_public_member(m members) returns jsonb language sql stable as $$select to_jsonb(m)-'recovery_hash'$$;
create or replace function ts_create(p jsonb,r text,h text,c text) returns jsonb language plpgsql as $$
declare t trips;m members;
begin
 insert into trips(name,origin_name,destination_name,start_date,end_date,base_currency,timezone,join_code)
 values(p->>'name',p->>'origin',p->>'destination',(p->>'start')::date,(p->>'end')::date,p->>'currency',p->>'timezone',c) returning * into t;
 insert into members(id,trip_id,name,role,recovery_hash) values(coalesce((p->>'admin_id')::uuid,gen_random_uuid()),t.id,p->>'yourName','admin',r) returning * into m;
 insert into member_sessions values(h,m.id,now());
 insert into stops(trip_id,kind,name,position,updated_by) values(t.id,'origin',t.origin_name,0,m.id),(t.id,'destination',t.destination_name,1024,m.id);
 perform ts_log(t.id,m.id,'trip.create',m.name||' created the trip');return jsonb_build_object('tripId',t.id,'memberId',m.id,'code',c);
end $$;
create or replace function ts_join(c text,n text,r text,h text) returns jsonb language plpgsql as $$
declare t trips;m members;
begin
 select * into t from trips where join_code=c for update;
 if t.id is null or t.status='closed' then raise exception 'INVITE_UNAVAILABLE';end if;
 insert into members(trip_id,name,role,recovery_hash) values(t.id,n,'member',r) returning * into m;
 insert into member_sessions values(h,m.id,now());perform ts_log(t.id,m.id,'member.join',m.name||' joined the trip');
 return jsonb_build_object('tripId',t.id,'memberId',m.id,'code',c);
end $$;
create or replace function ts_recover(r text,h text) returns jsonb language plpgsql as $$
declare m members;t uuid;
begin
 select trip_id into t from members where recovery_hash=r;
 perform 1 from trips where id=t for update;
 select * into m from members where recovery_hash=r and trip_id=t;
 if m.id is null then raise exception 'RECOVERY_FAILED';end if;
 insert into member_sessions values(h,m.id,now());return jsonb_build_object('tripId',t,'memberId',m.id);
end $$;
create or replace function ts_rotate(t uuid,h text,target uuid,r text,new_h text) returns jsonb language plpgsql as $$
declare a members;m members;
begin a:=ts_lock(t,h);
 if target<>a.id and (a.role<>'admin' or a.left_at is not null) then raise exception 'FORBIDDEN';end if;
 update members set recovery_hash=r where id=target and trip_id=t returning * into m;
 if m.id is null then raise exception 'NOT_FOUND';end if;
 delete from member_sessions where member_id=target;
 if target=a.id then insert into member_sessions values(new_h,target,now());end if;
 perform ts_log(t,a.id,'recovery.rotate',case when target=a.id then a.name||' regenerated their recovery link' else a.name||' reissued a recovery link for '||m.name end);
 return jsonb_build_object('tripId',t,'memberId',target,'self',target=a.id);
end $$;
create or replace function ts_revision(t uuid,h text) returns bigint language plpgsql as $$
begin perform ts_actor(t,h);return (select revision from trips where id=t);end $$;
create or replace function ts_snapshot(t uuid,h text) returns jsonb language plpgsql stable as $$
declare a members;
begin a:=ts_actor(t,h);
 return (select jsonb_build_object('me',a.id,'trip',to_jsonb(tr)||jsonb_build_object('budget_minor',tr.budget_minor::text),
 'members',coalesce((select jsonb_agg(ts_public_member(m) order by m.created_at,m.id) from members m where m.trip_id=t),'[]'),
 'stops',coalesce((select jsonb_agg(to_jsonb(s) order by s.position,s.id) from stops s where s.trip_id=t),'[]'),
 'expenses',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('amount_minor',e.amount_minor::text,'shares',coalesce((select jsonb_agg(to_jsonb(es)||jsonb_build_object('share_minor',es.share_minor::text) order by es.member_id) from expense_shares es where es.expense_id=e.id),'[]')) order by e.expense_date desc,e.created_at desc) from expenses e where e.trip_id=t),'[]'),
 'payments',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('amount_minor',p.amount_minor::text)) from settlement_payments p where p.trip_id=t),'[]'),
 'activity',coalesce((select jsonb_agg(to_jsonb(l) order by l.id desc) from (select id,action,summary,created_at from activity_log where trip_id=t order by id desc limit 60) l),'[]'))
 from trips tr where tr.id=t);
end $$;
create or replace function ts_writable(t uuid,h text) returns members language plpgsql as $$
declare a members;begin a:=ts_lock(t,h);if a.left_at is not null then raise exception 'FORBIDDEN';end if;if (select status from trips where id=t)='closed' then raise exception 'CLOSED';end if;return a;end $$;
create or replace function save_expense(t uuid,h text,payload jsonb,expected_version int,rev bigint) returns uuid language plpgsql as $$
declare a members;e expenses;p jsonb:=payload;eid uuid:=(p->>'id')::uuid;d date:=(p->>'expense_date')::date;begin
 a:=ts_writable(t,h);select * into e from expenses where id=eid and trip_id=t;
 if e.id is not null and a.role<>'admin' and e.created_by<>a.id then raise exception 'FORBIDDEN';end if;
 if coalesce(e.version,0)<>expected_version or (select revision from trips where id=t)<>rev then raise exception 'CONFLICT' using detail=(to_jsonb(e)-'amount_minor'||jsonb_build_object('amount_minor',e.amount_minor::text))::text;end if;
 if e.deleted_at is not null or not exists(select from members where id=(p->>'payer_id')::uuid and trip_id=t) then raise exception 'INVALID';end if;
 if d not between (select start_date from trips where id=t) and (select end_date from trips where id=t) then raise exception 'INVALID';end if;
 if e.id is null then
 insert into expenses(id,trip_id,title,amount_minor,category,expense_date,payer_id,split_type,is_fixed_cost,notes,receipt_url,created_by) values(eid,t,p->>'title',(p->>'amount_minor')::bigint,p->>'category',d,(p->>'payer_id')::uuid,p->>'split_type',(p->>'is_fixed_cost')::boolean,p->>'notes',p->>'receipt_url',a.id);
 else update expenses set title=p->>'title',amount_minor=(p->>'amount_minor')::bigint,category=p->>'category',expense_date=d,payer_id=(p->>'payer_id')::uuid,split_type=p->>'split_type',is_fixed_cost=(p->>'is_fixed_cost')::boolean,notes=p->>'notes',receipt_url=p->>'receipt_url',version=version+1,updated_at=now() where id=eid;end if;
 delete from expense_shares where expense_id=eid;
 insert into expense_shares select eid,m.id,(s->>'share_minor')::bigint,(s->>'admin_override')::boolean from jsonb_array_elements(p->'shares') s join members m on m.id=(s->>'member_id')::uuid and m.trip_id=t;
 if (select count(*) from expense_shares where expense_id=eid)<>jsonb_array_length(p->'shares') then raise exception 'INVALID';end if;
 perform ts_log(t,a.id,'expense.save',a.name||case when e.id is null then ' added ' else ' edited ' end||(p->>'title'));return eid;
end $$;
create or replace function ts_expense_visibility(t uuid,h text,eid uuid,v int,undo boolean) returns boolean language plpgsql as $$
declare a members;e expenses;begin a:=ts_writable(t,h);select * into e from expenses where id=eid and trip_id=t;if e.id is null then raise exception 'NOT_FOUND';end if;
 if a.role<>'admin' and a.id<>e.created_by then raise exception 'FORBIDDEN';end if;
 if v<>e.version then raise exception 'CONFLICT' using detail=jsonb_build_object('id',eid,'version',e.version,'title',e.title)::text;end if;
 if undo and (e.deleted_at is null or now()>e.deleted_at+interval '10 seconds') then raise exception 'INVALID';end if;
 update expenses set deleted_at=case when undo then null else now() end,version=version+1,updated_at=now() where id=eid;
 perform ts_log(t,a.id,'expense.visibility',a.name||case when undo then ' restored ' else ' deleted ' end||e.title);return true;end $$;
create or replace function ts_position(t uuid,anchor uuid,skip uuid) returns double precision language plpgsql as $$
declare a stops;r double precision;begin select * into a from stops where id=anchor and trip_id=t;
 if a.id is null or a.kind='destination' or a.id=skip then raise exception 'INVALID';end if;
 select min(position) into r from stops where trip_id=t and id is distinct from skip and position>a.position;
 if r-a.position<0.00001 then
 with ranked as(select id,(row_number() over(order by position,id))*1024 pos from stops where trip_id=t) update stops s set position=ranked.pos from ranked where ranked.id=s.id;
 return ts_position(t,anchor,skip);end if;return (a.position+r)/2;end $$;
create or replace function ts_stop_check(t uuid,sid uuid,v int) returns stops language plpgsql as $$
declare s stops;begin select * into s from stops where trip_id=t and id=sid;if s.id is null then raise exception 'NOT_FOUND';end if;
 if s.version<>v then raise exception 'CONFLICT' using detail=to_jsonb(s)::text;end if;return s;end $$;
create or replace function save_stop(t uuid,h text,payload jsonb,expected_version int) returns uuid language plpgsql as $$
declare a members;s stops;p jsonb:=payload;anc uuid:=(p->>'after')::uuid;begin a:=ts_writable(t,h);
 if expected_version=0 then
 insert into stops(trip_id,kind,name,position,mode_to_next,updated_by) values(t,'stop',p->>'name',ts_position(t,anc,null),(select mode_to_next from stops where id=anc),a.id) returning * into s;
 else s:=ts_stop_check(t,(p->>'id')::uuid,expected_version);end if;
 update stops set name=coalesce(p->>'name',name),lat=case when p?'lat' then (p->>'lat')::double precision else lat end,lng=case when p?'lng' then (p->>'lng')::double precision else lng end,notes=coalesce(p->>'notes',notes),
 arrival_at=case when p?'arrival_at' then (p->>'arrival_at')::timestamptz else arrival_at end,departure_at=case when p?'departure_at' then (p->>'departure_at')::timestamptz else departure_at end,stay_minutes=case when p?'stay_minutes' then (p->>'stay_minutes')::int else stay_minutes end,
 mode_to_next=case when s.kind='destination' then null else coalesce(p->>'mode_to_next',mode_to_next) end,version=greatest(1,expected_version+1),updated_at=now(),updated_by=a.id where id=s.id returning * into s;
 if s.kind='origin' then update trips set origin_name=s.name where id=t;elsif s.kind='destination' then update trips set destination_name=s.name where id=t;end if;
 perform ts_log(t,a.id,'stop.save',a.name||case when expected_version=0 then ' added ' else ' updated ' end||s.name);return s.id;end $$;
create or replace function move_stop(t uuid,h text,sid uuid,anchor uuid,expected_version int) returns boolean language plpgsql as $$
declare a members;s stops;begin a:=ts_writable(t,h);s:=ts_stop_check(t,sid,expected_version);if s.kind<>'stop' then raise exception 'FORBIDDEN';end if;
 update stops set position=ts_position(t,anchor,sid),version=version+1,updated_at=now(),updated_by=a.id where id=sid;
 perform ts_log(t,a.id,'stop.move',a.name||' moved '||s.name);return true;end $$;
create or replace function delete_stop(t uuid,h text,sid uuid,expected_version int) returns boolean language plpgsql as $$
declare a members;s stops;begin a:=ts_writable(t,h);s:=ts_stop_check(t,sid,expected_version);if s.kind<>'stop' then raise exception 'FORBIDDEN';end if;
 delete from stops where id=sid;perform ts_log(t,a.id,'stop.delete',a.name||' removed '||s.name);return true;end $$;
create or replace function ts_manage(t uuid,h text,op text,p jsonb) returns boolean language plpgsql as $$
declare a members;m members;tr trips;target uuid:=(p->>'id')::uuid;summary text;begin
 a:=ts_lock(t,h);select * into tr from trips where id=t;
 if a.left_at is not null then raise exception 'FORBIDDEN';end if;
 if tr.status='closed' and op<>'reopen' then raise exception 'CLOSED';end if;
 if op not in ('leave','profile') or target<>a.id then if a.role<>'admin' then raise exception 'FORBIDDEN';end if;end if;
 if op in ('promote','leave','rejoin','dates','profile') then
 select * into m from members where id=target and trip_id=t;if m.id is null then raise exception 'NOT_FOUND';end if;
 if op='promote' then update members set role='admin' where id=target;summary:='promoted '||m.name||' to admin';
 elsif op='leave' then
 if m.role='admin' and not exists(select from members where trip_id=t and id<>target and role='admin' and left_at is null) then raise exception 'LAST_ADMIN';end if;
 if a.role='admin' and (p->>'at')::timestamptz < date_trunc('day',m.joined_at at time zone tr.timezone) at time zone tr.timezone then raise exception 'INVALID';end if;
 update members set left_at=greatest(case when a.role='admin' then coalesce((p->>'at')::timestamptz,now()) else now() end,m.joined_at) where id=target;summary:='marked '||m.name||' as left';
 elsif op='rejoin' then update members set left_at=null,joined_at=coalesce((p->>'at')::timestamptz,now()) where id=target;summary:='marked '||m.name||' as rejoined';
 elsif op='dates' then if m.left_at is not null and (p->>'at')::timestamptz>m.left_at then raise exception 'INVALID';end if;update members set joined_at=(p->>'at')::timestamptz where id=target;summary:='updated join date for '||m.name;
 else update members set upi_id=nullif(p->>'upi','') where id=target;summary:='updated payment details for '||m.name;end if;
 elsif op in ('close','reopen') then update trips set status=case when op='close' then 'closed' else 'active' end,closed_at=case when op='close' then now() else null end where id=t;summary:=case when op='close' then 'closed the trip' else 'reopened the trip' end;
 elsif op='settings' then
 if p?'currency' and p->>'currency'<>tr.base_currency and exists(select from expenses where trip_id=t) then raise exception 'CURRENCY_LOCKED';end if;
 if exists(select from expenses where trip_id=t and deleted_at is null and expense_date not between (p->>'start')::date and (p->>'end')::date) then raise exception 'INVALID';end if;
 update trips set name=p->>'name',start_date=(p->>'start')::date,end_date=(p->>'end')::date,base_currency=p->>'currency',budget_minor=(p->>'budget_minor')::bigint,category_budgets=coalesce(p->'category_budgets','{}') where id=t;summary:='updated trip settings';
 else raise exception 'INVALID';end if;perform ts_log(t,a.id,op,a.name||' '||summary);return true;end $$;
create or replace function ts_add_member(t uuid,h text,n text,r text) returns uuid language plpgsql as $$
declare a members;target uuid;begin a:=ts_writable(t,h);if a.role<>'admin' then raise exception 'FORBIDDEN';end if;
 insert into members(trip_id,name,role,recovery_hash) values(t,n,'member',r) returning id into target;perform ts_log(t,a.id,'member.add',a.name||' added '||n);return target;end $$;
create or replace function ts_pay(t uuid,h text,p jsonb,rev bigint) returns uuid language plpgsql as $$
declare a members;pid uuid;begin a:=ts_lock(t,h);if a.left_at is not null or (a.role<>'admin' and a.id<>(p->>'from')::uuid) then raise exception 'FORBIDDEN';end if;
 if (select revision from trips where id=t)<>rev then raise exception 'CONFLICT';end if;
 insert into settlement_payments(trip_id,from_member,to_member,amount_minor) values(t,(p->>'from')::uuid,(p->>'to')::uuid,(p->>'amount')::bigint) returning id into pid;
 perform ts_log(t,a.id,'settlement.paid',a.name||' recorded a settlement payment');return pid;end $$;
create or replace function ts_report(k uuid) returns jsonb language plpgsql stable as $$
declare tr trips;begin select * into tr from trips where report_key=k and status='closed';if tr.id is null then raise exception 'NOT_FOUND';end if;
 return jsonb_build_object('name',tr.name,'currency',tr.base_currency,'timezone',tr.timezone,'start',tr.start_date,'end',tr.end_date,'closed',tr.closed_at,
 'members',(select jsonb_agg(jsonb_build_object('id',id,'name',name)) from members where trip_id=tr.id),
 'expenses',coalesce((select jsonb_agg(jsonb_build_object('amount_minor',e.amount_minor::text,'expense_date',expense_date,'category',category,'payer_id',payer_id,'is_fixed_cost',is_fixed_cost,'shares',(select jsonb_agg(jsonb_build_object('member_id',member_id,'share_minor',share_minor::text)) from expense_shares where expense_id=e.id))) from expenses e where e.trip_id=tr.id and e.deleted_at is null),'[]'),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('from_member',from_member,'to_member',to_member,'amount_minor',amount_minor::text)) from settlement_payments where trip_id=tr.id),'[]'));end $$;
create or replace function ts_demo(p jsonb,r text,h text,c text,people jsonb,route jsonb,costs jsonb) returns jsonb language plpgsql as $$
declare result jsonb;t uuid;admin_id uuid;v jsonb;begin
 result:=ts_create(p,r,h,c);t:=(result->>'tripId')::uuid;admin_id:=(result->>'memberId')::uuid;
 update members set joined_at=(p->>'start')::date::timestamp at time zone 'Asia/Kolkata' where id=admin_id;
 for v in select * from jsonb_array_elements(people) loop insert into members(id,trip_id,name,role,recovery_hash,joined_at) values((v->>'id')::uuid,t,v->>'name','member',v->>'hash',(v->>'day')::date::timestamp at time zone 'Asia/Kolkata');perform ts_log(t,(v->>'id')::uuid,'member.join',(v->>'name')||' joined the trip');end loop;
 for v in select * from jsonb_array_elements(route) loop
 if v->>'kind'='stop' then insert into stops(trip_id,name,kind,position,lat,lng,mode_to_next,updated_by) values(t,v->>'name','stop',(v->>'pos')::int,(v->>'lat')::float,(v->>'lng')::float,v->>'mode',admin_id);
 else update stops set lat=(v->>'lat')::float,lng=(v->>'lng')::float,position=(v->>'pos')::int,mode_to_next=v->>'mode' where trip_id=t and kind=v->>'kind';end if;end loop;
 perform ts_log(t,admin_id,'route.plan','Aman planned the Rajasthan route');
 for v in select * from jsonb_array_elements(costs) loop perform save_expense(t,h,v,0,(select revision from trips where id=t));end loop;
 return result;end $$;
create or replace function ts_suggestion(t uuid,h text,sid uuid,v int,data jsonb) returns jsonb language plpgsql as $$
declare a members;s stops;begin a:=ts_lock(t,h);s:=ts_stop_check(t,sid,v);
 if data is not null then perform ts_writable(t,h);insert into stop_suggestions(stop_id,content) values(sid,jsonb_build_object('version',v,'tips',data)) on conflict(stop_id) do update set content=excluded.content,created_at=now();perform ts_log(t,a.id,'stop.tips',a.name||' saved travel suggestions for '||s.name);end if;
 return (select content->'tips' from stop_suggestions where stop_id=sid and content->>'version'=v::text);end $$;
do $$ declare n text;f record;begin
foreach n in array array['trips','members','member_sessions','stops','expenses','expense_shares','settlement_payments','activity_log','stop_suggestions','request_limits'] loop
 execute format('alter table %I enable row level security',n);
 if exists(select from pg_roles where rolname='service_role') then execute format('grant select,insert,update,delete on %I to service_role',n);end if;
 if exists(select from pg_roles where rolname='anon') then execute format('revoke all on %I from anon, authenticated',n);end if;
end loop;
if exists(select from pg_roles where rolname='service_role') then grant usage,select on sequence activity_log_id_seq to service_role;end if;
for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and (left(p.proname,3)='ts_' or p.proname in ('save_expense','save_stop','move_stop','delete_stop')) loop
 execute format('revoke all on function %s from public',f.sig);
 if exists(select from pg_roles where rolname='service_role') then
 execute format('revoke all on function %s from anon, authenticated',f.sig);
 execute format('grant execute on function %s to service_role',f.sig);
 end if;
end loop;end $$;
commit;
