import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { serverAuthStore } from '@/lib/auth/server-store';
import { Profile, ClipperProfile } from '@/lib/types/database';
import { checkRateLimit, getClientIp } from '@/lib/auth/rate-limiter';
import { validateEmail } from '@/lib/validation/email';
import { detectSqlInjection } from '@/lib/security/anti-sqli';
import { isFoundingTrxId } from '@/lib/founding';
import { getFoundingOffer, newFoundingTrxId } from '@/lib/founding-server';
import { USER_COOKIE, createUserSessionToken, userCookieOptions } from '@/lib/auth/user-session';

export async function POST(req: Request) {
  try {
    // 1. Rate limiting: max 5 registrations per 10 minutes per IP
    const clientIp = getClientIp(req);
    const limit = checkRateLimit(`register:${clientIp}`, 5, 10 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { 
          success: false, 
          error: `Too many registration attempts. Please wait ${limit.retryAfterSec} seconds before trying again.` 
        },
        { 
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSec) }
        }
      );
    }

    const body = await req.json();
    const rawProfile = body?.profile;
    const rawClipper = body?.clipperProfile;

    const email = rawProfile?.email?.trim().toLowerCase();
    const fullName = rawProfile?.fullName?.trim();
    const password = rawProfile?.password?.trim();
    const phoneWhatsapp = rawProfile?.phoneWhatsapp?.trim();
    const country = rawProfile?.country?.trim() || 'Bangladesh';
    const signupTrxId = rawClipper?.signupTrxId?.trim().toUpperCase();
    const signupPaymentMethod = rawClipper?.signupPaymentMethod ?? 'BKASH';
    const payoutMethod = rawClipper?.paymentMethod;

    // SQL Injection Defense Gate
    const fieldsToScan = [
      fullName,
      email,
      password,
      phoneWhatsapp,
      country,
      signupTrxId,
      rawClipper?.tiktokHandle,
      rawClipper?.instagramHandle,
      rawClipper?.youtubeHandle,
      rawClipper?.facebookHandle,
    ];

    for (const val of fieldsToScan) {
      if (val && detectSqlInjection(val).isSuspicious) {
        return NextResponse.json(
          { success: false, error: 'Security Alert: Invalid input detected. SQL injection syntax is blocked.' },
          { status: 400 }
        );
      }
    }

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Full name is required (min 2 characters).' },
        { status: 400 }
      );
    }

    const emailValidation = validateEmail(email);
    if (!emailValidation.isValid) {
      return NextResponse.json(
        { 
          success: false, 
          error: emailValidation.error,
          suggestion: emailValidation.suggestion 
        },
        { status: 400 }
      );
    }

    if (!password || password.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    // ৳50 verification fee: waived while founding spots are left. Decided here from the database,
    // never by the client; a client-sent "FOUNDING-" ID would let someone skip the fee.
    let founding = false;
    if (!signupTrxId) {
      founding = (await getFoundingOffer()).open;
    }
    if (!founding && (!signupTrxId || signupTrxId.length < 6 || isFoundingTrxId(signupTrxId))) {
      return NextResponse.json(
        { success: false, error: 'A valid ৳50 bKash or Nagad verification TrxID is required.' },
        { status: 400 }
      );
    }
    if (!founding && signupPaymentMethod !== 'BKASH' && signupPaymentMethod !== 'NAGAD') {
      return NextResponse.json(
        { success: false, error: 'Select bKash or Nagad for the signup verification payment.' },
        { status: 400 }
      );
    }

    // 2. Prevent duplicate accounts by email
    const existing = await serverAuthStore.findUser(email);
    if (existing) {
      return NextResponse.json(
        { success: false, error: 'An account with this email is already registered. Please log in.' },
        { status: 409 }
      );
    }

    // 3. SECURITY: Role & Status MUST be strictly defined server-side.
    // Never trust client-supplied role or status to prevent privilege escalation.
    // PostgreSQL profiles.id requires standard UUID format
    const newUserId = randomUUID();
    const now = new Date().toISOString();

    const sanitizedProfile: Profile = {
      id: newUserId,
      email,
      fullName: fullName.slice(0, 100),
      phoneWhatsapp: phoneWhatsapp ? phoneWhatsapp.slice(0, 30) : undefined,
      country: country.slice(0, 50),
      role: 'CLIPPER',       // IMMUTABLE SERVER-ENFORCED ROLE
      status: 'PENDING',     // IMMUTABLE SERVER-ENFORCED STATUS: an admin approves every new clipper
      createdAt: now,
      updatedAt: now,
    };

    const sanitizedClipperProfile: ClipperProfile = {
      userId: newUserId,
      tiktokHandle: rawClipper?.tiktokHandle?.trim()?.slice(0, 100) || undefined,
      instagramHandle: rawClipper?.instagramHandle?.trim()?.slice(0, 100) || undefined,
      youtubeHandle: rawClipper?.youtubeHandle?.trim()?.slice(0, 100) || undefined,
      facebookHandle: rawClipper?.facebookHandle?.trim()?.slice(0, 100) || undefined,
      preferredPlatforms: (() => {
        // Only values the database's platform_type enum accepts (migration 005 added FACEBOOK)
        const allowed = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'] as const;
        const picked = Array.isArray(rawClipper?.preferredPlatforms)
          ? allowed.filter(p => rawClipper.preferredPlatforms.includes(p))
          : [];
        return picked.length ? picked : ['TIKTOK', 'YOUTUBE', 'FACEBOOK'];
      })(),
      editingExperience: rawClipper?.editingExperience?.trim()?.slice(0, 500) || undefined,
      portfolioUrl: rawClipper?.portfolioUrl?.trim()?.slice(0, 500) || undefined,
      paymentMethod: payoutMethod === 'BANK' || payoutMethod === 'NAGAD' ? payoutMethod : 'BKASH',
      paymentIdentifier: rawClipper?.paymentIdentifier?.trim()?.slice(0, 100) || '',
      signupTrxId: founding ? newFoundingTrxId() : signupTrxId!,
      signupPaymentMethod: !founding && signupPaymentMethod === 'NAGAD' ? 'NAGAD' : 'BKASH',
      approvedViewsTotal: 0,
      approvedEarningsTotal: 0,
      approvedClipsTotal: 0,
      createdAt: now,
      updatedAt: now,
    };

    // 4. Persist user to authoritative server store & Supabase
    await serverAuthStore.registerUser(sanitizedProfile, sanitizedClipperProfile, password);

    const res = NextResponse.json({
      success: true,
      founding,
      user: {
        id: sanitizedProfile.id,
        email: sanitizedProfile.email,
        fullName: sanitizedProfile.fullName,
        phoneWhatsapp: sanitizedProfile.phoneWhatsapp,
        role: sanitizedProfile.role,
        status: sanitizedProfile.status,
      },
    });
    // Signed session: the data API acts for this clipper only (lib/auth/user-session.ts)
    const token = await createUserSessionToken(sanitizedProfile.id);
    if (token) res.cookies.set(USER_COOKIE, token, userCookieOptions);
    return res;
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Registration failed' },
      { status: 500 }
    );
  }
}
