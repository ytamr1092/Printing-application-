import React from "react";
import { Icon } from "@/components/home/home-parts";
import { BottomNav } from "@/design-system/components";

export type MainDestination = "home" | "print" | "scan" | "pdf";

type Props = {
  active: MainDestination;
  isArabic: boolean;
  bottomInset: number;
  onSelect: (destination: MainDestination) => void;
};

const destinations: {
  id: MainDestination;
  icon: "home" | "print" | "document-scanner" | "picture-as-pdf";
  label: { ar: string; en: string };
}[] = [
  { id: "home", icon: "home", label: { ar: "الرئيسية", en: "Home" } },
  { id: "print", icon: "print", label: { ar: "طباعة", en: "Print" } },
  { id: "scan", icon: "document-scanner", label: { ar: "مسح", en: "Scan" } },
  { id: "pdf", icon: "picture-as-pdf", label: { ar: "PDF", en: "PDF" } },
];

export function HomeBottomNav({ active, isArabic, bottomInset, onSelect }: Props) {
  return (
    <BottomNav
      active={active}
      bottomInset={bottomInset}
      onSelect={onSelect}
      items={destinations.map((destination) => ({
        id: destination.id,
        label: destination.label[isArabic ? "ar" : "en"],
        icon: (color: string) => <Icon name={destination.icon} color={color} size={20} />,
      }))}
    />
  );
}
