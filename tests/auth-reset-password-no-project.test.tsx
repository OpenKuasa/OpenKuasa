import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// A copy that runs on sample data has no Supabase project behind it, so it has
// no sign-in either. The reset screen and the reset request must say so instead
// of building a client against no project (which raises "Invalid URL").

const { createClient, hasSupabaseEnv } = vi.hoisted(() => ({
  createClient: vi.fn(() => {
    throw new TypeError('Invalid URL');
  }),
  hasSupabaseEnv: vi.fn(() => false),
}));

vi.mock('@/lib/supabase/server', () => ({ createClient }));
vi.mock('@/lib/auth/viewer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/viewer')>()),
  hasSupabaseEnv,
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
  headers: async () => new Headers({ origin: 'https://preview.example' }),
}));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock('@/lib/security/limits', () => ({
  demoLimited: async () => null,
  passwordResetLimited: async () => null,
  signInLimited: async () => null,
  signUpLimited: async () => null,
}));
vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));
vi.mock('@/lib/auth/sessions', () => ({ endOtherSessions: vi.fn() }));
vi.mock('@/lib/auth/mfa', () => ({
  getMfaStatus: vi.fn(),
  mfaVerifyHref: (path: string) => path,
}));

import ResetPasswordPage from '@/app/(auth)/reset-password/page';
import { requestPasswordResetAction, updatePasswordAction } from '@/app/(auth)/actions';
import { NO_SIGN_IN_NOTICE } from '@/lib/auth/preview-mode';

describe('the reset screen and reset request on a copy with no project', () => {
  it('renders the screen without a client, and says there is no sign-in', async () => {
    const html = renderToStaticMarkup(await ResetPasswordPage());
    expect(html).toContain(NO_SIGN_IN_NOTICE);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('answers the reset request with the same words, without a client', async () => {
    const form = new FormData();
    form.set('email', 'someone@example.com');
    const state = await requestPasswordResetAction(undefined, form);
    expect(state?.error).toBe(NO_SIGN_IN_NOTICE);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('refuses a new password the same way, without a client', async () => {
    const form = new FormData();
    form.set('password', 'correct horse battery staple');
    const state = await updatePasswordAction(undefined, form);
    expect(state?.error).toBe(NO_SIGN_IN_NOTICE);
    expect(createClient).not.toHaveBeenCalled();
  });
});
