import { Link2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

const COPIED_FEEDBACK_MS = 2_000;

export function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy() {
    void navigator.clipboard.writeText(window.location.href).then(() => setCopied(true));
  }

  return (
    <Button variant="ghost" size="sm" onClick={copy}>
      <Link2 />
      <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
    </Button>
  );
}
