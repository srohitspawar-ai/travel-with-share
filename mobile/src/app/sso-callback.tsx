import { Redirect } from "expo-router";

/** Android may also open the login's return address as a page. The login itself is finished in lib/auth. */
export default function SsoCallback() {
  return <Redirect href="/" />;
}
