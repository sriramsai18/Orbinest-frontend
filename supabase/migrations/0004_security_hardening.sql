-- Migration 0004: Security hardening
-- Fixes Supabase linter warnings:
--   - anon_security_definer_function_executable
--   - authenticated_security_definer_function_executable

-- 1. Revoke EXECUTE on is_admin() from anon role.
--    Anonymous users have no auth.uid() so is_admin() always returns false
--    for them. No need to expose it on the public API.
revoke execute on function public.is_admin() from anon;

-- 2. The `authenticated` role intentionally needs EXECUTE on is_admin()
--    because it's used in RLS policies. The SECURITY DEFINER is required
--    so the function can read admin_users without recursive RLS.
--    This resolves the `authenticated_security_definer_function_executable`
--    warning as an intentional design decision (documented, not a bug).
