export type { DocumentKindCheck } from "./classify-document-kind";
export {
  buildKindRequest,
  classifyDocumentKind,
  documentTypeMismatch,
} from "./classify-document-kind";
export { buildInboundRequest, classifyInbound } from "./classify-inbound";
export type { DraftContext, DraftMessage, DraftPurpose } from "./draft-message";
export { buildDraftRequest, draftMessage } from "./draft-message";
export type { FieldChoice, FieldDef, FieldType } from "./fields";
export { FIELDS_BY_KIND } from "./fields";
export type { GeminiTransportOptions } from "./gemini-transport";
export {
  createGeminiTransport,
  DEFAULT_GEMINI_HARD_MODEL,
  DEFAULT_GEMINI_MODEL,
} from "./gemini-transport";
export type { ImageLimits } from "./image-limits";
export { DEFAULT_MAX_IMAGE_BYTES, DEFAULT_MAX_IMAGES_PER_REQUEST } from "./image-limits";
export type {
  FileSummary,
  InboundCategory,
  InboundClassification,
  InboundEmail,
  MatchCandidate,
} from "./inbound-types";
export type { LiveTransportOptions } from "./live-transport";
export {
  createLiveTransport,
  DEFAULT_HARD_MODEL,
  DEFAULT_MODEL,
  ModelTransportError,
} from "./live-transport";
export { normaliseText, quoteOnPage } from "./quote";
export type { ReadDocumentOptions } from "./read-document";
export { readDocument } from "./read-document";
export type { ReadVariant } from "./read-prompts";
export { buildReadRequest, DEFAULT_READ_VARIANTS } from "./read-prompts";
export { RecordedResponseMissingError, RecordedTransport } from "./recorded-transport";
export { hashRequest } from "./request-hash";
export type {
  ScanFailure,
  ScanPageImage,
  TranscribeScanOptions,
  TranscribeScanResult,
} from "./transcribe-scan";
export {
  compareTranscriptions,
  transcribeScan,
  UNREADABLE_CHARACTER,
  UNSURE_MARKER,
} from "./transcribe-scan";
export type {
  Candidate,
  ContentPart,
  DocumentInput,
  DocumentKind,
  DocumentPage,
  DocumentReadResult,
  DocumentTypeMismatch,
  ExtractedValue,
  ImageMediaType,
  ModelMessage,
  ModelRequest,
  ModelResponse,
  ModelTier,
  ModelTransport,
  ModelUsage,
  PageSource,
  ReadOutcome,
  ValueStatus,
} from "./types";
