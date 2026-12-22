import { View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Gender, Profile } from "@/lib/types";
import { Card, Chip, Row, styles, T } from "./ui";

const OPTIONS: [Gender, string][] = [["female", "Woman"], ["male", "Man"], ["other", "Other"], ["undisclosed", "Prefer not to say"]];

export function useProfile() {
  return useQuery({ queryKey: ["profile"], queryFn: () => apiGet<Profile>("/me/profile") });
}

/** Self-declared gender (not ID-verified) — only used for women-only rides. */
export default function ProfileCard() {
  const qc = useQueryClient();
  const q = useProfile();
  const save = useMutation({
    mutationFn: (gender: Gender) => apiPut<Profile>("/me/profile", { gender }),
    onSuccess: (p) => {
      qc.setQueryData(["profile"], p);
      qc.invalidateQueries({ queryKey: ["rides"] });
      toast.success("Profile updated");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card testID="profile-card">
      <Row>
        <Feather name="shield" size={16} color={C.fuchsiaText} />
        <T v="h3">Women-only rides</T>
      </Row>
      <T v="small">Tell us how you identify. Women can broadcast and see women-only rides. Self-declared — not verified with ID.</T>
      <View style={styles.wrapRow}>
        {OPTIONS.map(([g, label]) => (
          <Chip key={g} testID={`profile-gender-${g}`} label={label} color={C.fuchsia} active={q.data?.gender === g} disabled={save.isPending || q.isLoading} onPress={() => save.mutate(g)} />
        ))}
      </View>
    </Card>
  );
}
