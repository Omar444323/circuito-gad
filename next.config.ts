import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Una pestaña ya visitada se reutiliza 30 s en el navegador: al volver a ella es instantáneo.
  // Se borra antes si hay un aviso en tiempo real (router.refresh) o una acción que llama a revalidatePath
  experimental: { staleTimes: { dynamic: 30 } },
  // Cabeceras de seguridad para todas las páginas. La app no se puede incrustar en otra web
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
