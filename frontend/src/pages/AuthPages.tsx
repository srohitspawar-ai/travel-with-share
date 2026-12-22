import { SignIn, SignUp } from "@clerk/react";
import { BrandMark } from "@/components/AppShell";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-[#090D14] px-4 py-10">
      <BrandMark />
      {children}
      <p className="max-w-sm text-center text-xs text-slate-500">Share rides with travellers heading to the same destination.</p>
    </div>
  );
}

export function SignInPage() {
  return (
    <Frame>
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
    </Frame>
  );
}

export function SignUpPage() {
  return (
    <Frame>
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
    </Frame>
  );
}
