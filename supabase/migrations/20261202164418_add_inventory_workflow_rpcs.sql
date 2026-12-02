-- Atomic inventory movements and a least-privilege employee assignment directory.

create or replace function public.record_inventory_movement(
  p_inventory_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_movement_id uuid;
begin
  if not private.has_hospital_role(array['owner','admin','facilities']::text[]) then
    raise exception 'Not authorized to update inventory';
  end if;
  if p_movement_type not in ('restock','return') or p_quantity <= 0 then
    raise exception 'Only positive restock or return movements are supported';
  end if;
  update public.inventory_items
  set quantity = quantity + p_quantity, updated_at = now()
  where id = p_inventory_item_id;
  if not found then raise exception 'Inventory item not found'; end if;
  insert into public.inventory_movements
    (inventory_item_id, movement_type, quantity, movement_date, notes, recorded_by)
  values
    (p_inventory_item_id, p_movement_type, p_quantity, now(), p_notes, v_user_id)
  returning id into v_movement_id;
  return v_movement_id;
end;
$$;

create or replace function public.review_supply_request(
  p_request_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request public.supply_requests%rowtype;
  v_stock public.inventory_items%rowtype;
  v_user_id uuid := auth.uid();
begin
  if not private.has_hospital_role(array['owner','admin','facilities']::text[]) then
    raise exception 'Not authorized to review supply requests';
  end if;
  if p_status not in ('Approved','Declined') then raise exception 'Invalid supply request status'; end if;
  select * into v_request from public.supply_requests where id = p_request_id for update;
  if not found then raise exception 'Supply request not found'; end if;
  if v_request.status <> 'Pending' then raise exception 'Supply request is no longer pending'; end if;
  if p_status = 'Approved' then
    select * into v_stock from public.inventory_items where id = v_request.inventory_item_id for update;
    if not found then raise exception 'Requested inventory item not found'; end if;
    if v_stock.quantity < v_request.quantity then
      raise exception 'Insufficient stock: available %, requested %', v_stock.quantity, v_request.quantity;
    end if;
    update public.inventory_items set quantity = quantity - v_request.quantity, updated_at = now() where id = v_stock.id;
    insert into public.inventory_movements
      (inventory_item_id, movement_type, quantity, movement_date, reference, notes, recorded_by)
    values
      (v_stock.id, 'issue', v_request.quantity, now(), v_request.request_number,
       'Issued against approved supply request', v_user_id);
  end if;
  update public.supply_requests
  set status = p_status, reviewed_by = v_user_id, reviewed_at = now(), updated_at = now()
  where id = p_request_id;
  return jsonb_build_object('id', p_request_id, 'status', p_status);
end;
$$;

create or replace function public.get_active_employee_assignment_directory()
returns table(id uuid, full_name text, job_title text, department_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_hospital_role(array['owner','admin','facilities','hr','reception','clinical']::text[]) then
    raise exception 'Not authorized to view the employee assignment directory';
  end if;
  return query
    select e.id, e.full_name, e.job_title, coalesce(e.department_name, '')
    from public.employees e
    where e.employment_status = 'active'
    order by e.full_name;
end;
$$;

revoke all on function public.record_inventory_movement(uuid,text,numeric,text) from public, anon;
grant execute on function public.record_inventory_movement(uuid,text,numeric,text) to authenticated;
revoke all on function public.review_supply_request(uuid,text) from public, anon;
grant execute on function public.review_supply_request(uuid,text) to authenticated;
revoke all on function public.get_active_employee_assignment_directory() from public, anon;
grant execute on function public.get_active_employee_assignment_directory() to authenticated;
