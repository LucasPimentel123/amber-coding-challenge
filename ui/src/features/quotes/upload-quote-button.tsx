import { LoaderCircle, Upload } from "lucide-react";
import { type ChangeEvent, useRef } from "react";

import { Button } from "@/components/ui/button";

const XLSX_ACCEPT = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface UploadQuoteButtonProps {
  isUploading: boolean;
  onFile: (file: File) => void;
}

export function UploadQuoteButton({ isUploading, onFile }: UploadQuoteButtonProps) {
  const input = useRef<HTMLInputElement>(null);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      onFile(file);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={XLSX_ACCEPT}
        aria-label="Quote file"
        className="sr-only"
        tabIndex={-1}
        onChange={pick}
      />
      <Button disabled={isUploading} onClick={() => input.current?.click()}>
        {isUploading ? <LoaderCircle className="animate-spin" /> : <Upload />}
        {isUploading ? "Uploading…" : "Upload quote"}
      </Button>
    </>
  );
}
