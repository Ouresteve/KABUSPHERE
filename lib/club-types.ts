export type ClubTheme = {
  primary: string;
  secondary: string;
  accent: string;
};

export type ClubLeadership = {
  name: string;
  role: string;
  photo_url?: string | null;
  bio?: string | null;
};

export type OrganizationPublic = {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  logo_url: string | null;
  status: string;
  about: string;
  mission: string;
  vision: string;
  objectives: string;
  join_info: string;
  payment_instructions: string;
  membership_fee: number;
  contact_email: string | null;
  contact_phone: string | null;
  leadership_json: ClubLeadership[];
  theme_primary: string;
  theme_secondary: string;
  theme_accent: string;
};

export type ClubEventPublic = {
  id: string;
  title: string;
  description: string;
  location: string;
  event_date: string;
  poster_url: string | null;
  fee: number;
  status: string;
  is_cancelled: boolean;
};

export type ClubAnnouncementPublic = {
  id: string;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  visibility: 'public' | 'members';
};

export type MembershipApplicationStatus =
  | 'pending_treasurer'
  | 'payment_approved'
  | 'payment_rejected'
  | 'more_info'
  | 'pending_admin'
  | 'admitted'
  | 'admission_rejected'
  | 'withdrawn';