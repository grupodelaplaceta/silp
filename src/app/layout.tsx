import "./globals.css";
export const metadata = { title: "SILP · Grupo de La Placeta", description: "Panel de gestión de la administración · Plan 2027" };
export default function L({ children }: { children: React.ReactNode }) {
  return <html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" /><meta name="theme-color" content="#f8f8ff" /><link rel="manifest" href="/manifest.webmanifest" /><link rel="apple-touch-icon" href="/img/apple-touch-icon.png" /><link rel="icon" href="/img/icono-192.png" /><meta name="apple-mobile-web-app-title" content="SILP" /></head><body>{children}</body></html>;
}
