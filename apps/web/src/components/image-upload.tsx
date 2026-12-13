"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Field } from "@/components/governance-fields";

export function ImageUpload({
  name,
  label,
  previewLabel,
}: {
  name: string;
  label: string;
  previewLabel: string;
}) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (
      !file ||
      file.size > 2 * 1024 * 1024 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="governance-identity">
      <Field
        name={name}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        label={label}
        onChange={(event) => setFile(event.currentTarget.files?.[0])}
      />
      {preview ? (
        <Image
          src={preview}
          alt={previewLabel}
          className="company-mark"
          width={48}
          height={48}
          unoptimized
        />
      ) : null}
    </div>
  );
}
