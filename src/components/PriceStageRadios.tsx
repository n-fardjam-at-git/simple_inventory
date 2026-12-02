"use client";

import { ChoiceRadio } from "@/components/ToggleRadio";
import { PRICE_STAGE, isSpecialPriceStage, priceStageLabel } from "@/lib/product-type";

const OPTIONS = [PRICE_STAGE.line, PRICE_STAGE.promo, PRICE_STAGE.closeOut] as const;

export function PriceStageRadios({
  name = "price_stage",
  value,
  onChange,
}: {
  name?: string;
  value: number;
  onChange: (stage: number) => void;
}) {
  return (
    <div className="relative z-20 flex flex-wrap gap-3 text-sm">
      {OPTIONS.map((stage) => (
        <ChoiceRadio
          key={stage}
          label={priceStageLabel(stage)}
          className={isSpecialPriceStage(stage) ? "text-red-700" : "text-stone-800"}
          checked={value === stage}
          onSelect={() => onChange(stage)}
        />
      ))}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
