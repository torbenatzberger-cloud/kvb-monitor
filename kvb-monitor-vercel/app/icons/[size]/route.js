import { ImageResponse } from 'next/og';
import { iconElement } from '../../lib/appIcon';

const SIZES = { '192': 192, '512': 512, 'maskable-512': 512 };

export function generateStaticParams() {
  return Object.keys(SIZES).map(size => ({ size }));
}

export async function GET(request, { params }) {
  const key = String(params.size || '').replace(/\.png$/, '');
  const size = SIZES[key] || 192;
  return new ImageResponse(iconElement(size, { maskable: key.startsWith('maskable') }), {
    width: size,
    height: size,
    headers: { 'Cache-Control': 'public, max-age=86400, immutable' },
  });
}
