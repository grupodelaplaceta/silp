import "./globals.css";
export const metadata = { title: "SILP · Grupo de La Placeta", description: "Panel de gestión de la administración · Plan 2027" };
export default function L({ children }: { children: React.ReactNode }) {
  return <html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" /></head><body>{children}</body></html>;
}
