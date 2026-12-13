export default {
  devIndicators: false,
  poweredByHeader: false,
  compress: false,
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
