export default {
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      "/campus.webp",
      "/examiner.webp",
      "/host.webp",
      "/badges/:path*",
    ].map((source) => ({
      source,
      headers: [
        {
          key: "Cache-Control",
          value: "public, max-age=86400, stale-while-revalidate=604800",
        },
      ],
    }));
  },
  experimental: { proxyTimeout: 210000, cpus: 2 },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:8000/api/:path*",
      },
    ];
  },
};
