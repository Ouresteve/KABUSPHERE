import { createClient } from '@supabase/supabase-js';

export type ShareableProduct = {
  id: string;
  title: string;
  description: string;
  price: number;
  category: string;
  condition: string;
  product_images?: { image_url: string; display_order: number }[];
};

const publicSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
);

export async function getShareableProduct(productId: string): Promise<ShareableProduct | null> {
  const { data, error } = await publicSupabase
    .from('products')
    .select('id, title, description, price, category, condition, product_images(image_url, display_order)')
    .eq('id', productId)
    .eq('status', 'Active')
    .maybeSingle();

  if (error) {
    console.error('Could not load marketplace share details:', error.message);
    return null;
  }

  return data as ShareableProduct | null;
}
