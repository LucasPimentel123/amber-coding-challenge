import { createContext, useCallback, useContext, useEffect, useId, useState } from "react";

type ReportDraft = (draftId: string, unsaved: boolean) => void;

export const ReviewDraftsContext = createContext<ReportDraft>(() => {});

export function useUnsavedDrafts() {
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  const report = useCallback<ReportDraft>((draftId, isUnsaved) => {
    setUnsaved((current) => {
      if (current.has(draftId) === isUnsaved) {
        return current;
      }
      const next = new Set(current);
      if (isUnsaved) {
        next.add(draftId);
      } else {
        next.delete(draftId);
      }
      return next;
    });
  }, []);
  return { hasUnsavedDrafts: unsaved.size > 0, report };
}

export function useReportDraft(unsaved: boolean) {
  const report = useContext(ReviewDraftsContext);
  const draftId = useId();
  useEffect(() => {
    report(draftId, unsaved);
  }, [report, draftId, unsaved]);
  useEffect(() => () => report(draftId, false), [report, draftId]);
}
