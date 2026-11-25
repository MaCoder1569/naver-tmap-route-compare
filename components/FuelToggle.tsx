"use client";
import { FUEL_CHOICES, FUEL_LABEL } from "@/lib/stationView";
import type { FuelType } from "@/lib/types";

export default function FuelToggle({ value, onChange }: { value: FuelType; onChange: (f: FuelType) => void }) {
  return (
    <div role="radiogroup" aria-label="유종" className="flex rounded-full bg-[#f3f4f6] p-0.5">
      {FUEL_CHOICES.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          onClick={() => onChange(f)}
          className={`h-8 rounded-full px-3 text-sm whitespace-nowrap ${
            value === f ? "bg-white font-semibold text-[#111827] shadow-sm" : "text-[#4b5563]"
          }`}
        >
          {FUEL_LABEL[f]}
        </button>
      ))}
    </div>
  );
}
