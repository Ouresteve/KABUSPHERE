import { ImageResponse } from 'next/og';
import { getShareableProduct } from '@/lib/market-share';

/* eslint-disable @next/next/no-img-element */

export const alt = 'KABUSphere marketplace listing card';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-dynamic';

async function getListingImage(imageUrl: string | undefined) {
  if (!imageUrl) return null;

  try {
    const image = new URL(imageUrl);
    if (image.protocol !== 'https:' || image.hostname !== 'res.cloudinary.com' || !image.pathname.includes('/image/upload/')) {
      console.error('Marketplace share image is not a Cloudinary image URL.');
      return null;
    }

    image.pathname = image.pathname.replace(
      '/image/upload/',
      '/image/upload/c_fill,w_850,h_560,q_auto,f_jpg/',
    );
    const response = await fetch(image, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) {
      console.error(`Could not load marketplace share image: ${response.status}`);
      return null;
    }

    const contentType = response.headers.get('content-type')?.split(';')[0];
    if (contentType !== 'image/jpeg') {
      console.error(`Unexpected marketplace share image content type: ${contentType || 'missing'}`);
      return null;
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return `data:image/jpeg;base64,${btoa(binary)}`;
  } catch (error) {
    console.error('Could not prepare marketplace share image:', error);
    return null;
  }
}

export default async function ListingOpenGraphImage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  const product = await getShareableProduct(productId);
  const firstImage = product?.product_images?.slice().sort((a, b) => a.display_order - b.display_order)[0]?.image_url;
  const imageSource = await getListingImage(firstImage);
  const title = product?.title || 'Marketplace listing';
  const price = product ? `KSh ${Number(product.price).toLocaleString('en-KE')}` : 'Explore KABUSphere';

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          padding: 28,
          backgroundColor: '#EAF1FB',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            width: '100%',
            overflow: 'hidden',
            borderRadius: 28,
            backgroundColor: '#FFFFFF',
          }}
        >
          <div
            style={{
              position: 'relative',
              display: 'flex',
              width: 650,
              height: '100%',
              overflow: 'hidden',
              backgroundColor: '#DCEAFE',
            }}
          >
            {imageSource ? (
              <img src={imageSource} alt="" width="650" height="574" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <div
                style={{
                  display: 'flex',
                  width: '100%',
                  height: '100%',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#0047B3',
                  fontSize: 44,
                  fontWeight: 700,
                }}
              >
                KABUSPHERE
              </div>
            )}
            <div
              style={{
                position: 'absolute',
                top: 24,
                left: 24,
                display: 'flex',
                borderRadius: 999,
                padding: '12px 18px',
                backgroundColor: '#001533',
                color: '#FFFFFF',
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              KABUSPHERE MARKET
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              flex: 1,
              flexDirection: 'column',
              justifyContent: 'center',
              padding: '42px 38px',
              color: '#001533',
            }}
          >
            <div style={{ display: 'flex', color: '#0047B3', fontSize: 19, fontWeight: 700, letterSpacing: 2 }}>
              CAMPUS FINDS
            </div>
            <div style={{ display: 'flex', marginTop: 22, fontSize: 39, fontWeight: 700, lineHeight: 1.15 }}>
              {title.slice(0, 70)}
            </div>
            {product && (
              <div
                style={{
                  display: 'flex',
                  alignSelf: 'flex-start',
                  marginTop: 28,
                  borderRadius: 16,
                  padding: '14px 20px',
                  backgroundColor: '#DCFCE7',
                  color: '#166534',
                  fontSize: 34,
                  fontWeight: 700,
                }}
              >
                {price}
              </div>
            )}
            {product && (
              <div style={{ display: 'flex', marginTop: 18, color: '#64748B', fontSize: 20 }}>
                {product.condition} · {product.category}
              </div>
            )}
            <div
              style={{
                display: 'flex',
                marginTop: 'auto',
                paddingTop: 22,
                color: '#0047B3',
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              VIEW ITEM ON KABUSPHERE →
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
