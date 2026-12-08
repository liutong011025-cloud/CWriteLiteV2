import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const christmasDirectory = join(process.cwd(), 'public', 'cagent-christmas');

function christmasAssets(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + entry.name;
    return entry.isDirectory() ? christmasAssets(join(directory, entry.name), path + '/') : [path];
  });
}

export default {
  outputFileTracingRoot: process.cwd(),
  distDir: process.env.CWRITE_BUILD_DIR || '.next',
  devIndicators: false,
  images: { unoptimized: true },
  async rewrites() {
    if (process.env.NEXT_PUBLIC_CAGENT_OUTFIT === 'classic') return [];
    return {
      beforeFiles: christmasAssets(christmasDirectory).map(asset => ({
        source: '/' + asset,
        destination: '/cagent-christmas/' + asset,
      })),
    };
  },
  serverExternalPackages: ['@prisma/client', 'prisma'],
  outputFileTracingIncludes: {
    '/api/**/*': ['./node_modules/.prisma/client/**/*'],
    '/api/map-update': ['./public/firstmap.webp','./public/secondmap.webp'],
    '/api/farm-reflection': ['./public/cagent-director-v2.webp','./public/cagent-christmas/cagent-director-v2.webp'],
    '/api/drama-video': ['./public/**/*.webp','./public/**/*.png'],
    '/api/drama-comic/\\[id\\]': ['./public/**/*.{webp,png,jpg,jpeg}','./public/fonts/Nunito-Regular.ttf'],
    '/**/*': ['./node_modules/.prisma/client/**/*'],
  },
  experimental: { serverActions: { bodySizeLimit: '8mb' } },
}
