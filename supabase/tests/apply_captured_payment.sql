-- Only for the disposable PostgreSQL service in CI.
begin;
grant usage on schema public to service_role;
grant select, update on public.users to service_role;
grant select, insert on public.payments to service_role;
insert into public.users (email) values ('billing@example.invalid');
alter table public.users add constraint simulate_update_failure check (plan <> 'blocked');
set local role service_role;
do $$
declare
    customer uuid := (select id from public.users where email = 'billing@example.invalid');
begin
    if not (select relrowsecurity from pg_class where oid = 'public.payments'::regclass)
        or has_table_privilege('anon', 'public.payments', 'SELECT,INSERT,UPDATE,DELETE')
        or has_table_privilege('authenticated', 'public.payments', 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Payments must be restricted to the service role';
    end if;
    if has_function_privilege('authenticated', 'public.apply_captured_payment(uuid,text,numeric,text,text)', 'EXECUTE')
        or has_function_privilege('anon', 'public.apply_captured_payment(uuid,text,numeric,text,text)', 'EXECUTE') then
        raise exception 'Unexpected client permission';
    end if;
    if public.apply_captured_payment(customer,'pro',100,'payment1','order1') is not true
        then raise exception 'First purchase failed'; end if;
    if (select plan from public.users where id = customer) is distinct from 'pro'
        then raise exception 'Plan not updated'; end if;
    update public.users set plan = 'nano' where id = customer;
    if public.apply_captured_payment(customer,'pro',100,'payment1','order1') is not false
        then raise exception 'Duplicate applied'; end if;
    begin
        perform public.apply_captured_payment(customer,'blocked',100,'payment2','order2');
        raise exception 'Expected failed update';
    exception when check_violation then null;
    end;
    if (select count(*) from public.payments) <> 1 or
        (select plan from public.users where id = customer) is distinct from 'nano'
        then raise exception 'Invalid transaction state'; end if;
end;
$$;
rollback;
