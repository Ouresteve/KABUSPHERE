import type { Metadata } from 'next';
import { getShareableProduct } from '@/lib/market-share';

type Props = { params: Promise<{ productId: string }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { productId } = await params;
  const product = await getShareableProduct(productId);

  if (!product) {
    return {
      title: 'Listing unavailable | KABUSphere',
      description: 'This marketplace listing is no longer available.',
      robots: { index: false, follow: true },
    };
  }

  const price = `KSh ${Number(product.price).toLocaleString('en-KE')}`;
  const title = `${product.title} | KABUSphere Marketplace`;
  const description = `${price} · ${product.condition} ${product.category}. ${product.description.trim()}`.slice(0, 200);

  return {
    title,
    description,
    alternates: { canonical: `/market/${product.id}` },
    openGraph: {
      type: 'website',
      siteName: 'KABUSphere',
      title,
      description,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default function MarketListingPage() {
  return null;
}
