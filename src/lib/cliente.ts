"use client";
import { createClient } from "@supabase/supabase-js";
let c: ReturnType<typeof createClient> | null = null;
/** Cliente del navegador: solo clave pública (anon). Guarda la sesión de Supabase Auth. */
export function auth() {
  if (!c) c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return c.auth;
}
