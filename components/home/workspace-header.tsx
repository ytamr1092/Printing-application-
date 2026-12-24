import React from "react";
import { ScreenHeader } from "@/design-system/components";
import { Icon } from "./home-parts";

type WorkspaceHeaderProps = {
  title: string;
  hint: string;
  backLabel: string;
  isArabic: boolean;
  onBack: () => void;
};

export function WorkspaceHeader({ title, hint, backLabel, isArabic, onBack }: WorkspaceHeaderProps) {
  return (
    <ScreenHeader
      title={title}
      hint={hint}
      backLabel={backLabel}
      onBack={onBack}
      backIcon={(color) => <Icon name={isArabic ? "arrow-forward" : "arrow-back"} color={color} size={19} />}
    />
  );
}
