export const UPLOAD_STATUSES = ["processing", "extracted", "failed"] as const;
export const QUOTATION_STATUSES = [...UPLOAD_STATUSES, "negotiated"] as const;

export type UploadStatus = (typeof UPLOAD_STATUSES)[number];
