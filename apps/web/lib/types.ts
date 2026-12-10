import { DESTINATIONS } from '@medtour/shared';

export interface DoctorCard {
  id: string;
  slug: string;
  title: string;
  specialties: string[];
  qualifications: string[];
  yearsExperience: number;
  languages: string[];
  city: string | null;
  hospitalAffiliation: string | null;
  consultationFeeMinor: number;
  onlineFeeMinor: number;
  currency: string;
  rating: number;
  bio: string | null;
  bmdcNumber?: string | null;
  user: { fullName: string };
  schedules: { weekday: number; startTime: string; endTime: string; mode: string; location: string | null; maxPatients?: number | null }[];
  reviewCount: number;
  gender?: string | null;
  nextSlot?: { time: string; mode: string; location: string | null } | null;
  isFavourite?: boolean;
  onLeave?: boolean;
  bookingsPausedUntil?: string | null;
  pauseReason?: string | null;
  exceptions?: { id: string; startDate: string; endDate: string; reason: string | null }[];
  ratingBreakdown?: Record<string, number>;
}

export interface HospitalCard {
  id: string;
  slug: string;
  country: string;
  city: string;
  description: string;
  accreditations: string[];
  specialties: string[];
  languages: string[];
  intlServices: string[];
  rating: number;
  responseHours: number;
  beds: number | null;
  org: { name: string };
  departments: { id: string; name: string; headDoctor: string | null }[];
  _count?: { packages: number };
}

export const countryName = (c: string) => DESTINATIONS.find((d) => d.code === c)?.name ?? c;
