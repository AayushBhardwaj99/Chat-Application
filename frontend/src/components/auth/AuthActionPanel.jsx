import { useClerk } from "@clerk/react";
import { Button } from "@heroui/react";
import { ArrowRightIcon, LockKeyhole } from "lucide-react";
import toast from "react-hot-toast";
import { AppLogo } from "../AppLogo";

const AFTER_AUTH = "/";

export function AuthActionPanel() {
  const clerk = useClerk();

  function openSignIn() {
    try {
      clerk.openSignIn({ fallbackRedirectUrl: AFTER_AUTH, forceRedirectUrl: AFTER_AUTH });
    } catch {
      toast.error("Couldn't open sign-in. Please try again.");
    }
  }

  return (
    <section className="auth-action" aria-labelledby="auth-welcome">
      <AppLogo size={104} className="mx-auto" alt="" />
      <h2 id="auth-welcome">Welcome to Vaelith.</h2>
      <p>The people who matter are never too far away.</p>
      <Button
        fullWidth
        size="lg"
        variant="primary"
        className="auth-continue"
        isDisabled={!clerk.loaded}
        onPress={openSignIn}
      >
        Enter Vaelith
        <ArrowRightIcon aria-hidden />
      </Button>
      <div className="auth-provider">
        <LockKeyhole aria-hidden />
        Secure sign-in powered by Clerk
      </div>
    </section>
  );
}
