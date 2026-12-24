export type RrnMode = 'full' | 'partial';

export type ActiveView = 'signup' | 'success' | 'login' | 'account' | 'guide';

export type StorageMode = 'supabase' | 'preview';

export interface MemberProfile {
  id: string;
  username: string;
  rrnMode: RrnMode;
  rrnMasked: string;
  email: string;
  phone: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  marketingAgreed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  member: MemberProfile;
  storageMode: StorageMode;
}
