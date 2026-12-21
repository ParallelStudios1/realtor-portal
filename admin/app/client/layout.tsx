import { redirect } from 'next/navigation';
import { getMe, getSupabaseServerClient } from '@/lib/supabaseSsr';
import { ClientNav, ClientTabBar } from './ClientNav';
import { logoutAction } from '../login/actions';
import { propertiesNavLabel } from '@/lib/dealKind';

export const dynamic = 'force-dynamic';

/**
 * Client-side portal - what buyers/sellers see on the web. Mirrors the mobile
 * (client) tabs: home, houses, messages, documents. Branded with the firm's
 * logo + colors so it feels like the realtor's product, not ours.
 */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.role !== 'client') {
    // Belt-and-suspenders - middleware already handles this.
    redirect('/dashboard');
  }

  // Pull firm branding for header
  const supabase = getSupabaseServerClient();
  const { data: firm } = await supabase
    .from('firms')
    .select('name, logo_url, brand_color, accent_color, tagline')
    .eq('id', me.firm_id!)
    .maybeSingle();

  const brand = firm?.brand_color || '#0F172A';

  // Name the properties tab for this client's deals (Homes, Rentals, Spaces…).
  const { data: myDeals } = await supabase
    .from('client_searches')
    .select('kind, transaction_type, property_class')
    .eq('client_id', me.user_id)
    .eq('firm_id', me.firm_id!);
  const propertiesLabel = propertiesNavLabel((myDeals || []) as any[]);

  return (
    <div className="min-h-screen bg-ink-50 pb-24 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-white/95 backdrop-blur">
        <ClientNav
          firmName={firm?.name || 'Realtor Portal'}
          logoUrl={firm?.logo_url || null}
          tagline={firm?.tagline || null}
          email={me.email || null}
          accentColor={brand}
          propertiesLabel={propertiesLabel}
          logoutAction={logoutAction}
        />
      </header>

      {children}

      <ClientTabBar accentColor={brand} propertiesLabel={propertiesLabel} />
    </div>
  );
}
