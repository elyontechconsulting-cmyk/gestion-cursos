-- Corrige la vista creada antes de agregar los datos de certificado.
drop view if exists public.v_cursos_resumen;
create view public.v_cursos_resumen
with (security_invoker = true) as
select
  c.*,
  coalesce(x.inscritos, 0)::int    as inscritos,
  (c.cupos - coalesce(x.ocupados, 0))::int as cupos_disponibles,
  coalesce(x.pagados, 0)::int      as pagados,
  coalesce(x.pendientes, 0)::int   as pendientes,
  coalesce(x.recaudado, 0)::numeric(12,2) as recaudado,
  coalesce(x.por_cobrar, 0)::numeric(12,2) as por_cobrar,
  nullif(t.nombre_completo, '') as tutor_nombre,
  t.email as tutor_email,
  pr.profesores,
  coalesce(pr.profesor_ids, '{}') as profesor_ids
from public.cursos c
left join public.v_personal t on t.id = c.tutor_id
left join lateral (
  select
    count(*) filter (where v.estado <> 'retirado')                   as inscritos,
    count(*) filter (where v.estado in ('preinscrito', 'inscrito'))  as ocupados,
    count(*) filter (where v.estado_pago = 'pagado' and v.estado <> 'retirado') as pagados,
    count(*) filter (where v.estado_pago <> 'pagado' and v.estado <> 'retirado') as pendientes,
    sum(v.total_pagado)                                              as recaudado,
    sum(v.saldo_pendiente) filter (where v.estado <> 'retirado')     as por_cobrar
  from public.v_inscripciones_detalle v
  where v.curso_id = c.id
) x on true
left join lateral (
  select
    string_agg(p.nombres || ' ' || p.apellidos, ', ' order by p.apellidos, p.nombres) as profesores,
    array_agg(p.id order by p.apellidos, p.nombres) as profesor_ids
  from public.curso_profesores cp
  join public.profesores p on p.id = cp.profesor_id and p.deleted_at is null
  where cp.curso_id = c.id
) pr on true
where c.deleted_at is null;

grant select on public.v_cursos_resumen to authenticated;
