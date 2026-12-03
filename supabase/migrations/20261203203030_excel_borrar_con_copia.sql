-- Al descartar el único borrador de una copia de formato, la copia se borra entera; desde que las copias reciben el Excel de la base
-- (20261203202554), su fila en plantillas_excel impedía borrarla. Ahora esa fila se borra con la plantilla (el archivo compartido se queda).
alter table public.plantillas_excel drop constraint plantillas_excel_plantilla_id_fkey;
alter table public.plantillas_excel add constraint plantillas_excel_plantilla_id_fkey
  foreign key (plantilla_id) references public.plantillas(id) on delete cascade;
