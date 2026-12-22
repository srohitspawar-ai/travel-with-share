// "Continue with Google" using YOUR OWN Google OAuth client IDs (no Emergent service).
// Enabled when EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (+ ANDROID / IOS for phones) are set at build time.
// Google returns an ID token; the backend verifies it (POST /api/auth/google) and issues our session.
import { useEffect } from "react";
import { Platform } from "react-native";
import * as Google from "expo-auth-session/providers/google";
import { Btn } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const WEB = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined;
const ANDROID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || undefined;
const IOS = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined;

/** True when this build has the client ID needed on the current platform. */
export const ownGoogleConfigured = Platform.OS === "android" ? !!ANDROID : Platform.OS === "ios" ? !!IOS : !!WEB;

export default function OwnGoogleButton() {
  const { signInWithGoogleIdToken, signingIn } = useAuth();
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({ webClientId: WEB, androidClientId: ANDROID, iosClientId: IOS, selectAccount: true });

  useEffect(() => {
    if (response?.type === "success") {
      const idToken = response.params.id_token ?? response.authentication?.idToken;
      if (idToken) void signInWithGoogleIdToken(idToken);
    }
  }, [response, signInWithGoogleIdToken]);

  return <Btn testID="login-google-button" label="Continue with Google" icon="log-in" big loading={signingIn} disabled={!request} onPress={() => void promptAsync()} />;
}
