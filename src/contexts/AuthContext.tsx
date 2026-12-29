import React, { createContext, useContext, useEffect, useState } from "react";
import { Session, User } from "@supabase/supabase-js";
import { useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { captureReferralFromSearch, clearSavedReferralAttribution, getSavedReferralAttribution } from "@/lib/referral";

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, referralCode?: string, referralSource?: "link" | "typed") => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    captureReferralFromSearch(location.search);
  }, [location.search]);

  // OAuth providers cannot safely attach our app's referral metadata to signup.
  // Apply a saved code through a user-scoped RPC only for a freshly-created Google account.
  useEffect(() => {
    if (!user || user.app_metadata?.provider !== "google") return;

    const createdAt = new Date(user.created_at).getTime();
    const accountAge = Date.now() - createdAt;
    if (!Number.isFinite(createdAt) || accountAge < 0 || accountAge > 10 * 60 * 1000) return;

    const attribution = getSavedReferralAttribution();
    if (!attribution) return;

    const applyReferral = supabase.rpc as unknown as (
      functionName: string,
      args: { p_referral_code: string; p_source: string },
    ) => Promise<{ error: { message: string } | null }>;

    void applyReferral("apply_google_signup_referral", {
      p_referral_code: attribution.code,
      p_source: attribution.source,
    }).then(({ error }) => {
      if (error) {
        console.error("Could not apply Google signup referral:", error.message);
        return;
      }
      clearSavedReferralAttribution();
    }).catch((error: unknown) => {
      console.error("Could not apply Google signup referral:", error);
    });
  }, [user]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);

      // The server checks the signup outbox and sends at most one welcome email.
      // Calling on every sign-in also covers users who verify their email later.
      if (_event === "SIGNED_IN" && session?.user?.email && session.user.email_confirmed_at) {
        // Defer Supabase work until the auth callback releases its internal lock.
        setTimeout(() => {
          void supabase.functions.invoke("send-email", {
            body: { type: "welcome" },
          }).then(({ error }) => {
            if (error) console.error("Could not send welcome email:", error.message);
          }).catch((error: unknown) => {
            console.error("Could not send welcome email:", error);
          });
        }, 0);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    referralCode?: string,
    referralSource?: "link" | "typed",
  ) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          ...(referralCode ? { referral_code: referralCode.toUpperCase() } : {}),
          ...(referralCode && referralSource ? { referral_source: referralSource } : {}),
        },
        emailRedirectTo: window.location.origin,
      },
    });
    return { error: error as Error | null };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
