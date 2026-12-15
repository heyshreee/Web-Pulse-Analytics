-- Duplicate historical payments must be reconciled before applying this index.
create unique index if not exists payments_provider_payment_unique
    on public.payments (provider_payment_id);

create or replace function public.apply_captured_payment(
    p_user uuid, p_plan text, p_amount numeric, p_payment text, p_order text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    insert into public.payments (user_id, amount, currency, status, method,
        plan_id, provider_payment_id, provider_order_id, metadata)
    values (p_user, p_amount, 'INR', 'paid', 'razorpay', p_plan, p_payment,
        p_order, jsonb_build_object('plan', p_plan, 'order_id', p_order))
    on conflict (provider_payment_id) do nothing;
    if not found then
        if exists (select 1 from public.payments where provider_payment_id = p_payment
            and user_id = p_user and plan_id = p_plan and amount = p_amount
            and currency = 'INR' and provider_order_id = p_order and status = 'paid') then
            return false;
        end if;
        raise exception 'Payment conflict';
    end if;
    update public.users set plan = p_plan where id = p_user;
    if not found then raise exception 'Missing customer'; end if;
    return true;
end;
$$;
revoke all on function public.apply_captured_payment(uuid,text,numeric,text,text) from public, anon, authenticated;
grant execute on function public.apply_captured_payment(uuid,text,numeric,text,text) to service_role;
