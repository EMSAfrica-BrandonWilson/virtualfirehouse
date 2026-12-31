BEGIN;

CREATE POLICY "Writers can add operational shifts" ON public."02_admin_register_fd2_operational_shifts"
  FOR INSERT TO authenticated WITH CHECK (public.guest_access_can_write());
CREATE POLICY "Writers can edit operational shifts" ON public."02_admin_register_fd2_operational_shifts"
  FOR UPDATE TO authenticated USING (public.guest_access_can_write()) WITH CHECK (public.guest_access_can_write());
CREATE POLICY "Writers can delete operational shifts" ON public."02_admin_register_fd2_operational_shifts"
  FOR DELETE TO authenticated USING (public.guest_access_can_write());

COMMIT;
