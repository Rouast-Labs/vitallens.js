export interface IStreamProcessor {
  start(): Promise<void>;
  isProcessing(): boolean;
  stop(): void;
  setInferenceEnabled(enabled: boolean): void;
  reset(): void;
}
