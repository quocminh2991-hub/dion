/** @type {import('next').NextConfig} */
export default {
  serverExternalPackages: ["pg", "@electric-sql/pglite", "@vercel/sandbox"],
  poweredByHeader: false,
};
