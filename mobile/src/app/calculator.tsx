import { useState } from "react";
import { View } from "react-native";
import FareCalculatorForm, { defaultFareInput, FareLiveResult } from "@/components/FareCalculator";
import { Card, Screen, T } from "@/components/ui";
import type { FareInput } from "@/lib/types";

export default function Calculator() {
  const [fare, setFare] = useState<FareInput>(defaultFareInput);
  return (
    <Screen testID="calculator-screen">
      <View>
        <T v="h1">Fair fare split</T>
        <T v="small">Split by distance, with tolls, fuel, extra route distance and waiting charges paid fairly — in ₹.</T>
      </View>
      <Card>
        <FareCalculatorForm value={fare} onChange={setFare} />
      </Card>
      <FareLiveResult input={fare} />
    </Screen>
  );
}
