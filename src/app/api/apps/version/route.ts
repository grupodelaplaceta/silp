import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Pública: lo que una app necesita saber antes de iniciar sesión. No lleva datos personales.
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("app") ?? "";
  const { data, error } = await db().from("sil_apps").select("version_minima,version_ultima,url,mensaje").eq("slug", slug).maybeSingle();
  if (error) return NextResponse.json({ error: "No disponible" }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Aplicación desconocida" }, { status: 404 });
  return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=30" } });
}
