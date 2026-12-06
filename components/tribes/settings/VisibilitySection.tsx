"use client";

import { Switch } from "@/components/ui/switch";
import React from "react";

interface VisibilitySectionProps {
  isPublic: boolean;
  onIsPublicChange: (isPublic: boolean) => void;
}

const VisibilitySection = ({
  isPublic,
  onIsPublicChange,
}: VisibilitySectionProps) => {
  return (
    <section>
      <h2 className="text-lg font-semibold">Visibility</h2>
      <p className="mb-5 text-sm text-muted-foreground">
        Control who can see your tribe and its stats.
      </p>

      <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
        <label htmlFor="public-tribe" className="space-y-1">
          <span className="block text-sm font-medium">Public tribe</span>
          <span className="block text-sm text-muted-foreground">
            Anyone can see your tribe&apos;s stats, including search engines.
          </span>
        </label>
        <Switch
          id="public-tribe"
          checked={isPublic}
          onCheckedChange={onIsPublicChange}
        />
      </div>
    </section>
  );
};

export default VisibilitySection;
