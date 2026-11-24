"use client";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { ac, roles } from "./permissions";

export const authClient = createAuthClient({
  plugins: [
    emailOTPClient(),
    organizationClient({ ac, roles }),
    // Two-step sign-in: the sign-in forms see `twoFactorRedirect` and open /sign-in/two-factor themselves.
    twoFactorClient(),
  ],
});
