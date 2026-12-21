// Mirrors the user_role enum in Postgres. This was stale at three values,
// which made every role comparison against firm_admin/attorney a TS2367.
export type UserRole =
  | 'super_admin'
  | 'realtor'
  | 'client'
  | 'firm_admin'
  | 'attorney'
  | 'owner'
  | 'manager'
  | 'agent';
export type DealPhase = 'searching' | 'awaiting_offer' | 'offer_made' | 'counter_offer' | 'under_contract' | 'closing' | 'closed';
export type HouseStatus = 'interested' | 'tour_requested' | 'toured' | 'offered' | 'passed';
export type TourRequestStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

export type Firm = {
  id: string;
  name: string;
  // 0003 migration introduced `subdomain` (replacing `slug`) and richer
  // branding columns. Legacy fields are kept optional so older rows still parse.
  subdomain?: string | null;
  slug?: string | null;
  logo_url: string | null;
  brand_color?: string | null;
  accent_color?: string | null;
  primary_color?: string | null;     // legacy alias of brand_color
  secondary_color?: string | null;   // legacy alias of accent_color
  tagline?: string | null;
  contact_email: string | null;
  contact_phone?: string | null;
  website_url?: string | null;
  status?: 'trial' | 'active' | 'suspended' | 'cancelled' | null;
  is_active?: boolean | null;        // legacy
  trial_ends_at?: string | null;
  onboarding_completed?: boolean | null;
  created_at: string;
  updated_at?: string;
};

export type User = {
  id: string;
  firm_id: string | null;
  role: UserRole;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

// Same shape as User but kept as a separate alias for future divergence
// (e.g. when we join in firm details). queries.ts and auth.tsx both reference it.
export type UserProfile = User;

export type ClientSearch = {
  id: string;
  firm_id: string;
  client_id: string;
  realtor_id: string;
  name: string;
  description: string | null;
  phase: DealPhase;
  started_at: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  // Deal type (migration 0076). Optional so older rows / selects still parse.
  kind?: 'buyer' | 'seller' | null;
  transaction_type?: 'sale' | 'lease' | null;
  property_class?: 'residential' | 'commercial' | null;
  property_type?: string | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  lease_term_months?: number | null;
  lease_start?: string | null;
  lease_end?: string | null;
  lease_type?: string | null;
  leased_sf?: number | null;
  security_deposit?: number | null;
  ti_allowance_psf?: number | null;
  free_rent_months?: number | null;
  rent_escalation_pct?: number | null;
  commission_amount?: number | null;
};

export type House = {
  id: string;
  firm_id: string;
  search_id: string;
  address: string;
  list_price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  square_feet: number | null;
  listing_url: string | null;
  photo_url: string | null;
  notes: string | null;
  is_favorite: boolean;
  toured_at: string | null;
  status: HouseStatus;
  created_at: string;
  // Listing + commercial / lease facts (migrations 0057, 0076). Optional.
  listing_status?: string | null;
  mls_number?: string | null;
  sold_price?: number | null;
  property_type?: string | null;
  units?: number | null;
  building_class?: string | null;
  zoning?: string | null;
  lot_acres?: number | null;
  year_built?: number | null;
  noi?: number | null;
  cap_rate?: number | null;
  occupancy_pct?: number | null;
  lease_rate?: number | null;
  lease_rate_basis?: string | null;
  lease_type?: string | null;
  opex_psf?: number | null;
  parking_spaces?: number | null;
  clear_height_ft?: number | null;
  loading_docks?: number | null;
};

export type HouseRating = {
  id: string;
  firm_id: string;
  house_id: string;
  search_id: string;
  client_id: string;
  stars: number;            // 1-5
  notes: string | null;
  requested_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TourRequest = {
  id: string;
  firm_id: string;
  house_id: string;
  search_id: string;
  client_id: string;
  preferred_when: string | null;
  notes: string | null;
  status: TourRequestStatus;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Activity = {
  id: string;
  firm_id: string;
  search_id: string;
  actor_id: string;
  action: string;
  target: string;
  metadata: Record<string, any> | null;
  created_at: string;
};

export type ImportantDate = {
  id: string;
  firm_id: string;
  search_id: string;
  label: string;
  date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Document = {
  id: string;
  firm_id: string;
  search_id: string;
  name: string;
  storage_path: string;
  file_size: number | null;
  mime_type: string | null;
  uploaded_by: string | null;
  created_at: string;
};

export type Message = {
  id: string;
  firm_id: string;
  search_id: string;
  sender_id: string;
  /** NULL = whole-deal group chat; set = private 1:1 direct message. */
  recipient_user_id?: string | null;
  body: string;
  read_at: string | null;
  created_at: string;
};

export type PushToken = {
  id: string;
  user_id: string;
  token: string;
  platform: 'ios' | 'android';
  last_seen_at: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      firms: { Row: Firm };
      users: { Row: User };
      client_searches: { Row: ClientSearch };
      houses: { Row: House };
      house_ratings: { Row: HouseRating };
      tour_requests: { Row: TourRequest };
      activities: { Row: Activity };
      important_dates: { Row: ImportantDate };
      documents: { Row: Document };
      messages: { Row: Message };
      push_tokens: { Row: PushToken };
    };
  };
};
